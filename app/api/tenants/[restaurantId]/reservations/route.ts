import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  checkReservationRateLimit,
  createLocalReservation,
  findNonOverlappingTables,
  generateBookingCode,
  generateRawLookupToken,
  getClientRateKey,
  getLocalReservationRestaurant,
  getReservationSettings,
  hashLookupToken,
  RESERVATIONS_FLAG_KEY,
  sanitizeReservationForClient,
  validateReservationInput,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantFromRow,
  mapRestaurantTableFromRow,
  mapTableReservationFromRow,
  mapTableReservationToInsertRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type TableReservationRow,
} from '@/src/lib/supabaseMappers';
import type { TableReservation } from '@/src/types';

export const dynamic = 'force-dynamic';

function getPublicCloudClient() {
  const cfg = readServerSupabaseConfig();
  if (!cfg) return null;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return createClient(cfg.url, serviceRoleKey || cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(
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
    getClientRateKey(req, 'res_create', restaurantId),
    10,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many booking attempts. Please wait a minute and try again.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const cfg = readServerSupabaseConfig();
  if (!cfg) {
    const rest = getLocalReservationRestaurant(restaurantId);
    if (!rest) {
      return NextResponse.json({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, { status: 404 });
    }
    const settings = getReservationSettings(rest);
    if (!settings.reservationsEnabled) {
      return NextResponse.json(
        { error: 'Online table reservations are currently paused by this restaurant.', code: 'RESERVATIONS_PAUSED' },
        { status: 403 }
      );
    }
    const validated = validateReservationInput(body, settings, { isStaff: false });
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
    }
    const created = createLocalReservation({
      restaurantId,
      input: validated.value,
      settings,
      isStaff: false,
    });
    if (!created.ok) {
      return NextResponse.json({ error: created.error, code: created.code }, { status: created.status });
    }
    return NextResponse.json(
      {
        mode: 'local',
        reservation: created.publicReservation,
        lookupToken: created.lookupToken,
      },
      { status: 201 }
    );
  }

  const supabase = getPublicCloudClient()!;
  const [restRes, tablesRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
  ]);
  if (restRes.error || !restRes.data) {
    return NextResponse.json({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, { status: 404 });
  }
  const settings = getReservationSettings(mapRestaurantFromRow(restRes.data as RestaurantRow));
  if (!settings.reservationsEnabled) {
    return NextResponse.json(
      { error: 'Online table reservations are currently paused by this restaurant.', code: 'RESERVATIONS_PAUSED' },
      { status: 403 }
    );
  }

  const validated = validateReservationInput(body, settings, { isStaff: false });
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
  }

  const bookedRes = await supabase
    .from('table_reservations')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .eq('reservation_date', validated.value.reservationDate)
    .in('status', ['pending', 'confirmed', 'seated']);

  if (tablesRes.error || bookedRes.error) {
    return NextResponse.json({ error: 'Could not verify table availability.', code: 'DB_ERROR' }, { status: 500 });
  }

  const tables = ((tablesRes.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
  const existing = ((bookedRes.data ?? []) as TableReservationRow[]).map(mapTableReservationFromRow);
  const openTables = findNonOverlappingTables({
    tables,
    existingReservations: existing,
    dateIso: validated.value.reservationDate,
    slotTime: validated.value.slotTime,
    durationMinutes: validated.value.durationMinutes,
    partySize: validated.value.partySize,
    seatingPreference: validated.value.seatingPreference,
    openTime: settings.reservationOpenTime,
  });

  const assigned = openTables[0];
  if (!assigned) {
    return NextResponse.json(
      {
        error: 'No tables are available for that party size and time slot. Please try another slot.',
        code: 'TABLE_TIME_CONFLICT',
      },
      { status: 409 }
    );
  }

  const rawToken = generateRawLookupToken();
  const now = new Date().toISOString();
  const newRes: TableReservation = {
    id: `res_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    tableId: assigned.id,
    bookingCode: generateBookingCode(),
    customerName: validated.value.customerName,
    customerPhone: validated.value.customerPhone,
    partySize: validated.value.partySize,
    reservationDate: validated.value.reservationDate,
    slotTime: validated.value.slotTime,
    durationMinutes: validated.value.durationMinutes,
    seatingPreference: validated.value.seatingPreference,
    occasion: validated.value.occasion,
    specialRequest: validated.value.specialRequest,
    status: settings.reservationAutoConfirm ? 'confirmed' : 'pending',
    source: 'online',
    lookupTokenHash: hashLookupToken(rawToken),
    assignedBy: 'Auto-Assign',
    seatedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const { data: inserted, error: insertErr } = await supabase
    .from('table_reservations')
    .insert(mapTableReservationToInsertRow(newRes))
    .select('*')
    .single();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: insertErr?.message || 'Could not save reservation.', code: 'INSERT_FAILED' },
      { status: 500 }
    );
  }

  const mapped = mapTableReservationFromRow(inserted as TableReservationRow);
  return NextResponse.json(
    {
      mode: 'supabase',
      reservation: sanitizeReservationForClient(mapped, new Map(tables.map((t) => [t.id, t]))),
      lookupToken: rawToken,
    },
    { status: 201 }
  );
}
