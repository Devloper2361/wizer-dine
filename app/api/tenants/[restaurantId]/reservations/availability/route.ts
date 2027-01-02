import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  addDaysToDateIso,
  buildAvailabilityGrid,
  checkReservationRateLimit,
  diffDaysDateIso,
  getClientRateKey,
  getIstTodayIso,
  getLocalFloorTables,
  getLocalReservationRestaurant,
  getLocalReservations,
  getReservationSettings,
  getTableSections,
  isValidDateIso,
  RESERVATIONS_FLAG_KEY,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantFromRow,
  mapRestaurantTableFromRow,
  mapTableReservationFromRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type TableReservationRow,
} from '@/src/lib/supabaseMappers';
import type { RestaurantTable, TableReservation } from '@/src/types';

export const dynamic = 'force-dynamic';

function getPublicCloudClient() {
  const cfg = readServerSupabaseConfig();
  if (!cfg) return null;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return createClient(cfg.url, serviceRoleKey || cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  if (!isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurant ID.', code: 'INVALID_TENANT_ID' },
      { status: 400 }
    );
  }

  // Enforce table_reservations (+ dependency channel_qr_dinein) FIRST
  const flagGate = await assertTenantFeatureEnabled(restaurantId, RESERVATIONS_FLAG_KEY);
  if (!flagGate.allowed) return flagGate.response;

  const rate = checkReservationRateLimit(
    getClientRateKey(req, 'res_avail', restaurantId),
    60,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many availability requests. Please slow down.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const todayIso = getIstTodayIso();
  const rawDate = (req.nextUrl.searchParams.get('date') || todayIso).trim();
  if (!isValidDateIso(rawDate)) {
    return NextResponse.json(
      { error: 'Invalid date format. Use YYYY-MM-DD.', code: 'INVALID_DATE' },
      { status: 400 }
    );
  }

  const rawParty = Number(req.nextUrl.searchParams.get('partySize') ?? 2);
  const partySize = Number.isFinite(rawParty) ? Math.max(1, Math.round(rawParty)) : 2;
  const seatingPreference = (req.nextUrl.searchParams.get('section') || '').trim().slice(0, 40);

  const cfg = readServerSupabaseConfig();
  let tables: RestaurantTable[] = [];
  let reservations: TableReservation[] = [];
  let restaurantSettings = getReservationSettings(null);
  let mode: 'local' | 'supabase' = 'local';

  if (!cfg) {
    const rest = getLocalReservationRestaurant(restaurantId);
    if (!rest) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    restaurantSettings = getReservationSettings(rest);
    tables = getLocalFloorTables(restaurantId);
    reservations = getLocalReservations(restaurantId, { date: rawDate });
  } else {
    mode = 'supabase';
    const supabase = getPublicCloudClient()!;
    const [restRes, tablesRes, bookedRes] = await Promise.all([
      supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
      supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
      supabase
        .from('table_reservations')
        .select('id,restaurant_id,table_id,reservation_date,slot_time,duration_minutes,status')
        .eq('restaurant_id', restaurantId)
        .eq('reservation_date', rawDate)
        .in('status', ['pending', 'confirmed', 'seated']),
    ]);

    if (restRes.error || !restRes.data) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    restaurantSettings = getReservationSettings(mapRestaurantFromRow(restRes.data as RestaurantRow));
    if (tablesRes.error || bookedRes.error) {
      return NextResponse.json(
        { error: 'Unable to check table availability right now.', code: 'AVAILABILITY_ERROR' },
        { status: 500 }
      );
    }
    tables = ((tablesRes.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
    reservations = ((bookedRes.data ?? []) as TableReservationRow[]).map(mapTableReservationFromRow);
  }

  if (!restaurantSettings.reservationsEnabled) {
    return NextResponse.json(
      {
        error: 'Online table reservations are currently paused by this restaurant.',
        code: 'RESERVATIONS_PAUSED',
      },
      { status: 403 }
    );
  }

  const deltaDays = diffDaysDateIso(todayIso, rawDate);
  if (deltaDays < 0 || deltaDays > restaurantSettings.reservationAdvanceDays) {
    return NextResponse.json(
      {
        error: `Please select a date between ${todayIso} and ${addDaysToDateIso(todayIso, restaurantSettings.reservationAdvanceDays)}.`,
        code: 'DATE_OUT_OF_RANGE',
      },
      { status: 400 }
    );
  }

  if (partySize > restaurantSettings.reservationMaxPartySize) {
    return NextResponse.json(
      {
        error: `Online bookings support up to ${restaurantSettings.reservationMaxPartySize} guests. Please call the outlet for larger groups.`,
        code: 'INVALID_PARTY_SIZE',
      },
      { status: 400 }
    );
  }

  // Zero PII returned: only time, available boolean, count, sections, and public settings.
  const slots = buildAvailabilityGrid({
    tables,
    existingReservations: reservations,
    settings: restaurantSettings,
    dateIso: rawDate,
    partySize,
    seatingPreference: seatingPreference || undefined,
  });

  return NextResponse.json(
    {
      mode,
      date: rawDate,
      partySize,
      section: seatingPreference,
      sections: getTableSections(tables.filter((t) => t.isActive !== false)),
      settings: restaurantSettings,
      slots,
    },
    { status: 200 }
  );
}
