import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  createReservationsAuthedSupabase,
  findLocalReservationById,
  findNonOverlappingTables,
  getLocalReservationRestaurant,
  getReservationSettings,
  isValidDateIso,
  isValidTimeHHMM,
  RESERVATION_STATUSES,
  sanitizeReservationForClient,
  updateLocalReservation,
  validateReservationStatusTransition,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantFromRow,
  mapRestaurantTableFromRow,
  mapTableReservationFromRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type TableReservationRow,
} from '@/src/lib/supabaseMappers';
import type { ReservationStatus } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; reservationId: string }> }
) {
  const { restaurantId, reservationId } = await context.params;
  const auth = await authorizeReservationsRequest(req, restaurantId, 'reservations:manage');
  if (!auth.ok) return auth.response;

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const patch: {
    status?: ReservationStatus;
    tableId?: string | null;
    slotTime?: string;
    reservationDate?: string;
    specialRequest?: string;
  } = {};

  if (body.status !== undefined) {
    if (!RESERVATION_STATUSES.includes(body.status as ReservationStatus)) {
      return NextResponse.json({ error: 'Invalid reservation status.', code: 'INVALID_STATUS' }, { status: 400 });
    }
    patch.status = body.status as ReservationStatus;
  }
  if (body.tableId !== undefined) {
    patch.tableId = body.tableId === null || body.tableId === '' ? null : String(body.tableId).trim().slice(0, 64);
  }
  if (body.slotTime !== undefined) {
    if (!isValidTimeHHMM(body.slotTime)) {
      return NextResponse.json({ error: 'Invalid slotTime.', code: 'INVALID_SLOT' }, { status: 400 });
    }
    patch.slotTime = body.slotTime.trim();
  }
  if (body.reservationDate !== undefined) {
    if (!isValidDateIso(body.reservationDate)) {
      return NextResponse.json({ error: 'Invalid reservationDate.', code: 'INVALID_DATE' }, { status: 400 });
    }
    patch.reservationDate = body.reservationDate.trim();
  }
  if (typeof body.specialRequest === 'string') {
    patch.specialRequest = body.specialRequest.replace(/[<>]/g, '').trim().slice(0, 240);
  }

  if (auth.mode === 'local') {
    const current = findLocalReservationById(restaurantId, reservationId);
    if (!current) {
      return NextResponse.json({ error: 'Reservation not found.', code: 'RESERVATION_NOT_FOUND' }, { status: 404 });
    }
    if (patch.status && !validateReservationStatusTransition(current.status, patch.status)) {
      return NextResponse.json(
        { error: `Cannot change reservation from ${current.status} to ${patch.status}.`, code: 'INVALID_TRANSITION' },
        { status: 409 }
      );
    }
    const settings = getReservationSettings(getLocalReservationRestaurant(restaurantId));
    const updated = updateLocalReservation({
      restaurantId,
      reservationId,
      patch,
      settings,
      actorName: auth.actorName,
    });
    if (!updated.ok) {
      return NextResponse.json({ error: updated.error, code: updated.code }, { status: updated.status });
    }
    return NextResponse.json({ mode: 'local', reservation: updated.publicReservation }, { status: 200 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  const [restRes, currentRes, tablesRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase
      .from('table_reservations')
      .select('*')
      .eq('id', reservationId)
      .eq('restaurant_id', restaurantId)
      .maybeSingle(),
    supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
  ]);

  if (currentRes.error || !currentRes.data) {
    return NextResponse.json({ error: 'Reservation not found.', code: 'RESERVATION_NOT_FOUND' }, { status: 404 });
  }
  const settings = getReservationSettings(restRes.data ? mapRestaurantFromRow(restRes.data as RestaurantRow) : null);
  const current = mapTableReservationFromRow(currentRes.data as TableReservationRow);
  const tables = ((tablesRes.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);

  const nextStatus = patch.status ?? current.status;
  if (patch.status && !validateReservationStatusTransition(current.status, patch.status)) {
    return NextResponse.json(
      { error: `Cannot change reservation from ${current.status} to ${patch.status}.`, code: 'INVALID_TRANSITION' },
      { status: 409 }
    );
  }

  const nextDate = patch.reservationDate ?? current.reservationDate;
  const nextSlot = patch.slotTime ?? current.slotTime;
  const nextTableId = patch.tableId !== undefined ? patch.tableId : current.tableId;

  if (
    nextTableId &&
    (nextStatus === 'pending' || nextStatus === 'confirmed' || nextStatus === 'seated') &&
    (patch.tableId !== undefined || patch.slotTime !== undefined || patch.reservationDate !== undefined)
  ) {
    const targetTable = tables.find((t) => t.id === nextTableId);
    if (!targetTable) {
      return NextResponse.json({ error: 'Table not found.', code: 'TABLE_NOT_FOUND' }, { status: 404 });
    }
    const { data: dayRows } = await supabase
      .from('table_reservations')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .eq('reservation_date', nextDate)
      .in('status', ['pending', 'confirmed', 'seated']);
    const existing = ((dayRows ?? []) as TableReservationRow[]).map(mapTableReservationFromRow);
    const open = findNonOverlappingTables({
      tables: [targetTable],
      existingReservations: existing,
      dateIso: nextDate,
      slotTime: nextSlot,
      durationMinutes: current.durationMinutes,
      partySize: current.partySize,
      excludeReservationId: current.id,
      openTime: settings.reservationOpenTime,
    });
    if (open.length === 0) {
      return NextResponse.json(
        { error: 'Target table conflicts with another booking or lacks capacity.', code: 'TABLE_TIME_CONFLICT' },
        { status: 409 }
      );
    }
  }

  const now = new Date().toISOString();
  const dbPatch: Record<string, unknown> = {
    status: nextStatus,
    table_id: nextTableId,
    reservation_date: nextDate,
    slot_time: nextSlot,
    assigned_by: auth.actorName || current.assignedBy,
    updated_at: now,
  };
  if (patch.specialRequest !== undefined) dbPatch.special_request = patch.specialRequest;
  if (nextStatus === 'seated' && !current.seatedAt) dbPatch.seated_at = now;
  if (nextStatus === 'cancelled') dbPatch.cancelled_at = now;

  const { data: updatedRow, error: updateErr } = await supabase
    .from('table_reservations')
    .update(dbPatch)
    .eq('id', reservationId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();
  if (updateErr || !updatedRow) {
    return NextResponse.json({ error: 'Could not update reservation.', code: 'UPDATE_FAILED' }, { status: 500 });
  }

  const updated = mapTableReservationFromRow(updatedRow as TableReservationRow);
  if (updated.tableId) {
    if (nextStatus === 'seated') {
      await supabase
        .from('restaurant_tables')
        .update({ floor_status: 'occupied', current_party_name: updated.customerName, seated_at: now })
        .eq('id', updated.tableId)
        .eq('restaurant_id', restaurantId);
    } else if (nextStatus === 'completed' && current.status === 'seated') {
      await supabase
        .from('restaurant_tables')
        .update({ floor_status: 'cleaning', current_party_name: '', seated_at: null })
        .eq('id', updated.tableId)
        .eq('restaurant_id', restaurantId);
    } else if ((nextStatus === 'cancelled' || nextStatus === 'no_show') && current.status === 'seated') {
      await supabase
        .from('restaurant_tables')
        .update({ floor_status: 'available', current_party_name: '', seated_at: null })
        .eq('id', updated.tableId)
        .eq('restaurant_id', restaurantId);
    }
  }

  return NextResponse.json(
    {
      mode: 'supabase',
      reservation: sanitizeReservationForClient(updated, new Map(tables.map((t) => [t.id, t]))),
    },
    { status: 200 }
  );
}
