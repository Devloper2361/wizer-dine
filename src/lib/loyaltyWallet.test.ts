import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import { resolveEffectiveFeature } from '@/src/lib/featureFlags';
import {
  buildWhatsAppReferralShareUrl,
  computeCashbackEarned,
  computeLoyaltyKpis,
  computeMaxRedeemableAmount,
  computeWalletBalance,
  generateDeterministicReferralCode,
  getLocalAllReferrals,
  getLocalAllWalletTransactions,
  getLocalWalletBalance,
  resetLocalLoyaltyStore,
  validateReferralApplication,
} from '@/src/lib/loyaltyWallet';
import { calculateBill } from '@/src/lib/billing';
import { GET as getLoyaltyRoute } from '@/app/api/tenants/[restaurantId]/loyalty/route';
import { POST as validateReferralRoute } from '@/app/api/tenants/[restaurantId]/loyalty/validate-referral/route';
import { PATCH as patchLoyaltySettingsRoute } from '@/app/api/owner/tenants/[restaurantId]/loyalty-settings/route';
import { POST as placeOrderRoute } from '@/app/api/orders/route';

const REST_A = 'rest_spice_route';
const REST_B = 'rest_brew_crumb';
const REGULAR_PHONE = '9876500001';
const FRESH_REFEREE_PHONE = '9876599881';

function getSampleItem(restaurantId: string) {
  const seed = createSeedData();
  const item = seed.menuItems.find(
    (m) => m.restaurantId === restaurantId && m.inStock && !m.isCombo && m.price >= 250
  );
  assert.ok(item, `Expected an in-stock item >= ₹250 for ${restaurantId}`);
  return item;
}

