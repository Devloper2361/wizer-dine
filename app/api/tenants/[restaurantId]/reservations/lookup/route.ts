import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  checkReservationRateLimit,
  getClientRateKey,
  getLocalFloorTables,
  getLocalReservations,
  isValidIndianPhone,
  normalizeIndianPhone,
  RESERVATIONS_FLAG_KEY,
  sanitizeReservationForClient,
  verifyLookupToken,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantTableFromRow,
  mapTableReservationFromRow,
  type RestaurantTableRow,
  type TableReservationRow,
} from '@/src/lib/supabaseMappers';
import type { RestaurantTable, TableReservation } from '@/src/types';

export const dynamic = 'force-dynamic';

function notFoundResponse() {
  // Uniform response prevents enumeration of booking codes or guest phone numbers
  return NextResponse.json(
    { error: 'No matching reservation found. Please check your booking code and mobile number.', code: 'RESERVATION_NOT_FOUND' },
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
    getClientRateKey(req, 'res_lookup', restaurantId),
    15,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many lookup attempts. Please wait a minute.', code: 'RATE_LIMITED' },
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

  const bookingCode = typeof body.bookingCode === 'string' ? body.bookingCode.trim().toUpperCase() : '';
  const customerPhone = normalizeIndianPhone(body.customerPhone);
  const lookupToken = typeof body.lookupToken === 'string' ? body.lookupToken.trim() : '';

  if (!bookingCode || (!lookupToken && !isValidIndianPhone(customerPhone))) {
    return notFoundResponse();
  }

  const cfg = readServerSupabaseConfig();
  let match: TableReservation | undefined;
  let tables: RestaurantTable[] = [];
  let mode: 'local' | 'supabase' = 'local';

  if (!cfg) {
    tables = getLocalFloorTables(restaurantId);
    match = getLocalReservations(restaurantId).find(
      (r) => r.bookingCode.toUpperCase() === bookingCode
    );
  } else {
    mode = 'supabase';
    const supabase = getPublicCloudClient()!;
    const [resQuery, tablesQuery] = await Promise.all([
      supabase
        .from('table_reservations')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('booking_code', bookingCode)
        .maybeSingle(),
      supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
    ]);
    if (resQuery.data) {
      match = mapTableReservationFromRow(resQuery.data as TableReservationRow);
    }
    tables = ((tablesQuery.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
  }

  if (!match) return notFoundResponse();

  const tokenOk = lookupToken && match.lookupTokenHash
    ? verifyLookupToken(lookupToken, match.lookupTokenHash)
    : false;
  const phoneOk =
    isValidIndianPhone(customerPhone) &&
    normalizeIndianPhone(match.customerPhone) === customerPhone;

  if (!tokenOk && !phoneOk) {
    return notFoundResponse();
  }

  return NextResponse.json(
    {
      mode,
      reservation: sanitizeReservationForClient(match, new Map(tables.map((t) => [t.id, t]))),
    },
    { status: 200 }
  );
}
