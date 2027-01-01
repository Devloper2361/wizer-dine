import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatScheduledSlotLabel,
  generatePickupCode,
  generatePickupSlots,
  isValidPickupCode,
  normalizePickupConfig,
  validateScheduledPickupSlot,
} from './pickupSlots';
import { validateAndPriceOrder, OrderValidationError } from './security';
import {
  buildWhatsAppEBillMessage,
  buildWhatsAppOrderSummaryMessage,
} from './billing';
import { createSeedData } from '../data/seed';
import { dataService } from '../services/dataService';
import type { CartByRestaurant } from '../types';

test('pickupSlots generates IST slots respecting prep buffer and kitchen hours', () => {
  // 2026-12-30T10:00:00Z === 15:30 IST
  const now = new Date('2026-12-30T10:00:00.000Z');
  const groups = generatePickupSlots({
    openingTime: '11:00',
    closingTime: '22:00',
    estimatedPickupMins: 25,
    slotIntervalMins: 30,
    maxDaysAhead: 1,
    now,
  });

  assert.equal(groups.length, 2);
  assert.equal(groups[0].dayLabel, 'Today');
  assert.equal(groups[1].dayLabel, 'Tomorrow');
  // 15:30 + 25m = 15:55 -> rounded up to 30m grid = 16:00 (4:00 PM)
  assert.equal(groups[0].slots[0].label, '4:00 PM');
  assert.equal(groups[0].slots[0].time24, '16:00');
  // Tomorrow starts at opening time 11:00 AM
  assert.equal(groups[1].slots[0].label, '11:00 AM');
});

test('validateScheduledPickupSlot accepts valid slot and rejects past, off-hours, and out-of-range', () => {
  const now = new Date('2026-12-30T10:00:00.000Z'); // 15:30 IST
  const groups = generatePickupSlots({
    openingTime: '11:00',
    closingTime: '22:00',
    estimatedPickupMins: 20,
    slotIntervalMins: 30,
    maxDaysAhead: 2,
    now,
  });
  const validSlot = groups[0].slots[1];
  const ok = validateScheduledPickupSlot({
    openingTime: '11:00',
    closingTime: '22:00',
    estimatedPickupMins: 20,
    slotIntervalMins: 30,
    maxDaysAhead: 2,
    scheduledForIso: validSlot.iso,
    now,
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.normalizedIso, validSlot.iso);
  }

  // Past slot
  const past = validateScheduledPickupSlot({
    openingTime: '11:00',
    closingTime: '22:00',
    estimatedPickupMins: 20,
    slotIntervalMins: 30,
    maxDaysAhead: 2,
    scheduledForIso: '2026-12-30T08:00:00.000Z',
    now,
  });
  assert.equal(past.valid, false);
  if (!past.valid) {
    assert.equal(past.code, 'INVALID_SCHEDULE_SLOT');
  }

  // Outside kitchen hours (03:00 IST)
  const offHours = validateScheduledPickupSlot({
    openingTime: '11:00',
    closingTime: '22:00',
    estimatedPickupMins: 20,
    slotIntervalMins: 30,
    maxDaysAhead: 2,
    scheduledForIso: '2026-12-30T21:30:00.000Z', // 03:00 IST next day
    now,
  });
  assert.equal(offHours.valid, false);

  // Beyond maxDaysAhead
  const tooFar = validateScheduledPickupSlot({
    openingTime: '11:00',
    closingTime: '22:00',
    estimatedPickupMins: 20,
    slotIntervalMins: 30,
    maxDaysAhead: 1,
    scheduledForIso: '2027-01-05T10:00:00.000Z',
    now,
  });
  assert.equal(tooFar.valid, false);

  // Malformed timestamp
  const bad = validateScheduledPickupSlot({
    scheduledForIso: 'not-a-date',
    now,
  });
  assert.equal(bad.valid, false);
});

