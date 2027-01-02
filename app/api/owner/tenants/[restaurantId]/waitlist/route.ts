import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  computeEstimatedWaitMinutes,
  createLocalWaitlistEntry,
  createReservationsAuthedSupabase,
  getLocalReservationRestaurant,
  getLocalWaitlist,
  getReservationSettings,
  validateWaitlistInput,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantFromRow,
  mapRestaurantTableFromRow,
  mapWalkinWaitlistFromRow,
  mapWalkinWaitlistToInsertRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type WalkinWaitlistRow,
} from '@/src/lib/supabaseMappers';
import type { WalkinWaitlistEntry } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeReservationsRequest(req, restaurantId, 'reservations:view');
  if (!auth.ok) return auth.response;

  const includeClosed = req.nextUrl.searchParams.get('includeClosed') === 'true';

  if (auth.mode === 'local') {
    const waitlist = getLocalWaitlist(restaurantId, includeClosed);
    return NextResponse.json({ mode: 'local', waitlist }, { status: 200 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  let query = supabase
    .from('walkin_waitlist')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('position_number', { ascending: true });
  if (!includeClosed) {
    query = query.in('status', ['waiting', 'notified']);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: 'Could not load waitlist.', code: 'DB_ERROR' }, { status: 500 });
  }
  const waitlist = ((data ?? []) as WalkinWaitlistRow[])
    .map(mapWalkinWaitlistFromRow)
    .sort((a, b) => {
      if (a.status === 'notified' && b.status !== 'notified') return -1;
      if (b.status === 'notified' && a.status !== 'notified') return 1;
      return a.positionNumber - b.positionNumber;
    });

  return NextResponse.json({ mode: 'supabase', waitlist }, { status: 200 });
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
    const settings = getReservationSettings(getLocalReservationRestaurant(restaurantId));
    const validated = validateWaitlistInput(body, settings.reservationMaxPartySize);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
    }
    const entry = createLocalWaitlistEntry(restaurantId, validated.value, settings);
    return NextResponse.json({ mode: 'local', entry }, { status: 201 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  const [restRes, tablesRes, activeRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
    supabase
      .from('walkin_waitlist')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .in('status', ['waiting', 'notified']),
  ]);

  const settings = getReservationSettings(restRes.data ? mapRestaurantFromRow(restRes.data as RestaurantRow) : null);
  const validated = validateWaitlistInput(body, settings.reservationMaxPartySize);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
  }

  const tables = ((tablesRes.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
  const active = ((activeRes.data ?? []) as WalkinWaitlistRow[]).map(mapWalkinWaitlistFromRow);
  const nextPos = active.reduce((m, w) => Math.max(m, w.positionNumber), 0) + 1;
  const quotedWaitMinutes =
    validated.value.quotedWaitMinutes !== undefined
      ? validated.value.quotedWaitMinutes
      : computeEstimatedWaitMinutes({
          tables,
          waitlist: active,
          partySize: validated.value.partySize,
          avgTurnMinutes: settings.reservationAvgTurnMinutes,
          seatingPreference: validated.value.seatingPreference,
        });

  const now = new Date().toISOString();
  const entry: WalkinWaitlistEntry = {
    id: `wl_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    customerName: validated.value.customerName,
    customerPhone: validated.value.customerPhone,
    partySize: validated.value.partySize,
    seatingPreference: validated.value.seatingPreference,
    quotedWaitMinutes,
    positionNumber: nextPos,
    status: 'waiting',
    assignedTableId: null,
    note: validated.value.note,
    notifiedAt: null,
    seatedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const { data: inserted, error: insertErr } = await supabase
    .from('walkin_waitlist')
    .insert(mapWalkinWaitlistToInsertRow(entry))
    .select('*')
    .single();
  if (insertErr || !inserted) {
    return NextResponse.json({ error: insertErr?.message || 'Could not add walk-in.', code: 'INSERT_FAILED' }, { status: 500 });
  }
  return NextResponse.json(
    { mode: 'supabase', entry: mapWalkinWaitlistFromRow(inserted as WalkinWaitlistRow) },
    { status: 201 }
  );
}
