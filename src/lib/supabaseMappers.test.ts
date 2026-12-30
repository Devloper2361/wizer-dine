import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorageObjectPath,
  getSafeAssetExtension,
  mapCategoryFromRow,
  mapMenuItemFromRow,
  mapOrderFromRow,
  mapOrderToInsertRow,
  mapRestaurantFromRow,
  mapRestaurantPatchToRow,
} from './supabaseMappers';

test('mapRestaurantFromRow parses numeric strings and defaults safely', () => {
  const mapped = mapRestaurantFromRow({
    id: 'rest_1',
    slug: 'spice-route',
    name: 'Spice Route',
    tagline: 'Curries',
    logo_url: '',
    banner_url: '',
    primary_color: '#C2410C',
    phone: '+91 98000 00000',
    address: 'Bengaluru',
    is_open: true,
    is_active: true,
    delivery_fee: '40.00',
    packaging_fee: '25.00',
    gst_percent: '5.00',
    min_order_amount: '199.00',
    upi_id: 'spiceroute@okaxis',
    upi_qr_image_url: '',
    payment_modes: { upi_qr: true, pay_at_counter: false },
    gstin: '29AAACS1234A1Z5',
    fssai_number: '11223344556677',
    receipt_paper_size: '58mm',
    receipt_footer_note: 'Visit again!',
    created_at: '2026-12-01T00:00:00Z',
  });

  assert.equal(mapped.deliveryFee, 40);
  assert.equal(mapped.packagingFee, 25);
  assert.equal(mapped.gstPercent, 5);
  assert.equal(mapped.minOrderAmount, 199);
  assert.equal(mapped.upiId, 'spiceroute@okaxis');
  assert.deepEqual(mapped.paymentModes, { upi_qr: true, pay_at_counter: false });
  assert.equal(mapped.gstin, '29AAACS1234A1Z5');
  assert.equal(mapped.fssaiNumber, '11223344556677');
  assert.equal(mapped.receiptPaperSize, '58mm');
  assert.equal(mapped.receiptFooterNote, 'Visit again!');
});

test('mapRestaurantPatchToRow maps only provided camelCase fields', () => {
  const row = mapRestaurantPatchToRow({
    deliveryFee: 50,
    upiId: 'new@okaxis',
    isOpen: false,
    gstin: '09AAACS1234A1Z5',
    fssaiNumber: '12345678901234',
    receiptPaperSize: '58mm',
    receiptFooterNote: 'Thanks!',
  });
  assert.deepEqual(row, {
    delivery_fee: 50,
    upi_id: 'new@okaxis',
    is_open: false,
    gstin: '09AAACS1234A1Z5',
    fssai_number: '12345678901234',
    receipt_paper_size: '58mm',
    receipt_footer_note: 'Thanks!',
  });
});

test('mapCategoryFromRow and mapMenuItemFromRow convert Postgres rows cleanly', () => {
  const cat = mapCategoryFromRow({
    id: 'cat_1',
    restaurant_id: 'rest_1',
    name: 'Mains',
    sort_order: 2,
  });
  assert.deepEqual(cat, {
    id: 'cat_1',
    restaurantId: 'rest_1',
    name: 'Mains',
    sortOrder: 2,
  });

  const item = mapMenuItemFromRow({
    id: 'item_1',
    restaurant_id: 'rest_1',
    category_id: 'cat_1',
    name: 'Paneer Masala',
    description: 'Rich',
    price: '295.00',
    image_url: '/img.jpg',
    is_veg: true,
    in_stock: true,
  });
  assert.equal(item.price, 295);
  assert.equal(item.categoryId, 'cat_1');
  assert.equal(item.imageUrl, '/img.jpg');
});

test('mapOrderFromRow and mapOrderToInsertRow preserve UPI payment verification fields', () => {
  const row = {
    id: 'ORD-5501',
    restaurant_id: 'rest_1',
    customer_name: 'Riya',
    customer_phone: '+91 98450 11223',
    delivery_address: null,
    order_type: 'pickup' as const,
    table_number: null,
    items: [{ menuItemId: 'item_1', name: 'Latte', price: 230, qty: 1, isVeg: true }],
    subtotal: '230.00',
    delivery_fee: '0.00',
    packaging_fee: '20.00',
    gst_amount: '12.50',
    grand_total: '262.50',
    status: 'pending' as const,
    payment_method: 'upi_qr' as const,
    payment_status: 'pending_verification' as const,
    upi_ref: '7741',
    ebill_sent_at: '2026-12-28T10:05:00Z',
    created_at: '2026-12-28T10:00:00Z',
  };
  const domain = mapOrderFromRow(row);
  assert.equal(domain.paymentMethod, 'upi_qr');
  assert.equal(domain.paymentStatus, 'pending_verification');
  assert.equal(domain.upiRef, '7741');
  assert.equal(domain.ebillSentAt, '2026-12-28T10:05:00Z');
  assert.equal(domain.grandTotal, 262.5);

  const inserted = mapOrderToInsertRow(domain);
  assert.equal(inserted.payment_method, 'upi_qr');
  assert.equal(inserted.payment_status, 'pending_verification');
  assert.equal(inserted.upi_ref, '7741');
  assert.equal(inserted.ebill_sent_at, '2026-12-28T10:05:00Z');
  assert.equal(inserted.delivery_address, null);
});

test('getSafeAssetExtension allows only safe image MIME types', () => {
  assert.equal(getSafeAssetExtension('image/jpeg'), 'jpg');
  assert.equal(getSafeAssetExtension('image/png'), 'png');
  assert.equal(getSafeAssetExtension('image/webp'), 'webp');
  assert.equal(getSafeAssetExtension('image/gif'), null);
  assert.equal(getSafeAssetExtension('image/svg+xml'), null);
  assert.equal(getSafeAssetExtension('application/pdf'), null);
});

test('buildStorageObjectPath prevents path traversal inside bucket folders', () => {
  const path = buildStorageObjectPath('../rest_1/../../evil', 'dishes', 'png', 'abc_123');
  assert.equal(path, 'rest_1evil/dishes/abc_123.png');
  assert.equal(path.includes('..'), false);
  assert.throws(() => buildStorageObjectPath('rest_1', 'dishes', 'svg', 'x1'));
});
