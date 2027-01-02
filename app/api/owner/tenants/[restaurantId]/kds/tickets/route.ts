import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  buildKdsTickets,
  getLocalKdsSettingsOverride,
  KDS_FLAG_KEY,
  mergeLocalKdsOrderOverrides,
} from '@/src/lib/kdsEngine';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import {
  mapMenuItemFromRow,
  mapOrderFromRow,
  mapRestaurantFromRow,
  type MenuItemRow,
  type OrderRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';
import type { OrderType } from '@/src/types';

const VALID_ORDER_TYPES: readonly OrderType[] = ['delivery', 'pickup', 'dine_in'];

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawId } = await context.params;
  const restaurantId = sanitizeText(rawId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, KDS_FLAG_KEY);
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'kds:use', {
    resource: 'kds:tickets',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  const searchParams = req.nextUrl?.searchParams ?? new URL(req.url).searchParams;
  const stationParam = sanitizeText(searchParams.get('station') ?? '', 40);
  const rawOrderType = sanitizeText(searchParams.get('orderType') ?? 'all', 24).toLowerCase();
  const orderTypeFilter: OrderType | 'all' = VALID_ORDER_TYPES.includes(rawOrderType as OrderType)
    ? (rawOrderType as OrderType)
    : 'all';
  const includeReadyParam = searchParams.get('includeReady');
  const includeReady = includeReadyParam === null ? true : includeReadyParam !== 'false';

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    const baseRestaurant = seed.restaurants.find((r) => r.id === restaurantId);
    if (!baseRestaurant) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const settingsOverride = getLocalKdsSettingsOverride(restaurantId);
    const restaurant = settingsOverride
      ? {
          ...baseRestaurant,
          kdsStations: settingsOverride.kdsStations,
          kdsWarnMinutes: settingsOverride.kdsWarnMinutes,
          kdsOverdueMinutes: settingsOverride.kdsOverdueMinutes,
        }
      : baseRestaurant;

    const tenantOrders = mergeLocalKdsOrderOverrides(
      restaurantId,
      seed.orders.filter((o) => o.restaurantId === restaurantId)
    );
    const tenantMenuItems = seed.menuItems.filter((m) => m.restaurantId === restaurantId);

    const payload = buildKdsTickets({
      orders: tenantOrders,
      menuItems: tenantMenuItems,
      restaurant,
      stationFilter: stationParam || undefined,
      orderTypeFilter,
      includeReady,
    });

    return NextResponse.json(
      { mode: 'local', restaurantId, ...payload },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authHeader =
    req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  const accessToken = match?.[1]?.trim() || '';
  if (!accessToken) {
    return NextResponse.json(
      { error: 'Authentication required.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken);
  if (userErr || !userData?.user?.id) {
    return NextResponse.json(
      { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const { data: staffRows } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);

  const isAuthorized = (staffRows ?? []).some(
    (s) => s.role === 'super_admin' || s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return NextResponse.json(
      { error: 'Forbidden.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const [restRes, menuRes, ordersRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
    supabase
      .from('orders')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: true }),
  ]);

  if (restRes.error || !restRes.data) {
    return NextResponse.json(
      { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const restaurant = mapRestaurantFromRow(restRes.data as RestaurantRow);
  const menuItems = ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);
  const orders = ((ordersRes.data ?? []) as OrderRow[]).map(mapOrderFromRow);

  const payload = buildKdsTickets({
    orders,
    menuItems,
    restaurant,
    stationFilter: stationParam || undefined,
    orderTypeFilter,
    includeReady,
  });

  return NextResponse.json(
    { mode: 'supabase', restaurantId, ...payload },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
