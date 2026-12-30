import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ORDER_PAYLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  OrderValidationError,
  buildSecureTableOrderingUrl,
  createRateLimiter,
  generateDineInPin,
  generatePublicBillToken,
  generateSecureTableToken,
  isValidDineInPin,
  maskPhoneNumber,
  resolveActiveTableByToken,
  sanitizeCookingNote,
  sanitizeCustomerName,
  sanitizeDeliveryAddress,
  sanitizeFeedbackComment,
  sanitizeIndianPhone,
  sanitizeTableNumber,
  sanitizeUpiRef,
  validateAndPriceOrder,
  validateImageUpload,
  validateOrderPayloadLimits,
} from './security';
import { checkDistributedRateLimit } from './rateLimit';
import type { Coupon, MenuItem, Restaurant, RestaurantTable } from '../types';

const BASE_RESTAURANT: Restaurant = {
  id: 'rest_spice',
  slug: 'spice-route',
  name: 'Spice Route Kitchen',
  tagline: 'Modern Indian',
  logoUrl: '',
  bannerUrl: '',
  primaryColor: '#C2410C',
  phone: '+91 98450 00001',
  address: 'Indiranagar, Bengaluru',
  isOpen: true,
  isActive: true,
  deliveryFee: 40,
  packagingFee: 20,
  gstPercent: 5,
  minOrderAmount: 199,
  upiId: 'spiceroute@okaxis',
  upiQrImageUrl: '',
  paymentModes: { upi_qr: true, pay_at_counter: true },
  loyaltyPercent: 5,
  loyaltyEnabled: true,
  openingTime: '11:00',
  closingTime: '23:00',
  overrideHours: false,
  createdAt: '2026-12-01T00:00:00Z',
};

const BASE_MENU: MenuItem[] = [
  {
    id: 'dish_biryani',
    restaurantId: 'rest_spice',
    categoryId: 'cat_mains',
    name: 'Subz Dum Biryani',
    description: 'Fragrant basmati',
    price: 280,
    imageUrl: '',
    isVeg: true,
    inStock: true,
    variants: [
      { name: 'Half', price: 180 },
      { name: 'Full', price: 320 },
    ],
    addons: [
      { name: 'Mirchi ka Salan', price: 40 },
      { name: 'Burhani Raita', price: 35 },
    ],
  },
  {
    id: 'dish_sold_out',
    restaurantId: 'rest_spice',
    categoryId: 'cat_mains',
    name: 'Special Haleem',
    description: 'Sold out dish',
    price: 350,
    imageUrl: '',
    isVeg: false,
    inStock: false,
  },
  {
    id: 'dish_other_tenant',
    restaurantId: 'rest_cafe',
    categoryId: 'cat_coffee',
    name: 'Flat White',
    description: 'From another restaurant',
    price: 210,
    imageUrl: '',
    isVeg: true,
    inStock: true,
  },
];

