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
  clearLocalOrderSplitsOverrides,
  computeEqualSplits,
  computeItemizedSplits,
  getLocalOrderPaymentStatusOverride,
  validateMixedTenderSplits,
} from '@/src/lib/paymentSplits';
import { POST as createOrderRoute } from '@/app/api/orders/route';
import {
  GET as getSplitsRoute,
  POST as createSplitsRoute,
} from '@/app/api/orders/[orderId]/splits/route';
import { PATCH as paySplitRoute } from '@/app/api/orders/[orderId]/splits/[splitId]/pay/route';

const DEMO_SPLIT_ORDER_ID = 'ORD-1205';
const DEMO_RESTAURANT_ID = 'rest_spice_route';
const OTHER_RESTAURANT_ID = 'rest_brew_crumb';
const DEMO_SPLIT_TOKEN = 'd4e5f60718293a4b5c6d7e8f94040404';
const DEMO_UNPAID_ORDER_ID = 'ORD-1199';
const DEMO_UNPAID_TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f91';

describe('Module #13: payments_split paise math, flags, security & soft-disable', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    clearLocalOrderSplitsOverrides();
  });

  it('computes paise-exact equal splits, itemized proportional shares, and mixed-tender validation', () => {
    // 100 / 3 -> [33.34, 33.33, 33.33] summing to exactly 100.00
    const equal3 = computeEqualSplits(100, 3);
    assert.deepEqual(
      equal3.map((s) => s.amount),
      [33.34, 33.33, 33.33]
    );
    assert.equal(
      equal3.reduce((sum, s) => sum + s.amountPaise, 0),
      10000
    );

    // Itemized proportional split with GST/discount baked into grandTotal
    const itemized = computeItemizedSplits(
      {
        grandTotal: 1050,
        items: [
          {
            menuItemId: 'm1',
            name: 'Paneer Tikka',
            price: 300,
            qty: 1,
          },
          {
            menuItemId: 'm2',
            name: 'Biryani Pot',
            price: 700,
            qty: 1,
          },
        ],
      },
      [
        { label: 'Guest A', itemIndices: [0] },
        { label: 'Guest B', itemIndices: [1] },
      ]
    );
    assert.equal(itemized[0].amount, 315);
    assert.equal(itemized[1].amount, 735);
    assert.equal(
      itemized.reduce((sum, s) => sum + s.amountPaise, 0),
      105000
    );

    // Mixed tender rejects underpaid & overpaid legs, accepts exact paise match
    const underpaid = validateMixedTenderSplits(840, [
      { paymentMethod: 'cash', amount: 500 },
      { paymentMethod: 'upi_qr', amount: 339.99 },
    ]);
    assert.equal(underpaid.ok, false);
    if (!underpaid.ok) assert.equal(underpaid.code, 'SPLIT_TOTAL_MISMATCH');

    const overpaid = validateMixedTenderSplits(840, [
      { paymentMethod: 'cash', amount: 500 },
      { paymentMethod: 'upi_qr', amount: 340.5 },
    ]);
    assert.equal(overpaid.ok, false);
    if (!overpaid.ok) assert.equal(overpaid.code, 'SPLIT_TOTAL_MISMATCH');

    const exact = validateMixedTenderSplits(840, [
      { paymentMethod: 'cash', amount: 500 },
      { paymentMethod: 'upi_qr', amount: 340 },
    ]);
    assert.equal(exact.ok, true);
  });

  it('enforces payments_split feature flag on split APIs and card/mixed-tender checkout while keeping UPI/Cash working', async () => {
    assert.equal(resolveEffectiveFeature('payments_split', 'starter', {}).effective, false);
    assert.equal(resolveEffectiveFeature('payments_split', 'growth', {}).effective, true);
    assert.equal(resolveEffectiveFeature('payments_split', 'pro', {}).effective, true);
    assert.equal(resolveEffectiveFeature('payments_split', 'enterprise', {}).effective, true);

    updateLocalTenantFeatures(DEMO_RESTAURANT_ID, 'growth', {
      payments_split: false,
    });

    // POST /splits -> 403 FEATURE_DISABLED
    const postSplitOff = await createSplitsRoute(
      new NextRequest(`http://localhost:3000/api/orders/${DEMO_UNPAID_ORDER_ID}/splits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: DEMO_UNPAID_TOKEN,
          splitMode: 'equal',
          splitCount: 2,
        }),
      }),
      { params: Promise.resolve({ orderId: DEMO_UNPAID_ORDER_ID }) }
    );
    assert.equal(postSplitOff.status, 403);
    assert.equal(((await postSplitOff.json()) as { code: string }).code, 'FEATURE_DISABLED');

    // PATCH /pay -> 403 FEATURE_DISABLED
    const payOff = await paySplitRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits/split_1205_3/pay`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: DEMO_SPLIT_TOKEN,
            paymentMethod: 'upi_qr',
          }),
        }
      ),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID, splitId: 'split_1205_3' }) }
    );
    assert.equal(payOff.status, 403);
    assert.equal(((await payOff.json()) as { code: string }).code, 'FEATURE_DISABLED');

    // POST /api/orders with paymentMethod='card' -> 403 FEATURE_DISABLED
    const cardOrderOff = await createOrderRoute(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({
          restaurantId: DEMO_RESTAURANT_ID,
          orderType: 'pickup',
          paymentMethod: 'card',
          customerName: 'Asha Rao',
          customerPhone: '9876543210',
          items: [{ menuItemId: 'item_sr_paneer', qty: 1 }],
        }),
      })
    );
    assert.equal(cardOrderOff.status, 403);
    assert.equal(((await cardOrderOff.json()) as { code: string }).code, 'FEATURE_DISABLED');

    // Baseline single-mode UPI QR order still succeeds (200)
    const upiOrderOk = await createOrderRoute(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.11',
        },
        body: JSON.stringify({
          restaurantId: DEMO_RESTAURANT_ID,
          orderType: 'pickup',
          paymentMethod: 'upi_qr',
          customerName: 'Asha Rao',
          customerPhone: '9876543210',
          items: [{ menuItemId: 'item_sr_paneer', qty: 1 }],
        }),
      })
    );
    assert.equal(upiOrderOk.status, 200);
  });

  it('enforces bill-token verification, cross-tenant isolation, and auto-settles parent order on final share', async () => {
    // Missing token -> 403
    const missingRes = await getSplitsRoute(
      new NextRequest(`http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits`),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID }) }
    );
    assert.equal(missingRes.status, 403);

    // Invalid token -> 404 without leaking splits
    const wrongRes = await getSplitsRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits?token=00000000000000000000000000000000`
      ),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID }) }
    );
    assert.equal(wrongRes.status, 404);
    const wrongBody = (await wrongRes.json()) as Record<string, unknown>;
    assert.equal(wrongBody.summary, undefined);

    // Cross-tenant header mismatch -> 403 TENANT_SCOPE_VIOLATION
    const crossRes = await getSplitsRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits?token=${DEMO_SPLIT_TOKEN}`,
        { headers: { 'x-restaurant-id': OTHER_RESTAURANT_ID } }
      ),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID }) }
    );
    assert.equal(crossRes.status, 403);
    assert.equal(((await crossRes.json()) as { code: string }).code, 'TENANT_SCOPE_VIOLATION');

    // Pay final pending share (split_1205_3) -> auto-settles parent order
    const payFinalRes = await paySplitRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits/split_1205_3/pay`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: DEMO_SPLIT_TOKEN,
            paymentMethod: 'upi_qr',
            transactionRef: 'UTR12059999',
          }),
        }
      ),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID, splitId: 'split_1205_3' }) }
    );
    assert.equal(payFinalRes.status, 200);
    const payFinalBody = (await payFinalRes.json()) as {
      orderSettled: boolean;
      summary: { allPaid: boolean; paidCount: number; remainingAmount: number };
    };
    assert.equal(payFinalBody.orderSettled, true);
    assert.equal(payFinalBody.summary.allPaid, true);
    assert.equal(payFinalBody.summary.paidCount, 3);
    assert.equal(payFinalBody.summary.remainingAmount, 0);
    assert.equal(getLocalOrderPaymentStatusOverride(DEMO_SPLIT_ORDER_ID), 'paid');
  });

  it('preserves saved order_payment_splits rows and gateway config across soft-disable OFF -> ON round-trip', async () => {
    const seed = createSeedData();
    const spiceRoute = seed.restaurants.find((r) => r.id === DEMO_RESTAURANT_ID);
    assert.ok(spiceRoute);
    assert.equal(spiceRoute.paymentGatewayProvider, 'demo_card');
    assert.equal(spiceRoute.allowBillSplit, true);

    // Disable
    updateLocalTenantFeatures(DEMO_RESTAURANT_ID, 'growth', {
      payments_split: false,
    });
    const offRes = await getSplitsRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits?token=${DEMO_SPLIT_TOKEN}`
      ),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID }) }
    );
    assert.equal(offRes.status, 403);

    // Re-enable -> all 3 seeded splits intact
    updateLocalTenantFeatures(DEMO_RESTAURANT_ID, 'growth', {
      payments_split: null,
    });
    const onRes = await getSplitsRoute(
      new NextRequest(
        `http://localhost:3000/api/orders/${DEMO_SPLIT_ORDER_ID}/splits?token=${DEMO_SPLIT_TOKEN}`
      ),
      { params: Promise.resolve({ orderId: DEMO_SPLIT_ORDER_ID }) }
    );
    assert.equal(onRes.status, 200);
    const onBody = (await onRes.json()) as {
      summary: { totalCount: number; paidCount: number; remainingAmount: number };
    };
    assert.equal(onBody.summary.totalCount, 3);
    assert.equal(onBody.summary.paidCount, 2);
    assert.equal(onBody.summary.remainingAmount, 420);
  });
});
