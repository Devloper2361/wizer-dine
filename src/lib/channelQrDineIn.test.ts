import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as placeOrderPost } from '../../app/api/orders/route';
import { GET as verifyTableGet } from '../../app/api/tables/verify/route';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from './featureGuard';
import { calculateBill } from './billing';
import {
  OrderValidationError,
  validateAndPriceOrder,
} from './security';
import { createSeedData } from '../data/seed';
import { dataService } from '../services/dataService';
import type { CartByRestaurant } from '../types';

function makeOrderRequest(body: Record<string, unknown>, ip: string): NextRequest {
  return new NextRequest('http://localhost:3000/api/orders', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

test('POST /api/orders rejects dine_in with 403 when channel_qr_dinein is OFF while delivery and pickup succeed', async () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const spiceItem = seed.menuItems.find((m) => m.restaurantId === spice.id && m.inStock)!;
  const spiceTable = (seed.tables ?? []).find((t) => t.restaurantId === spice.id && t.isActive)!;

  resetLocalTenantFeatures(spice.id);
  try {
    updateLocalTenantFeatures(spice.id, spice.planTier ?? 'growth', {
      channel_qr_dinein: false,
    });

    // Dine-in must fail with 403 FEATURE_DISABLED
    const dineInRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'dine_in',
          tableToken: spiceTable.qrToken,
          customerName: 'Aarav Mehta',
          customerPhone: '9845011122',
          paymentMethod: 'upi_qr',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
        '198.51.100.11'
      )
    );
    assert.equal(dineInRes.status, 403);
    const dineInJson = (await dineInRes.json()) as { code?: string; featureKey?: string };
    assert.equal(dineInJson.code, 'FEATURE_DISABLED');
    assert.equal(dineInJson.featureKey, 'channel_qr_dinein');

    // Pickup must continue succeeding
    const pickupRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'pickup',
          customerName: 'Aarav Mehta',
          customerPhone: '9845011122',
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
        '198.51.100.12'
      )
    );
    assert.equal(pickupRes.status, 200);

    // Delivery must continue succeeding (using a valid seeded serviceable pincode if configured)
    const deliveryPincode =
      spice.serviceablePincodes && spice.serviceablePincodes.length > 0
        ? spice.serviceablePincodes[0]
        : '560038';
    const deliveryRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'delivery',
          customerName: 'Aarav Mehta',
          customerPhone: '9845011122',
          deliveryAddress: '42 Indiranagar 100 Feet Road, Bengaluru',
          deliveryPincode,
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
        '198.51.100.13'
      )
    );
    assert.equal(deliveryRes.status, 200);
  } finally {
    resetLocalTenantFeatures(spice.id);
  }
});

test('GET /api/tables/verify rejects with 403 and leaks zero table metadata when channel_qr_dinein is OFF', async () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const spiceTable = (seed.tables ?? []).find((t) => t.restaurantId === spice.id && t.isActive)!;

  resetLocalTenantFeatures(spice.id);
  try {
    updateLocalTenantFeatures(spice.id, spice.planTier ?? 'growth', {
      channel_qr_dinein: false,
    });

    const req = new NextRequest(
      `http://localhost:3000/api/tables/verify?restaurantId=${encodeURIComponent(
        spice.id
      )}&t=${encodeURIComponent(spiceTable.qrToken)}`
    );
    const res = await verifyTableGet(req);
    assert.equal(res.status, 403);
    const rawText = await res.text();
    const json = JSON.parse(rawText) as Record<string, unknown>;
    assert.equal(json.code, 'FEATURE_DISABLED');
    assert.equal(json.featureKey, 'channel_qr_dinein');
    assert.equal('table' in json, false);
    assert.equal(rawText.includes(spiceTable.qrToken), false);
    assert.equal(rawText.includes(spiceTable.id), false);
    assert.equal(rawText.includes('tableNumber'), false);
    assert.equal(rawText.includes('requireDineInPin'), false);

    // Re-enabling restores valid verification
    updateLocalTenantFeatures(spice.id, spice.planTier ?? 'growth', {
      channel_qr_dinein: null,
    });
    const okRes = await verifyTableGet(req);
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as {
      valid: boolean;
      table?: { restaurantId: string; tableNumber: string };
    };
    assert.equal(okJson.valid, true);
    assert.equal(okJson.table?.restaurantId, spice.id);
    assert.equal(okJson.table?.tableNumber, spiceTable.tableNumber);
  } finally {
    resetLocalTenantFeatures(spice.id);
  }
});

