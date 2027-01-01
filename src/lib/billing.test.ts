import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublicBillUrl,
  buildTableOrderingUrl,
  buildUpiPaymentUri,
  buildWhatsAppCustomerUpdateUrl,
  buildWhatsAppEBillMessage,
  buildWhatsAppEBillUrl,
  buildWhatsAppOrderUrl,
  calculateBill,
  computeGstSplit,
  filterByRestaurant,
  formatINR,
  getCartForRestaurant,
  getContrastTextColor,
  getInitialPaymentStatus,
  getNextOrderStatus,
  getTrackerPaymentLabel,
  isSafeImageUrl,
  isValidFssaiNumber,
  isValidGstin,
  isValidIndianMobile,
  isValidUpiId,
  normalizePaymentModes,
  normalizeReceiptPaperSize,
  parseTableNumbers,
  sanitizeSlug,
  sanitizeTableParam,
  sanitizeWhatsAppPhone,
  setCartForRestaurant,
} from './billing';

test('formatINR formats Indian currency cleanly', () => {
  assert.equal(formatINR(249), '₹249');
  assert.equal(formatINR(1250), '₹1,250');
  assert.equal(formatINR(1250.5), '₹1,250.50');
  assert.equal(formatINR(125000), '₹1,25,000');
  assert.equal(formatINR(0), '₹0');
});

test('calculateBill applies delivery fee only for delivery orders', () => {
  const delivery = calculateBill({
    subtotal: 500,
    deliveryFee: 40,
    packagingFee: 20,
    gstPercent: 5,
    orderType: 'delivery',
  });
  assert.equal(delivery.subtotal, 500);
  assert.equal(delivery.deliveryFee, 40);
  assert.equal(delivery.packagingFee, 20);
  assert.equal(delivery.gstAmount, 28); // 5% of 560
  assert.equal(delivery.grandTotal, 588);

  const pickup = calculateBill({
    subtotal: 500,
    deliveryFee: 40,
    packagingFee: 20,
    gstPercent: 5,
    orderType: 'pickup',
  });
  assert.equal(pickup.deliveryFee, 0);
  assert.equal(pickup.gstAmount, 26); // 5% of 520
  assert.equal(pickup.grandTotal, 546);

  const dineIn = calculateBill({
    subtotal: 500,
    deliveryFee: 40,
    packagingFee: 20,
    gstPercent: 5,
    orderType: 'dine_in',
  });
  assert.equal(dineIn.deliveryFee, 0);
  assert.equal(dineIn.packagingFee, 0);
  assert.equal(dineIn.gstAmount, 25); // 5% of 500
  assert.equal(dineIn.grandTotal, 525);
});

test('calculateBill rounds GST and total to 2 decimal places', () => {
  const bill = calculateBill({
    subtotal: 349,
    deliveryFee: 35,
    packagingFee: 15,
    gstPercent: 5,
    orderType: 'delivery',
  });
  // taxable = 399; 5% = 19.95; grandTotal = 418.95
  assert.equal(bill.gstAmount, 19.95);
  assert.equal(bill.grandTotal, 418.95);
});

test('calculateBill zeroes fees when subtotal is 0', () => {
  const bill = calculateBill({
    subtotal: 0,
    deliveryFee: 40,
    packagingFee: 25,
    gstPercent: 5,
    orderType: 'delivery',
  });
  assert.equal(bill.deliveryFee, 0);
  assert.equal(bill.packagingFee, 0);
  assert.equal(bill.gstAmount, 0);
  assert.equal(bill.grandTotal, 0);
});

test('sanitizeSlug creates clean URL slugs', () => {
  assert.equal(sanitizeSlug('Spice Route Kitchen!'), 'spice-route-kitchen');
  assert.equal(sanitizeSlug('  Brew & Crumb  Cafe '), 'brew-crumb-cafe');
  assert.equal(sanitizeSlug('---Dosa---House---'), 'dosa-house');
});

test('multi-tenant filterByRestaurant isolates entities strictly', () => {
  const records = [
    { id: '1', restaurantId: 'r1', name: 'Biryani' },
    { id: '2', restaurantId: 'r2', name: 'Latte' },
    { id: '3', restaurantId: 'r1', name: 'Paneer' },
  ];
  assert.deepEqual(
    filterByRestaurant(records, 'r1').map((r) => r.id),
    ['1', '3']
  );
  assert.deepEqual(
    filterByRestaurant(records, 'r2').map((r) => r.id),
    ['2']
  );
  assert.deepEqual(filterByRestaurant(records, ''), []);
});

