import {
  DEFAULT_RECEIPT_FOOTER_NOTE,
  getInitialPaymentStatus,
  normalizePaymentModes,
  normalizeReceiptPaperSize,
} from '@/src/lib/billing';
import { normalizePlanTier } from '@/src/lib/featureFlags';
import {
  normalizeEstimatedPickupMins,
  normalizePreorderMaxDaysAhead,
  normalizeSlotInterval,
  sanitizePickupInstructions,
} from '@/src/lib/pickupSlots';
import {
  normalizeAllergens,
  normalizeComboItems,
  normalizeCompareAtPrice,
  normalizeDietaryTags,
  normalizeSpiceLevel,
} from '@/src/lib/dynamicMenu';
import {
  DEFAULT_RESTAURANT_COORDS,
  normalizeTrackingEvents,
  parseOptionalCoord,
} from '@/src/lib/orderTracking';
import type {
  BillingStatus,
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
  SuperAdminAuditAction,
  SuperAdminAuditLog,
  TenantFeatureOverride,
} from '@/src/types';

export interface RestaurantRow {
  id: string;
  slug: string;
  subdomain?: string | null;
  custom_domain?: string | null;
  name: string;
  tagline: string;
  logo_url: string;
  banner_url: string;
  primary_color: string;
  phone: string;
  address: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
  is_open: boolean;
  is_active: boolean;
  delivery_fee: number | string;
  packaging_fee: number | string;
  gst_percent: number | string;
  min_order_amount: number | string;
  free_delivery_above?: number | string | null;
  estimated_delivery_mins?: number | null;
  serviceable_pincodes?: string[] | null;
  estimated_pickup_mins?: number | null;
  allow_scheduled_preorders?: boolean | null;
  preorder_slot_interval_mins?: number | null;
  preorder_max_days_ahead?: number | null;
  pickup_instructions?: string | null;
  upi_id: string;
  upi_qr_image_url: string;
  payment_modes: {
    upi_qr?: boolean;
    pay_at_counter?: boolean;
    card?: boolean;
    cod?: boolean;
  } | null;
  allow_bill_split?: boolean | null;
  max_bill_splits?: number | null;
  payment_gateway_provider?: string | null;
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
  dine_in_pay_at_table?: boolean | null;
  dine_in_pay_at_counter?: boolean | null;
  dine_in_service_charge_percent?: number | string | null;
  plan_tier?: string | null;
  billing_status?: string | null;
  suspended_reason?: string | null;
  suspended_at?: string | null;
  suspended_by?: string | null;
  created_at: string;
}

export interface TenantFeatureOverrideRow {
  id: string;
  restaurant_id: string;
  feature_key: string;
  is_enabled: boolean;
  updated_by?: string | null;
  updated_at: string;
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
  dietary_tags?: string[] | null;
  allergens?: string[] | null;
  spice_level?: string | null;
  is_combo?: boolean | null;
  combo_items?: unknown;
  compare_at_price?: number | string | null;
}

