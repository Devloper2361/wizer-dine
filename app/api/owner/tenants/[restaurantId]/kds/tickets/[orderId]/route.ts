import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  applyKdsActionToOrder,
  buildMenuItemsByIdMap,
  getLocalKdsOrderOverride,
  getLocalKdsSettingsOverride,
  getRestaurantKdsStations,
  KDS_FLAG_KEY,
  setLocalKdsOrderOverride,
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
import type { KdsPriority, KdsStationStatus, KdsTicketAction } from '@/src/types';

const VALID_KDS_ACTIONS: readonly KdsTicketAction[] = [
  'start',
  'ready',
  'bump',
  'recall',
  'set_priority',
  'station_update',
];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; orderId: string }> }
) {
  const { restaurantId: rawRestaurantId, orderId: rawOrderId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  const orderId = sanitizeText(rawOrderId, 80);

  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }
  if (!orderId || !isValidTenantId(orderId)) {
    return NextResponse.json(
      { error: 'Invalid orderId.', code: 'INVALID_ORDER_ID' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, KDS_FLAG_KEY);
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'kds:use', {
    resource: `kds:ticket:${orderId}`,
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object.', code: 'INVALID_PAYLOAD' },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action.trim() : '';
  if (!VALID_KDS_ACTIONS.includes(action as KdsTicketAction)) {
    return NextResponse.json(
      {
        error: `Invalid KDS action. Allowed: ${VALID_KDS_ACTIONS.join(', ')}.`,
        code: 'INVALID_KDS_ACTION',
      },
      { status: 400 }
    );
  }

  const station = typeof body.station === 'string' ? sanitizeText(body.station, 40) : undefined;
  const stationStatus =
    body.stationStatus === 'pending' ||
    body.stationStatus === 'preparing' ||
    body.stationStatus === 'ready'
      ? (body.stationStatus as KdsStationStatus)
      : undefined;
  const priority =
    body.priority === 'rush' || body.priority === 'normal'
      ? (body.priority as KdsPriority)
      : undefined;

  const trackingEnabled = await isTenantFeatureEnabled(restaurantId, 'order_live_tracking');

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

    const baseOrder = seed.orders.find((o) => o.id === orderId);
    if (!baseOrder) {
      return NextResponse.json(
        { error: 'Order not found.', code: 'ORDER_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (baseOrder.restaurantId !== restaurantId) {
      return NextResponse.json(
        {
          error: 'Cross-tenant kitchen ticket updates are forbidden.',
          code: 'TENANT_SCOPE_VIOLATION',
        },
        { status: 403 }
      );
    }

    const currentOrder = getLocalKdsOrderOverride(restaurantId, orderId) ?? baseOrder;
    const settingsOverride = getLocalKdsSettingsOverride(restaurantId);
    const stations = getRestaurantKdsStations(
      settingsOverride ? { kdsStations: settingsOverride.kdsStations } : baseRestaurant
    );
    const menuItemsById = buildMenuItemsByIdMap(
      seed.menuItems.filter((m) => m.restaurantId === restaurantId)
    );

    const applied = applyKdsActionToOrder({
      order: currentOrder,
      payload: { action: action as KdsTicketAction, station, stationStatus, priority },
      menuItemsById,
      fallbackStation: stations[0],
      trackingEnabled,
    });

    if (!applied.ok) {
      return NextResponse.json(
        { error: applied.error, code: applied.code },
        { status: applied.status }
      );
    }

    setLocalKdsOrderOverride(applied.updatedOrder);
    return NextResponse.json(
      { mode: 'local', order: applied.updatedOrder },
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

  const { data: orderRow, error: orderErr } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (orderErr || !orderRow) {
    return NextResponse.json(
      { error: 'Order not found.', code: 'ORDER_NOT_FOUND' },
      { status: 404 }
    );
  }

  if ((orderRow as OrderRow).restaurant_id !== restaurantId) {
    return NextResponse.json(
      {
        error: 'Cross-tenant kitchen ticket updates are forbidden.',
        code: 'TENANT_SCOPE_VIOLATION',
      },
      { status: 403 }
    );
  }

  const [restRes, menuRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
  ]);

  const restaurant = restRes.data ? mapRestaurantFromRow(restRes.data as RestaurantRow) : undefined;
  const stations = getRestaurantKdsStations(restaurant);
  const menuItemsById = buildMenuItemsByIdMap(
    ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow)
  );
  const currentOrder = mapOrderFromRow(orderRow as OrderRow);

  const applied = applyKdsActionToOrder({
    order: currentOrder,
    payload: { action: action as KdsTicketAction, station, stationStatus, priority },
    menuItemsById,
    fallbackStation: stations[0],
    trackingEnabled,
  });

  if (!applied.ok) {
    return NextResponse.json(
      { error: applied.error, code: applied.code },
      { status: applied.status }
    );
  }

  const updated = applied.updatedOrder;
  const { data: savedRow, error: updateErr } = await supabase
    .from('orders')
    .update({
      status: updated.status,
      kds_station_status: updated.kdsStationStatus ?? {},
      kds_priority: updated.kdsPriority ?? 'normal',
      kitchen_started_at: updated.kitchenStartedAt ?? null,
      kitchen_ready_at: updated.kitchenReadyAt ?? null,
      kds_bumped_at: updated.kdsBumpedAt ?? null,
      tracking_events: updated.trackingEvents ?? [],
    })
    .eq('id', orderId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updateErr || !savedRow) {
    return NextResponse.json(
      { error: updateErr?.message || 'Unable to update kitchen ticket.', code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', order: mapOrderFromRow(savedRow as OrderRow) },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