test('generatePickupCode produces valid PK-XXXX verification codes and normalizes config', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = generatePickupCode();
    assert.equal(isValidPickupCode(code), true);
    assert.match(code, /^PK-[A-Z0-9]{4}$/);
  }
  assert.equal(isValidPickupCode('BAD'), false);
  assert.equal(isValidPickupCode('PK-12'), false);

  const normalized = normalizePickupConfig({
    estimatedPickupMins: 999,
    allowScheduledPreorders: true,
    preorderSlotIntervalMins: 22 as never,
    preorderMaxDaysAhead: 99,
    pickupInstructions: '  Counter B near gate  ',
  });
  assert.equal(normalized.estimatedPickupMins, 120);
  assert.equal(normalized.preorderSlotIntervalMins, 30);
  assert.equal(normalized.preorderMaxDaysAhead, 7);
  assert.equal(normalized.pickupInstructions, 'Counter B near gate');
});

test('validateAndPriceOrder enforces pickup rules, closed pre-order bypass, and server PK-XXXX code', () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const item = seed.menuItems.find((m) => m.restaurantId === spice.id && m.inStock)!;

  const closedRestaurant = {
    ...spice,
    isOpen: false,
    overrideHours: false,
    allowScheduledPreorders: true,
  };

  const slots = generatePickupSlots({
    openingTime: closedRestaurant.openingTime,
    closingTime: closedRestaurant.closingTime,
    estimatedPickupMins: closedRestaurant.estimatedPickupMins,
    slotIntervalMins: closedRestaurant.preorderSlotIntervalMins,
    maxDaysAhead: closedRestaurant.preorderMaxDaysAhead,
  });
  const futureSlotIso = slots[slots.length - 1].slots[0].iso;

  // ASAP pickup when closed must be blocked
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: closedRestaurant,
        menuItems: seed.menuItems,
        coupons: [],
        request: {
          restaurantId: closedRestaurant.id,
          customerName: 'Aarav',
          customerPhone: '9845011122',
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: item.id, qty: 1 }],
        },
      }),
    (err: unknown) => err instanceof OrderValidationError
  );

  // Scheduled pre-order pickup when closed must succeed with deliveryFee = 0 and PK-XXXX
  const validated = validateAndPriceOrder({
    restaurant: closedRestaurant,
    menuItems: seed.menuItems,
    coupons: [],
    request: {
      restaurantId: closedRestaurant.id,
      customerName: 'Aarav',
      customerPhone: '9845011122',
      orderType: 'pickup',
      isScheduled: true,
      scheduledFor: futureSlotIso,
      paymentMethod: 'counter_cash',
      items: [{ menuItemId: item.id, qty: 1 }],
    },
  });
  assert.equal(validated.orderType, 'pickup');
  assert.equal(validated.deliveryFee, 0);
  assert.equal(validated.isScheduled, true);
  assert.equal(validated.scheduledFor, futureSlotIso);
  assert.equal(isValidPickupCode(validated.pickupCode || ''), true);

  // Restaurant with scheduled pre-orders disabled rejects scheduled pickup
  const noPreorderRest = { ...spice, isOpen: true, allowScheduledPreorders: false };
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: noPreorderRest,
        menuItems: seed.menuItems,
        coupons: [],
        request: {
          restaurantId: noPreorderRest.id,
          customerName: 'Aarav',
          customerPhone: '9845011122',
          orderType: 'pickup',
          isScheduled: true,
          scheduledFor: futureSlotIso,
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: item.id, qty: 1 }],
        },
      }),
    (err: unknown) => err instanceof OrderValidationError && err.code === 'PREORDERS_DISABLED'
  );
});

