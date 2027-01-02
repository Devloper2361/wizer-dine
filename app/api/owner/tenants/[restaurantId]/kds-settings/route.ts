import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  getLocalKdsSettingsOverride,
  getRestaurantKdsStations,
  getRestaurantKdsThresholds,
  KDS_FLAG_KEY,
  sanitizeKdsStations,
  setLocalKdsSettingsOverride,
  validateKdsThresholds,
} from '@/src/lib/kdsEngine';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import { mapRestaurantFromRow, type RestaurantRow } from '@/src/lib/supabaseMappers';

export async function PATCH(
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

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'settings:edit', {
    resource: 'kds:settings',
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
  const hasStations = body.stations !== undefined || body.kdsStations !== undefined;
  const hasWarn = body.warnMinutes !== undefined || body.kdsWarnMinutes !== undefined;
  const hasOverdue = body.overdueMinutes !== undefined || body.kdsOverdueMinutes !== undefined;

  if (!hasStations && !hasWarn && !hasOverdue) {
    return NextResponse.json(
      { error: 'Provide stations and/or SLA thresholds to update.', code: 'EMPTY_PATCH' },
      { status: 400 }
    );
  }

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

    const existingOverride = getLocalKdsSettingsOverride(restaurantId);
    const currentStations = existingOverride?.kdsStations ?? getRestaurantKdsStations(baseRestaurant);
    const currentThresholds = existingOverride
      ? {
          warnMinutes: existingOverride.kdsWarnMinutes,
          overdueMinutes: existingOverride.kdsOverdueMinutes,
        }
      : getRestaurantKdsThresholds(baseRestaurant);

    let nextStations = currentStations;
    if (hasStations) {
      const check = sanitizeKdsStations(body.stations ?? body.kdsStations);
      if (!check.ok) {
        return NextResponse.json({ error: check.error, code: check.code }, { status: 400 });
      }
      nextStations = check.stations;
    }

    let nextWarn = currentThresholds.warnMinutes;
    let nextOverdue = currentThresholds.overdueMinutes;
    if (hasWarn || hasOverdue) {
      const check = validateKdsThresholds(
        body.warnMinutes ?? body.kdsWarnMinutes ?? currentThresholds.warnMinutes,
        body.overdueMinutes ?? body.kdsOverdueMinutes ?? currentThresholds.overdueMinutes
      );
      if (!check.ok) {
        return NextResponse.json({ error: check.error, code: check.code }, { status: 400 });
      }
      nextWarn = check.warnMinutes;
      nextOverdue = check.overdueMinutes;
    }

    const saved = {
      kdsStations: nextStations,
      kdsWarnMinutes: nextWarn,
      kdsOverdueMinutes: nextOverdue,
    };
    setLocalKdsSettingsOverride(restaurantId, saved);

    return NextResponse.json(
      {
        mode: 'local',
        restaurantId,
        stations: saved.kdsStations,
        warnMinutes: saved.kdsWarnMinutes,
        overdueMinutes: saved.kdsOverdueMinutes,
      },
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

  const { data: existingRow, error: fetchErr } = await supabase
    .from('restaurants')
    .select('*')
    .eq('id', restaurantId)
    .maybeSingle();

  if (fetchErr || !existingRow) {
    return NextResponse.json(
      { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const currentRest = mapRestaurantFromRow(existingRow as RestaurantRow);
  const currentStations = getRestaurantKdsStations(currentRest);
  const currentThresholds = getRestaurantKdsThresholds(currentRest);

  const updateRow: Record<string, unknown> = {};
  if (hasStations) {
    const check = sanitizeKdsStations(body.stations ?? body.kdsStations);
    if (!check.ok) {
      return NextResponse.json({ error: check.error, code: check.code }, { status: 400 });
    }
    updateRow.kds_stations = check.stations;
  }

  if (hasWarn || hasOverdue) {
    const check = validateKdsThresholds(
      body.warnMinutes ?? body.kdsWarnMinutes ?? currentThresholds.warnMinutes,
      body.overdueMinutes ?? body.kdsOverdueMinutes ?? currentThresholds.overdueMinutes
    );
    if (!check.ok) {
      return NextResponse.json({ error: check.error, code: check.code }, { status: 400 });
    }
    updateRow.kds_warn_minutes = check.warnMinutes;
    updateRow.kds_overdue_minutes = check.overdueMinutes;
  }

  const { data: updatedRow, error: updateErr } = await supabase
    .from('restaurants')
    .update(updateRow)
    .eq('id', restaurantId)
    .select('*')
    .single();

  if (updateErr || !updatedRow) {
    return NextResponse.json(
      { error: updateErr?.message || 'Unable to update KDS settings.', code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  const mapped = mapRestaurantFromRow(updatedRow as RestaurantRow);
  return NextResponse.json(
    {
      mode: 'supabase',
      restaurantId,
      stations: mapped.kdsStations ?? currentStations,
      warnMinutes: mapped.kdsWarnMinutes ?? currentThresholds.warnMinutes,
      overdueMinutes: mapped.kdsOverdueMinutes ?? currentThresholds.overdueMinutes,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
