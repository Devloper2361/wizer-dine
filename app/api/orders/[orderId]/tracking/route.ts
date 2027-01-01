import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import { assertTenantFeatureEnabled, readServerSupabaseConfig } from '@/src/lib/featureGuard';
import {
  constantTimeTokenEqual,
  getLocalOrderTrackingOverride,
  sanitizePublicTrackingPayload,
  type PublicTrackingPayload,
} from '@/src/lib/orderTracking';
import { sanitizeOrderId } from '@/src/lib/security';

const MIN_TOKEN_LENGTH = 16;

function extractToken(req: NextRequest): string {
  const queryToken = req.nextUrl.searchParams.get('token');
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  const headerToken = req.headers.get('x-bill-token');
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return '';
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId: rawOrderId } = await context.params;
  const orderId = sanitizeOrderId(rawOrderId);
  if (!orderId) {
    return NextResponse.json(
      { error: 'Invalid order identifier.', code: 'INVALID_ORDER_ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const token = extractToken(req);
  if (!token || token.length < MIN_TOKEN_LENGTH) {
    return NextResponse.json(
      {
        error: 'A valid tracking token is required to view live order tracking.',
        code: 'MISSING_TRACKING_TOKEN',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();

  // Live Cloud Mode: strictly read through SECURITY DEFINER RPC get_public_order_tracking
  // so public.orders stays locked closed to anon.
  if (supabaseConfig) {
    try {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data, error } = await supabase.rpc('get_public_order_tracking', {
        p_order_id: orderId,
        p_token: token,
      });

      if (error || !data) {
        return NextResponse.json(
          { error: 'Tracking details not found.', code: 'TRACKING_NOT_FOUND' },
          { status: 404, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const raw = data as Record<string, unknown>;
      const restaurantId =
        typeof raw.restaurant_id === 'string'
          ? raw.restaurant_id
          : typeof raw.restaurantId === 'string'
            ? raw.restaurantId
            : '';

      if (restaurantId) {
        const featureGate = await assertTenantFeatureEnabled(
          restaurantId,
          'order_live_tracking'
        );
        if (!featureGate.allowed) {
          return featureGate.response;
        }
      }

      // RPC already sanitizes PII and redacts customer phone/address.
      const payload: PublicTrackingPayload = {
        orderId: String(raw.orderId ?? orderId),
        orderNumber: String(raw.orderNumber ?? orderId),
        orderType: (raw.orderType as PublicTrackingPayload['orderType']) || 'delivery',
        status: (raw.status as PublicTrackingPayload['status']) || 'pending',
        etaMinutes:
          typeof raw.etaMinutes === 'number' && Number.isFinite(raw.etaMinutes)
            ? Math.max(0, Math.round(raw.etaMinutes))
            : null,
        distanceKm:
          typeof raw.distanceKm === 'number' && Number.isFinite(raw.distanceKm)
            ? Math.max(0, Math.round(raw.distanceKm * 100) / 100)
            : null,
        trackingEvents: Array.isArray(raw.trackingEvents)
          ? (raw.trackingEvents as PublicTrackingPayload['trackingEvents'])
          : [],
        restaurant: (raw.restaurant as PublicTrackingPayload['restaurant']) || {
          name: 'Restaurant',
          lat: 26.8467,
          lng: 80.9462,
        },
        destination: (raw.destination as PublicTrackingPayload['destination']) || {
          lat: 26.8567,
          lng: 80.9562,
          areaLabel: 'Customer Location',
        },
        rider: (raw.rider as PublicTrackingPayload['rider']) ?? null,
      };

      return NextResponse.json(
        { tracking: payload, mode: 'supabase' },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    } catch {
      return NextResponse.json(
        { error: 'Unable to load live order tracking.', code: 'SERVER_ERROR' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  // Local Prototype Mode: lookup in local override store first, then seeded demo orders.
  const seed = createSeedData();
  const baseOrder = seed.orders.find((o) => o.id === orderId);
  const overrideOrder = getLocalOrderTrackingOverride(orderId);
  const order = overrideOrder ?? baseOrder;

  if (!order || !order.publicBillToken) {
    return NextResponse.json(
      { error: 'Tracking details not found.', code: 'TRACKING_NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!constantTimeTokenEqual(order.publicBillToken, token)) {
    return NextResponse.json(
      { error: 'Tracking details not found.', code: 'TRACKING_NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(
    order.restaurantId,
    'order_live_tracking'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const restaurant = seed.restaurants.find((r) => r.id === order.restaurantId);
  if (!restaurant) {
    return NextResponse.json(
      { error: 'Tracking details not found.', code: 'TRACKING_NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const tracking = sanitizePublicTrackingPayload(order, restaurant);
  return NextResponse.json(
    { tracking, mode: 'local' },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
