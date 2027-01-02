import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  updateLocalLoyaltySettings,
  validateLoyaltySettingsPatch,
} from '@/src/lib/loyaltyWallet';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import { mapRestaurantPatchToRow } from '@/src/lib/supabaseMappers';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawRestaurantId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  // Strictly enforce loyalty_wallet + parent crm_customer_db FIRST
  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'loyalty_wallet');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'settings:edit', {
    resource: 'loyalty:settings',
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

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const parsed = validateLoyaltySettingsPatch(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: parsed.code },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const updated = updateLocalLoyaltySettings(restaurantId, parsed.patch);
    return NextResponse.json(
      { mode: 'local', restaurantId, settings: updated },
      { status: 200 }
    );
  }

  // Cloud Mode: authenticate staff matching restaurantId (or super_admin) via Bearer token
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json(
      { error: 'Authentication required to update loyalty settings.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return NextResponse.json(
      { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const { data: staffRows, error: staffErr } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);

  if (staffErr || !staffRows) {
    return NextResponse.json(
      { error: 'Could not verify staff permissions.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const isAuthorized = staffRows.some(
    (s) =>
      s.role === 'super_admin' ||
      s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return NextResponse.json(
      {
        error: 'You do not have permission to edit loyalty settings for this restaurant.',
        code: 'FORBIDDEN',
      },
      { status: 403 }
    );
  }

  const patchRow = mapRestaurantPatchToRow(parsed.patch);
  const { error: updateErr } = await supabase
    .from('restaurants')
    .update(patchRow)
    .eq('id', restaurantId);

  if (updateErr) {
    return NextResponse.json(
      { error: updateErr.message, code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', restaurantId, settings: parsed.patch },
    { status: 200 }
  );
}
