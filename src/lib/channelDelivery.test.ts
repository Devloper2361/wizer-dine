import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { calculateBill } from './billing';
import {
  FIELD_LIMITS,
  OrderValidationError,
  isPincodeServiceable,
  parseServiceablePincodesInput,
  sanitizeDeliveryInstructions,
  sanitizeDeliveryLandmark,
  validateAndPriceOrder,
} from './security';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from './featureGuard';
import { resetLocalSuperAdminState } from './impersonation';
import { createSeedData } from '../data/seed';
import { dataService } from '../services/dataService';
import { POST as ordersPost } from '../../app/api/orders/route';
import type { PlatformData, Restaurant } from '../types';

const TEST_TENANT = 'rest_spice_route';

function makeIpHeaders(ip: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-forwarded-for': ip,
  };
}

function getSpiceRouteFixture() {
  const seed = createSeedData();
  const restaurant = seed.restaurants.find((r) => r.id === TEST_TENANT)!;
  const menuItems = seed.menuItems.filter((m) => m.restaurantId === TEST_TENANT);
  const coupons = (seed.coupons ?? []).filter((c) => c.restaurantId === TEST_TENANT);
  const tables = (seed.tables ?? []).filter((t) => t.restaurantId === TEST_TENANT);
  const inStockItem = menuItems.find((m) => m.inStock && m.price >= 200)!;
  const cheapItem = menuItems.find((m) => m.inStock && m.price < 150)!;
  return { seed, restaurant, menuItems, coupons, tables, inStockItem, cheapItem };
}

