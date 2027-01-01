import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  computeCouponDiscountPaise,
  createLocalCoupon,
  getCouponLifecycleStatus,
  getIstClockParts,
  getLocalCouponById,
  getLocalCoupons,
  isCouponScheduleActive,
  resetLocalCouponsStore,
  selectBestDiscount,
  toPaise,
} from './couponsEngine';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from './featureGuard';
import { resetLocalLoyaltyStore } from './loyaltyWallet';
import { validateAndPriceOrder } from './security';
import { createSeedData } from '../data/seed';
import { GET as getPublicOffers } from '../../app/api/tenants/[restaurantId]/offers/route';
import { POST as postValidateOffer } from '../../app/api/tenants/[restaurantId]/offers/validate/route';
import {
  GET as getOwnerCoupons,
  POST as postOwnerCoupon,
} from '../../app/api/owner/tenants/[restaurantId]/coupons/route';
import {
  PATCH as patchOwnerCoupon,
  DELETE as deleteOwnerCoupon,
} from '../../app/api/owner/tenants/[restaurantId]/coupons/[couponId]/route';
import { POST as postOrder } from '../../app/api/orders/route';
import type { Coupon } from '../types';

const REST_A = 'rest_spice_route';
const REST_B = 'rest_brew_crumb';

function makeCoupon(overrides: Partial<Coupon> = {}): Coupon {
  return {
    id: 'cpn_test_1',
    restaurantId: REST_A,
    code: 'TEST10',
    title: 'Test Offer',
    description: '',
    discountType: 'percent',
    value: 10,
    maxDiscount: 0,
    minOrderAmount: 0,
    isAutoApply: false,
    isHappyHour: false,
    happyHourStart: '',
    happyHourEnd: '',
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    applicableOrderTypes: [],
    usageLimit: 0,
    usageCount: 0,
    startsAt: null,
    expiresAt: null,
    priority: 0,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Module #16: Smart Coupons, Happy Hours & Auto-Discounts', () => {
  beforeEach(() => {
    resetLocalCouponsStore();
    resetLocalTenantFeatures();
    resetLocalLoyaltyStore();
  });

  afterEach(() => {
    resetLocalCouponsStore();
    resetLocalTenantFeatures();
    resetLocalLoyaltyStore();
  });

  it('computes IST weekday and time-of-day deterministically regardless of host TZ', () => {
    // 2026-06-15T10:00:00Z = Mon 15:30 IST
    const clock = getIstClockParts(new Date('2026-06-15T10:00:00Z'));
    assert.equal(clock.dayOfWeek, 1);
    assert.equal(clock.hhmm, '15:30');
    assert.equal(clock.minutesSinceMidnight, 15 * 60 + 30);
  });

  it('supports daytime and overnight IST happy hour windows with weekday checks', () => {
    const daytime = makeCoupon({
      isHappyHour: true,
      happyHourStart: '15:00',
      happyHourEnd: '18:00',
      activeDays: [1, 2, 3, 4, 5],
    });
    assert.equal(isCouponScheduleActive(daytime, new Date('2026-06-15T10:00:00Z')), true); // Mon 15:30 IST
    assert.equal(isCouponScheduleActive(daytime, new Date('2026-06-15T13:00:00Z')), false); // Mon 18:30 IST
    assert.equal(isCouponScheduleActive(daytime, new Date('2026-06-14T10:00:00Z')), false); // Sun 15:30 IST
    assert.equal(getCouponLifecycleStatus(daytime, new Date('2026-06-15T08:00:00Z')), 'happy_hour_waiting');

    // Overnight Fri 22:00 - 02:00 IST
    const overnight = makeCoupon({
      isHappyHour: true,
      happyHourStart: '22:00',
      happyHourEnd: '02:00',
      activeDays: [5], // Friday only
    });
    assert.equal(isCouponScheduleActive(overnight, new Date('2026-06-19T17:00:00Z')), true); // Fri 22:30 IST
    assert.equal(isCouponScheduleActive(overnight, new Date('2026-06-19T19:30:00Z')), true); // Sat 01:00 IST (belongs to Fri window)
    assert.equal(isCouponScheduleActive(overnight, new Date('2026-06-20T17:00:00Z')), false); // Sat 22:30 IST (not Fri)
  });

  it('computes paise-exact discounts with caps, flat clamping, no double-stacking & hints', () => {
    const percentCapped = makeCoupon({
      id: 'c1',
      code: 'PCT25',
      discountType: 'percent',
      value: 25,
      maxDiscount: 120,
      isAutoApply: true,
      minOrderAmount: 200,
    });
    const bigAuto = makeCoupon({
      id: 'c2',
      code: 'AUTO150',
      discountType: 'flat',
      value: 150,
      isAutoApply: true,
      minOrderAmount: 700,
    });
    const manualSmall = makeCoupon({
      id: 'c3',
      code: 'SAVE50',
      discountType: 'flat',
      value: 50,
      isAutoApply: false,
      minOrderAmount: 100,
    });

    // Percentage cap respected
    assert.equal(computeCouponDiscountPaise(percentCapped, toPaise(1000)), 12000);
    // Flat discount clamped <= subtotal
    assert.equal(computeCouponDiscountPaise(bigAuto, toPaise(99.5)), 9950);

    // Next auto-discount hint surfaced below ₹700
    const selHint = selectBestDiscount({
      coupons: [percentCapped, bigAuto, manualSmall],
      subtotal: 500,
      orderType: 'delivery',
    });
    assert.equal(selHint.appliedCoupon?.code, 'PCT25');
    assert.equal(selHint.discountAmount, 120); // capped at ₹120
    assert.equal(selHint.nextAutoDiscountHint?.code, 'AUTO150');
    assert.equal(selHint.nextAutoDiscountHint?.amountNeeded, 200);

    // Manual code does NOT stack with auto-discount and reports betterAutoAlternative
    const selManual = selectBestDiscount({
      coupons: [percentCapped, bigAuto, manualSmall],
      manualCode: 'SAVE50',
      subtotal: 800,
      orderType: 'delivery',
    });
    assert.equal(selManual.appliedCoupon?.code, 'SAVE50');
    assert.equal(selManual.discountAmount, 50);
    assert.equal(selManual.autoDiscountApplied, false);
    assert.equal(selManual.betterAutoAlternative?.code, 'AUTO150');
    assert.equal(selManual.betterAutoAlternative?.discountAmount, 150);
  });

  it('caps loyalty_wallet redemption strictly against postCouponSubtotal', () => {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.id === REST_A)!;
    const item = seed.menuItems.find((m) => m.restaurantId === REST_A && m.inStock)!;
    const flat100 = makeCoupon({
      code: 'FLAT100',
      discountType: 'flat',
      value: 100,
      minOrderAmount: 0,
      isAutoApply: true,
    });

    const res = validateAndPriceOrder({
      restaurant,
      menuItems: seed.menuItems,
      coupons: [flat100],
      couponsAutoDiscountsEnabled: true,
      loyaltyEnabledByFlag: true,
      availableLoyaltyBalance: 500,
      maxRedemptionPercent: 30,
      request: {
        restaurantId: REST_A,
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
        deliveryAddress: '12 MG Road, Indiranagar, Bengaluru',
        deliveryPincode: restaurant.serviceablePincodes?.[0] || '560038',
        orderType: 'pickup',
        paymentMethod: 'upi_qr',
        loyaltyRedeemed: 500,
        items: [{ menuItemId: item.id, qty: 2 }],
      },
    });

    const postCoupon = Math.max(0, res.subtotal - 100);
    const expectedCap = Math.floor(Math.round(postCoupon * 100) * 30 / 100) / 100;
    assert.equal(res.discountAmount, 100);
    assert.equal(res.appliedCouponId, flat100.id);
    assert.equal(res.loyaltyRedeemed, expectedCap);
  });

  it('enforces feature flag soft-disable across offer & order APIs while preserving saved data', async () => {
    const beforeCount = getLocalCoupons(REST_A).length;
    const seededBefore = getLocalCouponById('cpn_sr_thali50');
    assert.equal(seededBefore?.usageCount, 22);

    // Disable coupons_auto_discounts for REST_A
    updateLocalTenantFeatures(REST_A, 'growth', { coupons_auto_discounts: false });

    const offersRes = await getPublicOffers(
      new NextRequest(`http://localhost:3000/api/tenants/${REST_A}/offers?orderType=pickup&subtotal=400`),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(offersRes.status, 403);
    assert.equal((await offersRes.json()).code, 'FEATURE_DISABLED');

    const valRes = await postValidateOffer(
      new NextRequest(`http://localhost:3000/api/tenants/${REST_A}/offers/validate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: 'THALI50', orderType: 'pickup', subtotal: 400 }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(valRes.status, 403);

    const ownerListRes = await getOwnerCoupons(
      new NextRequest(`http://localhost:3000/api/owner/tenants/${REST_A}/coupons`),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(ownerListRes.status, 403);

    const seed = createSeedData();
    const item = seed.menuItems.find((m) => m.restaurantId === REST_A && m.inStock)!;

    // Coupon-bearing order rejected with 403 when OFF
    const badOrderRes = await postOrder(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '10.16.1.1',
        },
        body: JSON.stringify({
          restaurantId: REST_A,
          customerName: 'Riya Verma',
          customerPhone: '9876543211',
          orderType: 'pickup',
          paymentMethod: 'upi_qr',
          couponCode: 'THALI50',
          items: [{ menuItemId: item.id, qty: 2 }],
        }),
      })
    );
    assert.equal(badOrderRes.status, 403);
    assert.equal((await badOrderRes.json()).code, 'FEATURE_DISABLED');

    // Normal non-discounted order still succeeds cleanly when OFF
    const okOrderRes = await postOrder(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '10.16.1.2',
        },
        body: JSON.stringify({
          restaurantId: REST_A,
          customerName: 'Riya Verma',
          customerPhone: '9876543211',
          orderType: 'pickup',
          paymentMethod: 'upi_qr',
          items: [{ menuItemId: item.id, qty: 2 }],
        }),
      })
    );
    assert.equal(okOrderRes.status, 200);
    const okJson = await okOrderRes.json();
    assert.equal(okJson.discount?.discountAmount ?? 0, 0);

    // Re-enable -> all saved coupons & usage counts preserved!
    updateLocalTenantFeatures(REST_A, 'growth', { coupons_auto_discounts: true });
    assert.equal(getLocalCoupons(REST_A).length, beforeCount);
    assert.equal(getLocalCouponById('cpn_sr_thali50')?.usageCount, 22);

    const restoredRes = await getPublicOffers(
      new NextRequest(`http://localhost:3000/api/tenants/${REST_A}/offers?orderType=pickup&subtotal=400`),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(restoredRes.status, 200);
  });

  it('enforces cross-tenant isolation and owner CRUD validation', async () => {
    const restBCoupon = createLocalCoupon(REST_B, {
      code: 'ONLYBREW',
      title: 'Brew Exclusive',
      description: '',
      discountType: 'flat',
      value: 40,
      maxDiscount: 0,
      minOrderAmount: 100,
      isAutoApply: false,
      isHappyHour: false,
      happyHourStart: '',
      happyHourEnd: '',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      applicableOrderTypes: [],
      usageLimit: 0,
      usageCount: 0,
      startsAt: null,
      expiresAt: null,
      priority: 0,
      isActive: true,
    });

    const patchRes = await patchOwnerCoupon(
      new NextRequest(`http://localhost:3000/api/owner/tenants/${REST_A}/coupons/${restBCoupon.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ value: 99 }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A, couponId: restBCoupon.id }) }
    );
    assert.equal(patchRes.status, 403);
    assert.equal((await patchRes.json()).code, 'TENANT_SCOPE_VIOLATION');

    const delRes = await deleteOwnerCoupon(
      new NextRequest(`http://localhost:3000/api/owner/tenants/${REST_A}/coupons/${restBCoupon.id}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ restaurantId: REST_A, couponId: restBCoupon.id }) }
    );
    assert.equal(delRes.status, 403);
    assert.equal((await delRes.json()).code, 'TENANT_SCOPE_VIOLATION');

    // Duplicate code rejected on create
    const dupRes = await postOwnerCoupon(
      new NextRequest(`http://localhost:3000/api/owner/tenants/${REST_A}/coupons`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: 'THALI50',
          discountType: 'flat',
          value: 50,
          minOrderAmount: 200,
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(dupRes.status, 400);
    assert.equal((await dupRes.json()).code, 'DUPLICATE_CODE');
  });
});
