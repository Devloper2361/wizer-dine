import {
  DEFAULT_RECEIPT_FOOTER_NOTE,
  getInitialPaymentStatus,
  normalizePaymentModes,
  normalizeReceiptPaperSize,
} from '@/src/lib/billing';
import type {
  Category,
  Coupon,
  CouponDiscountType,
  CustomerFeedback,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantTable,
} from '@/src/types';

export interface RestaurantRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logo_url: string;
  banner_url: string;
  primary_color: string;
  phone: string;
  address: string;
  is_open: boolean;
  is_active: boolean;
  delivery_fee: number | string;
  packaging_fee: number | string;
  gst_percent: number | string;
  min_order_amount: number | string;
  upi_id: string;
  upi_qr_image_url: string;
  payment_modes: { upi_qr?: boolean; pay_at_counter?: boolean } | null;
  loyalty_percent?: number | string | null;
  loyalty_enabled?: boolean | null;
  google_review_url?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  override_hours?: boolean | null;
  gstin?: string | null;
  fssai_number?: string | null;
  receipt_paper_size?: string | null;
  receipt_footer_note?: string | null;
  require_dine_in_pin?: boolean | null;
  dine_in_pin?: string | null;
  created_at: string;
}

export interface RestaurantTableRow {
  id: string;
  restaurant_id: string;
  table_number: string;
  qr_token: string;
  is_active: boolean;
  created_at: string;
}

export interface CategoryRow {
  id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
}

export interface MenuItemRow {
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  description: string;
  price: number | string;
  image_url: string;
  is_veg: boolean;
  in_stock: boolean;
  variants?: MenuItemVariant[] | null;
  addons?: MenuItemAddon[] | null;
}

export interface OrderRow {
  id: string;
  restaurant_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string | null;
  order_type: OrderType;
  table_number: string | null;
  items: OrderItem[];
  subtotal: number | string;
  delivery_fee: number | string;
  packaging_fee: number | string;
  gst_amount: number | string;
  grand_total: number | string;
  coupon_code?: string | null;
  discount_amount?: number | string | null;
  loyalty_redeemed?: number | string | null;
  loyalty_earned?: number | string | null;
  customer_rating?: number | null;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  upi_ref: string | null;
  ebill_sent_at?: string | null;
  public_bill_token?: string | null;
  created_at: string;
}

export interface CouponRow {
  id: string;
  restaurant_id: string;
  code: string;
  discount_type: CouponDiscountType;
  value: number | string;
  min_order_amount: number | string;
  is_active: boolean;
  created_at: string;
}

export interface CustomerFeedbackRow {
  id: string;
  restaurant_id: string;
  order_id: string;
  customer_name: string;
  customer_phone: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface StaffRow {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  role: 'super_admin' | 'owner';
}

export function mapRestaurantFromRow(row: RestaurantRow): Restaurant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline ?? '',
    logoUrl: row.logo_url ?? '',
    bannerUrl: row.banner_url ?? '',
    primaryColor: row.primary_color ?? '#C2410C',
    phone: row.phone ?? '',
    address: row.address ?? '',
    isOpen: Boolean(row.is_open),
    isActive: Boolean(row.is_active),
    deliveryFee: Number(row.delivery_fee ?? 0),
    packagingFee: Number(row.packaging_fee ?? 0),
    gstPercent: Number(row.gst_percent ?? 5),
    minOrderAmount: Number(row.min_order_amount ?? 0),
    upiId: row.upi_id ?? '',
    upiQrImageUrl: row.upi_qr_image_url ?? '',
    paymentModes: normalizePaymentModes(row.payment_modes ?? undefined),
    loyaltyPercent: Number(row.loyalty_percent ?? 5),
    loyaltyEnabled: row.loyalty_enabled !== false,
    googleReviewUrl: row.google_review_url ?? '',
    openingTime: row.opening_time ?? '11:00',
    closingTime: row.closing_time ?? '23:00',
    overrideHours: Boolean(row.override_hours ?? false),
    gstin: row.gstin ?? '',
    fssaiNumber: row.fssai_number ?? '',
    receiptPaperSize: normalizeReceiptPaperSize(row.receipt_paper_size),
    receiptFooterNote: row.receipt_footer_note ?? DEFAULT_RECEIPT_FOOTER_NOTE,
    requireDineInPin: Boolean(row.require_dine_in_pin ?? false),
    dineInPin: row.dine_in_pin ?? '',
    createdAt: row.created_at,
  };
}