test('cart isolation never leaks items across restaurantId', () => {
  let carts = {};
  carts = setCartForRestaurant(carts, 'r1', [
    {
      menuItemId: 'm1',
      restaurantId: 'r1',
      name: 'Chicken Biryani',
      price: 349,
      qty: 2,
      isVeg: false,
      imageUrl: '',
    },
    {
      menuItemId: 'm2',
      restaurantId: 'r2',
      name: 'Intruder Item',
      price: 199,
      qty: 1,
      isVeg: true,
      imageUrl: '',
    },
  ]);
  const r1Cart = getCartForRestaurant(carts, 'r1');
  const r2Cart = getCartForRestaurant(carts, 'r2');
  assert.equal(r1Cart.length, 1);
  assert.equal(r1Cart[0].menuItemId, 'm1');
  assert.equal(r2Cart.length, 0);
});

test('order status progression advances correctly', () => {
  assert.equal(getNextOrderStatus('pending'), 'accepted');
  assert.equal(getNextOrderStatus('accepted'), 'preparing');
  assert.equal(getNextOrderStatus('preparing'), 'ready');
  assert.equal(getNextOrderStatus('ready'), 'delivered');
  assert.equal(getNextOrderStatus('delivered'), null);
  assert.equal(getNextOrderStatus('cancelled'), null);
});

