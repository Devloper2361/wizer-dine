import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  createLocalReservation,
  createReservationsAuthedSupabase,
  findNonOverlappingTables,
  generateBookingCode,
  generateRawLookupToken,
  getLocalFloorTables,
  getLocalReservationRestaurant,
  getLocalReservations,
  getReservationSettings,
  hashLookupToken,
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

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeReservationsRequest(req, restaurantId, 'reservations:view');
  if (!auth.ok) return auth.response;

  const date = (req.nextUrl.searchParams.get('date') || '').trim();
  const status = (req.nextUrl.searchParams.get('status') || '').trim();
  const search = (req.nextUrl.searchParams.get('search') || '').trim();

  if (auth.mode === 'local') {
    const tables = getLocalFloorTables(restaurantId);
    const tableById = new Map(tables.map((t) => [t.id, t]));
    const reservations = getLocalReservations(restaurantId, {
      date: date || undefined,
      status: status || undefined,
      search: search || undefined,
    }).map((r) => sanitizeReservationForClient(r, tableById));
    return NextResponse.json({ mode: 'local', reservations }, { status: 200 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  let query = supabase
    .from('table_reservations')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('reservation_date', { ascending: true })
    .order('slot_time', { ascending: true });
  if (date && date !== 'all') query = query.eq('reservation_date', date);
  if (status && status !== 'all') query = query.eq('status', status);

  const [resQuery, tablesQuery] = await Promise.all([
    query,
    supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
  ]);
  if (resQuery.error) {
    return NextResponse.json({ error: 'Could not load reservations.', code: 'DB_ERROR' }, { status: 500 });
  }
  const tables = ((tablesQuery.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const q = search.toLowerCase();
  const reservations = ((resQuery.data ?? []) as TableReservationRow[])
    .map(mapTableReservationFromRow)
    .filter((r) =>
      !q
        ? true
        : `${r.bookingCode} ${r.customerName} ${r.customerPhone} ${r.seatingPreference}`
            .toLowerCase()
            .includes(q)
    )
    .map((r) => sanitizeReservationForClient(r, tableById));

  return NextResponse.json({ mode: 'supabase', reservations }, { status: 200 });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeReservationsRequest(req, restaurantId, 'reservations:manage');
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  if (auth.mode === 'local') {
    const rest = getLocalReservationRestaurant(restaurantId);
    if (!rest) {
      return NextResponse.json({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, { status: 404 });
    }
    const settings = getReservationSettings(rest);
    const validated = validateReservationInput(body, settings, { isStaff: true });
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
    }
    const created = createLocalReservation({
      restaurantId,
      input: validated.value,
      settings,
      actorName: auth.actorName,
      isStaff: true,
    });
    if (!created.ok) {
      return NextResponse.json({ error: created.error, code: created.code }, { status: created.status });
    }
    return NextResponse.json(
      { mode: 'local', reservation: created.publicReservation },
      { status: 201 }
    );
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  const [restRes, tablesRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
  ]);
  if (restRes.error || !restRes.data) {
    return NextResponse.json({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, { status: 404 });
  }
  const settings = getReservationSettings(mapRestaurantFromRow(restRes.data as RestaurantRow));
  const validated = validateReservationInput(body, settings, { isStaff: true });
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
  }

  const bookedRes = await supabase
    .from('table_reservations')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .eq('reservation_date', validated.value.reservationDate)
    .in('status', ['pending', 'confirmed', 'seated']);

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

  let assigned = openTables[0] ?? null;
  if (validated.value.preferredTableId) {
    const requested = tables.find((t) => t.id === validated.value.preferredTableId);
    if (!requested) {
      return NextResponse.json({ error: 'Table not found.', code: 'TABLE_NOT_FOUND' }, { status: 404 });
    }
    if (!openTables.some((t) => t.id === requested.id)) {
      return NextResponse.json(
        { error: 'Selected table conflicts with another booking or lacks capacity.', code: 'TABLE_TIME_CONFLICT' },
        { status: 409 }
      );
    }
    assigned = requested;
  }

  if (!assigned) {
    return NextResponse.json(
      { error: 'No tables available for that slot and party size.', code: 'TABLE_TIME_CONFLICT' },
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
    status: 'confirmed',
    source: validated.value.source,
    lookupTokenHash: hashLookupToken(rawToken),
    assignedBy: auth.actorName || 'Host',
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
    return NextResponse.json({ error: insertErr?.message || 'Could not create reservation.', code: 'INSERT_FAILED' }, { status: 500 });
  }
  const mapped = mapTableReservationFromRow(inserted as TableReservationRow);
  return NextResponse.json(
    {
      mode: 'supabase',
      reservation: sanitizeReservationForClient(mapped, new Map(tables.map((t) => [t.id, t]))),
    },
    { status: 201 }
  );
}