export function mapRestaurantPatchToRow(
  patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.slug !== undefined) row.slug = patch.slug;
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.tagline !== undefined) row.tagline = patch.tagline;
  if (patch.logoUrl !== undefined) row.logo_url = patch.logoUrl;
  if (patch.bannerUrl !== undefined) row.banner_url = patch.bannerUrl;
  if (patch.primaryColor !== undefined) row.primary_color = patch.primaryColor;
  if (patch.phone !== undefined) row.phone = patch.phone;
  if (patch.address !== undefined) row.address = patch.address;
  if (patch.isOpen !== undefined) row.is_open = patch.isOpen;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  if (patch.deliveryFee !== undefined) row.delivery_fee = patch.deliveryFee;
  if (patch.packagingFee !== undefined) row.packaging_fee = patch.packagingFee;
  if (patch.gstPercent !== undefined) row.gst_percent = patch.gstPercent;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount;
  if (patch.upiId !== undefined) row.upi_id = patch.upiId;
  if (patch.upiQrImageUrl !== undefined) row.upi_qr_image_url = patch.upiQrImageUrl;
  if (patch.paymentModes !== undefined) row.payment_modes = patch.paymentModes;
  if (patch.loyaltyPercent !== undefined) row.loyalty_percent = patch.loyaltyPercent;
  if (patch.loyaltyEnabled !== undefined) row.loyalty_enabled = patch.loyaltyEnabled;
  if (patch.googleReviewUrl !== undefined) row.google_review_url = patch.googleReviewUrl;
  if (patch.openingTime !== undefined) row.opening_time = patch.openingTime;
  if (patch.closingTime !== undefined) row.closing_time = patch.closingTime;
  if (patch.overrideHours !== undefined) row.override_hours = patch.overrideHours;
  if (patch.gstin !== undefined) row.gstin = patch.gstin;
  if (patch.fssaiNumber !== undefined) row.fssai_number = patch.fssaiNumber;
  if (patch.receiptPaperSize !== undefined) {
    row.receipt_paper_size = normalizeReceiptPaperSize(patch.receiptPaperSize);
  }
  if (patch.receiptFooterNote !== undefined) {
    row.receipt_footer_note = patch.receiptFooterNote;
  }
  if (patch.requireDineInPin !== undefined) {
    row.require_dine_in_pin = Boolean(patch.requireDineInPin);
  }
  if (patch.dineInPin !== undefined) {
    row.dine_in_pin = patch.dineInPin;
  }
  return row;
}

export function mapRestaurantTableFromRow(row: RestaurantTableRow): RestaurantTable {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableNumber: row.table_number,
    qrToken: row.qr_token,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

export function mapCategoryFromRow(row: CategoryRow): Category {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    sortOrder: Number(row.sort_order ?? 1),
  };
}

export function mapMenuItemFromRow(row: MenuItemRow): MenuItem {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description ?? '',
    price: Number(row.price ?? 0),
    imageUrl: row.image_url ?? '',
    isVeg: Boolean(row.is_veg),
    inStock: Boolean(row.in_stock),
    variants: Array.isArray(row.variants) ? row.variants : undefined,
    addons: Array.isArray(row.addons) ? row.addons : undefined,
  };
}

export function mapMenuItemPatchToRow(
  patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.categoryId !== undefined) row.category_id = patch.categoryId;
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.price !== undefined) row.price = patch.price;
  if (patch.imageUrl !== undefined) row.image_url = patch.imageUrl;
  if (patch.isVeg !== undefined) row.is_veg = patch.isVeg;
  if (patch.inStock !== undefined) row.in_stock = patch.inStock;
  if (patch.variants !== undefined) row.variants = patch.variants;
  if (patch.addons !== undefined) row.addons = patch.addons;
  return row;
}