test('isSafeImageUrl blocks unsafe protocols', () => {
  assert.equal(isSafeImageUrl('/images/spice_route_banner.jpg'), true);
  assert.equal(isSafeImageUrl('https://example.com/dish.jpg'), true);
  assert.equal(isSafeImageUrl('data:image/png;base64,iVBOR'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl(''), false);
});

test('getContrastTextColor picks readable foreground color', () => {
  assert.equal(getContrastTextColor('#C2410C'), '#FFFFFF');
  assert.equal(getContrastTextColor('#1E3A2F'), '#FFFFFF');
  assert.equal(getContrastTextColor('#FDE047'), '#0F172A');
});

test('isValidUpiId validates Indian VPA formats', () => {
  assert.equal(isValidUpiId('spiceroute@okaxis'), true);
  assert.equal(isValidUpiId('brew.crumb-01@hdfcbank'), true);
  assert.equal(isValidUpiId('9845042190@ybl'), true);
  assert.equal(isValidUpiId('invalid-no-handle'), false);
  assert.equal(isValidUpiId('@okaxis'), false);
  assert.equal(isValidUpiId(''), false);
});

test('buildUpiPaymentUri follows NPCI UPI URI format with encoded params and 2-decimal amount', () => {
  const uri = buildUpiPaymentUri({
    upiId: 'spiceroute@okaxis',
    restaurantName: 'Spice Route Kitchen',
    amount: 744.45,
    orderId: 'ORD-4021',
  });
  assert.equal(
    uri,
    'upi://pay?pa=spiceroute%40okaxis&pn=Spice%20Route%20Kitchen&am=744.45&cu=INR&tn=Order-ORD-4021'
  );
  const whole = buildUpiPaymentUri({
    upiId: 'cafe@ybl',
    restaurantName: 'Brew & Crumb',
    amount: 230,
    orderId: 'Order-ORD-5000',
  });
  assert.equal(
    whole,
    'upi://pay?pa=cafe%40ybl&pn=Brew%20%26%20Crumb&am=230.00&cu=INR&tn=Order-ORD-5000'
  );
});

test('getInitialPaymentStatus maps payment methods cleanly', () => {
  assert.equal(getInitialPaymentStatus('upi_qr'), 'pending_verification');
  assert.equal(getInitialPaymentStatus('counter_cash'), 'unpaid');
});

test('normalizePaymentModes always keeps at least one payment mode active', () => {
  assert.deepEqual(normalizePaymentModes(undefined), {
    upi_qr: true,
    pay_at_counter: true,
    card: true,
    cod: true,
  });
  assert.deepEqual(normalizePaymentModes({ upi_qr: false, pay_at_counter: false }), {
    upi_qr: false,
    pay_at_counter: true,
  });
  assert.deepEqual(normalizePaymentModes({ upi_qr: true, pay_at_counter: false }), {
    upi_qr: true,
    pay_at_counter: false,
  });
});

test('sanitizeWhatsAppPhone normalizes Indian phone numbers', () => {
  assert.equal(sanitizeWhatsAppPhone('+91 98450 42190'), '919845042190');
  assert.equal(sanitizeWhatsAppPhone('9845042190'), '919845042190');
  assert.equal(sanitizeWhatsAppPhone('09845042190'), '919845042190');
  assert.equal(sanitizeWhatsAppPhone(''), '');
});

test('buildWhatsAppOrderUrl and CustomerUpdateUrl format wa.me links cleanly', () => {
  const orderUrl = buildWhatsAppOrderUrl({
    restaurantPhone: '+91 98450 42190',
    orderId: 'ORD-5012',
    restaurantName: 'Spice Route Kitchen',
    customerName: 'Aarav',
    orderType: 'dine_in',
    tableNumber: '5',
    items: [{ name: 'Paneer Tikka', qty: 2, price: 249 }],
    grandTotal: 549.15,
    paymentMethod: 'upi_qr',
    upiRef: '4829',
  });
  assert.ok(orderUrl.startsWith('https://wa.me/919845042190?text='));
  const decoded = decodeURIComponent(orderUrl.split('?text=')[1]);
  assert.ok(decoded.includes('ORD-5012'));
  assert.ok(decoded.includes('Dine-In (Table 5)'));
  assert.ok(decoded.includes('2x Paneer Tikka'));
  assert.ok(decoded.includes('₹549.15'));
  assert.ok(decoded.includes('UPI Ref: 4829'));

  const updateUrl = buildWhatsAppCustomerUpdateUrl({
    customerPhone: '9876543210',
    customerName: 'Meera',
    orderId: 'ORD-5012',
    restaurantName: 'Spice Route Kitchen',
    status: 'ready',
    tableNumber: '5',
  });
  assert.ok(updateUrl.startsWith('https://wa.me/919876543210?text='));
  const updateDecoded = decodeURIComponent(updateUrl.split('?text=')[1]);
  assert.equal(
    updateDecoded,
    'Hi Meera, your order #ORD-5012 (Table 5) from Spice Route Kitchen is now Ready!'
  );
});

test('sanitizeTableParam and parseTableNumbers handle ranges and custom lists safely', () => {
  assert.equal(sanitizeTableParam(' 5! '), '5');
  assert.equal(sanitizeTableParam('A-12<script>'), 'A-12script');
  assert.deepEqual(parseTableNumbers({ fromTable: 1, toTable: 4 }), ['1', '2', '3', '4']);
  assert.deepEqual(parseTableNumbers({ fromTable: 6, toTable: 4 }), ['4', '5', '6']);
  assert.deepEqual(parseTableNumbers({ customList: 'T1, T2, T1, A-4' }), ['T1', 'T2', 'A-4']);
  assert.equal(parseTableNumbers({ fromTable: 1, toTable: 99, maxCount: 20 }).length, 20);
});

test('buildTableOrderingUrl builds clean storefront and dine-in QR URLs', () => {
  assert.equal(
    buildTableOrderingUrl('https://thalidesk.in/', 'spice-route'),
    'https://thalidesk.in/r/spice-route'
  );
  assert.equal(
    buildTableOrderingUrl('https://thalidesk.in', 'spice-route', '5'),
    'https://thalidesk.in/r/spice-route?table=5'
  );
});

test('getTrackerPaymentLabel returns clear customer-facing payment states', () => {
  assert.equal(getTrackerPaymentLabel('upi_qr', 'paid'), 'Payment Verified');
  assert.equal(
    getTrackerPaymentLabel('upi_qr', 'pending_verification'),
    'Awaiting Owner UPI Verification'
  );
  assert.equal(getTrackerPaymentLabel('counter_cash', 'unpaid'), 'Pay at Counter / Cash');
});

test('isValidGstin and isValidFssaiNumber accept blank optional values and validate Indian formats', () => {
  assert.equal(isValidGstin(''), true);
  assert.equal(isValidGstin('09AAACS1234A1Z5'), true);
  assert.equal(isValidGstin('29aaacs1234a1z5'), true);
  assert.equal(isValidGstin('INVALID-GST'), false);
  assert.equal(isValidGstin('29AAACS1234A1Z'), false);

  assert.equal(isValidFssaiNumber(''), true);
  assert.equal(isValidFssaiNumber('11223344556677'), true);
  assert.equal(isValidFssaiNumber('112233'), false);
  assert.equal(isValidFssaiNumber('1122334455667A'), false);
});

test('normalizeReceiptPaperSize defaults safely to 80mm', () => {
  assert.equal(normalizeReceiptPaperSize('58mm'), '58mm');
  assert.equal(normalizeReceiptPaperSize('80mm'), '80mm');
  assert.equal(normalizeReceiptPaperSize(undefined), '80mm');
  assert.equal(normalizeReceiptPaperSize('A4'), '80mm');
});

test('computeGstSplit reconciles CGST + SGST exactly on odd paisa totals', () => {
  const even = computeGstSplit(26, 5);
  assert.deepEqual(even, {
    cgstPercent: 2.5,
    sgstPercent: 2.5,
    cgstAmount: 13,
    sgstAmount: 13,
  });

  const odd = computeGstSplit(26.35, 5);
  assert.equal(odd.cgstAmount, 13.18);
  assert.equal(odd.sgstAmount, 13.17);
  assert.equal(Number((odd.cgstAmount + odd.sgstAmount).toFixed(2)), 26.35);

  const zero = computeGstSplit(0, 12);
  assert.deepEqual(zero, {
    cgstPercent: 6,
    sgstPercent: 6,
    cgstAmount: 0,
    sgstAmount: 0,
  });
});

test('isValidIndianMobile and buildPublicBillUrl handle Indian numbers and URL encoding safely', () => {
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('+91 98765 43210'), true);
  assert.equal(isValidIndianMobile('919876543210'), true);
  assert.equal(isValidIndianMobile('12345'), false);
  assert.equal(isValidIndianMobile('5876543210'), false);
  assert.equal(isValidIndianMobile(''), false);

  assert.equal(
    buildPublicBillUrl('https://thalidesk.in/', 'ORD-1041'),
    'https://thalidesk.in/bill/ORD-1041'
  );
  assert.equal(
    buildPublicBillUrl('http://localhost:3000', 'ORD 99/1'),
    'http://localhost:3000/bill/ORD%2099%2F1'
  );
});

