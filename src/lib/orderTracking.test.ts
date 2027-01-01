import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import { resolveEffectiveFeature } from '@/src/lib/featureFlags';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import {
  calculateHaversineKm,
  clearLocalOrderTrackingOverrides,
  estimateRiderEtaMinutes,
  interpolateRoutePoint,
  validateCoordinates,
} from '@/src/lib/orderTracking';
import { GET as getTrackingRoute } from '@/app/api/orders/[orderId]/tracking/route';
import { PATCH as patchTrackingRoute } from '@/app/api/owner/tenants/[restaurantId]/orders/[orderId]/tracking/route';

const DEMO_ORDER_ID = 'ORD-1199';
const DEMO_RESTAURANT_ID = 'rest_spice_route';
const OTHER_RESTAURANT_ID = 'rest_brew_crumb';
const DEMO_VALID_TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f91';

describe('Module #12: order_live_tracking geo helpers, plan defaults & API enforcement', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    clearLocalOrderTrackingOverrides();
  });

  it('defaults order_live_tracking to OFF on starter and ON on growth, pro, and enterprise', () => {
    assert.equal(resolveEffectiveFeature('order_live_tracking', 'starter', {}).effective, false);
    assert.equal(resolveEffectiveFeature('order_live_tracking', 'growth', {}).effective, true);
    assert.equal(resolveEffectiveFeature('order_live_tracking', 'pro', {}).effective, true);
    assert.equal(resolveEffectiveFeature('order_live_tracking', 'enterprise', {}).effective, true);
  });

  it('computes accurate Haversine distance, ETA, route interpolation, and coordinate bounds', () => {
    const distance = calculateHaversineKm(12.971891, 77.641154, 12.985, 77.655);
    assert.ok(distance > 1.8 && distance < 2.5, `Expected ~2.1km, got ${distance}`);

    const eta = estimateRiderEtaMinutes(distance, 24);
    assert.ok(eta >= 5 && eta <= 8, `Expected ~6 min ETA, got ${eta}`);
    assert.equal(estimateRiderEtaMinutes(0), 0);

    const mid = interpolateRoutePoint(
      { lat: 12.971891, lng: 77.641154 },
      { lat: 12.985, lng: 77.655 },
      0.5
    );
    assert.ok(mid.lat > 12.971891 && mid.lat < 12.985);
    assert.ok(mid.lng > 77.641154 && mid.lng < 77.655);
    assert.ok(mid.heading >= 0 && mid.heading < 360);

    assert.equal(validateCoordinates(12.97, 77.64), true);
    assert.equal(validateCoordinates(91, 77.64), false);
    assert.equal(validateCoordinates(12.97, -181), false);
    assert.equal(validateCoordinates(Number.NaN, 77.64), false);
  });

  it('enforces token verification, PII redaction, and feature flag on GET /api/orders/[orderId]/tracking', async () => {
    // Missing token -> 403
    const missingRes = await getTrackingRoute(
      new NextRequest(`http://localhost:3000/api/orders/${DEMO_ORDER_ID}/tracking`),
      { params: Promise.resolve({ orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(missingRes.status, 403);

    // Wrong token -> 404 without leaking order data
    const wrongRes = await getTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_ORDER_ID}/tracking?token=00000000000000000000000000000000`
      ),
      { params: Promise.resolve({ orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(wrongRes.status, 404);
    const wrongBody = (await wrongRes.json()) as Record<string, unknown>;
    assert.equal(wrongBody.tracking, undefined);

    // Valid token -> 200 sanitized payload (no raw customer phone or full street address)
    const okRes = await getTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_ORDER_ID}/tracking?token=${DEMO_VALID_TOKEN}`
      ),
      { params: Promise.resolve({ orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { tracking: Record<string, unknown> };
    assert.equal(okBody.tracking.orderId, DEMO_ORDER_ID);
    assert.equal(okBody.tracking.customerPhone, undefined);
    assert.equal(okBody.tracking.deliveryAddress, undefined);
    const rider = okBody.tracking.rider as { name: string; phoneMasked: string } | null;
    assert.ok(rider && rider.name.length > 0);
    assert.ok(rider.phoneMasked.includes('*'));

    // Feature disabled -> 403 FEATURE_DISABLED
    updateLocalTenantFeatures(DEMO_RESTAURANT_ID, 'growth', {
      order_live_tracking: false,
    });
    const offRes = await getTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_ORDER_ID}/tracking?token=${DEMO_VALID_TOKEN}`
      ),
      { params: Promise.resolve({ orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(offRes.status, 403);
    const offBody = (await offRes.json()) as { code: string };
    assert.equal(offBody.code, 'FEATURE_DISABLED');
  });

  it('enforces tenant scope, coordinate bounds, and soft-disable preservation on PATCH tracking', async () => {
    const seedOrder = createSeedData().orders.find((o) => o.id === DEMO_ORDER_ID);
    assert.ok(seedOrder);

    // Cross-tenant attempt -> 403 TENANT_SCOPE_VIOLATION
    const crossRes = await patchTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${OTHER_RESTAURANT_ID}/orders/${DEMO_ORDER_ID}/tracking`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ riderLat: 12.98, riderLng: 77.65 }),
        }
      ),
      { params: Promise.resolve({ restaurantId: OTHER_RESTAURANT_ID, orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(crossRes.status, 403);
    const crossBody = (await crossRes.json()) as { code: string };
    assert.equal(crossBody.code, 'TENANT_SCOPE_VIOLATION');

    // Invalid coordinates -> 400 INVALID_COORDINATES
    const badCoordRes = await patchTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${DEMO_RESTAURANT_ID}/orders/${DEMO_ORDER_ID}/tracking`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ riderLat: 999, riderLng: 77.64 }),
        }
      ),
      { params: Promise.resolve({ restaurantId: DEMO_RESTAURANT_ID, orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(badCoordRes.status, 400);
    const badCoordBody = (await badCoordRes.json()) as { code: string };
    assert.equal(badCoordBody.code, 'INVALID_COORDINATES');

    // Valid update -> 200 and persisted in local override store
    const updateRes = await patchTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${DEMO_RESTAURANT_ID}/orders/${DEMO_ORDER_ID}/tracking`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            riderName: 'Arjun Test Rider',
            riderLat: 12.978,
            riderLng: 77.648,
            trackingNote: 'Midway checkpoint',
          }),
        }
      ),
      { params: Promise.resolve({ restaurantId: DEMO_RESTAURANT_ID, orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(updateRes.status, 200);

    // Disable flag -> PATCH blocked with 403 FEATURE_DISABLED
    updateLocalTenantFeatures(DEMO_RESTAURANT_ID, 'growth', {
      order_live_tracking: false,
    });
    const blockedRes = await patchTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${DEMO_RESTAURANT_ID}/orders/${DEMO_ORDER_ID}/tracking`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ riderLat: 12.98, riderLng: 77.65 }),
        }
      ),
      { params: Promise.resolve({ restaurantId: DEMO_RESTAURANT_ID, orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(blockedRes.status, 403);
    const blockedBody = (await blockedRes.json()) as { code: string };
    assert.equal(blockedBody.code, 'FEATURE_DISABLED');

    // Re-enable flag -> saved rider name and tracking event history remain completely intact
    updateLocalTenantFeatures(DEMO_RESTAURANT_ID, 'growth', {
      order_live_tracking: null,
    });
    const restoredRes = await getTrackingRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_ORDER_ID}/tracking?token=${DEMO_VALID_TOKEN}`
      ),
      { params: Promise.resolve({ orderId: DEMO_ORDER_ID }) }
    );
    assert.equal(restoredRes.status, 200);
    const restoredBody = (await restoredRes.json()) as {
      tracking: { rider: { name: string }; trackingEvents: Array<{ note?: string }> };
    };
    assert.equal(restoredBody.tracking.rider.name, 'Arjun Test Rider');
    assert.ok(
      restoredBody.tracking.trackingEvents.some((ev) => ev.note === 'Midway checkpoint')
    );
  });
});
