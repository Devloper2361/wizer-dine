import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  createReservationsAuthedSupabase,
  getLocalWaitlist,
  updateLocalWaitlistEntry,
  validateWaitlistStatusTransition,
  WAITLIST_STATUSES,
} from '@/src/lib/reservationsEngine';
import { mapWalkinWaitlistFromRow, type WalkinWaitlistRow } from '@/src/lib/supabaseMappers';
import type { WaitlistStatus } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; waitlistId: string }> }
) {
  const { restaurantId, waitlistId } = await context.params;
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
    status?: WaitlistStatus;
    assignedTableId?: string | null;
    note?: string;
    quotedWaitMinutes?: number;
  } = {};

  if (body.status !== undefined) {
    if (!WAITLIST_STATUSES.includes(body.status as WaitlistStatus)) {
      return NextResponse.json({ error: 'Invalid waitlist status.', code: 'INVALID_STATUS' }, { status: 400 });
    }
    patch.status = body.status as WaitlistStatus;
  }
  if (body.assignedTableId !== undefined) {
    patch.assignedTableId =
      body.assignedTableId === null || body.assignedTableId === ''
        ? null
        : String(body.assignedTableId).trim().slice(0, 64);
  }
  if (typeof body.note === 'string') {
    patch.note = body.note.replace(/[<>]/g, '').trim().slice(0, 200);
  }
  if (body.quotedWaitMinutes !== undefined) {
    const q = Math.round(Number(body.quotedWaitMinutes));
    if (Number.isFinite(q) && q >= 0 && q <= 240) patch.quotedWaitMinutes = q;
  }

  if (auth.mode === 'local') {
    const existing = getLocalWaitlist(restaurantId, true).find((w) => w.id === waitlistId);
    if (!existing) {
      return NextResponse.json({ error: 'Waitlist entry not found.', code: 'WAITLIST_NOT_FOUND' }, { status: 404 });
    }
    if (patch.status && !validateWaitlistStatusTransition(existing.status, patch.status)) {
      return NextResponse.json(
        { error: `Cannot change waitlist entry from ${existing.status} to ${patch.status}.`, code: 'INVALID_TRANSITION' },
        { status: 409 }
      );
    }
    const updated = updateLocalWaitlistEntry(restaurantId, waitlistId, patch);
    if (!updated.ok) {
      return NextResponse.json({ error: updated.error, code: updated.code }, { status: updated.status });
    }
    return NextResponse.json({ mode: 'local', entry: updated.entry }, { status: 200 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  const { data: existingRow, error: fetchErr } = await supabase
    .from('walkin_waitlist')
    .select('*')
    .eq('id', waitlistId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();
  if (fetchErr || !existingRow) {
    return NextResponse.json({ error: 'Waitlist entry not found.', code: 'WAITLIST_NOT_FOUND' }, { status: 404 });
  }
  const existing = mapWalkinWaitlistFromRow(existingRow as WalkinWaitlistRow);
  const nextStatus = patch.status ?? existing.status;
  if (patch.status && !validateWaitlistStatusTransition(existing.status, patch.status)) {
    return NextResponse.json(
      { error: `Cannot change waitlist entry from ${existing.status} to ${patch.status}.`, code: 'INVALID_TRANSITION' },
      { status: 409 }
    );
  }
  const nextTableId = patch.assignedTableId !== undefined ? patch.assignedTableId : existing.assignedTableId;
  const now = new Date().toISOString();

  if (nextStatus === 'seated' && nextTableId) {
    const { data: tbl } = await supabase
      .from('restaurant_tables')
      .select('id')
      .eq('id', nextTableId)
      .eq('restaurant_id', restaurantId)
      .maybeSingle();
    if (!tbl) {
      return NextResponse.json({ error: 'Assigned table not found.', code: 'TABLE_NOT_FOUND' }, { status: 404 });
    }
    await supabase
      .from('restaurant_tables')
      .update({ floor_status: 'occupied', current_party_name: existing.customerName, seated_at: now })
      .eq('id', nextTableId)
      .eq('restaurant_id', restaurantId);
  }

  const dbPatch: Record<string, unknown> = {
    status: nextStatus,
    assigned_table_id: nextTableId,
    updated_at: now,
  };
  if (patch.note !== undefined) dbPatch.note = patch.note;
  if (patch.quotedWaitMinutes !== undefined) dbPatch.quoted_wait_minutes = patch.quotedWaitMinutes;
  if (nextStatus === 'notified' && !existing.notifiedAt) dbPatch.notified_at = now;
  if (nextStatus === 'seated') dbPatch.seated_at = now;

  const { data: updatedRow, error: updateErr } = await supabase
    .from('walkin_waitlist')
    .update(dbPatch)
    .eq('id', waitlistId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();
  if (updateErr || !updatedRow) {
    return NextResponse.json({ error: 'Could not update waitlist entry.', code: 'UPDATE_FAILED' }, { status: 500 });
  }
  return NextResponse.json(
    { mode: 'supabase', entry: mapWalkinWaitlistFromRow(updatedRow as WalkinWaitlistRow) },
    { status: 200 }
  );
}