const BASE_COUPONS: Coupon[] = [
  {
    id: 'cpn_1',
    restaurantId: 'rest_spice',
    code: 'WELCOME20',
    discountType: 'percent',
    value: 20,
    minOrderAmount: 200,
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'cpn_other',
    restaurantId: 'rest_cafe',
    code: 'CAFE50',
    discountType: 'flat',
    value: 50,
    minOrderAmount: 100,
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
];

const BASE_TABLES: RestaurantTable[] = [
  {
    id: 'tbl_sr_1',
    restaurantId: 'rest_spice',
    tableNumber: '1',
    qrToken: 'srT1x7Kp4mNv9qWz',
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'tbl_sr_4',
    restaurantId: 'rest_spice',
    tableNumber: '4',
    qrToken: 'srT4g6Nt2qCv7kPm',
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'tbl_sr_disabled',
    restaurantId: 'rest_spice',
    tableNumber: '9',
    qrToken: 'srT9d1sAbL3dT0kN',
    isActive: false,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'tbl_cafe_1',
    restaurantId: 'rest_cafe',
    tableNumber: '1',
    qrToken: 'bcT1f5Qx9wJm2nKs',
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
];

const OPEN_TIME = new Date('2026-12-28T13:00:00'); // 1:00 PM local
const CLOSED_TIME = new Date('2026-12-28T03:00:00'); // 3:00 AM local

describe('Order validation & anti-tampering', () => {
  it('recomputes authoritative subtotal, variant, add-ons, coupon, GST, loyalty, and grand total', () => {
    const result = validateAndPriceOrder({
      restaurant: BASE_RESTAURANT,
      menuItems: BASE_MENU,
      coupons: BASE_COUPONS,
      availableLoyaltyBalance: 50,
      now: OPEN_TIME,
      request: {
        restaurantId: 'rest_spice',
        customerName: 'Aarav Mehta',
        customerPhone: '+91 98450 12345',
        deliveryAddress: '12th Main, Indiranagar, Bengaluru',
        orderType: 'delivery',
        paymentMethod: 'upi_qr',
        upiRef: 'UTR123456',
        couponCode: 'welcome20',
        loyaltyRedeemed: 30,
        items: [
          {
            menuItemId: 'dish_biryani',
            qty: 1,
            selectedVariantName: 'Full',
            selectedAddonNames: ['Burhani Raita'],
            cookingNote: 'Less spicy please',
          },
        ],
      },
    });

    // Full (320) + Burhani Raita (35) = 355
    assert.equal(result.subtotal, 355);
    // 20% of 355 = 71
    assert.equal(result.discountAmount, 71);
    assert.equal(result.couponCode, 'WELCOME20');
    // Discounted subtotal = 284 + 20 pkg + 40 del = 344; GST 5% = 17.20; Pre-loyalty = 361.20
    assert.equal(result.packagingFee, 20);
    assert.equal(result.deliveryFee, 40);
    assert.equal(result.gstAmount, 17.2);
    assert.equal(result.loyaltyRedeemed, 30);
    assert.equal(result.grandTotal, 331.2);
    // Loyalty earned = 5% of discounted subtotal (284) = 14.20
    assert.equal(result.loyaltyEarned, 14.2);
    // Public order status is always forced server-side
    assert.equal(result.status, 'pending');
    assert.equal(result.paymentStatus, 'pending_verification');
    assert.equal(result.customerPhone, '9845012345');
  });

  it('rejects client price tampering on item price and grand total', () => {
    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_biryani', qty: 1, submittedPrice: 1 }],
          },
        }),
      (err: unknown) => err instanceof OrderValidationError && err.code === 'PRICE_TAMPERING'
    );

    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            submittedGrandTotal: 10,
            items: [{ menuItemId: 'dish_biryani', qty: 1 }],
          },
        }),
      (err: unknown) => err instanceof OrderValidationError && err.code === 'TOTAL_TAMPERING'
    );
  });

  it('rejects attempts to mark public orders as paid', () => {
    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'upi_qr',
            paymentStatus: 'paid',
            items: [{ menuItemId: 'dish_biryani', qty: 1 }],
          },
        }),
      (err: unknown) =>
        err instanceof OrderValidationError && err.code === 'PAYMENT_STATUS_TAMPERING'
    );
  });

  it('rejects out-of-stock dishes, cross-tenant dishes, and invalid quantities', () => {
    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_sold_out', qty: 1 }],
          },
        }),
      (err: unknown) => err instanceof OrderValidationError && err.code === 'OUT_OF_STOCK'
    );

    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_other_tenant', qty: 1 }],
          },
        }),
      (err: unknown) =>
        err instanceof OrderValidationError && err.code === 'CROSS_TENANT_OR_MISSING_ITEM'
    );

    for (const badQty of [0, -2, 1.5, 99]) {
      assert.throws(
        () =>
          validateAndPriceOrder({
            restaurant: BASE_RESTAURANT,
            menuItems: BASE_MENU,
            coupons: BASE_COUPONS,
            now: OPEN_TIME,
            request: {
              restaurantId: 'rest_spice',
              customerName: 'Aarav',
              customerPhone: '9845012345',
              orderType: 'pickup',
              paymentMethod: 'counter_cash',
              items: [{ menuItemId: 'dish_biryani', qty: badQty }],
            },
          }),
        (err: unknown) => err instanceof OrderValidationError && err.code === 'INVALID_QTY'
      );
    }
  });

  it('rejects orders when restaurant is inactive or outside kitchen hours', () => {
    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: { ...BASE_RESTAURANT, isActive: false },
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_biryani', qty: 1 }],
          },
        }),
      (err: unknown) => err instanceof OrderValidationError && err.code === 'RESTAURANT_INACTIVE'
    );

    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: CLOSED_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_biryani', qty: 1 }],
          },
        }),
      (err: unknown) => err instanceof OrderValidationError && err.code === 'KITCHEN_CLOSED'
    );
  });

  it('ignores cross-tenant coupons and caps loyalty redemption at available balance', () => {
    const result = validateAndPriceOrder({
      restaurant: BASE_RESTAURANT,
      menuItems: BASE_MENU,
      coupons: BASE_COUPONS,
      tables: BASE_TABLES,
      availableLoyaltyBalance: 15,
      now: OPEN_TIME,
      request: {
        restaurantId: 'rest_spice',
        customerName: 'Priya',
        customerPhone: '9845012345',
        orderType: 'dine_in',
        tableToken: 'srT4g6Nt2qCv7kPm',
        paymentMethod: 'counter_cash',
        couponCode: 'CAFE50',
        loyaltyRedeemed: 200,
        items: [{ menuItemId: 'dish_biryani', qty: 1 }],
      },
    });

    assert.equal(result.discountAmount, 0);
    assert.equal(result.couponCode, undefined);
    assert.equal(result.loyaltyRedeemed, 15);
    assert.equal(result.deliveryFee, 0);
    assert.equal(result.tableNumber, '4');
    assert.equal(result.paymentStatus, 'unpaid');
  });
});

