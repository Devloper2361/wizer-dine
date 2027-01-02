import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  applyLocalDynamicMenuOverride,
  validateDynamicMenuPatch,
} from '@/src/lib/dynamicMenu';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import {
  mapMenuItemFromRow,
  mapMenuItemPatchToRow,
  type MenuItemRow,
} from '@/src/lib/supabaseMappers';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; itemId: string }> }
) {
  const { restaurantId: rawRestaurantId, itemId: rawItemId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  const itemId = sanitizeText(rawItemId, 80);

  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }
  if (!itemId || !isValidTenantId(itemId)) {
    return NextResponse.json(
      { error: 'Invalid menu itemId.', code: 'INVALID_ITEM_ID' },
      { status: 400 }
    );
  }

  // Strictly enforce menu_dynamic feature flag FIRST (soft-disable: never mutates data when OFF)
  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'menu_dynamic');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'menu:edit', {
    resource: `menu:${itemId}:dynamic`,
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

  const parsed = validateDynamicMenuPatch(rawBody);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: parsed.code },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    const existingItem = seed.menuItems.find((m) => m.id === itemId);
    if (!existingItem) {
      return NextResponse.json(
        { error: 'Menu item not found.', code: 'MENU_ITEM_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (existingItem.restaurantId !== restaurantId) {
      return NextResponse.json(
        {
          error: 'Cross-tenant menu modification is forbidden.',
          code: 'TENANT_SCOPE_VIOLATION',
        },
        { status: 403 }
      );
    }

    const merged = applyLocalDynamicMenuOverride(restaurantId, itemId, parsed.value);
    return NextResponse.json(
      {
        mode: 'local',
        item: {
          ...existingItem,
          ...merged,
        },
      },
      { status: 200 }
    );
  }

  // Live Cloud Mode: require authenticated Supabase JWT scoped to restaurant owner or super_admin
  const authHeader =
    req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  const accessToken = match?.[1]?.trim() || '';
  if (!accessToken) {
    return NextResponse.json(
      {
        error: 'Authentication required. Please sign in as the restaurant owner.',
        code: 'UNAUTHORIZED',
      },
      { status: 401 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData?.user?.id) {
    return NextResponse.json(
      { error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const { data: staffRows, error: staffError } = await supabase
    .from('restaurant_staff')
    .select('id, role, restaurant_id')
    .eq('user_id', userData.user.id);

  if (staffError || !staffRows || staffRows.length === 0) {
    return NextResponse.json(
      {
        error: 'Owner or Super Admin access is required to edit dynamic menu settings.',
        code: 'FORBIDDEN',
      },
      { status: 403 }
    );
  }

  const authorized = staffRows.some(
    (row) =>
      row.role === 'super_admin' ||
      (row.role === 'owner' && row.restaurant_id === restaurantId)
  );
  if (!authorized) {
    return NextResponse.json(
      {
        error: 'You do not have permission to modify menu items for this restaurant.',
        code: 'FORBIDDEN',
      },
      { status: 403 }
    );
  }

  const { data: existingRow, error: fetchError } = await supabase
    .from('menu_items')
    .select('id, restaurant_id')
    .eq('id', itemId)
    .maybeSingle();

  if (fetchError || !existingRow) {
    return NextResponse.json(
      { error: 'Menu item not found.', code: 'MENU_ITEM_NOT_FOUND' },
      { status: 404 }
    );
  }

  if (existingRow.restaurant_id !== restaurantId) {
    return NextResponse.json(
      {
        error: 'Cross-tenant menu modification is forbidden.',
        code: 'TENANT_SCOPE_VIOLATION',
      },
      { status: 403 }
    );
  }

  const updatePayload = mapMenuItemPatchToRow(parsed.value);
  const { data: updatedRow, error: updateError } = await supabase
    .from('menu_items')
    .update(updatePayload)
    .eq('id', itemId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updateError || !updatedRow) {
    return NextResponse.json(
      {
        error: updateError?.message || 'Unable to update menu item.',
        code: 'UPDATE_FAILED',
      },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      mode: 'supabase',
      item: mapMenuItemFromRow(updatedRow as MenuItemRow),
    },
    { status: 200 }
  );
}