test('buildWhatsAppEBillMessage and Url format digital invoice message cleanly with loyalty and link', () => {
  const params = {
    customerPhone: '+91 98451 22310',
    orderId: 'ORD-1041',
    restaurantName: 'Spice Route Kitchen',
    orderType: 'dine_in' as const,
    tableNumber: 'T-04',
    customerName: 'Aarav',
    items: [
      {
        menuItemId: 'm1',
        name: 'Paneer Butter Masala',
        price: 295,
        qty: 2,
        selectedVariant: { name: 'Full', price: 295 },
      },
    ],
    grandTotal: 619.5,
    paymentStatus: 'paid' as const,
    billUrl: 'https://thalidesk.in/bill/ORD-1041',
    loyaltyEarned: 30,
    loyaltyEnabled: true,
    receiptFooterNote: 'Thank you for visiting!',
  };

  const msg = buildWhatsAppEBillMessage(params);
  assert.ok(msg.includes('Spice Route Kitchen'));
  assert.ok(msg.includes('#ORD-1041'));
  assert.ok(msg.includes('Table T-04'));
  assert.ok(msg.includes('2× Paneer Butter Masala (Full) — ₹590'));
  assert.ok(msg.includes('₹619.50'));
  assert.ok(msg.includes('Paid'));
  assert.ok(msg.includes('₹30'));
  assert.ok(msg.includes('https://thalidesk.in/bill/ORD-1041'));
  assert.ok(msg.includes('Thank you for visiting!'));

  const url = buildWhatsAppEBillUrl(params);
  assert.ok(url.startsWith('https://wa.me/919845122310?text='));
  assert.ok(decodeURIComponent(url).includes('https://thalidesk.in/bill/ORD-1041'));

  const unpaidMsg = buildWhatsAppEBillMessage({
    ...params,
    paymentStatus: 'pending_verification',
    loyaltyEnabled: false,
  });
  assert.ok(unpaidMsg.includes('Payment Pending'));
  assert.equal(unpaidMsg.includes('Loyalty Earned'), false);
});