test('server-side dine-in pricing forces zero packaging/delivery fees, clamps service charge, and enforces QR/PIN/payment rules', async () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const brew = seed.restaurants.find((r) => r.id === 'rest_brew_crumb')!;
  const spiceItem = seed.menuItems.find((m) => m.restaurantId === spice.id && m.inStock)!;
  const spiceTable = (seed.tables ?? []).find((t) => t.restaurantId === spice.id && t.isActive)!;
  const brewTable = (seed.tables ?? []).find((t) => t.restaurantId === brew.id && t.isActive)!;

  // 1) calculateBill: dine_in waives packaging & delivery, clamps serviceChargePercent 0-15, taxes SC with GST
  const dineInBill = calculateBill({
    subtotal: 1000,
    deliveryFee: 60,
    packagingFee: 45,
    gstPercent: 5,
    serviceChargePercent: 25, // clamped to 15%
    orderType: 'dine_in',
  });
  assert.equal(dineInBill.deliveryFee, 0);
  assert.equal(dineInBill.packagingFee, 0);
  assert.equal(dineInBill.serviceChargePercent, 15);
  assert.equal(dineInBill.serviceChargeAmount, 150);
  // taxableBase = 1000 + 150 = 1150 -> 5% GST = 57.50 -> Grand Total = 1207.50
  assert.equal(dineInBill.gstAmount, 57.5);
  assert.equal(dineInBill.grandTotal, 1207.5);

  // Delivery never receives dine-in service charge
  const deliveryBill = calculateBill({
    subtotal: 1000,
    deliveryFee: 60,
    packagingFee: 45,
    gstPercent: 5,
    serviceChargePercent: 10,
    orderType: 'delivery',
  });
  assert.equal(deliveryBill.serviceChargeAmount, 0);
  assert.equal(deliveryBill.serviceChargePercent, 0);
  assert.equal(deliveryBill.packagingFee, 45);
  assert.equal(deliveryBill.deliveryFee, 60);

  // 2) validateAndPriceOrder enforces dine-in QR token, cross-tenant rejection, PIN, and payment toggles
  const restWithRules = {
    ...spice,
    isOpen: true,
    packagingFee: 40,
    deliveryFee: 50,
    requireDineInPin: true,
    dineInPin: '4829',
    dineInPayAtTable: true,
    dineInPayAtCounter: false,
    dineInServiceChargePercent: 10,
  };

  // Spoofed raw tableNumber without valid tableToken rejected
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: restWithRules,
        menuItems: seed.menuItems,
        coupons: [],
        tables: seed.tables,
        request: {
          restaurantId: restWithRules.id,
          customerName: 'Riya',
          customerPhone: '9845011122',
          orderType: 'dine_in',
          tableNumber: '99',
          paymentMethod: 'upi_qr',
          dineInPin: '4829',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
      }),
    (err: unknown) => err instanceof OrderValidationError
  );

  // Cross-tenant tableToken rejected
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: restWithRules,
        menuItems: seed.menuItems,
        coupons: [],
        tables: seed.tables,
        request: {
          restaurantId: restWithRules.id,
          customerName: 'Riya',
          customerPhone: '9845011122',
          orderType: 'dine_in',
          tableToken: brewTable.qrToken,
          paymentMethod: 'upi_qr',
          dineInPin: '4829',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
      }),
    (err: unknown) => err instanceof OrderValidationError
  );

  // Wrong Daily Dine-In PIN rejected
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: restWithRules,
        menuItems: seed.menuItems,
        coupons: [],
        tables: seed.tables,
        request: {
          restaurantId: restWithRules.id,
          customerName: 'Riya',
          customerPhone: '9845011122',
          orderType: 'dine_in',
          tableToken: spiceTable.qrToken,
          paymentMethod: 'upi_qr',
          dineInPin: '0000',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
      }),
    (err: unknown) => err instanceof OrderValidationError && err.code === 'INVALID_DINE_IN_PIN'
  );

  // Disabled payment mode (Pay at Counter OFF) rejected with 400 PAYMENT_MODE_DISABLED
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: restWithRules,
        menuItems: seed.menuItems,
        coupons: [],
        tables: seed.tables,
        request: {
          restaurantId: restWithRules.id,
          customerName: 'Riya',
          customerPhone: '9845011122',
          orderType: 'dine_in',
          tableToken: spiceTable.qrToken,
          paymentMethod: 'counter_cash',
          dineInPin: '4829',
          items: [{ menuItemId: spiceItem.id, qty: 1 }],
        },
      }),
    (err: unknown) =>
      err instanceof OrderValidationError &&
      err.status === 400 &&
      err.code === 'PAYMENT_MODE_DISABLED'
  );

  // Valid dine-in order passes with zero delivery/packaging and exact service charge
  const validated = validateAndPriceOrder({
    restaurant: restWithRules,
    menuItems: seed.menuItems,
    coupons: [],
    tables: seed.tables,
    request: {
      restaurantId: restWithRules.id,
      customerName: 'Riya',
      customerPhone: '9845011122',
      orderType: 'dine_in',
      tableToken: spiceTable.qrToken,
      tableNumber: 'SPOOFED-99',
      paymentMethod: 'upi_qr',
      dineInPin: '4829',
      items: [{ menuItemId: spiceItem.id, qty: 1 }],
    },
  });
  assert.equal(validated.deliveryFee, 0);
  assert.equal(validated.packagingFee, 0);
  assert.equal(validated.tableNumber, spiceTable.tableNumber);
  assert.ok((validated.serviceChargeAmount ?? 0) > 0);

  // 3) POST /api/orders local mode: cross-tenant token returns 400, valid token returns ₹0 delivery/packaging
  resetLocalTenantFeatures(spice.id);
  const crossRes = await placeOrderPost(
    makeOrderRequest(
      {
        restaurantId: spice.id,
        orderType: 'dine_in',
        tableToken: brewTable.qrToken,
        customerName: 'Riya Kapoor',
        customerPhone: '9845011122',
        paymentMethod: 'upi_qr',
        items: [{ menuItemId: spiceItem.id, qty: 1 }],
      },
      '198.51.100.21'
    )
  );
  assert.equal(crossRes.status, 400);
  const crossJson = (await crossRes.json()) as { code?: string };
  assert.equal(crossJson.code, 'INVALID_TABLE_TOKEN');

  const validRes = await placeOrderPost(
    makeOrderRequest(
      {
        restaurantId: spice.id,
        orderType: 'dine_in',
        tableToken: spiceTable.qrToken,
        customerName: 'Riya Kapoor',
        customerPhone: '9845011122',
        paymentMethod: 'upi_qr',
        items: [{ menuItemId: spiceItem.id, qty: 1 }],
      },
      '198.51.100.22'
    )
  );
  assert.equal(validRes.status, 200);
  const validJson = (await validRes.json()) as {
    deliveryFee: number;
    packagingFee: number;
    tableNumber: string;
  };
  assert.equal(validJson.deliveryFee, 0);
  assert.equal(validJson.packagingFee, 0);
  assert.equal(validJson.tableNumber, spiceTable.tableNumber);
});