export function mapOrderFromRow(row: OrderRow): Order {
  const method: PaymentMethod =
    row.payment_method === 'upi_qr' || row.payment_method === 'counter_cash'
      ? row.payment_method
      : 'counter_cash';
  const status: PaymentStatus =
    row.payment_status === 'paid' ||
    row.payment_status === 'pending_verification' ||
    row.payment_status === 'unpaid'
      ? row.payment_status
      : getInitialPaymentStatus(method);

  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    deliveryAddress: row.delivery_address ?? undefined,
    orderType: row.order_type,
    tableNumber: row.table_number ?? undefined,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal ?? 0),
    deliveryFee: Number(row.delivery_fee ?? 0),
    packagingFee: Number(row.packaging_fee ?? 0),
    gstAmount: Number(row.gst_amount ?? 0),
    grandTotal: Number(row.grand_total ?? 0),
    couponCode: row.coupon_code ?? undefined,
    discountAmount:
      row.discount_amount !== undefined && row.discount_amount !== null
        ? Number(row.discount_amount)
        : undefined,
    loyaltyRedeemed:
      row.loyalty_redeemed !== undefined && row.loyalty_redeemed !== null
        ? Number(row.loyalty_redeemed)
        : undefined,
    loyaltyEarned:
      row.loyalty_earned !== undefined && row.loyalty_earned !== null
        ? Number(row.loyalty_earned)
        : undefined,
    customerRating:
      row.customer_rating !== undefined && row.customer_rating !== null
        ? Number(row.customer_rating)
        : undefined,
    status: row.status,
    paymentMethod: method,
    paymentStatus: status,
    upiRef: row.upi_ref ?? undefined,
    ebillSentAt: row.ebill_sent_at ?? undefined,
    publicBillToken: row.public_bill_token ?? undefined,
    createdAt: row.created_at,
  };
}

export function mapOrderToInsertRow(order: Order): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id: order.id,
    restaurant_id: order.restaurantId,
    customer_name: order.customerName,
    customer_phone: order.customerPhone,
    delivery_address: order.deliveryAddress ?? null,
    order_type: order.orderType,
    table_number: order.tableNumber ?? null,
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    packaging_fee: order.packagingFee,
    gst_amount: order.gstAmount,
    grand_total: order.grandTotal,
    coupon_code: order.couponCode ?? null,
    discount_amount: order.discountAmount ?? 0,
    loyalty_redeemed: order.loyaltyRedeemed ?? 0,
    loyalty_earned: order.loyaltyEarned ?? 0,
    customer_rating: order.customerRating ?? null,
    status: order.status,
    payment_method: order.paymentMethod,
    payment_status: order.paymentStatus,
    upi_ref: order.upiRef ?? null,
    ebill_sent_at: order.ebillSentAt ?? null,
    created_at: order.createdAt,
  };
  if (order.publicBillToken) {
    row.public_bill_token = order.publicBillToken;
  }
  return row;
}

export function mapCouponFromRow(row: CouponRow): Coupon {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    code: row.code,
    discountType: row.discount_type === 'flat' ? 'flat' : 'percent',
    value: Number(row.value ?? 0),
    minOrderAmount: Number(row.min_order_amount ?? 0),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

export function mapCustomerFeedbackFromRow(row: CustomerFeedbackRow): CustomerFeedback {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    orderId: row.order_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    rating: Number(row.rating ?? 0),
    comment: row.comment ?? '',
    createdAt: row.created_at,
  };
}

export function getSafeAssetExtension(mimeType: string): string | null {
  switch (mimeType.trim().toLowerCase()) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return null;
  }
}

const ALLOWED_STORAGE_FOLDERS = new Set(['logos', 'banners', 'dishes', 'upi-qr']);

export function buildStorageObjectPath(
  restaurantId: string,
  folder: 'logos' | 'banners' | 'dishes' | 'upi-qr',
  extension: string,
  uniqueId: string
): string {
  const safeTenant =
    restaurantId.replace(/\.\./g, '').replace(/[^a-zA-Z0-9_-]/g, '') || 'shared';
  const safeFolder = ALLOWED_STORAGE_FOLDERS.has(folder) ? folder : 'dishes';
  const safeId =
    uniqueId.replace(/\.\./g, '').replace(/[^a-zA-Z0-9_-]/g, '') ||
    Date.now().toString(36);
  const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!['jpg', 'png', 'webp'].includes(safeExt)) {
    throw new Error('Unsupported image extension. Allowed: jpg, png, webp.');
  }
  return `${safeTenant}/${safeFolder}/${safeId}.${safeExt}`;
}