describe('Tamper-proof table QR security', () => {
  it('resolves valid tableToken to authoritative table and ignores spoofed client tableNumber', () => {
    const result = validateAndPriceOrder({
      restaurant: BASE_RESTAURANT,
      menuItems: BASE_MENU,
      coupons: BASE_COUPONS,
      tables: BASE_TABLES,
      now: OPEN_TIME,
      request: {
        restaurantId: 'rest_spice',
        customerName: 'Ananya',
        customerPhone: '9845012345',
        orderType: 'dine_in',
        tableToken: 'srT1x7Kp4mNv9qWz',
        tableNumber: '2', // attempted spoof — must be ignored
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: 'dish_biryani', qty: 1 }],
      },
    });

    assert.equal(result.tableNumber, '1');
    assert.equal(result.deliveryFee, 0);
  });

  it('rejects missing, tampered, disabled, and cross-restaurant table tokens', () => {
    // Missing token
    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          tables: BASE_TABLES,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Ananya',
            customerPhone: '9845012345',
            orderType: 'dine_in',
            tableNumber: '2',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_biryani', qty: 1 }],
          },
        }),
      (err: unknown) =>
        err instanceof OrderValidationError && err.code === 'MISSING_TABLE_TOKEN'
    );

    // Wrong / tampered / disabled / cross-tenant tokens
    for (const badToken of [
      'fakeToken1234567',
      'srT9d1sAbL3dT0kN', // disabled table
      'bcT1f5Qx9wJm2nKs', // belongs to rest_cafe
    ]) {
      assert.throws(
        () =>
          validateAndPriceOrder({
            restaurant: BASE_RESTAURANT,
            menuItems: BASE_MENU,
            coupons: BASE_COUPONS,
            tables: BASE_TABLES,
            now: OPEN_TIME,
            request: {
              restaurantId: 'rest_spice',
              customerName: 'Ananya',
              customerPhone: '9845012345',
              orderType: 'dine_in',
              tableToken: badToken,
              paymentMethod: 'counter_cash',
              items: [{ menuItemId: 'dish_biryani', qty: 1 }],
            },
          }),
        (err: unknown) =>
          err instanceof OrderValidationError && err.code === 'INVALID_TABLE_TOKEN'
      );
    }
  });

  it('enforces 4-digit Dine-in PIN when requireDineInPin is enabled', () => {
    const pinProtectedRestaurant: Restaurant = {
      ...BASE_RESTAURANT,
      requireDineInPin: true,
      dineInPin: '4829',
    };

    for (const badPin of [undefined, '', '123', '9999']) {
      assert.throws(
        () =>
          validateAndPriceOrder({
            restaurant: pinProtectedRestaurant,
            menuItems: BASE_MENU,
            coupons: BASE_COUPONS,
            tables: BASE_TABLES,
            now: OPEN_TIME,
            request: {
              restaurantId: 'rest_spice',
              customerName: 'Ananya',
              customerPhone: '9845012345',
              orderType: 'dine_in',
              tableToken: 'srT1x7Kp4mNv9qWz',
              dineInPin: badPin,
              paymentMethod: 'counter_cash',
              items: [{ menuItemId: 'dish_biryani', qty: 1 }],
            },
          }),
        (err: unknown) =>
          err instanceof OrderValidationError && err.code === 'INVALID_DINE_IN_PIN'
      );
    }

    const ok = validateAndPriceOrder({
      restaurant: pinProtectedRestaurant,
      menuItems: BASE_MENU,
      coupons: BASE_COUPONS,
      tables: BASE_TABLES,
      now: OPEN_TIME,
      request: {
        restaurantId: 'rest_spice',
        customerName: 'Ananya',
        customerPhone: '9845012345',
        orderType: 'dine_in',
        tableToken: 'srT1x7Kp4mNv9qWz',
        dineInPin: '4829',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: 'dish_biryani', qty: 1 }],
      },
    });
    assert.equal(ok.tableNumber, '1');
  });

  it('generates secure random tokens, 4-digit PINs, and ?t= URLs cleanly', () => {
    const t1 = generateSecureTableToken(16);
    const t2 = generateSecureTableToken(16);
    assert.match(t1, /^[A-Za-z0-9]{16}$/);
    assert.notEqual(t1, t2);

    const pin = generateDineInPin();
    assert.equal(isValidDineInPin(pin), true);

    assert.equal(
      buildSecureTableOrderingUrl('https://thalidesk.in/', 'spice-route', 'srT1x7Kp4mNv9qWz'),
      'https://thalidesk.in/r/spice-route?t=srT1x7Kp4mNv9qWz'
    );

    assert.equal(
      resolveActiveTableByToken({
        tables: BASE_TABLES,
        restaurantId: 'rest_spice',
        tableToken: 'srT4g6Nt2qCv7kPm',
      })?.tableNumber,
      '4'
    );
    assert.equal(
      resolveActiveTableByToken({
        tables: BASE_TABLES,
        restaurantId: 'rest_cafe',
        tableToken: 'srT4g6Nt2qCv7kPm',
      }),
      null
    );
  });
});

