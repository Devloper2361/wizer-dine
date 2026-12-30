import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBill,
  buildWhatsAppOrderSummaryMessage,
} from './billing';
import {
  buildCartLineKey,
  buildCustomerCrmList,
  buildWhatsAppOfferUrl,
  computeCustomizedUnitPrice,
  formatCustomizationSummary,
  getCustomerProfileByPhone,
  getStoreAvailability,
  isSafeExternalUrl,
  isWithinKitchenHours,
  normalizeCouponCode,
  pickUpsellItems,
  validateAndCalculateCoupon,
} from './growth';
import { buildCustomersCsv } from './csv';
import type { Category, Coupon, MenuItem, Order } from '../types';

describe('Growth & Retention Pack logic', () => {
  it('computes customized dish unit price and unique cart line keys', () => {
    const unit = computeCustomizedUnitPrice(
      299,
      { name: 'Full', price: 389 },
      [
        { name: 'Extra Cheese', price: 40 },
        { name: 'Garlic Dip', price: 25 },
      ]
    );
    assert.equal(unit, 454);

    const k1 = buildCartLineKey({
      menuItemId: 'item_biryani',
      selectedVariant: { name: 'Half', price: 249 },
      selectedAddons: [{ name: 'Extra Raita', price: 30 }],
      cookingNote: 'Less spicy',
    });
    const k2 = buildCartLineKey({
      menuItemId: 'item_biryani',
      selectedVariant: { name: 'Full', price: 389 },
      selectedAddons: [{ name: 'Extra Raita', price: 30 }],
      cookingNote: 'Less spicy',
    });
    const plain = buildCartLineKey({ menuItemId: 'item_naan' });

    assert.notEqual(k1, k2);
    assert.equal(plain, 'item_naan');
    assert.equal(
      formatCustomizationSummary({
        selectedVariant: { name: 'Full', price: 389 },
        selectedAddons: [{ name: 'Extra Raita', price: 30 }],
        cookingNote: 'Jain',
      }),
      'Full · + Extra Raita · Note: Jain'
    );
  });

  it('validates percent & flat coupons with minOrderAmount and subtotal cap', () => {
    const pctCoupon: Coupon = {
      id: 'c1',
      restaurantId: 'r1',
      code: normalizeCouponCode(' spice 10! '),
      discountType: 'percent',
      value: 10,
      minOrderAmount: 300,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    assert.equal(pctCoupon.code, 'SPICE10');

    const tooLow = validateAndCalculateCoupon(pctCoupon, 200);
    assert.equal(tooLow.valid, false);
    assert.equal(tooLow.discount, 0);

    const ok = validateAndCalculateCoupon(pctCoupon, 500);
    assert.equal(ok.valid, true);
    assert.equal(ok.discount, 50);

    const bigFlat: Coupon = {
      ...pctCoupon,
      id: 'c2',
      code: 'FLAT999',
      discountType: 'flat',
      value: 999,
      minOrderAmount: 0,
    };
    const capped = validateAndCalculateCoupon(bigFlat, 250);
    assert.equal(capped.valid, true);
    assert.equal(capped.discount, 250);

    const paused: Coupon = { ...pctCoupon, isActive: false };
    assert.equal(validateAndCalculateCoupon(paused, 500).valid, false);
  });

  it('calculates GST after coupon discount and loyalty deduction after tax', () => {
    const bill = calculateBill({
      subtotal: 500,
      discountAmount: 50,
      packagingFee: 20,
      deliveryFee: 30,
      gstPercent: 5,
      orderType: 'delivery',
      loyaltyRedeemed: 25,
      loyaltyPercent: 5,
    });
    // discountedSubtotal = 450, taxableBase = 450 + 20 + 30 = 500, gst = 25, total pre-loyalty = 525, after loyalty = 500
    assert.equal(bill.discountAmount, 50);
    assert.equal(bill.gstAmount, 25);
    assert.equal(bill.loyaltyRedeemed, 25);
    assert.equal(bill.grandTotal, 500);
    // loyalty earned = 5% of discounted subtotal (450) = 22.5
    assert.equal(bill.loyaltyEarned, 22.5);
  });

  it('evaluates normal and overnight kitchen hours plus overrideHours', () => {
    const midday = new Date('2026-06-01T13:30:00');
    const lateNight = new Date('2026-06-01T23:45:00');
    const afterMidnight = new Date('2026-06-02T01:15:00');

    assert.equal(isWithinKitchenHours('11:00', '23:00', midday), true);
    assert.equal(isWithinKitchenHours('11:00', '23:00', lateNight), false);
    // Overnight schedule 18:00 -> 02:00
    assert.equal(isWithinKitchenHours('18:00', '02:00', lateNight), true);
    assert.equal(isWithinKitchenHours('18:00', '02:00', afterMidnight), true);
    assert.equal(isWithinKitchenHours('18:00', '02:00', midday), false);

    const closedByHours = getStoreAvailability(
      {
        name: 'Spice Route',
        isActive: true,
        isOpen: true,
        openingTime: '11:00',
        closingTime: '23:00',
        overrideHours: false,
      },
      lateNight
    );
    assert.equal(closedByHours.isOpenNow, false);
    assert.equal(closedByHours.isOutsideHours, true);
    assert.equal(closedByHours.opensAtLabel, '11:00 AM');
    assert.match(closedByHours.reason || '', /Opens at 11:00 AM/);

    const overridden = getStoreAvailability(
      {
        name: 'Spice Route',
        isActive: true,
        isOpen: true,
        openingTime: '11:00',
        closingTime: '23:00',
        overrideHours: true,
      },
      lateNight
    );
    assert.equal(overridden.isOpenNow, true);
    assert.equal(overridden.reason, null);
  });

  it('builds tenant-scoped CRM list with phone normalization and loyalty balance', () => {
    const orders: Order[] = [
      {
        id: 'ORD-1',
        restaurantId: 'r1',
        customerName: 'Aarav',
        customerPhone: '+91 98451 22310',
        orderType: 'delivery',
        items: [{ menuItemId: 'm1', name: 'Biryani', price: 300, qty: 1, isVeg: false }],
        subtotal: 300,
        deliveryFee: 30,
        packagingFee: 20,
        gstAmount: 17.5,
        grandTotal: 367.5,
        loyaltyEarned: 15,
        loyaltyRedeemed: 0,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        createdAt: '2026-06-01T10:00:00.000Z',
      },
      {
        id: 'ORD-2',
        restaurantId: 'r1',
        customerName: 'Aarav K',
        customerPhone: '9845122310',
        orderType: 'pickup',
        items: [{ menuItemId: 'm2', name: 'Lassi', price: 120, qty: 2, isVeg: true }],
        subtotal: 240,
        deliveryFee: 0,
        packagingFee: 10,
        gstAmount: 12.5,
        grandTotal: 262.5,
        loyaltyEarned: 12,
        loyaltyRedeemed: 10,
        status: 'pending',
        paymentMethod: 'counter_cash',
        paymentStatus: 'unpaid',
        createdAt: '2026-06-02T12:00:00.000Z',
      },
      {
        id: 'ORD-OTHER',
        restaurantId: 'r2',
        customerName: 'Aarav',
        customerPhone: '9845122310',
        orderType: 'pickup',
        items: [{ menuItemId: 'm9', name: 'Latte', price: 200, qty: 1, isVeg: true }],
        subtotal: 200,
        deliveryFee: 0,
        packagingFee: 0,
        gstAmount: 10,
        grandTotal: 210,
        loyaltyEarned: 10,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        createdAt: '2026-06-03T09:00:00.000Z',
      },
    ];

    const list = buildCustomerCrmList(orders, 'r1', 5);
    assert.equal(list.length, 1);
    assert.equal(list[0].totalOrders, 2);
    assert.equal(list[0].totalSpent, 630);
    assert.equal(list[0].loyaltyBalance, 17);
    assert.equal(list[0].lastOrderId, 'ORD-2');

    const profile = getCustomerProfileByPhone(orders, 'r1', '+91-98451-22310', 5);
    assert.ok(profile);
    assert.equal(profile.loyaltyBalance, 17);

    const csv = buildCustomersCsv(list, 'Spice Route');
    assert.match(csv, /Customer Name,Phone,Total Orders/);
    assert.match(csv, /Aarav K/);
    assert.match(csv, /17\.00/);
  });

  it('picks available beverage/dessert upsell items not already in cart', () => {
    const categories: Category[] = [
      { id: 'c_main', restaurantId: 'r1', name: 'Mains', sortOrder: 1 },
      { id: 'c_bev', restaurantId: 'r1', name: 'Beverages', sortOrder: 2 },
    ];
    const items: MenuItem[] = [
      { id: 'm1', restaurantId: 'r1', categoryId: 'c_main', name: 'Paneer Tikka', price: 320, description: '', imageUrl: '', isVeg: true, inStock: true },
      { id: 'm2', restaurantId: 'r1', categoryId: 'c_bev', name: 'Mango Lassi', price: 120, description: '', imageUrl: '', isVeg: true, inStock: true },
      { id: 'm3', restaurantId: 'r1', categoryId: 'c_bev', name: 'Rose Falooda', price: 180, description: '', imageUrl: '', isVeg: true, inStock: false },
      { id: 'm4', restaurantId: 'r1', categoryId: 'c_main', name: 'Garlic Naan', price: 70, description: '', imageUrl: '', isVeg: true, inStock: true },
    ];
    const picks = pickUpsellItems(
      items,
      [{ menuItemId: 'm1', restaurantId: 'r1', name: 'Paneer Tikka', price: 320, qty: 1, isVeg: true, imageUrl: '' }],
      categories,
      3
    );
    assert.equal(picks.length, 2);
    assert.equal(picks[0].id, 'm4');
    assert.equal(picks[1].id, 'm2');
  });

  it('validates safe external URLs and formats WhatsApp offer & order messages', () => {
    assert.equal(isSafeExternalUrl('https://g.page/r/spiceroute/review'), true);
    assert.equal(isSafeExternalUrl('http://example.com/review'), true);
    assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
    assert.equal(isSafeExternalUrl('data:text/html,<script>'), false);
    assert.equal(isSafeExternalUrl(''), false);

    const msg = buildWhatsAppOrderSummaryMessage({
      orderId: 'ORD-5555',
      restaurantName: 'Spice Route',
      customerName: 'Ananya',
      orderType: 'delivery',
      deliveryAddress: 'Indiranagar',
      items: [
        {
          name: 'Biryani',
          qty: 1,
          price: 419,
          selectedVariant: { name: 'Full', price: 389 },
          selectedAddons: [{ name: 'Extra Raita', price: 30 }],
          cookingNote: 'Less Spicy',
        },
      ],
      grandTotal: 420,
      couponCode: 'SPICE10',
      discountAmount: 42,
      loyaltyRedeemed: 15,
      paymentMethod: 'upi_qr',
      upiRef: '4829',
    });
    assert.match(msg, /\[Full\]/);
    assert.match(msg, /Add-ons: Extra Raita/);
    assert.match(msg, /Note: Less Spicy/);
    assert.match(msg, /Coupon \(SPICE10\): -₹42/);
    assert.match(msg, /Loyalty Redeemed: -₹15/);

    const offerUrl = buildWhatsAppOfferUrl({
      customerPhone: '+91 98451 22310',
      customerName: 'Aarav Kulkarni',
      restaurantName: 'Spice Route',
      coupon: {
        id: 'c1',
        restaurantId: 'r1',
        code: 'SPICE10',
        discountType: 'percent',
        value: 10,
        minOrderAmount: 300,
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    });
    assert.match(offerUrl, /^https:\/\/wa\.me\/919845122310\?text=/);
    assert.match(decodeURIComponent(offerUrl), /SPICE10/);
  });
});