test('channel_takeaway soft-disable blocks new pickup orders while isolating tenants and preserving history', () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const brew = seed.restaurants.find((r) => r.id === 'rest_brew_crumb')!;
  const spiceItem = seed.menuItems.find((m) => m.restaurantId === spice.id && m.inStock)!;
  const brewItem = seed.menuItems.find((m) => m.restaurantId === brew.id && m.inStock)!;

  const historicalPickupCount = seed.orders.filter(
    (o) => o.restaurantId === spice.id && o.orderType === 'pickup'
  ).length;
  assert.ok(historicalPickupCount >= 1);

  const disabledData = {
    ...seed,
    restaurants: seed.restaurants.map((r) =>
      r.id === spice.id || r.id === brew.id ? { ...r, isOpen: true } : r
    ),
    tenantFeatureOverrides: [
      {
        id: 'ovr_sr_takeaway_off',
        restaurantId: spice.id,
        tenantId: spice.id,
        featureKey: 'channel_takeaway' as const,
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
    [brew.id]: [
      {
        menuItemId: brewItem.id,
        restaurantId: brew.id,
        name: brewItem.name,
        price: brewItem.price,
        qty: 1,
        isVeg: brewItem.isVeg,
        imageUrl: brewItem.imageUrl,
      },
    ],
  };

  // Spice Route pickup blocked in placeOrder and createDirectOrder
  assert.throws(() =>
    dataService.placeOrder(disabledData, carts, {
      restaurant: disabledData.restaurants.find((r) => r.id === spice.id)!,
      customerName: 'Riya',
      customerPhone: '9845011122',
      orderType: 'pickup',
      paymentMethod: 'counter_cash',
    })
  );

  assert.throws(() =>
    dataService.createDirectOrder(disabledData, {
      restaurant: disabledData.restaurants.find((r) => r.id === spice.id)!,
      items: carts[spice.id],
      orderType: 'pickup',
      paymentMethod: 'counter_cash',
      paymentStatus: 'paid',
    })
  );

  // Historical pickup orders remain untouched for Spice Route
  assert.equal(
    disabledData.orders.filter(
      (o) => o.restaurantId === spice.id && o.orderType === 'pickup'
    ).length,
    historicalPickupCount
  );

  // Brew & Crumb remains unaffected (strict tenant isolation)
  const brewResult = dataService.placeOrder(disabledData, carts, {
    restaurant: disabledData.restaurants.find((r) => r.id === brew.id)!,
    customerName: 'Kabir',
    customerPhone: '9845099988',
    orderType: 'pickup',
    paymentMethod: 'counter_cash',
  });
  assert.equal(brewResult.order.orderType, 'pickup');
  assert.equal(brewResult.order.deliveryFee, 0);
  assert.equal(isValidPickupCode(brewResult.order.pickupCode || ''), true);
});

test('WhatsApp summaries and e-Bills include pickup code and pre-order slot label', () => {
  const slotIso = '2026-12-30T14:00:00.000Z'; // 7:30 PM IST
  const formatted = formatScheduledSlotLabel(slotIso);
  assert.ok(formatted.includes('7:30 PM'));

  const summary = buildWhatsAppOrderSummaryMessage({
    orderId: 'ORD-TEST-PK',
    restaurantName: 'The Spice Route',
    customerName: 'Ananya',
    orderType: 'pickup',
    pickupCode: 'PK-4829',
    isScheduled: true,
    scheduledFor: slotIso,
    items: [{ name: 'Paneer Tikka', qty: 1, price: 320 }],
    grandTotal: 356,
    paymentMethod: 'counter_cash',
  });
  assert.ok(summary.includes('PK-4829'));
  assert.ok(summary.includes('PRE-ORDER'));

  const ebill = buildWhatsAppEBillMessage({
    orderId: 'ORD-TEST-PK',
    restaurantName: 'The Spice Route',
    orderType: 'pickup',
    pickupCode: 'PK-4829',
    isScheduled: true,
    scheduledFor: slotIso,
    customerName: 'Ananya',
    items: [{ menuItemId: 'm1', name: 'Paneer Tikka', qty: 1, price: 320, isVeg: true }],
    grandTotal: 356,
    paymentStatus: 'paid',
    billUrl: 'https://thalidesk.in/bill/ORD-TEST-PK',
  });
  assert.ok(ebill.includes('PK-4829'));
  assert.ok(ebill.includes('PRE-ORDER'));
});