test('dataService soft-disable blocks QR dine-in orders and table mutations while keeping Counter POS and preserving all saved data', () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const spiceItem = seed.menuItems.find((m) => m.restaurantId === spice.id && m.inStock)!;
  const spiceTablesBefore = (seed.tables ?? [])
    .filter((t) => t.restaurantId === spice.id)
    .map((t) => ({ id: t.id, tableNumber: t.tableNumber, qrToken: t.qrToken, isActive: t.isActive }));
  const targetTable = spiceTablesBefore[0];
  const historicalDineInCount = seed.orders.filter(
    (o) => o.restaurantId === spice.id && o.orderType === 'dine_in'
  ).length;
  const pinBefore = spice.dineInPin;
  const requirePinBefore = spice.requireDineInPin;

  const disabledData = {
    ...seed,
    restaurants: seed.restaurants.map((r) =>
      r.id === spice.id ? { ...r, isOpen: true } : r
    ),
    tenantFeatureOverrides: [
      {
        id: 'ovr_sr_dinein_off',
        restaurantId: spice.id,
        tenantId: spice.id,
        featureKey: 'channel_qr_dinein' as const,
        isEnabled: false,
        updatedAt: new Date().toISOString(),
      },
    ],
  };

  const carts: CartByRestaurant = {
    [spice.id]: [
      {
        menuItemId: spiceItem.id,
        restaurantId: spice.id,
        name: spiceItem.name,
        price: spiceItem.price,
        qty: 1,
        isVeg: spiceItem.isVeg,
        imageUrl: spiceItem.imageUrl,
      },
    ],
  };

  const spiceOpen = disabledData.restaurants.find((r) => r.id === spice.id)!;

  // Customer QR dine-in order blocked
  assert.throws(() =>
    dataService.placeOrder(disabledData, carts, {
      restaurant: spiceOpen,
      customerName: 'Vikram',
      customerPhone: '9845011122',
      orderType: 'dine_in',
      tableToken: targetTable.qrToken,
      paymentMethod: 'upi_qr',
    })
  );

  // All 4 table mutations blocked
  assert.throws(() => dataService.createRestaurantTable(disabledData, spice.id, '99'));
  assert.throws(() => dataService.regenerateTableToken(disabledData, spice.id, targetTable.id));
  assert.throws(() => dataService.toggleTableActive(disabledData, spice.id, targetTable.id, false));
  assert.throws(() => dataService.deleteRestaurantTable(disabledData, spice.id, targetTable.id));

  // Counter POS walk-in dine-in order STILL works when QR dine-in is OFF
  const posResult = dataService.createDirectOrder(disabledData, {
    restaurant: spiceOpen,
    items: carts[spice.id],
    orderType: 'dine_in',
    tableNumber: '1',
    paymentMethod: 'counter_cash',
    paymentStatus: 'paid',
  });
  assert.equal(posResult.order.orderType, 'dine_in');
  assert.equal(posResult.order.deliveryFee, 0);
  assert.equal(posResult.order.packagingFee, 0);

  // All tables, exact QR tokens, PIN settings, and historical dine-in orders preserved untouched
  const spiceTablesAfter = (posResult.data.tables ?? [])
    .filter((t) => t.restaurantId === spice.id)
    .map((t) => ({ id: t.id, tableNumber: t.tableNumber, qrToken: t.qrToken, isActive: t.isActive }));
  assert.deepEqual(spiceTablesAfter, spiceTablesBefore);

  const spiceAfter = posResult.data.restaurants.find((r) => r.id === spice.id)!;
  assert.equal(spiceAfter.dineInPin, pinBefore);
  assert.equal(spiceAfter.requireDineInPin, requirePinBefore);

  assert.equal(
    posResult.data.orders.filter((o) => o.restaurantId === spice.id && o.orderType === 'dine_in')
      .length,
    historicalDineInCount + 1
  );

  // Re-enabling channel_qr_dinein lets QR dine-in ordering work again with the original token
  const reenabledData = {
    ...posResult.data,
    tenantFeatureOverrides: [],
  };
  const reenabledOrder = dataService.placeOrder(reenabledData, carts, {
    restaurant: reenabledData.restaurants.find((r) => r.id === spice.id)!,
    customerName: 'Vikram',
    customerPhone: '9845011122',
    orderType: 'dine_in',
    tableToken: targetTable.qrToken,
    paymentMethod: 'upi_qr',
  });
  assert.equal(reenabledOrder.order.tableNumber, targetTable.tableNumber);
  assert.equal(reenabledOrder.order.packagingFee, 0);
  assert.equal(reenabledOrder.order.deliveryFee, 0);
});