export interface OrderRow {
  id: string;
  restaurant_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string | null;
  delivery_landmark?: string | null;
  delivery_pincode?: string | null;
  delivery_instructions?: string | null;
  order_type: OrderType;
  table_number: string | null;
  is_scheduled?: boolean | null;
  scheduled_for?: string | null;
  pickup_code?: string | null;
  items: OrderItem[];
  subtotal: number | string;
  delivery_fee: number | string;
  packaging_fee: number | string;
  service_charge_amount?: number | string | null;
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
  rider_name?: string | null;
  rider_phone?: string | null;
  rider_lat?: number | string | null;
  rider_lng?: number | string | null;
  rider_heading?: number | string | null;
  rider_location_updated_at?: string | null;
  delivery_lat?: number | string | null;
  delivery_lng?: number | string | null;
  eta_minutes?: number | null;
  tracking_events?: unknown;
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
    subdomain:
      typeof row.subdomain === 'string' && row.subdomain.trim()
        ? row.subdomain.trim().toLowerCase()
        : undefined,
    customDomain:
      typeof row.custom_domain === 'string' && row.custom_domain.trim()
        ? row.custom_domain.trim().toLowerCase()
        : undefined,
    name: row.name,
    tagline: row.tagline ?? '',
    logoUrl: row.logo_url ?? '',
    bannerUrl: row.banner_url ?? '',
    primaryColor: row.primary_color ?? '#C2410C',
    phone: row.phone ?? '',
    address: row.address ?? '',
    latitude:
      parseOptionalCoord(row.latitude, -90, 90) ?? DEFAULT_RESTAURANT_COORDS.latitude,
    longitude:
      parseOptionalCoord(row.longitude, -180, 180) ?? DEFAULT_RESTAURANT_COORDS.longitude,
    isOpen: Boolean(row.is_open),
    isActive: Boolean(row.is_active),
    deliveryFee: Number(row.delivery_fee ?? 0),
    packagingFee: Number(row.packaging_fee ?? 0),
    gstPercent: Number(row.gst_percent ?? 5),
    minOrderAmount: Number(row.min_order_amount ?? 0),
    freeDeliveryAbove: Math.max(0, Number(row.free_delivery_above ?? 0)),
    estimatedDeliveryMins: Math.min(
      180,
      Math.max(5, Number(row.estimated_delivery_mins ?? 35) || 35)
    ),
    serviceablePincodes: Array.isArray(row.serviceable_pincodes)
      ? row.serviceable_pincodes
          .map((pin) => String(pin ?? '').replace(/\D/g, '').slice(0, 6))
          .filter((pin) => /^\d{6}$/.test(pin))
      : [],
    estimatedPickupMins: normalizeEstimatedPickupMins(row.estimated_pickup_mins),
    allowScheduledPreorders: row.allow_scheduled_preorders !== false,
    preorderSlotIntervalMins: normalizeSlotInterval(row.preorder_slot_interval_mins),
    preorderMaxDaysAhead: normalizePreorderMaxDaysAhead(row.preorder_max_days_ahead),
    pickupInstructions: sanitizePickupInstructions(row.pickup_instructions),
    upiId: row.upi_id ?? '',
    upiQrImageUrl: row.upi_qr_image_url ?? '',
    paymentModes: normalizePaymentModes(row.payment_modes ?? undefined),
    allowBillSplit: row.allow_bill_split !== false,
    maxBillSplits: Math.min(12, Math.max(2, Math.round(Number(row.max_bill_splits ?? 8) || 8))),
    paymentGatewayProvider:
      row.payment_gateway_provider === 'none' ||
      row.payment_gateway_provider === 'demo_card' ||
      row.payment_gateway_provider === 'razorpay' ||
      row.payment_gateway_provider === 'cashfree'
        ? row.payment_gateway_provider
        : 'demo_card',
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
    dineInPayAtTable: row.dine_in_pay_at_table !== false,
    dineInPayAtCounter: row.dine_in_pay_at_counter !== false,
    dineInServiceChargePercent: Math.min(
      15,
      Math.max(0, Number(row.dine_in_service_charge_percent ?? 0) || 0)
    ),
    planTier: normalizePlanTier(row.plan_tier, 'growth'),
    billingStatus:
      row.billing_status === 'active' ||
      row.billing_status === 'past_due' ||
      row.billing_status === 'suspended'
        ? row.billing_status
        : 'active',
    suspendedReason: row.suspended_reason ?? '',
    suspendedAt: row.suspended_at ?? null,
    suspendedBy: row.suspended_by ?? '',
    createdAt: row.created_at,
  };
}