describe('Input sanitization', () => {
  it('strips control characters, normalizes whitespace, and enforces max lengths', () => {
    assert.equal(sanitizeCustomerName('  Rohan\u0000\u0007   Kapoor  '), 'Rohan Kapoor');
    assert.equal(sanitizeCustomerName('A'.repeat(150)).length, 80);
    assert.equal(sanitizeIndianPhone('+91 98450-12345'), '9845012345');
    assert.equal(sanitizeIndianPhone('09845012345'), '9845012345');
    assert.equal(sanitizeCookingNote('No\n\ronion\u0000garlic').length <= 180, true);
    assert.equal(sanitizeUpiRef('4123<script>alert(1)</script>'), '4123scriptalert1/script');
    assert.equal(sanitizeTableNumber('T-12;$!'), 'T-12');
    assert.equal(sanitizeFeedbackComment('Great\nfood!').includes('\n'), true);
    assert.equal(sanitizeDeliveryAddress('12th Main\u0000Bengaluru'), '12th Main Bengaluru');
  });
});

describe('Rate limiter', () => {
  it('allows up to maxRequests per window and returns retryAfterSeconds when exceeded', () => {
    const limiter = createRateLimiter({ maxRequests: 5, windowMs: 10 * 60 * 1000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      const res = limiter.check('ip:1.2.3.4', t0 + i * 1000);
      assert.equal(res.allowed, true);
      assert.equal(res.remaining, 5 - (i + 1));
    }

    const blocked = limiter.check('ip:1.2.3.4', t0 + 6000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterSeconds > 0);

    // Separate IP is unaffected
    const otherIp = limiter.check('ip:5.6.7.8', t0 + 6000);
    assert.equal(otherIp.allowed, true);

    // Allowed again after sliding window expires
    const afterWindow = limiter.check('ip:1.2.3.4', t0 + 10 * 60 * 1000 + 1);
    assert.equal(afterWindow.allowed, true);
  });
});

describe('Image upload validation', () => {
  it('accepts JPG, PNG, and WebP up to 3 MB', () => {
    assert.deepEqual(
      validateImageUpload({ mimeType: 'image/jpeg', size: 500_000, fileName: 'dish.jpg' }),
      { valid: true, extension: 'jpg', error: null }
    );
    assert.deepEqual(
      validateImageUpload({ mimeType: 'image/png', size: MAX_UPLOAD_BYTES, fileName: 'logo.png' }),
      { valid: true, extension: 'png', error: null }
    );
    assert.deepEqual(
      validateImageUpload({ mimeType: 'image/webp', size: 120_000, fileName: 'banner.webp' }),
      { valid: true, extension: 'webp', error: null }
    );
  });

  it('blocks SVG, HTML, GIF, scripts, oversized files, and path traversal filenames', () => {
    assert.equal(
      validateImageUpload({ mimeType: 'image/svg+xml', size: 1000, fileName: 'xss.svg' }).valid,
      false
    );
    assert.equal(
      validateImageUpload({ mimeType: 'text/html', size: 1000, fileName: 'evil.html' }).valid,
      false
    );
    assert.equal(
      validateImageUpload({ mimeType: 'image/gif', size: 1000, fileName: 'anim.gif' }).valid,
      false
    );
    assert.equal(
      validateImageUpload({ mimeType: 'image/jpeg', size: 1000, fileName: 'shell.php' }).valid,
      false
    );
    assert.equal(
      validateImageUpload({ mimeType: 'image/png', size: MAX_UPLOAD_BYTES + 1, fileName: 'big.png' })
        .valid,
      false
    );
    assert.equal(
      validateImageUpload({ mimeType: 'image/png', size: 1000, fileName: '../evil.png' }).valid,
      false
    );
  });
});

describe('Pre-push anti-hack & high-scale readiness', () => {
  it('rejects oversized order payloads (> 50 KB), > 50 items, and qty > 25 while allowing boundary values', () => {
    assert.equal(MAX_ORDER_PAYLOAD_BYTES, 50 * 1024);

    const okBoundary = validateOrderPayloadLimits(MAX_ORDER_PAYLOAD_BYTES, [
      { menuItemId: 'dish_biryani', qty: 25 },
    ]);
    assert.deepEqual(okBoundary, { ok: true });

    const oversized = validateOrderPayloadLimits(MAX_ORDER_PAYLOAD_BYTES + 1, [
      { menuItemId: 'dish_biryani', qty: 1 },
    ]);
    assert.equal(oversized.ok, false);
    if (!oversized.ok) {
      assert.equal(oversized.status, 413);
      assert.equal(oversized.code, 'PAYLOAD_TOO_LARGE');
    }

    const tooManyItems = validateOrderPayloadLimits(
      1024,
      Array.from({ length: 51 }, (_, i) => ({ menuItemId: `item_${i}`, qty: 1 }))
    );
    assert.equal(tooManyItems.ok, false);
    if (!tooManyItems.ok) {
      assert.equal(tooManyItems.status, 400);
      assert.equal(tooManyItems.code, 'TOO_MANY_ITEMS');
    }

    const qtyTooHigh = validateOrderPayloadLimits(512, [
      { menuItemId: 'dish_biryani', qty: 26 },
    ]);
    assert.equal(qtyTooHigh.ok, false);
    if (!qtyTooHigh.ok) {
      assert.equal(qtyTooHigh.status, 400);
      assert.equal(qtyTooHigh.code, 'INVALID_QTY');
    }

    assert.throws(
      () =>
        validateAndPriceOrder({
          restaurant: BASE_RESTAURANT,
          menuItems: BASE_MENU,
          coupons: BASE_COUPONS,
          now: OPEN_TIME,
          request: {
            restaurantId: 'rest_spice',
            customerName: 'Aarav',
            customerPhone: '9845012345',
            orderType: 'pickup',
            paymentMethod: 'counter_cash',
            items: [{ menuItemId: 'dish_biryani', qty: 26 }],
          },
        }),
      (err: unknown) => err instanceof OrderValidationError && err.code === 'INVALID_QTY'
    );
  });

  it('masks customer phone numbers cleanly on public bill views', () => {
    assert.equal(maskPhoneNumber('+91 98450 54321'), '******4321');
    assert.equal(maskPhoneNumber('9845054321'), '******4321');
    assert.equal(maskPhoneNumber('09845054321'), '******4321');
    assert.equal(maskPhoneNumber('123456'), '**3456');
    assert.equal(maskPhoneNumber('12'), '');
    assert.equal(maskPhoneNumber(''), '');
    assert.equal(maskPhoneNumber(undefined), '');
  });

  it('generates cryptographically random non-sequential public_bill_token values', () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const token = generatePublicBillToken();
      assert.match(token, /^[0-9a-f]{32}$/);
      assert.equal(token.startsWith('ORD-'), false);
      tokens.add(token);
    }
    assert.equal(tokens.size, 20);
  });

  it('uses in-memory fallback when Upstash env vars are absent and recovers gracefully when Upstash fails', async () => {
    const origUrl = process.env.UPSTASH_REDIS_REST_URL;
    const origToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    try {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;

      const memoryFallback = createRateLimiter({ maxRequests: 2, windowMs: 60_000 });
      const r1 = await checkDistributedRateLimit({
        key: 'ip:10.0.0.1',
        prefix: 'orders',
        maxRequests: 2,
        windowMs: 60_000,
        fallbackLimiter: memoryFallback,
        nowMs: 10_000,
      });
      assert.equal(r1.backend, 'memory');
      assert.equal(r1.allowed, true);
      assert.equal(r1.remaining, 1);

      // Simulate configured Upstash succeeding
      process.env.UPSTASH_REDIS_REST_URL = 'https://example-redis.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token-value';
      const upstashOk = await checkDistributedRateLimit({
        key: 'ip:10.0.0.2',
        prefix: 'orders',
        maxRequests: 5,
        windowMs: 60_000,
        fallbackLimiter: createRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
        nowMs: 20_000,
        fetchImpl: (async () =>
          new Response(
            JSON.stringify([{ result: 0 }, { result: 1 }, { result: 3 }, { result: 1 }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )) as typeof fetch,
      });
      assert.equal(upstashOk.backend, 'upstash');
      assert.equal(upstashOk.allowed, true);
      assert.equal(upstashOk.remaining, 2);

      // Simulate Upstash blocking once count > maxRequests
      const upstashBlocked = await checkDistributedRateLimit({
        key: 'ip:10.0.0.2',
        prefix: 'orders',
        maxRequests: 5,
        windowMs: 60_000,
        fallbackLimiter: createRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
        nowMs: 21_000,
        fetchImpl: (async () =>
          new Response(
            JSON.stringify([{ result: 0 }, { result: 1 }, { result: 6 }, { result: 1 }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )) as typeof fetch,
      });
      assert.equal(upstashBlocked.backend, 'upstash');
      assert.equal(upstashBlocked.allowed, false);
      assert.equal(upstashBlocked.remaining, 0);

      // Simulate Upstash network outage -> graceful fallback to in-memory limiter
      const fallbackAfterOutage = await checkDistributedRateLimit({
        key: 'ip:10.0.0.3',
        prefix: 'orders',
        maxRequests: 5,
        windowMs: 60_000,
        fallbackLimiter: createRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
        nowMs: 22_000,
        fetchImpl: (async () => {
          throw new Error('ECONNRESET');
        }) as typeof fetch,
      });
      assert.equal(fallbackAfterOutage.backend, 'memory');
      assert.equal(fallbackAfterOutage.allowed, true);
    } finally {
      if (origUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = origUrl;
      if (origToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = origToken;
    }
  });
});