function makeOrderRequest(body: Record<string, unknown>, ip = '10.0.15.1') {
  return new NextRequest('http://localhost:3000/api/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

describe('Module #15: loyalty_wallet engine, APIs, anti-abuse, dependency gating & soft-disable', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalLoyaltyStore();
  });

  it('resolves loyalty_wallet plan defaults and parent crm_customer_db dependency', () => {
    assert.equal(
      resolveEffectiveFeature('loyalty_wallet', 'starter', {}).effective,
      false
    );
    assert.equal(
      resolveEffectiveFeature('loyalty_wallet', 'growth', {}).effective,
      true
    );
    const blocked = resolveEffectiveFeature('loyalty_wallet', 'growth', {
      crm_customer_db: false,
    });
    assert.equal(blocked.effective, false);
    assert.equal(blocked.source, 'dependency_blocked');
    assert.ok(blocked.blockedBy?.includes('crm_customer_db'));
  });

  it('computes paise-exact wallet balance, redemption ceiling, cashback, and bill totals', () => {
    assert.equal(
      computeMaxRedeemableAmount({
        availableBalance: 145.5,
        postCouponSubtotal: 333.33,
        maxRedemptionPercent: 30,
      }),
      99.99
    );
    assert.equal(
      computeMaxRedeemableAmount({
        availableBalance: 40.25,
        postCouponSubtotal: 500,
        maxRedemptionPercent: 30,
      }),
      40.25
    );
    assert.equal(
      computeCashbackEarned({ eligibleSubtotal: 299.99, loyaltyPercent: 5 }),
      15
    );
    assert.equal(
      generateDeterministicReferralCode('spice-route', REGULAR_PHONE),
      'SPICE-0001'
    );
    assert.equal(
      generateDeterministicReferralCode('brew-crumb', REGULAR_PHONE),
      'BREWC-0001'
    );

    const bill = calculateBill({
      subtotal: 500,
      discountAmount: 50,
      referralDiscount: 50,
      deliveryFee: 0,
      packagingFee: 20,
      gstPercent: 5,
      orderType: 'pickup',
      loyaltyRedeemed: 100,
      loyaltyPercent: 5,
    });
    assert.equal(bill.referralDiscount, 50);
    // discountedSubtotal = 500 - 50 - 50 = 400; gst = 5% of (400 + 20) = 21; grand = 420 + 21 - 100 = 341
    assert.equal(bill.gstAmount, 21);
    assert.equal(bill.grandTotal, 341);

    const shareUrl = buildWhatsAppReferralShareUrl({
      restaurantName: 'Spice Route Kitchen',
      referralCode: 'SPICE-0001',
      refereeCredit: 50,
      storefrontUrl: 'https://example.com/r/spice-route',
    });
    assert.ok(shareUrl.startsWith('https://wa.me/?text='));
    assert.ok(decodeURIComponent(shareUrl).includes('SPICE-0001'));
  });

  it('enforces direct disable (FEATURE_DISABLED) and parent crm_customer_db disable (FEATURE_DEPENDENCY_DISABLED) across all loyalty endpoints', async () => {
    const item = getSampleItem(REST_A);

    // 1. Direct disable loyalty_wallet -> 403 FEATURE_DISABLED
    updateLocalTenantFeatures(REST_A, 'growth', { loyalty_wallet: false });

    const getRes = await getLoyaltyRoute(
      new NextRequest(
        `http://localhost:3000/api/tenants/${REST_A}/loyalty?phone=${REGULAR_PHONE}`,
        { headers: { 'x-forwarded-for': '10.0.15.20' } }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(getRes.status, 403);
    const getBody = (await getRes.json()) as { code?: string };
    assert.equal(getBody.code, 'FEATURE_DISABLED');

    const refRes = await validateReferralRoute(
      new NextRequest(
        `http://localhost:3000/api/tenants/${REST_A}/loyalty/validate-referral`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '10.0.15.21',
          },
          body: JSON.stringify({
            phone: FRESH_REFEREE_PHONE,
            referralCode: 'SPICE-0001',
            subtotal: 400,
          }),
        }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(refRes.status, 403);
    assert.equal(((await refRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    const patchRes = await patchLoyaltySettingsRoute(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${REST_A}/loyalty-settings`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ loyaltyPercent: 10 }),
        }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(patchRes.status, 403);
    assert.equal(((await patchRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    const redeemOrderRes = await placeOrderRoute(
      makeOrderRequest(
        {
          restaurantId: REST_A,
          customerName: 'Test Diner',
          customerPhone: REGULAR_PHONE,
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          redeemLoyaltyPoints: 25,
          items: [{ menuItemId: item.id, qty: 1 }],
        },
        '10.0.15.22'
      )
    );
    assert.equal(redeemOrderRes.status, 403);
    assert.equal(
      ((await redeemOrderRes.json()) as { code?: string }).code,
      'FEATURE_DISABLED'
    );

    const referralOrderRes = await placeOrderRoute(
      makeOrderRequest(
        {
          restaurantId: REST_A,
          customerName: 'New Diner',
          customerPhone: FRESH_REFEREE_PHONE,
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          referralCode: 'SPICE-0001',
          items: [{ menuItemId: item.id, qty: 1 }],
        },
        '10.0.15.23'
      )
    );
    assert.equal(referralOrderRes.status, 403);

    // Normal guest order still succeeds when loyalty_wallet is OFF
    const normalOrderRes = await placeOrderRoute(
      makeOrderRequest(
        {
          restaurantId: REST_A,
          customerName: 'Guest Diner',
          customerPhone: '9876599882',
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: item.id, qty: 1 }],
        },
        '10.0.15.24'
      )
    );
    assert.equal(normalOrderRes.status, 200);
    const normalJson = (await normalOrderRes.json()) as {
      loyalty?: { loyaltyEarned: number; loyaltyRedeemed: number };
    };
    assert.equal(normalJson.loyalty?.loyaltyEarned, 0);
    assert.equal(normalJson.loyalty?.loyaltyRedeemed, 0);

    // 2. Clear direct override & disable parent crm_customer_db -> transitive 403 FEATURE_DEPENDENCY_DISABLED
    resetLocalTenantFeatures();
    updateLocalTenantFeatures(REST_A, 'growth', { crm_customer_db: false });

    const depGetRes = await getLoyaltyRoute(
      new NextRequest(
        `http://localhost:3000/api/tenants/${REST_A}/loyalty?phone=${REGULAR_PHONE}`,
        { headers: { 'x-forwarded-for': '10.0.15.25' } }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(depGetRes.status, 403);
    const depBody = (await depGetRes.json()) as {
      code?: string;
      blockedBy?: string[];
    };
    assert.equal(depBody.code, 'FEATURE_DEPENDENCY_DISABLED');
    assert.ok(depBody.blockedBy?.includes('crm_customer_db'));
  });

  it('clamps oversized redemption requests strictly to min(balance, maxRedemptionPercent% of subtotal) and records exact ledger entries', async () => {
    updateLocalTenantFeatures(REST_A, 'growth', { coupons_auto_discounts: false });
    const item = getSampleItem(REST_A);
    const beforeBal = getLocalWalletBalance(REST_A, REGULAR_PHONE);
    assert.equal(beforeBal, 145.5);

    const qty = 1;
    const expectedCap = computeMaxRedeemableAmount({
      availableBalance: beforeBal,
      postCouponSubtotal: item.price * qty,
      maxRedemptionPercent: 30,
    });

    const res = await placeOrderRoute(
      makeOrderRequest(
        {
          restaurantId: REST_A,
          customerName: 'Regular Diner',
          customerPhone: REGULAR_PHONE,
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          redeemLoyaltyPoints: 99999,
          items: [{ menuItemId: item.id, qty }],
        },
        '10.0.15.30'
      )
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      loyalty?: {
        loyaltyRedeemed: number;
        loyaltyEarned: number;
        walletBalanceAfter: number;
      };
    };
    assert.equal(json.loyalty?.loyaltyRedeemed, expectedCap);
    const expectedEarn = computeCashbackEarned({
      eligibleSubtotal: Math.max(0, item.price * qty - expectedCap),
      loyaltyPercent: 5,
    });
    assert.equal(json.loyalty?.loyaltyEarned, expectedEarn);
    const afterBal = getLocalWalletBalance(REST_A, REGULAR_PHONE);
    assert.equal(afterBal, json.loyalty?.walletBalanceAfter);
    assert.equal(
      Math.round(afterBal * 100),
      Math.round((beforeBal - expectedCap + expectedEarn) * 100)
    );
    assert.equal(
      computeWalletBalance(
        getLocalAllWalletTransactions(REST_A).filter(
          (t) => t.customerPhone === REGULAR_PHONE
        )
      ),
      afterBal
    );
  });

  it('enforces referral anti-abuse rules, tenant isolation, and hides referrer phone PII', async () => {
    const item = getSampleItem(REST_A);
    const seed = createSeedData();
    const restA = seed.restaurants.find((r) => r.id === REST_A)!;

    // Self-referral blocked
    const selfCheck = validateReferralApplication({
      restaurant: restA,
      referralCode: 'SPICE-0001',
      referrerPhone: REGULAR_PHONE,
      refereePhone: REGULAR_PHONE,
      subtotal: 500,
      refereePriorOrderCount: 0,
      existingReferralForReferee: false,
    });
    assert.equal(selfCheck.valid, false);
    if (!selfCheck.valid) assert.equal(selfCheck.code, 'SELF_REFERRAL_NOT_ALLOWED');

    // Existing customer blocked (first order only)
    const repeatCheck = validateReferralApplication({
      restaurant: restA,
      referralCode: 'SPICE-0001',
      referrerPhone: REGULAR_PHONE,
      refereePhone: '9876509999',
      subtotal: 500,
      refereePriorOrderCount: 1,
      existingReferralForReferee: false,
    });
    assert.equal(repeatCheck.valid, false);
    if (!repeatCheck.valid) assert.equal(repeatCheck.code, 'REFERRAL_FIRST_ORDER_ONLY');

    // Minimum order enforced
    const minCheck = validateReferralApplication({
      restaurant: restA,
      referralCode: 'SPICE-0001',
      referrerPhone: REGULAR_PHONE,
      refereePhone: FRESH_REFEREE_PHONE,
      subtotal: 100,
      refereePriorOrderCount: 0,
      existingReferralForReferee: false,
    });
    assert.equal(minCheck.valid, false);
    if (!minCheck.valid) assert.equal(minCheck.code, 'REFERRAL_MIN_ORDER_NOT_MET');

    // Cross-tenant referral code BREWC-0001 rejected on REST_A
    const crossTenantRes = await validateReferralRoute(
      new NextRequest(
        `http://localhost:3000/api/tenants/${REST_A}/loyalty/validate-referral`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '10.0.15.40',
          },
          body: JSON.stringify({
            phone: FRESH_REFEREE_PHONE,
            referralCode: 'BREWC-0001',
            subtotal: 500,
          }),
        }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(crossTenantRes.status, 400);
    assert.equal(
      ((await crossTenantRes.json()) as { code?: string }).code,
      'INVALID_REFERRAL_CODE'
    );

    // Valid referral check never leaks referrer phone number
    const validRefRes = await validateReferralRoute(
      new NextRequest(
        `http://localhost:3000/api/tenants/${REST_A}/loyalty/validate-referral`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '10.0.15.41',
          },
          body: JSON.stringify({
            phone: FRESH_REFEREE_PHONE,
            referralCode: 'SPICE-0001',
            subtotal: 500,
          }),
        }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(validRefRes.status, 200);
    const validRefJson = (await validRefRes.json()) as Record<string, unknown>;
    assert.equal(validRefJson.valid, true);
    assert.equal(validRefJson.referrerPhone, undefined);
    assert.equal(validRefJson.refereeDiscount, 50);

    // Valid first-time referral order credits referrer atomically and blocks reuse
    const referrerBefore = getLocalWalletBalance(REST_A, REGULAR_PHONE);
    const orderRes = await placeOrderRoute(
      makeOrderRequest(
        {
          restaurantId: REST_A,
          customerName: 'First Time Friend',
          customerPhone: FRESH_REFEREE_PHONE,
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          referralCode: 'SPICE-0001',
          items: [{ menuItemId: item.id, qty: 2 }],
        },
        '10.0.15.42'
      )
    );
    assert.equal(orderRes.status, 200);
    const orderJson = (await orderRes.json()) as {
      loyalty?: { referralCodeUsed?: string; referralDiscount: number; referrerCredit: number };
    };
    assert.equal(orderJson.loyalty?.referralCodeUsed, 'SPICE-0001');
    assert.equal(orderJson.loyalty?.referralDiscount, 50);
    assert.equal(orderJson.loyalty?.referrerCredit, 50);
    assert.equal(
      Math.round(getLocalWalletBalance(REST_A, REGULAR_PHONE) * 100),
      Math.round((referrerBefore + 50) * 100)
    );

    // Reusing referral code on second order fails
    const secondTryRes = await placeOrderRoute(
      makeOrderRequest(
        {
          restaurantId: REST_A,
          customerName: 'First Time Friend',
          customerPhone: FRESH_REFEREE_PHONE,
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          referralCode: 'SPICE-0001',
          items: [{ menuItemId: item.id, qty: 2 }],
        },
        '10.0.15.43'
      )
    );
    assert.equal(secondTryRes.status, 400);
    assert.equal(
      ((await secondTryRes.json()) as { code?: string }).code,
      'REFERRAL_FIRST_ORDER_ONLY'
    );

    // REST_B wallet remains isolated
    assert.equal(getLocalWalletBalance(REST_B, REGULAR_PHONE), 118);
  });

  it('preserves all balances, transactions, referrals, and KPIs across soft-disable round-trip', async () => {
    const initialBal = getLocalWalletBalance(REST_A, REGULAR_PHONE);
    const initialTxCount = getLocalAllWalletTransactions(REST_A).length;
    const initialRefCount = getLocalAllReferrals(REST_A).length;

    updateLocalTenantFeatures(REST_A, 'growth', { loyalty_wallet: false });
    updateLocalTenantFeatures(REST_A, 'growth', { crm_customer_db: false });
    resetLocalTenantFeatures();

    assert.equal(getLocalWalletBalance(REST_A, REGULAR_PHONE), initialBal);
    assert.equal(getLocalAllWalletTransactions(REST_A).length, initialTxCount);
    assert.equal(getLocalAllReferrals(REST_A).length, initialRefCount);

    const kpis = computeLoyaltyKpis(
      getLocalAllWalletTransactions(REST_A),
      getLocalAllReferrals(REST_A),
      REST_A
    );
    assert.equal(kpis.totalIssued, 145.5);
    assert.equal(kpis.referralOrdersDriven, 1);

    const summaryRes = await getLoyaltyRoute(
      new NextRequest(
        `http://localhost:3000/api/tenants/${REST_A}/loyalty?phone=${REGULAR_PHONE}`,
        { headers: { 'x-forwarded-for': '10.0.15.50' } }
      ),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(summaryRes.status, 200);
    const summaryJson = (await summaryRes.json()) as {
      balance: number;
      referralCode: string;
    };
    assert.equal(summaryJson.balance, 145.5);
    assert.equal(summaryJson.referralCode, 'SPICE-0001');
  });
});