export function mapRestaurantPatchToRow(
  patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.slug !== undefined) row.slug = patch.slug;
  if (patch.subdomain !== undefined) {
    const cleanSub = patch.subdomain.trim().toLowerCase();
    row.subdomain = cleanSub ? cleanSub : null;
  }
  if (patch.customDomain !== undefined) {
    const cleanDom = patch.customDomain.trim().toLowerCase();
    row.custom_domain = cleanDom ? cleanDom : null;
  }
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.tagline !== undefined) row.tagline = patch.tagline;
  if (patch.logoUrl !== undefined) row.logo_url = patch.logoUrl;
  if (patch.bannerUrl !== undefined) row.banner_url = patch.bannerUrl;
  if (patch.primaryColor !== undefined) row.primary_color = patch.primaryColor;
  if (patch.phone !== undefined) row.phone = patch.phone;
  if (patch.address !== undefined) row.address = patch.address;
  if (patch.latitude !== undefined) {
    const lat = parseOptionalCoord(patch.latitude, -90, 90);
    if (lat !== null) row.latitude = lat;
  }
  if (patch.longitude !== undefined) {
    const lng = parseOptionalCoord(patch.longitude, -180, 180);
    if (lng !== null) row.longitude = lng;
  }
  if (patch.isOpen !== undefined) row.is_open = patch.isOpen;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  if (patch.deliveryFee !== undefined) row.delivery_fee = patch.deliveryFee;
  if (patch.packagingFee !== undefined) row.packaging_fee = patch.packagingFee;
  if (patch.gstPercent !== undefined) row.gst_percent = patch.gstPercent;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount;
  if (patch.freeDeliveryAbove !== undefined) {
    row.free_delivery_above = Math.max(0, Number(patch.freeDeliveryAbove) || 0);
  }
  if (patch.estimatedDeliveryMins !== undefined) {
    row.estimated_delivery_mins = Math.min(
      180,
      Math.max(5, Math.round(Number(patch.estimatedDeliveryMins) || 35))
    );
  }
  if (patch.serviceablePincodes !== undefined) {
    row.serviceable_pincodes = Array.isArray(patch.serviceablePincodes)
      ? Array.from(
          new Set(
            patch.serviceablePincodes
              .map((pin) => String(pin ?? '').replace(/\D/g, '').slice(0, 6))
              .filter((pin) => /^\d{6}$/.test(pin))
          )
        )
      : [];
  }
  if (patch.estimatedPickupMins !== undefined) {
    row.estimated_pickup_mins = normalizeEstimatedPickupMins(patch.estimatedPickupMins);
  }
  if (patch.allowScheduledPreorders !== undefined) {
    row.allow_scheduled_preorders = Boolean(patch.allowScheduledPreorders);
  }
  if (patch.preorderSlotIntervalMins !== undefined) {
    row.preorder_slot_interval_mins = normalizeSlotInterval(patch.preorderSlotIntervalMins);
  }
  if (patch.preorderMaxDaysAhead !== undefined) {
    row.preorder_max_days_ahead = normalizePreorderMaxDaysAhead(patch.preorderMaxDaysAhead);
  }
  if (patch.pickupInstructions !== undefined) {
    row.pickup_instructions = sanitizePickupInstructions(patch.pickupInstructions);
  }
  if (patch.upiId !== undefined) row.upi_id = patch.upiId;
  if (patch.upiQrImageUrl !== undefined) row.upi_qr_image_url = patch.upiQrImageUrl;
  if (patch.paymentModes !== undefined) row.payment_modes = patch.paymentModes;
  if (patch.allowBillSplit !== undefined) row.allow_bill_split = Boolean(patch.allowBillSplit);
  if (patch.maxBillSplits !== undefined) {
    const maxS = Number(patch.maxBillSplits);
    row.max_bill_splits = Number.isFinite(maxS) ? Math.min(12, Math.max(2, Math.round(maxS))) : 8;
  }
  if (patch.paymentGatewayProvider !== undefined) {
    row.payment_gateway_provider =
      patch.paymentGatewayProvider === 'none' ||
      patch.paymentGatewayProvider === 'demo_card' ||
      patch.paymentGatewayProvider === 'razorpay' ||
      patch.paymentGatewayProvider === 'cashfree'
        ? patch.paymentGatewayProvider
        : 'demo_card';
  }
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
  if (patch.dineInPayAtTable !== undefined) {
    row.dine_in_pay_at_table = Boolean(patch.dineInPayAtTable);
  }
  if (patch.dineInPayAtCounter !== undefined) {
    row.dine_in_pay_at_counter = Boolean(patch.dineInPayAtCounter);
  }
  if (patch.dineInServiceChargePercent !== undefined) {
    const pct = Number(patch.dineInServiceChargePercent);
    row.dine_in_service_charge_percent = Number.isFinite(pct)
      ? Math.min(15, Math.max(0, Math.round(pct * 100) / 100))
      : 0;
  }
  if (patch.planTier !== undefined) {
    row.plan_tier = normalizePlanTier(patch.planTier, 'growth');
  }
  if (patch.billingStatus !== undefined) {
    const allowed: BillingStatus[] = ['active', 'past_due', 'suspended'];
    row.billing_status = allowed.includes(patch.billingStatus)
      ? patch.billingStatus
      : 'active';
  }
  if (patch.suspendedReason !== undefined) {
    row.suspended_reason = patch.suspendedReason;
  }
  if (patch.suspendedAt !== undefined) {
    row.suspended_at = patch.suspendedAt;
  }
  if (patch.suspendedBy !== undefined) {
    row.suspended_by = patch.suspendedBy;
  }
  return row;
}

