import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  createReservationsAuthedSupabase,
  getTableCapacity,
  normalizeTableFloorStatus,
  normalizeTableShape,
  TABLE_FLOOR_STATUSES,
  TABLE_SHAPES,
  updateLocalFloorTable,
} from '@/src/lib/reservationsEngine';
import { mapRestaurantTableFromRow, type RestaurantTableRow } from '@/src/lib/supabaseMappers';
import type { TableFloorStatus, TableShape } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; tableId: string }> }
) {
  const { restaurantId, tableId } = await context.params;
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
    floorStatus?: TableFloorStatus;
    currentPartyName?: string;
    section?: string;
    capacity?: number;
    shape?: TableShape;
    floorX?: number;
    floorY?: number;
    isActive?: boolean;
  } = {};

  if (body.floorStatus !== undefined) {
    if (!TABLE_FLOOR_STATUSES.includes(body.floorStatus as TableFloorStatus)) {
      return NextResponse.json({ error: 'Invalid floorStatus.', code: 'INVALID_STATUS' }, { status: 400 });
    }
    patch.floorStatus = normalizeTableFloorStatus(body.floorStatus);
  }
  if (typeof body.currentPartyName === 'string') {
    patch.currentPartyName = body.currentPartyName.replace(/[<>]/g, '').trim().slice(0, 80);
  }
  if (typeof body.section === 'string') {
    patch.section = body.section.replace(/[<>]/g, '').trim().slice(0, 40) || 'Main Hall';
  }
  if (body.capacity !== undefined) {
    const cap = Math.round(Number(body.capacity));
    if (!Number.isFinite(cap) || cap < 1 || cap > 24) {
      return NextResponse.json({ error: 'Capacity must be between 1 and 24.', code: 'INVALID_CAPACITY' }, { status: 400 });
    }
    patch.capacity = cap;
  }
  if (body.shape !== undefined) {
    if (!TABLE_SHAPES.includes(body.shape as TableShape)) {
      return NextResponse.json({ error: 'Invalid shape.', code: 'INVALID_SHAPE' }, { status: 400 });
    }
    patch.shape = normalizeTableShape(body.shape);
  }
  if (body.floorX !== undefined) {
    const fx = Math.round(Number(body.floorX));
    if (Number.isFinite(fx)) patch.floorX = Math.min(20, Math.max(0, fx));
  }
  if (body.floorY !== undefined) {
    const fy = Math.round(Number(body.floorY));
    if (Number.isFinite(fy)) patch.floorY = Math.min(20, Math.max(0, fy));
  }
  if (typeof body.isActive === 'boolean') {
    patch.isActive = body.isActive;
  }

  if (auth.mode === 'local') {
    const updated = updateLocalFloorTable(restaurantId, tableId, patch);
    if (!updated) {
      return NextResponse.json({ error: 'Table not found.', code: 'TABLE_NOT_FOUND' }, { status: 404 });
    }
    return NextResponse.json({ mode: 'local', table: updated }, { status: 200 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  const { data: existingRow, error: fetchErr } = await supabase
    .from('restaurant_tables')
    .select('*')
    .eq('id', tableId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (fetchErr || !existingRow) {
    return NextResponse.json({ error: 'Table not found.', code: 'TABLE_NOT_FOUND' }, { status: 404 });
  }
  const current = mapRestaurantTableFromRow(existingRow as RestaurantTableRow);
  const nextStatus = patch.floorStatus ?? normalizeTableFloorStatus(current.floorStatus);
  const shouldClear = nextStatus === 'available' || nextStatus === 'cleaning' || nextStatus === 'blocked';

  const dbPatch: Record<string, unknown> = {
    floor_status: nextStatus,
    current_party_name: shouldClear
      ? ''
      : patch.currentPartyName !== undefined
        ? patch.currentPartyName
        : (current.currentPartyName ?? ''),
  };
  if (shouldClear || nextStatus === 'reserved') dbPatch.seated_at = null;
  else if (nextStatus === 'occupied' && current.floorStatus !== 'occupied') dbPatch.seated_at = new Date().toISOString();

  if (patch.section !== undefined) dbPatch.section = patch.section;
  if (patch.capacity !== undefined) dbPatch.capacity = getTableCapacity({ ...current, capacity: patch.capacity });
  if (patch.shape !== undefined) dbPatch.shape = patch.shape;
  if (patch.floorX !== undefined) dbPatch.floor_x = patch.floorX;
  if (patch.floorY !== undefined) dbPatch.floor_y = patch.floorY;
  if (patch.isActive !== undefined) dbPatch.is_active = patch.isActive;

  const { data: updatedRow, error: updateErr } = await supabase
    .from('restaurant_tables')
    .update(dbPatch)
    .eq('id', tableId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updateErr || !updatedRow) {
    return NextResponse.json({ error: 'Could not update table.', code: 'UPDATE_FAILED' }, { status: 500 });
  }
  return NextResponse.json(
    { mode: 'supabase', table: mapRestaurantTableFromRow(updatedRow as RestaurantTableRow) },
    { status: 200 }
  );
}