describe('Module #7: channel_delivery (Direct Ordering Delivery)', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalSuperAdminState();
    delete process.env.NEXT_PUBLIC_USE_SUPABASE;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  afterEach(() => {
    resetLocalTenantFeatures();
    resetLocalSuperAdminState();
  });

  it('POST /api/orders rejects delivery with 403 FEATURE_DISABLED when channel_delivery is OFF while allowing pickup', async () => {
    const { inStockItem } = getSpiceRouteFixture();

    updateLocalTenantFeatures(TEST_TENANT, 'growth', {
      channel_delivery: false,
    });

    const deliveryReq = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.71'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        customerName: 'Riya Verma',
        customerPhone: '9876543210',
        deliveryAddress: '12 MG Road, Indiranagar, Bengaluru',
        deliveryPincode: '560038',
        orderType: 'delivery',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: inStockItem.id, qty: 1 }],
      }),
    });
    const deliveryRes = await ordersPost(deliveryReq);
    assert.equal(deliveryRes.status, 403);
    const deliveryJson = (await deliveryRes.json()) as { code?: string };
    assert.equal(deliveryJson.code, 'FEATURE_DISABLED');

    const pickupReq = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.72'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        customerName: 'Riya Verma',
        customerPhone: '9876543210',
        orderType: 'pickup',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: inStockItem.id, qty: 1 }],
      }),
    });
    const pickupRes = await ordersPost(pickupReq);
    assert.equal(pickupRes.status, 200);
  });

  it('soft-disable preserves historical delivery orders and saved delivery config while blocking new delivery orders', () => {
    const { seed, restaurant, inStockItem } = getSpiceRouteFixture();
    const historicalDeliveryCount = seed.orders.filter(
      (o) => o.restaurantId === TEST_TENANT && o.orderType === 'delivery'
    ).length;

    const customRestaurant: Restaurant = {
      ...restaurant,
      freeDeliveryAbove: 499,
      estimatedDeliveryMins: 35,
      serviceablePincodes: ['560038', '560008'],
    };

    const disabledData: PlatformData = {
      ...seed,
      restaurants: seed.restaurants.map((r) =>
        r.id === TEST_TENANT ? customRestaurant : r
      ),
      tenantFeatureOverrides: [
        ...(seed.tenantFeatureOverrides ?? []),
        {
          id: 'ovr_delivery_off',
          restaurantId: TEST_TENANT,
          featureKey: 'channel_delivery',
          isEnabled: false,
          updatedBy: 'test',
          updatedAt: new Date().toISOString(),
        },
      ],
    };

    // Historical delivery orders and config remain untouched
    const savedRest = disabledData.restaurants.find((r) => r.id === TEST_TENANT)!;
    assert.equal(savedRest.freeDeliveryAbove, 499);
    assert.equal(savedRest.estimatedDeliveryMins, 35);
    assert.deepEqual(savedRest.serviceablePincodes, ['560038', '560008']);
    assert.equal(
      disabledData.orders.filter(
        (o) => o.restaurantId === TEST_TENANT && o.orderType === 'delivery'
      ).length,
      historicalDeliveryCount
    );

    // Local placeOrder rejects new delivery order while disabled
    assert.throws(() => {
      dataService.placeOrder(
        disabledData,
        {
          [TEST_TENANT]: [
            {
              menuItemId: inStockItem.id,
              restaurantId: TEST_TENANT,
              name: inStockItem.name,
              price: inStockItem.price,
              qty: 1,
              isVeg: inStockItem.isVeg,
              imageUrl: inStockItem.imageUrl,
            },
          ],
        },
        {
          restaurant: customRestaurant,
          customerName: 'Aarav Patel',
          customerPhone: '9876543210',
          deliveryAddress: '100 Feet Road, Indiranagar',
          deliveryPincode: '560038',
          orderType: 'delivery',
          paymentMethod: 'counter_cash',
        }
      );
    }, /delivery/i);
  });

  it('freeDeliveryAbove waives delivery fee when post-discount subtotal meets threshold and keeps it below threshold', () => {
    // At or above threshold -> deliveryFee = 0
    const waivedBill = calculateBill({
      subtotal: 500,
      discountAmount: 0,
      deliveryFee: 45,
      freeDeliveryAbove: 499,
      packagingFee: 20,
      gstPercent: 5,
      orderType: 'delivery',
    });
    assert.equal(waivedBill.deliveryFee, 0);

    // Discount drops post-discount subtotal below threshold (550 - 100 = 450 < 499) -> fee charged!
    const afterDiscountBill = calculateBill({
      subtotal: 550,
      discountAmount: 100,
      deliveryFee: 45,
      freeDeliveryAbove: 499,
      packagingFee: 20,
      gstPercent: 5,
      orderType: 'delivery',
    });
    assert.equal(afterDiscountBill.deliveryFee, 45);

    // Authoritative validateAndPriceOrder enforces freeDeliveryAbove & rejects fee tampering
    const { restaurant, menuItems, coupons, inStockItem } = getSpiceRouteFixture();
    const restWithThreshold: Restaurant = {
      ...restaurant,
      deliveryFee: 45,
      freeDeliveryAbove: 500,
      minOrderAmount: 150,
      overrideHours: true,
      isOpen: true,
    };

    const freeResult = validateAndPriceOrder({
      restaurant: restWithThreshold,
      menuItems,
      coupons,
      allowClosedOverride: true,
      request: {
        restaurantId: TEST_TENANT,
        customerName: 'Karan Mehta',
        customerPhone: '9876543210',
        deliveryAddress: '24 Residency Road, Bengaluru',
        orderType: 'delivery',
        paymentMethod: 'counter_cash',
        submittedDeliveryFee: 0,
        items: [{ menuItemId: inStockItem.id, qty: 3 }],
      },
    });
    assert.equal(freeResult.deliveryFee, 0);

    // Client claiming deliveryFee=0 when subtotal < 500 must fail with 400 DELIVERY_FEE_TAMPERING
    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: {
            ...restWithThreshold,
            freeDeliveryAbove: inStockItem.price + 200,
          },
          menuItems,
          coupons,
          allowClosedOverride: true,
          request: {
            restaurantId: TEST_TENANT,
            customerName: 'Karan Mehta',
            customerPhone: '9876543210',
            deliveryAddress: '24 Residency Road, Bengaluru',
            orderType: 'delivery',
            paymentMethod: 'counter_cash',
            submittedDeliveryFee: 0,
            items: [{ menuItemId: inStockItem.id, qty: 1 }],
          },
        }),
      (err: unknown) =>
        err instanceof OrderValidationError &&
        err.status === 400 &&
        err.code === 'DELIVERY_FEE_TAMPERING'
    );
  });

  it('POST /api/orders rejects tampered deliveryFee=0 below threshold and malformed PIN codes', async () => {
    const { inStockItem, restaurant } = getSpiceRouteFixture();
    assert.ok(inStockItem.price < (restaurant.freeDeliveryAbove ?? 499));

    const tamperReq = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.73'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        customerName: 'Vikram Singh',
        customerPhone: '9876543210',
        deliveryAddress: '18 Church Street, Bengaluru',
        orderType: 'delivery',
        paymentMethod: 'counter_cash',
        deliveryFee: 0,
        items: [{ menuItemId: inStockItem.id, qty: 1 }],
      }),
    });
    const tamperRes = await ordersPost(tamperReq);
    assert.equal(tamperRes.status, 400);
    const tamperJson = (await tamperRes.json()) as { code?: string };
    assert.equal(tamperJson.code, 'DELIVERY_FEE_TAMPERING');

    const badPinReq = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.74'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        customerName: 'Vikram Singh',
        customerPhone: '9876543210',
        deliveryAddress: '18 Church Street, Bengaluru',
        deliveryPincode: '56AB',
        orderType: 'delivery',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: inStockItem.id, qty: 1 }],
      }),
    });
    const badPinRes = await ordersPost(badPinReq);
    assert.equal(badPinRes.status, 400);
    const badPinJson = (await badPinRes.json()) as { code?: string };
    assert.equal(badPinJson.code, 'OUT_OF_DELIVERY_ZONE');
  });

  it('validates serviceablePincodes (allowed, unlisted, missing, malformed, and open zone when empty)', () => {
    const parsed = parseServiceablePincodesInput('560038, 560008, 560038, 12345, ABC');
    assert.deepEqual(parsed.pincodes, ['560038', '560008']);
    assert.deepEqual(parsed.invalid, ['12345', 'ABC']);

    assert.equal(isPincodeServiceable([], '').serviceable, true);
    assert.equal(isPincodeServiceable([], '560038').serviceable, true);
    assert.equal(isPincodeServiceable(['560038'], '560038').serviceable, true);
    assert.equal(isPincodeServiceable(['560038'], '').reason, 'required');
    assert.equal(isPincodeServiceable(['560038'], '560099').reason, 'out_of_zone');
    assert.equal(isPincodeServiceable(['560038'], '5600X').reason, 'invalid');

    const { restaurant, menuItems, coupons, inStockItem } = getSpiceRouteFixture();
    const zonedRest: Restaurant = {
      ...restaurant,
      serviceablePincodes: ['560038', '560008'],
      overrideHours: true,
      isOpen: true,
    };

    // Allowed PIN succeeds
    const ok = validateAndPriceOrder({
      restaurant: zonedRest,
      menuItems,
      coupons,
      allowClosedOverride: true,
      request: {
        restaurantId: TEST_TENANT,
        customerName: 'Neha Rao',
        customerPhone: '9876543210',
        deliveryAddress: '12th Main, Indiranagar',
        deliveryPincode: '560038',
        orderType: 'delivery',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: inStockItem.id, qty: 1 }],
      },
    });
    assert.equal(ok.deliveryPincode, '560038');

    // Unlisted, missing, and malformed PINs fail with 400 OUT_OF_DELIVERY_ZONE
    for (const pin of ['560001', '', '5600']) {
      assert.throws(
        () =>
          validateAndPriceOrder({
            restaurant: zonedRest,
            menuItems,
            coupons,
            allowClosedOverride: true,
            request: {
              restaurantId: TEST_TENANT,
              customerName: 'Neha Rao',
              customerPhone: '9876543210',
              deliveryAddress: '12th Main, Indiranagar',
              deliveryPincode: pin,
              orderType: 'delivery',
              paymentMethod: 'counter_cash',
              items: [{ menuItemId: inStockItem.id, qty: 1 }],
            },
          }),
        (err: unknown) =>
          err instanceof OrderValidationError &&
          err.status === 400 &&
          err.code === 'OUT_OF_DELIVERY_ZONE'
      );
    }
  });

  it('sanitizes and caps deliveryLandmark (120) and deliveryInstructions (200)', () => {
    const longLandmark = `Opp. Metro\u0007\nStation  ${'A'.repeat(200)}`;
    const cleanLandmark = sanitizeDeliveryLandmark(longLandmark);
    assert.equal(cleanLandmark.length, FIELD_LIMITS.deliveryLandmark);
    assert.ok(!cleanLandmark.includes('\u0007'));
    assert.ok(!cleanLandmark.includes('\n'));

    const longInstr = `Call on arrival\u0000\t${'B'.repeat(260)}`;
    const cleanInstr = sanitizeDeliveryInstructions(longInstr);
    assert.equal(cleanInstr.length, FIELD_LIMITS.deliveryInstructions);
    assert.ok(!cleanInstr.includes('\u0000'));
    assert.ok(!cleanInstr.includes('\t'));
  });

  it('rejects delivery orders below minOrderAmount with 400 MIN_ORDER_NOT_MET', () => {
    const { restaurant, menuItems, coupons, cheapItem } = getSpiceRouteFixture();
    const minOrderRest: Restaurant = {
      ...restaurant,
      minOrderAmount: cheapItem.price + 100,
      overrideHours: true,
      isOpen: true,
    };

    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: minOrderRest,
          menuItems,
          coupons,
          allowClosedOverride: true,
          request: {
            restaurantId: TEST_TENANT,
            customerName: 'Ananya Nair',
            customerPhone: '9876543210',
            deliveryAddress: '45 Brigade Road, Bengaluru',
            orderType: 'delivery',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: cheapItem.id, qty: 1 }],
          },
        }),
      (err: unknown) =>
        err instanceof OrderValidationError &&
        err.status === 400 &&
        err.code === 'MIN_ORDER_NOT_MET'
    );
  });
});