export interface SuperAdminAuditLogRow {
  id: string;
  restaurant_id: string;
  actor_id: string;
  action: SuperAdminAuditAction;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export function mapSuperAdminAuditLogFromRow(
  row: SuperAdminAuditLogRow
): SuperAdminAuditLog {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    actorId: row.actor_id,
    action: row.action,
    reason: row.reason ?? '',
    metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    createdAt: row.created_at,
  };
}

export function mapTenantFeatureOverrideFromRow(
  row: TenantFeatureOverrideRow
): TenantFeatureOverride {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tenantId: row.restaurant_id,
    featureKey: row.feature_key,
    isEnabled: Boolean(row.is_enabled),
    updatedBy: row.updated_by ?? null,
    updatedAt: row.updated_at,
  };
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
    dietaryTags: normalizeDietaryTags(row.dietary_tags),
    allergens: normalizeAllergens(row.allergens),
    spiceLevel: normalizeSpiceLevel(row.spice_level),
    isCombo: Boolean(row.is_combo),
    comboItems: normalizeComboItems(row.combo_items),
    compareAtPrice: normalizeCompareAtPrice(row.compare_at_price),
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
  if (patch.dietaryTags !== undefined) row.dietary_tags = normalizeDietaryTags(patch.dietaryTags);
  if (patch.allergens !== undefined) row.allergens = normalizeAllergens(patch.allergens);
  if (patch.spiceLevel !== undefined) row.spice_level = normalizeSpiceLevel(patch.spiceLevel);
  if (patch.isCombo !== undefined) row.is_combo = Boolean(patch.isCombo);
  if (patch.comboItems !== undefined) row.combo_items = normalizeComboItems(patch.comboItems);
  if (patch.compareAtPrice !== undefined) {
    row.compare_at_price = normalizeCompareAtPrice(patch.compareAtPrice);
  }
  return row;
}

