import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  checkReservationRateLimit,
  findLocalReservationById,
  getClientRateKey,
  getLocalReservationRestaurant,
  getReservationSettings,
  isValidIndianPhone,
  normalizeIndianPhone,
  RESERVATIONS_FLAG_KEY,
  sanitizeReservationForClient,
  updateLocalReservation,
  verifyLookupToken,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantTableFromRow,
  mapTableReservationFromRow,
  type RestaurantTableRow,
  type TableReservationRow,
} from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

function notFoundResponse() {
  return NextResponse.json(
    { error: 'No matching reservation found.', code: 'RESERVATION_NOT_FOUND' },
    { status: 404 }
  );
}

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
  context: { params: Promise<{ restaurantId: string; reservationId: string }> }
) {
  const { restaurantId, reservationId } = await context.params;
  if (!isValidTenantId(restaurantId) || !reservationId || reservationId.length > 80) {
    return NextResponse.json(
      { error: 'Invalid request parameters.', code: 'INVALID_PARAMS' },
      { status: 400 }
    );
  }

  // Enforce table_reservations (+ dependency channel_qr_dinein) FIRST
  const flagGate = await assertTenantFeatureEnabled(restaurantId, RESERVATIONS_FLAG_KEY);
  if (!flagGate.allowed) return flagGate.response;

  const rate = checkReservationRateLimit(
    getClientRateKey(req, 'res_cancel', restaurantId),
    10,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many cancellation attempts. Please wait a minute.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const lookupToken = typeof body.lookupToken === 'string' ? body.lookupToken.trim() : '';
  const bookingCode = typeof body.bookingCode === 'string' ? body.bookingCode.trim().toUpperCase() : '';
  const customerPhone = normalizeIndianPhone(body.customerPhone);

  const cfg = readServerSupabaseConfig();
  if (!cfg) {
    const existing = findLocalReservationById(restaurantId, reservationId);
    if (!existing) return notFoundResponse();

    const tokenOk = lookupToken && existing.lookupTokenHash
      ? verifyLookupToken(lookupToken, existing.lookupTokenHash)
      : false;
    const phoneCodeOk =
      bookingCode.length > 0 &&
      existing.bookingCode.toUpperCase() === bookingCode &&
      isValidIndianPhone(customerPhone) &&
      normalizeIndianPhone(existing.customerPhone) === customerPhone;

    if (!tokenOk && !phoneCodeOk) return notFoundResponse();

    if (existing.status === 'cancelled') {
      return NextResponse.json(
        { mode: 'local', reservation: sanitizeReservationForClient(existing) },
        { status: 200 }
      );
    }
    if (existing.status === 'completed' || existing.status === 'seated') {
      return NextResponse.json(
        { error: 'This reservation can no longer be cancelled online. Please contact the host desk.', code: 'CANNOT_CANCEL' },
        { status: 409 }
      );
    }

    const settings = getReservationSettings(getLocalReservationRestaurant(restaurantId));
    const updated = updateLocalReservation({
      restaurantId,
      reservationId,
      patch: { status: 'cancelled' },
      settings,
      actorName: 'Guest Self-Cancel',
    });
    if (!updated.ok) {
      return NextResponse.json({ error: updated.error, code: updated.code }, { status: updated.status });
    }
    return NextResponse.json(
      { mode: 'local', reservation: updated.publicReservation },
      { status: 200 }
    );
  }

  const supabase = getPublicCloudClient()!;
  const { data: existingRow, error: fetchErr } = await supabase
    .from('table_reservations')
    .select('*')
    .eq('id', reservationId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (fetchErr || !existingRow) return notFoundResponse();
  const existing = mapTableReservationFromRow(existingRow as TableReservationRow);

  const tokenOk = lookupToken && existing.lookupTokenHash
    ? verifyLookupToken(lookupToken, existing.lookupTokenHash)
    : false;
  const phoneCodeOk =
    bookingCode.length > 0 &&
    existing.bookingCode.toUpperCase() === bookingCode &&
    isValidIndianPhone(customerPhone) &&
    normalizeIndianPhone(existing.customerPhone) === customerPhone;

  if (!tokenOk && !phoneCodeOk) return notFoundResponse();

  if (existing.status === 'completed' || existing.status === 'seated') {
    return NextResponse.json(
      { error: 'This reservation can no longer be cancelled online. Please contact the host desk.', code: 'CANNOT_CANCEL' },
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const { data: updatedRow, error: updateErr } = await supabase
    .from('table_reservations')
    .update({ status: 'cancelled', cancelled_at: now, updated_at: now })
    .eq('id', reservationId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updateErr || !updatedRow) {
    return NextResponse.json({ error: 'Could not cancel reservation.', code: 'UPDATE_FAILED' }, { status: 500 });
  }

  const { data: tablesData } = await supabase
    .from('restaurant_tables')
    .select('*')
    .eq('restaurant_id', restaurantId);
  const tables = ((tablesData ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
  const mapped = mapTableReservationFromRow(updatedRow as TableReservationRow);
  return NextResponse.json(
    {
      mode: 'supabase',
      reservation: sanitizeReservationForClient(mapped, new Map(tables.map((t) => [t.id, t]))),
    },
    { status: 200 }
  );
}
