import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  applyTrackingPatchToOrder,
  getLocalOrderTrackingOverride,
  sanitizePublicTrackingPayload,
  setLocalOrderTrackingOverride,
  validateTrackingPatch,
} from '@/src/lib/orderTracking';
import { sanitizeOrderId } from '@/src/lib/security';
import {
  mapOrderFromRow,
  mapRestaurantFromRow,
  type OrderRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';
import {
  assertTenantScope,
  TenantScopeError,
} from '@/src/lib/tenantContext';

const MAX_PATCH_BYTES = 16 * 1024;

function extractBearerToken(headers: Headers): string | null {
  const authHeader = headers.get('authorization') || headers.get('Authorization');
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  const token = parts[1].trim();
  return token.length >= 20 ? token : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; orderId: string }> }
) {
  const { restaurantId: rawRestaurantId, orderId: rawOrderId } = await context.params;
  const restaurantId = (rawRestaurantId || '').trim();
  const orderId = sanitizeOrderId(rawOrderId);

  if (!isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurant ID.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (!orderId) {
    return NextResponse.json(
      { error: 'Invalid order ID.', code: 'INVALID_ORDER_ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Strictly enforce order_live_tracking feature flag FIRST
  const featureGate = await assertTenantFeatureEnabled(
    restaurantId,
    'order_live_tracking'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  let rawBody: unknown;
  try {
    const text = await req.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_PATCH_BYTES) {
      return NextResponse.json(
        { error: 'Payload exceeds maximum allowed size.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsed = validateTrackingPatch(rawBody);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: parsed.code },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();

  // Local Prototype Mode
  if (!supabaseConfig) {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.id === restaurantId);
    const existingOrder =
      getLocalOrderTrackingOverride(orderId) ??
      seed.orders.find((o) => o.id === orderId);

    if (!existingOrder || !restaurant) {
      return NextResponse.json(
        { error: 'Order not found.', code: 'ORDER_NOT_FOUND' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    try {
      assertTenantScope(restaurantId, existingOrder.restaurantId);
    } catch (err) {
      if (err instanceof TenantScopeError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: err.status, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw err;
    }

    const updatedOrder = applyTrackingPatchToOrder(
      existingOrder,
      restaurant,
      parsed.value
    );
    setLocalOrderTrackingOverride(updatedOrder);

    return NextResponse.json(
      {
        order: updatedOrder,
        tracking: sanitizePublicTrackingPayload(updatedOrder, restaurant),
        mode: 'local',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Live Cloud Mode: strictly verify Bearer JWT + restaurant_staff authorization
  const accessToken = extractBearerToken(req.headers);
  if (!accessToken) {
    return NextResponse.json(
      { error: 'Authorization Bearer token is required.', code: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData?.user?.id) {
    return NextResponse.json(
      { error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { data: staffRows, error: staffError } = await supabase
    .from('restaurant_staff')
    .select('id, restaurant_id, role')
    .eq('user_id', userData.user.id);

  if (staffError || !staffRows || staffRows.length === 0) {
    return NextResponse.json(
      { error: 'Staff access is required to update rider tracking.', code: 'FORBIDDEN' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const isAuthorizedStaff = staffRows.some(
    (row) =>
      row.role === 'super_admin' ||
      (row.role === 'owner' && row.restaurant_id === restaurantId)
  );
  if (!isAuthorizedStaff) {
    return NextResponse.json(
      { error: 'Cross-tenant access denied.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [{ data: orderRow, error: orderErr }, { data: restRow, error: restErr }] =
      await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle(),
        supabase
          .from('restaurants')
          .select('*')
          .eq('id', restaurantId)
          .maybeSingle(),
      ]);

    if (orderErr || !orderRow || restErr || !restRow) {
      return NextResponse.json(
        { error: 'Order not found.', code: 'ORDER_NOT_FOUND' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const mappedOrder = mapOrderFromRow(orderRow as OrderRow);
    const mappedRestaurant = mapRestaurantFromRow(restRow as RestaurantRow);

    try {
      assertTenantScope(restaurantId, mappedOrder.restaurantId);
    } catch (err) {
      if (err instanceof TenantScopeError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: err.status, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw err;
    }

    const updatedOrder = applyTrackingPatchToOrder(
      mappedOrder,
      mappedRestaurant,
      parsed.value
    );

    const dbPatch: Record<string, unknown> = {
      status: updatedOrder.status,
      rider_name: updatedOrder.riderName ?? '',
      rider_phone: updatedOrder.riderPhone ?? '',
      rider_lat: updatedOrder.riderLat ?? null,
      rider_lng: updatedOrder.riderLng ?? null,
      rider_heading: updatedOrder.riderHeading ?? 0,
      rider_location_updated_at: updatedOrder.riderLocationUpdatedAt ?? null,
      delivery_lat: updatedOrder.deliveryLat ?? null,
      delivery_lng: updatedOrder.deliveryLng ?? null,
      eta_minutes: updatedOrder.etaMinutes ?? null,
      tracking_events: updatedOrder.trackingEvents ?? [],
    };

    const { data: savedRow, error: updateErr } = await supabase
      .from('orders')
      .update(dbPatch)
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId)
      .select('*')
      .single();

    if (updateErr || !savedRow) {
      return NextResponse.json(
        {
          error: updateErr?.message || 'Failed to update rider tracking.',
          code: 'UPDATE_TRACKING_FAILED',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const savedOrder = mapOrderFromRow(savedRow as OrderRow);
    return NextResponse.json(
      {
        order: savedOrder,
        tracking: sanitizePublicTrackingPayload(savedOrder, mappedRestaurant),
        mode: 'supabase',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unexpected error while updating tracking.', code: 'SERVER_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