export function mapOrderFromRow(row: OrderRow): Order {
  const method: PaymentMethod =
    row.payment_method === 'upi_qr' ||
    row.payment_method === 'counter_cash' ||
    row.payment_method === 'card'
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
    deliveryLandmark: row.delivery_landmark ? row.delivery_landmark : undefined,
    deliveryPincode: row.delivery_pincode ? row.delivery_pincode : undefined,
    deliveryInstructions: row.delivery_instructions
      ? row.delivery_instructions
      : undefined,
    orderType: row.order_type,
    tableNumber: row.table_number ?? undefined,
    isScheduled: Boolean(row.is_scheduled ?? false),
    scheduledFor: row.scheduled_for ? row.scheduled_for : undefined,
    pickupCode: row.pickup_code ? row.pickup_code : undefined,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal ?? 0),
    deliveryFee: Number(row.delivery_fee ?? 0),
    packagingFee: Number(row.packaging_fee ?? 0),
    serviceChargeAmount:
      row.service_charge_amount !== undefined && row.service_charge_amount !== null
        ? Number(row.service_charge_amount)
        : undefined,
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
    riderName: typeof row.rider_name === 'string' ? row.rider_name : '',
    riderPhone: typeof row.rider_phone === 'string' ? row.rider_phone : '',
    riderLat: parseOptionalCoord(row.rider_lat, -90, 90),
    riderLng: parseOptionalCoord(row.rider_lng, -180, 180),
    riderHeading: Number.isFinite(Number(row.rider_heading)) ? Number(row.rider_heading) : 0,
    riderLocationUpdatedAt: row.rider_location_updated_at ?? null,
    deliveryLat: parseOptionalCoord(row.delivery_lat, -90, 90),
    deliveryLng: parseOptionalCoord(row.delivery_lng, -180, 180),
    etaMinutes:
      row.eta_minutes !== undefined && row.eta_minutes !== null && Number.isFinite(Number(row.eta_minutes))
        ? Math.max(0, Math.round(Number(row.eta_minutes)))
        : null,
    trackingEvents: normalizeTrackingEvents(row.tracking_events),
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
    delivery_landmark: order.deliveryLandmark ?? '',
    delivery_pincode: order.deliveryPincode ?? '',
    delivery_instructions: order.deliveryInstructions ?? '',
    order_type: order.orderType,
    table_number: order.tableNumber ?? null,
    is_scheduled: Boolean(order.isScheduled ?? false),
    scheduled_for: order.scheduledFor ?? null,
    pickup_code: order.pickupCode ?? '',
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    packaging_fee: order.packagingFee,
    service_charge_amount: order.serviceChargeAmount ?? 0,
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
    rider_name: order.riderName ?? '',
    rider_phone: order.riderPhone ?? '',
    rider_lat: order.riderLat ?? null,
    rider_lng: order.riderLng ?? null,
    rider_heading: order.riderHeading ?? 0,
    rider_location_updated_at: order.riderLocationUpdatedAt ?? null,
    delivery_lat: order.deliveryLat ?? null,
    delivery_lng: order.deliveryLng ?? null,
    eta_minutes: order.etaMinutes ?? null,
    tracking_events: normalizeTrackingEvents(order.trackingEvents),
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

export interface OrderPaymentSplitRow {
  id: string;
  order_id: string;
  restaurant_id: string;
  split_mode: 'equal' | 'by_item' | 'mixed_tender';
  label: string;
  payment_method: 'upi_qr' | 'card' | 'cash' | 'cod';
  amount: number | string;
  assigned_items?: unknown;
  status: 'pending' | 'paid' | 'failed';
  transaction_ref?: string | null;
  paid_at?: string | null;
  created_at: string;
}

export function mapOrderPaymentSplitFromRow(
  row: OrderPaymentSplitRow
): import('@/src/types').OrderPaymentSplit {
  const assignedRaw = Array.isArray(row.assigned_items) ? row.assigned_items : [];
  return {
    id: row.id,
    orderId: row.order_id,
    restaurantId: row.restaurant_id,
    splitMode:
      row.split_mode === 'equal' ||
      row.split_mode === 'by_item' ||
      row.split_mode === 'mixed_tender'
        ? row.split_mode
        : 'equal',
    label: row.label || 'Guest',
    paymentMethod:
      row.payment_method === 'upi_qr' ||
      row.payment_method === 'card' ||
      row.payment_method === 'cash' ||
      row.payment_method === 'cod'
        ? row.payment_method
        : 'upi_qr',
    amount: Number(row.amount ?? 0),
    assignedItems: assignedRaw
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
      .map((entry) => ({
        name: String(entry.name ?? ''),
        quantity: Math.max(1, Math.round(Number(entry.quantity ?? 1) || 1)),
        lineTotal: Number(entry.lineTotal ?? entry.line_total ?? 0),
      })),
    status:
      row.status === 'paid' || row.status === 'failed' || row.status === 'pending'
        ? row.status
        : 'pending',
    transactionRef: typeof row.transaction_ref === 'string' ? row.transaction_ref : '',
    paidAt: row.paid_at ?? null,
    createdAt: row.created_at,
  };
}

export function mapOrderPaymentSplitToInsertRow(
  split: import('@/src/types').OrderPaymentSplit
): Record<string, unknown> {
  return {
    id: split.id,
    order_id: split.orderId,
    restaurant_id: split.restaurantId,
    split_mode: split.splitMode,
    label: split.label,
    payment_method: split.paymentMethod,
    amount: split.amount,
    assigned_items: split.assignedItems ?? [],
    status: split.status,
    transaction_ref: split.transactionRef ?? '',
    paid_at: split.paidAt ?? null,
    created_at: split.createdAt,
  };
}
