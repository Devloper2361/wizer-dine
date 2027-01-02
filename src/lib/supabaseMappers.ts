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
import {
  getSafeGoogleReviewUrl,
  normalizeFeedbackResolutionStatus,
  normalizeFeedbackRoutingAction,
  normalizeFeedbackThreshold,
  sanitizeFeedbackTags,
  sanitizeManagerNote,
} from '@/src/lib/feedbackShield';
import {
  DEFAULT_KDS_OVERDUE_MINUTES,
  DEFAULT_KDS_WARN_MINUTES,
  DEFAULT_PREP_STATION,
  getRestaurantKdsStations,
  normalizeEstimatedPrepMinutes,
  normalizeKdsPriority,
  normalizeKdsStationStatusMap,
  normalizePrepStation,
  sanitizeKdsStations,
} from '@/src/lib/kdsEngine';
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
  loyalty_max_redemption_percent?: number | string | null;
  referral_enabled?: boolean | null;
  referral_referrer_credit?: number | string | null;
  referral_referee_credit?: number | string | null;
  referral_min_order?: number | string | null;
  google_review_url?: string | null;
  feedback_positive_threshold?: number | null;
  feedback_shield_enabled?: boolean | null;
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
  kds_stations?: string[] | null;
  kds_warn_minutes?: number | null;
  kds_overdue_minutes?: number | null;
  reservations_enabled?: boolean | null;
  reservation_slot_minutes?: number | null;
  reservation_avg_turn_minutes?: number | null;
  reservation_open_time?: string | null;
  reservation_close_time?: string | null;
  reservation_max_party_size?: number | null;
  reservation_advance_days?: number | null;
  reservation_auto_confirm?: boolean | null;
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
  section?: string | null;
  capacity?: number | null;
  shape?: string | null;
  floor_x?: number | null;
  floor_y?: number | null;
  floor_status?: string | null;
  current_party_name?: string | null;
  seated_at?: string | null;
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
  prep_station?: string | null;
  estimated_prep_minutes?: number | null;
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
  applied_coupon_id?: string | null;
  auto_discount_applied?: boolean | null;
  applied_discount_label?: string | null;
  discount_amount?: number | string | null;
  loyalty_redeemed?: number | string | null;
  loyalty_earned?: number | string | null;
  referral_code_used?: string | null;
  referral_discount?: number | string | null;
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
  kds_station_status?: Record<string, unknown> | null;
  kds_priority?: string | null;
  kitchen_started_at?: string | null;
  kitchen_ready_at?: string | null;
  kds_bumped_at?: string | null;
  created_at: string;
}

export interface CouponRow {
  id: string;
  restaurant_id: string;
  code: string;
  title?: string | null;
  description?: string | null;
  discount_type: CouponDiscountType;
  value: number | string;
  max_discount?: number | string | null;
  min_order_amount: number | string;
  is_auto_apply?: boolean | null;
  is_happy_hour?: boolean | null;
  happy_hour_start?: string | null;
  happy_hour_end?: string | null;
  active_days?: number[] | null;
  applicable_order_types?: string[] | null;
  usage_limit?: number | null;
  usage_count?: number | null;
  starts_at?: string | null;
  expires_at?: string | null;
  priority?: number | null;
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
  tags?: string[] | null;
  routing_action?: string | null;
  resolution_status?: string | null;
  manager_note?: string | null;
  google_click_tracked?: boolean | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  updated_at?: string | null;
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
    loyaltyMaxRedemptionPercent:
      row.loyalty_max_redemption_percent !== undefined &&
      row.loyalty_max_redemption_percent !== null
        ? Number(row.loyalty_max_redemption_percent)
        : 30,
    referralEnabled: row.referral_enabled !== false,
    referralReferrerCredit:
      row.referral_referrer_credit !== undefined &&
      row.referral_referrer_credit !== null
        ? Number(row.referral_referrer_credit)
        : 50,
    referralRefereeCredit:
      row.referral_referee_credit !== undefined &&
      row.referral_referee_credit !== null
        ? Number(row.referral_referee_credit)
        : 50,
    referralMinOrder:
      row.referral_min_order !== undefined && row.referral_min_order !== null
        ? Number(row.referral_min_order)
        : 249,
    googleReviewUrl: row.google_review_url ?? '',
    feedbackPositiveThreshold: normalizeFeedbackThreshold(
      row.feedback_positive_threshold
    ),
    feedbackShieldEnabled: row.feedback_shield_enabled !== false,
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
    kdsStations: getRestaurantKdsStations({ kdsStations: row.kds_stations ?? undefined }),
    kdsWarnMinutes: Math.min(
      60,
      Math.max(1, Math.round(Number(row.kds_warn_minutes ?? DEFAULT_KDS_WARN_MINUTES) || DEFAULT_KDS_WARN_MINUTES))
    ),
    kdsOverdueMinutes: Math.min(
      120,
      Math.max(2, Math.round(Number(row.kds_overdue_minutes ?? DEFAULT_KDS_OVERDUE_MINUTES) || DEFAULT_KDS_OVERDUE_MINUTES))
    ),
    reservationsEnabled: row.reservations_enabled !== false,
    reservationSlotMinutes: ([15, 30, 45, 60].includes(Number(row.reservation_slot_minutes))
      ? Number(row.reservation_slot_minutes)
      : 30) as 15 | 30 | 45 | 60,
    reservationAvgTurnMinutes: Math.min(
      240,
      Math.max(30, Math.round(Number(row.reservation_avg_turn_minutes ?? 75) || 75))
    ),
    reservationOpenTime:
      typeof row.reservation_open_time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.reservation_open_time.trim())
        ? row.reservation_open_time.trim()
        : '11:30',
    reservationCloseTime:
      typeof row.reservation_close_time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.reservation_close_time.trim())
        ? row.reservation_close_time.trim()
        : '22:30',
    reservationMaxPartySize: Math.min(
      40,
      Math.max(2, Math.round(Number(row.reservation_max_party_size ?? 12) || 12))
    ),
    reservationAdvanceDays: Math.min(
      90,
      Math.max(1, Math.round(Number(row.reservation_advance_days ?? 14) || 14))
    ),
    reservationAutoConfirm: row.reservation_auto_confirm !== false,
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
  if (patch.loyaltyMaxRedemptionPercent !== undefined) {
    row.loyalty_max_redemption_percent = patch.loyaltyMaxRedemptionPercent;
  }
  if (patch.referralEnabled !== undefined) row.referral_enabled = patch.referralEnabled;
  if (patch.referralReferrerCredit !== undefined) {
    row.referral_referrer_credit = patch.referralReferrerCredit;
  }
  if (patch.referralRefereeCredit !== undefined) {
    row.referral_referee_credit = patch.referralRefereeCredit;
  }
  if (patch.referralMinOrder !== undefined) row.referral_min_order = patch.referralMinOrder;
  if (patch.googleReviewUrl !== undefined) {
    row.google_review_url = getSafeGoogleReviewUrl(patch.googleReviewUrl);
  }
  if (patch.feedbackPositiveThreshold !== undefined) {
    row.feedback_positive_threshold = normalizeFeedbackThreshold(
      patch.feedbackPositiveThreshold
    );
  }
  if (patch.feedbackShieldEnabled !== undefined) {
    row.feedback_shield_enabled = Boolean(patch.feedbackShieldEnabled);
  }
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
  if (patch.kdsStations !== undefined) {
    const check = sanitizeKdsStations(patch.kdsStations);
    if (check.ok) row.kds_stations = check.stations;
  }
  if (patch.kdsWarnMinutes !== undefined) {
    const n = Number(patch.kdsWarnMinutes);
    if (Number.isFinite(n)) row.kds_warn_minutes = Math.min(60, Math.max(1, Math.round(n)));
  }
  if (patch.kdsOverdueMinutes !== undefined) {
    const n = Number(patch.kdsOverdueMinutes);
    if (Number.isFinite(n)) row.kds_overdue_minutes = Math.min(120, Math.max(2, Math.round(n)));
  }
  if (patch.reservationsEnabled !== undefined) {
    row.reservations_enabled = Boolean(patch.reservationsEnabled);
  }
  if (patch.reservationSlotMinutes !== undefined) {
    row.reservation_slot_minutes = patch.reservationSlotMinutes;
  }
  if (patch.reservationAvgTurnMinutes !== undefined) {
    const n = Number(patch.reservationAvgTurnMinutes);
    if (Number.isFinite(n)) {
      row.reservation_avg_turn_minutes = Math.min(240, Math.max(30, Math.round(n)));
    }
  }
  if (patch.reservationOpenTime !== undefined) {
    row.reservation_open_time = patch.reservationOpenTime;
  }
  if (patch.reservationCloseTime !== undefined) {
    row.reservation_close_time = patch.reservationCloseTime;
  }
  if (patch.reservationMaxPartySize !== undefined) {
    const n = Number(patch.reservationMaxPartySize);
    if (Number.isFinite(n)) {
      row.reservation_max_party_size = Math.min(40, Math.max(2, Math.round(n)));
    }
  }
  if (patch.reservationAdvanceDays !== undefined) {
    const n = Number(patch.reservationAdvanceDays);
    if (Number.isFinite(n)) {
      row.reservation_advance_days = Math.min(90, Math.max(1, Math.round(n)));
    }
  }
  if (patch.reservationAutoConfirm !== undefined) {
    row.reservation_auto_confirm = Boolean(patch.reservationAutoConfirm);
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
  const shape = row.shape === 'round' || row.shape === 'rect' ? row.shape : 'square';
  const floorStatus =
    row.floor_status === 'occupied' ||
    row.floor_status === 'reserved' ||
    row.floor_status === 'cleaning' ||
    row.floor_status === 'blocked'
      ? row.floor_status
      : 'available';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableNumber: row.table_number,
    qrToken: row.qr_token,
    isActive: Boolean(row.is_active),
    section: typeof row.section === 'string' && row.section.trim() ? row.section.trim() : 'Main Hall',
    capacity: Math.min(24, Math.max(1, Math.round(Number(row.capacity ?? 4) || 4))),
    shape,
    floorX: Math.min(20, Math.max(0, Math.round(Number(row.floor_x ?? 0) || 0))),
    floorY: Math.min(20, Math.max(0, Math.round(Number(row.floor_y ?? 0) || 0))),
    floorStatus,
    currentPartyName: typeof row.current_party_name === 'string' ? row.current_party_name : '',
    seatedAt: row.seated_at ?? null,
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
    prepStation: normalizePrepStation(row.prep_station, DEFAULT_PREP_STATION),
    estimatedPrepMinutes: normalizeEstimatedPrepMinutes(row.estimated_prep_minutes),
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
  if (patch.prepStation !== undefined) {
    row.prep_station = normalizePrepStation(patch.prepStation, DEFAULT_PREP_STATION);
  }
  if (patch.estimatedPrepMinutes !== undefined) {
    row.estimated_prep_minutes = normalizeEstimatedPrepMinutes(patch.estimatedPrepMinutes);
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
    appliedCouponId: row.applied_coupon_id ? String(row.applied_coupon_id) : undefined,
    autoDiscountApplied:
      typeof row.auto_discount_applied === 'boolean'
        ? row.auto_discount_applied
        : undefined,
    appliedDiscountLabel: row.applied_discount_label
      ? String(row.applied_discount_label)
      : undefined,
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
    referralCodeUsed: row.referral_code_used ? String(row.referral_code_used) : undefined,
    referralDiscount:
      row.referral_discount !== undefined && row.referral_discount !== null
        ? Number(row.referral_discount)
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
    kdsStationStatus: normalizeKdsStationStatusMap(row.kds_station_status),
    kdsPriority: normalizeKdsPriority(row.kds_priority),
    kitchenStartedAt: row.kitchen_started_at ?? null,
    kitchenReadyAt: row.kitchen_ready_at ?? null,
    kdsBumpedAt: row.kds_bumped_at ?? null,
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
    applied_coupon_id: order.appliedCouponId ?? null,
    auto_discount_applied: Boolean(order.autoDiscountApplied ?? false),
    applied_discount_label: order.appliedDiscountLabel ?? '',
    discount_amount: order.discountAmount ?? 0,
    loyalty_redeemed: order.loyaltyRedeemed ?? 0,
    loyalty_earned: order.loyaltyEarned ?? 0,
    referral_code_used: order.referralCodeUsed ?? '',
    referral_discount: order.referralDiscount ?? 0,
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
    kds_station_status: normalizeKdsStationStatusMap(order.kdsStationStatus),
    kds_priority: normalizeKdsPriority(order.kdsPriority),
    kitchen_started_at: order.kitchenStartedAt ?? null,
    kitchen_ready_at: order.kitchenReadyAt ?? null,
    kds_bumped_at: order.kdsBumpedAt ?? null,
    created_at: order.createdAt,
  };
  if (order.publicBillToken) {
    row.public_bill_token = order.publicBillToken;
  }
  return row;
}

export function mapCouponFromRow(row: CouponRow): Coupon {
  const activeDays = Array.isArray(row.active_days)
    ? row.active_days
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : undefined;
  const applicableOrderTypes = Array.isArray(row.applicable_order_types)
    ? row.applicable_order_types.filter(
        (t): t is OrderType => t === 'delivery' || t === 'pickup' || t === 'dine_in'
      )
    : undefined;
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    code: row.code,
    title: row.title ? String(row.title) : undefined,
    description: row.description ? String(row.description) : undefined,
    discountType: row.discount_type === 'flat' ? 'flat' : 'percent',
    value: Number(row.value ?? 0),
    maxDiscount:
      row.max_discount !== undefined && row.max_discount !== null
        ? Math.max(0, Number(row.max_discount))
        : 0,
    minOrderAmount: Number(row.min_order_amount ?? 0),
    isAutoApply: Boolean(row.is_auto_apply ?? false),
    isHappyHour: Boolean(row.is_happy_hour ?? false),
    happyHourStart: row.happy_hour_start ? String(row.happy_hour_start) : '',
    happyHourEnd: row.happy_hour_end ? String(row.happy_hour_end) : '',
    activeDays: activeDays && activeDays.length > 0 ? activeDays : [0, 1, 2, 3, 4, 5, 6],
    applicableOrderTypes: applicableOrderTypes ?? [],
    usageLimit:
      row.usage_limit !== undefined && row.usage_limit !== null
        ? Math.max(0, Math.floor(Number(row.usage_limit)))
        : 0,
    usageCount:
      row.usage_count !== undefined && row.usage_count !== null
        ? Math.max(0, Math.floor(Number(row.usage_count)))
        : 0,
    startsAt: row.starts_at ?? null,
    expiresAt: row.expires_at ?? null,
    priority:
      row.priority !== undefined && row.priority !== null
        ? Math.floor(Number(row.priority))
        : 0,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

export function mapCouponToInsertRow(coupon: Coupon): Record<string, unknown> {
  return {
    id: coupon.id,
    restaurant_id: coupon.restaurantId,
    code: coupon.code,
    title: coupon.title ?? '',
    description: coupon.description ?? '',
    discount_type: coupon.discountType,
    value: coupon.value,
    max_discount: coupon.maxDiscount ?? 0,
    min_order_amount: coupon.minOrderAmount ?? 0,
    is_auto_apply: Boolean(coupon.isAutoApply ?? false),
    is_happy_hour: Boolean(coupon.isHappyHour ?? false),
    happy_hour_start: coupon.happyHourStart ?? '',
    happy_hour_end: coupon.happyHourEnd ?? '',
    active_days:
      Array.isArray(coupon.activeDays) && coupon.activeDays.length > 0
        ? coupon.activeDays
        : [0, 1, 2, 3, 4, 5, 6],
    applicable_order_types: Array.isArray(coupon.applicableOrderTypes)
      ? coupon.applicableOrderTypes
      : [],
    usage_limit: Math.max(0, Math.floor(Number(coupon.usageLimit ?? 0))),
    usage_count: Math.max(0, Math.floor(Number(coupon.usageCount ?? 0))),
    starts_at: coupon.startsAt ?? null,
    expires_at: coupon.expiresAt ?? null,
    priority: Math.floor(Number(coupon.priority ?? 0)),
    is_active: Boolean(coupon.isActive),
    created_at: coupon.createdAt,
  };
}

export function mapCouponPatchToRow(patch: Partial<Coupon>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.code !== undefined) row.code = patch.code;
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.discountType !== undefined) row.discount_type = patch.discountType;
  if (patch.value !== undefined) row.value = patch.value;
  if (patch.maxDiscount !== undefined) row.max_discount = patch.maxDiscount;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount;
  if (patch.isAutoApply !== undefined) row.is_auto_apply = patch.isAutoApply;
  if (patch.isHappyHour !== undefined) row.is_happy_hour = patch.isHappyHour;
  if (patch.happyHourStart !== undefined) row.happy_hour_start = patch.happyHourStart;
  if (patch.happyHourEnd !== undefined) row.happy_hour_end = patch.happyHourEnd;
  if (patch.activeDays !== undefined) row.active_days = patch.activeDays;
  if (patch.applicableOrderTypes !== undefined) {
    row.applicable_order_types = patch.applicableOrderTypes;
  }
  if (patch.usageLimit !== undefined) row.usage_limit = patch.usageLimit;
  if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
  if (patch.expiresAt !== undefined) row.expires_at = patch.expiresAt;
  if (patch.priority !== undefined) row.priority = patch.priority;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  return row;
}

export function mapCustomerFeedbackFromRow(row: CustomerFeedbackRow): CustomerFeedback {
  const rating = Number(row.rating ?? 0);
  const routingAction = normalizeFeedbackRoutingAction(row.routing_action, rating, 4);
  const resolutionStatus =
    routingAction === 'google_review'
      ? 'resolved'
      : normalizeFeedbackResolutionStatus(row.resolution_status);
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    orderId: row.order_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    rating,
    comment: row.comment ?? '',
    tags: sanitizeFeedbackTags(row.tags, routingAction),
    routingAction,
    resolutionStatus,
    managerNote: sanitizeManagerNote(row.manager_note),
    googleClickTracked: Boolean(row.google_click_tracked),
    resolvedAt: row.resolved_at ?? null,
    resolvedBy: row.resolved_by ?? null,
    updatedAt: row.updated_at ?? row.created_at,
    createdAt: row.created_at,
  };
}

export function mapCustomerFeedbackToInsertRow(
  fb: CustomerFeedback
): Record<string, unknown> {
  const rating = Math.max(1, Math.min(5, Math.round(Number(fb.rating) || 0)));
  const routingAction = normalizeFeedbackRoutingAction(fb.routingAction, rating, 4);
  return {
    id: fb.id,
    restaurant_id: fb.restaurantId,
    order_id: fb.orderId,
    customer_name: fb.customerName,
    customer_phone: fb.customerPhone,
    rating,
    comment: fb.comment ?? '',
    tags: sanitizeFeedbackTags(fb.tags, routingAction),
    routing_action: routingAction,
    resolution_status:
      routingAction === 'google_review'
        ? 'resolved'
        : normalizeFeedbackResolutionStatus(fb.resolutionStatus),
    manager_note: sanitizeManagerNote(fb.managerNote),
    google_click_tracked: Boolean(fb.googleClickTracked),
    resolved_at: fb.resolvedAt ?? null,
    resolved_by: fb.resolvedBy ?? null,
    updated_at: fb.updatedAt ?? fb.createdAt,
    created_at: fb.createdAt,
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

export interface CustomerSavedAddressRow {
  id: string;
  restaurant_id: string;
  customer_phone: string;
  label: string;
  address_line: string;
  landmark?: string | null;
  pincode?: string | null;
  is_default?: boolean | null;
  created_at: string;
  updated_at: string;
}

export function mapCustomerSavedAddressFromRow(
  row: CustomerSavedAddressRow
): import('@/src/types').CustomerSavedAddress {
  const label =
    row.label === 'Home' || row.label === 'Work' || row.label === 'Other'
      ? row.label
      : 'Home';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    customerPhone: row.customer_phone,
    label,
    addressLine: row.address_line ?? '',
    landmark: row.landmark ?? '',
    pincode: row.pincode ?? '',
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface CustomerFavoriteRow {
  id: string;
  restaurant_id: string;
  customer_phone: string;
  menu_item_id: string;
  created_at: string;
}

export function mapCustomerFavoriteFromRow(
  row: CustomerFavoriteRow
): import('@/src/types').CustomerFavorite {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    customerPhone: row.customer_phone,
    menuItemId: row.menu_item_id,
    createdAt: row.created_at,
  };
}

export interface LoyaltyTransactionRow {
  id: string;
  restaurant_id: string;
  customer_phone: string;
  order_id?: string | null;
  tx_type: string;
  amount: number | string;
  balance_after: number | string;
  note?: string | null;
  created_at: string;
}

export function mapLoyaltyTransactionFromRow(
  row: LoyaltyTransactionRow
): import('@/src/types').LoyaltyTransaction {
  const txType: import('@/src/types').LoyaltyTxType =
    row.tx_type === 'cashback_earn' ||
    row.tx_type === 'wallet_redeem' ||
    row.tx_type === 'referral_referrer_bonus' ||
    row.tx_type === 'referral_referee_credit' ||
    row.tx_type === 'manual_adjustment'
      ? row.tx_type
      : 'cashback_earn';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    customerPhone: row.customer_phone,
    orderId: row.order_id ?? null,
    txType,
    amount: Number(row.amount ?? 0),
    balanceAfter: Math.max(0, Number(row.balance_after ?? 0)),
    note: row.note ?? '',
    createdAt: row.created_at,
  };
}

export function mapLoyaltyTransactionToInsertRow(
  tx: import('@/src/types').LoyaltyTransaction
): Record<string, unknown> {
  return {
    id: tx.id,
    restaurant_id: tx.restaurantId,
    customer_phone: tx.customerPhone,
    order_id: tx.orderId ?? null,
    tx_type: tx.txType,
    amount: tx.amount,
    balance_after: Math.max(0, tx.balanceAfter),
    note: tx.note ?? '',
    created_at: tx.createdAt,
  };
}

export interface CustomerReferralRow {
  id: string;
  restaurant_id: string;
  referral_code: string;
  referrer_phone: string;
  referee_phone: string;
  order_id?: string | null;
  referrer_credit: number | string;
  referee_credit: number | string;
  created_at: string;
}

export function mapCustomerReferralFromRow(
  row: CustomerReferralRow
): import('@/src/types').CustomerReferral {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    referralCode: row.referral_code,
    referrerPhone: row.referrer_phone,
    refereePhone: row.referee_phone,
    orderId: row.order_id ?? null,
    referrerCredit: Number(row.referrer_credit ?? 0),
    refereeCredit: Number(row.referee_credit ?? 0),
    createdAt: row.created_at,
  };
}

export function mapCustomerReferralToInsertRow(
  ref: import('@/src/types').CustomerReferral
): Record<string, unknown> {
  return {
    id: ref.id,
    restaurant_id: ref.restaurantId,
    referral_code: ref.referralCode,
    referrer_phone: ref.referrerPhone,
    referee_phone: ref.refereePhone,
    order_id: ref.orderId ?? null,
    referrer_credit: ref.referrerCredit,
    referee_credit: ref.refereeCredit,
    created_at: ref.createdAt,
  };
}

// ==========================================
// Module #18: Owned Customer CRM Mappers
// ==========================================

export interface CustomerCrmProfileRow {
  id: string;
  restaurant_id: string;
  customer_phone: string;
  display_name?: string | null;
  tags?: string[] | null;
  notes?: string | null;
  whatsapp_opt_in?: boolean | null;
  whatsapp_opt_in_at?: string | null;
  whatsapp_opt_out_at?: string | null;
  preferred_order_type?: string | null;
  last_campaign_sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export function mapCustomerCrmProfileFromRow(
  row: CustomerCrmProfileRow
): import('@/src/types').CustomerCrmProfile {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    customerPhone: row.customer_phone,
    displayName: row.display_name ?? '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    notes: row.notes ?? '',
    whatsappOptIn: Boolean(row.whatsapp_opt_in),
    whatsappOptInAt: row.whatsapp_opt_in_at ?? null,
    whatsappOptOutAt: row.whatsapp_opt_out_at ?? null,
    preferredOrderType:
      row.preferred_order_type === 'delivery' ||
      row.preferred_order_type === 'pickup' ||
      row.preferred_order_type === 'dine_in'
        ? row.preferred_order_type
        : null,
    lastCampaignSentAt: row.last_campaign_sent_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCustomerCrmProfileToUpsertRow(
  profile: import('@/src/types').CustomerCrmProfile
): Record<string, unknown> {
  return {
    id: profile.id,
    restaurant_id: profile.restaurantId,
    customer_phone: profile.customerPhone,
    display_name: profile.displayName ?? null,
    tags: profile.tags ?? [],
    notes: profile.notes ?? '',
    whatsapp_opt_in: Boolean(profile.whatsappOptIn),
    whatsapp_opt_in_at: profile.whatsappOptInAt ?? null,
    whatsapp_opt_out_at: profile.whatsappOptOutAt ?? null,
    preferred_order_type: profile.preferredOrderType ?? null,
    last_campaign_sent_at: profile.lastCampaignSentAt ?? null,
    created_at: profile.createdAt,
    updated_at: profile.updatedAt,
  };
}

export interface CrmWinbackCampaignRow {
  id: string;
  restaurant_id: string;
  name: string;
  target_segment: string;
  channel: string;
  coupon_code?: string | null;
  message_template: string;
  recipient_count: number | string;
  excluded_opt_out_count: number | string;
  created_by: string;
  created_at: string;
}

export function mapCrmWinbackCampaignFromRow(
  row: CrmWinbackCampaignRow
): import('@/src/types').CrmWinbackCampaign {
  const seg = row.target_segment;
  const targetSegment: import('@/src/types').RfmSegment | 'all' =
    seg === 'vip' ||
    seg === 'regular' ||
    seg === 'new' ||
    seg === 'at_risk' ||
    seg === 'churned' ||
    seg === 'all'
      ? seg
      : 'all';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    targetSegment,
    channel: row.channel === 'sms' ? 'sms' : 'whatsapp',
    couponCode: row.coupon_code ?? null,
    messageTemplate: row.message_template,
    recipientCount: Number(row.recipient_count ?? 0),
    excludedOptOutCount: Number(row.excluded_opt_out_count ?? 0),
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export function mapCrmWinbackCampaignToInsertRow(
  campaign: import('@/src/types').CrmWinbackCampaign
): Record<string, unknown> {
  return {
    id: campaign.id,
    restaurant_id: campaign.restaurantId,
    name: campaign.name,
    target_segment: campaign.targetSegment,
    channel: campaign.channel,
    coupon_code: campaign.couponCode ?? null,
    message_template: campaign.messageTemplate,
    recipient_count: campaign.recipientCount,
    excluded_opt_out_count: campaign.excludedOptOutCount,
    created_by: campaign.createdBy,
    created_at: campaign.createdAt,
  };
}

export interface StaffMemberRow {
  id: string;
  user_id?: string | null;
  restaurant_id: string;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  role: string;
  pin_hash?: string | null;
  is_active?: boolean | null;
  permission_overrides?: Record<string, unknown> | null;
  failed_pin_attempts?: number | null;
  pin_locked_until?: string | null;
  last_login_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface StaffActivityLogRow {
  id: string;
  restaurant_id: string;
  staff_id?: string | null;
  staff_name?: string | null;
  staff_role?: string | null;
  action: string;
  resource?: string | null;
  details?: Record<string, unknown> | null;
  created_at: string;
}

export function mapStaffMemberFromRow(
  row: StaffMemberRow
): import('@/src/types').StaffMember {
  const rawRole = row.role;
  const role: import('@/src/types').StaffRole =
    rawRole === 'owner' ||
    rawRole === 'manager' ||
    rawRole === 'cashier' ||
    rawRole === 'chef' ||
    rawRole === 'waiter'
      ? rawRole
      : 'waiter';
  const rawOverrides =
    row.permission_overrides &&
    typeof row.permission_overrides === 'object' &&
    !Array.isArray(row.permission_overrides)
      ? row.permission_overrides
      : {};
  const permissionOverrides: import('@/src/types').StaffPermissionOverrides = {};
  for (const [k, v] of Object.entries(rawOverrides)) {
    if (typeof v === 'boolean') {
      permissionOverrides[k as import('@/src/types').StaffPermission] = v;
    }
  }
  return {
    id: row.id,
    userId: row.user_id ?? null,
    restaurantId: row.restaurant_id,
    displayName: typeof row.display_name === 'string' ? row.display_name : '',
    phone: typeof row.phone === 'string' ? row.phone : '',
    email: typeof row.email === 'string' ? row.email : '',
    role,
    pinHash: typeof row.pin_hash === 'string' ? row.pin_hash : '',
    isActive: row.is_active !== false,
    permissionOverrides,
    failedPinAttempts: Math.max(0, Number(row.failed_pin_attempts ?? 0) || 0),
    pinLockedUntil: row.pin_locked_until ?? null,
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

export function mapStaffMemberToInsertRow(
  member: import('@/src/types').StaffMember
): Record<string, unknown> {
  return {
    ...(member.id ? { id: member.id } : {}),
    user_id: member.userId ?? null,
    restaurant_id: member.restaurantId,
    display_name: member.displayName,
    phone: member.phone,
    email: member.email,
    role: member.role,
    pin_hash: member.pinHash,
    is_active: member.isActive,
    permission_overrides: member.permissionOverrides ?? {},
    failed_pin_attempts: member.failedPinAttempts ?? 0,
    pin_locked_until: member.pinLockedUntil ?? null,
    last_login_at: member.lastLoginAt ?? null,
    updated_at: member.updatedAt,
  };
}

export function mapStaffMemberPatchToRow(
  patch: Partial<Omit<import('@/src/types').StaffMember, 'id' | 'restaurantId' | 'createdAt'>>
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    updated_at: patch.updatedAt ?? new Date().toISOString(),
  };
  if (patch.displayName !== undefined) row.display_name = patch.displayName;
  if (patch.phone !== undefined) row.phone = patch.phone;
  if (patch.email !== undefined) row.email = patch.email;
  if (patch.role !== undefined) row.role = patch.role;
  if (patch.pinHash !== undefined) row.pin_hash = patch.pinHash;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  if (patch.permissionOverrides !== undefined) row.permission_overrides = patch.permissionOverrides;
  if (patch.failedPinAttempts !== undefined) row.failed_pin_attempts = patch.failedPinAttempts;
  if (patch.pinLockedUntil !== undefined) row.pin_locked_until = patch.pinLockedUntil;
  if (patch.lastLoginAt !== undefined) row.last_login_at = patch.lastLoginAt;
  return row;
}

export function mapStaffActivityLogFromRow(
  row: StaffActivityLogRow
): import('@/src/types').StaffActivityLog {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    staffId: row.staff_id ?? null,
    staffName: typeof row.staff_name === 'string' ? row.staff_name : '',
    staffRole: typeof row.staff_role === 'string' ? row.staff_role : '',
    action: row.action,
    resource: typeof row.resource === 'string' ? row.resource : '',
    details:
      row.details && typeof row.details === 'object' && !Array.isArray(row.details)
        ? row.details
        : {},
    createdAt: row.created_at,
  };
}

export function mapStaffActivityLogToInsertRow(
  entry: Omit<import('@/src/types').StaffActivityLog, 'id' | 'createdAt'> & {
    id?: string;
    createdAt?: string;
  }
): Record<string, unknown> {
  return {
    ...(entry.id ? { id: entry.id } : {}),
    restaurant_id: entry.restaurantId,
    staff_id: entry.staffId ?? null,
    staff_name: entry.staffName,
    staff_role: entry.staffRole,
    action: entry.action,
    resource: entry.resource,
    details: entry.details ?? {},
    ...(entry.createdAt ? { created_at: entry.createdAt } : {}),
  };
}

// ============================================================================
// Module: Inventory Management, Recipe Costing (BOM) & Auto Stock Deduction
// ============================================================================

export interface InventoryItemRow {
  id: string;
  restaurant_id: string;
  name: string;
  sku?: string | null;
  category: string;
  unit: string;
  current_stock: number | string;
  par_level: number | string;
  unit_cost: number | string;
  supplier_name?: string | null;
  auto_86_menu_items?: boolean | null;
  is_active?: boolean | null;
  created_at: string;
  updated_at?: string | null;
}

export interface MenuItemRecipeRow {
  id: string;
  restaurant_id: string;
  menu_item_id: string;
  inventory_item_id: string;
  quantity_per_serving: number | string;
  waste_factor_percent?: number | string | null;
  updated_at?: string | null;
}

export interface InventoryTransactionRow {
  id: string;
  restaurant_id: string;
  inventory_item_id: string;
  order_id?: string | null;
  tx_type: string;
  quantity_delta: number | string;
  stock_after: number | string;
  unit_cost_snapshot?: number | string | null;
  note?: string | null;
  actor_name?: string | null;
  created_at: string;
}

export function mapInventoryItemFromRow(
  row: InventoryItemRow
): import('@/src/types').InventoryItem {
  const cat = row.category;
  const category: import('@/src/types').InventoryCategory =
    cat === 'produce' ||
    cat === 'dairy' ||
    cat === 'spices' ||
    cat === 'protein' ||
    cat === 'bakery' ||
    cat === 'beverage' ||
    cat === 'packaging' ||
    cat === 'other'
      ? cat
      : 'other';
  const u = row.unit;
  const unit: import('@/src/types').InventoryUnit =
    u === 'g' || u === 'kg' || u === 'ml' || u === 'l' || u === 'pcs' ? u : 'pcs';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    sku: typeof row.sku === 'string' ? row.sku : '',
    category,
    unit,
    currentStock: Math.max(0, Number(row.current_stock ?? 0) || 0),
    parLevel: Math.max(0, Number(row.par_level ?? 0) || 0),
    unitCost: Math.max(0, Number(row.unit_cost ?? 0) || 0),
    supplierName: typeof row.supplier_name === 'string' ? row.supplier_name : '',
    auto86MenuItems: Boolean(row.auto_86_menu_items),
    isActive: row.is_active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

export function mapInventoryItemToInsertRow(
  item: import('@/src/types').InventoryItem
): Record<string, unknown> {
  return {
    id: item.id,
    restaurant_id: item.restaurantId,
    name: item.name,
    sku: item.sku ?? '',
    category: item.category,
    unit: item.unit,
    current_stock: Math.max(0, item.currentStock),
    par_level: Math.max(0, item.parLevel),
    unit_cost: Math.max(0, item.unitCost),
    supplier_name: item.supplierName ?? '',
    auto_86_menu_items: Boolean(item.auto86MenuItems),
    is_active: item.isActive !== false,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

export function mapInventoryItemPatchToRow(
  patch: Partial<import('@/src/types').InventoryItem>
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    updated_at: patch.updatedAt ?? new Date().toISOString(),
  };
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.sku !== undefined) row.sku = patch.sku;
  if (patch.category !== undefined) row.category = patch.category;
  if (patch.unit !== undefined) row.unit = patch.unit;
  if (patch.currentStock !== undefined) row.current_stock = Math.max(0, patch.currentStock);
  if (patch.parLevel !== undefined) row.par_level = Math.max(0, patch.parLevel);
  if (patch.unitCost !== undefined) row.unit_cost = Math.max(0, patch.unitCost);
  if (patch.supplierName !== undefined) row.supplier_name = patch.supplierName;
  if (patch.auto86MenuItems !== undefined) row.auto_86_menu_items = Boolean(patch.auto86MenuItems);
  if (patch.isActive !== undefined) row.is_active = Boolean(patch.isActive);
  return row;
}

export function mapMenuItemRecipeFromRow(
  row: MenuItemRecipeRow
): import('@/src/types').MenuItemRecipe {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    menuItemId: row.menu_item_id,
    inventoryItemId: row.inventory_item_id,
    quantityPerServing: Math.max(0, Number(row.quantity_per_serving ?? 0) || 0),
    wasteFactorPercent: Math.max(0, Math.min(50, Number(row.waste_factor_percent ?? 0) || 0)),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

export function mapMenuItemRecipeToInsertRow(
  recipe: import('@/src/types').MenuItemRecipe
): Record<string, unknown> {
  return {
    id: recipe.id,
    restaurant_id: recipe.restaurantId,
    menu_item_id: recipe.menuItemId,
    inventory_item_id: recipe.inventoryItemId,
    quantity_per_serving: Math.max(0, recipe.quantityPerServing),
    waste_factor_percent: Math.max(0, Math.min(50, recipe.wasteFactorPercent)),
    updated_at: recipe.updatedAt,
  };
}

export function mapInventoryTransactionFromRow(
  row: InventoryTransactionRow
): import('@/src/types').InventoryTransaction {
  const t = row.tx_type;
  const txType: import('@/src/types').InventoryTxType =
    t === 'purchase_restock' ||
    t === 'order_deduction' ||
    t === 'order_cancel_restore' ||
    t === 'wastage' ||
    t === 'manual_adjustment'
      ? t
      : 'manual_adjustment';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    inventoryItemId: row.inventory_item_id,
    orderId: row.order_id ?? null,
    txType,
    quantityDelta: Number(row.quantity_delta ?? 0) || 0,
    stockAfter: Math.max(0, Number(row.stock_after ?? 0) || 0),
    unitCostSnapshot: Math.max(0, Number(row.unit_cost_snapshot ?? 0) || 0),
    note: typeof row.note === 'string' ? row.note : '',
    actorName: typeof row.actor_name === 'string' ? row.actor_name : '',
    createdAt: row.created_at,
  };
}

export function mapInventoryTransactionToInsertRow(
  tx: import('@/src/types').InventoryTransaction
): Record<string, unknown> {
  return {
    id: tx.id,
    restaurant_id: tx.restaurantId,
    inventory_item_id: tx.inventoryItemId,
    order_id: tx.orderId ?? null,
    tx_type: tx.txType,
    quantity_delta: tx.quantityDelta,
    stock_after: Math.max(0, tx.stockAfter),
    unit_cost_snapshot: Math.max(0, tx.unitCostSnapshot),
    note: tx.note ?? '',
    actor_name: tx.actorName ?? '',
    created_at: tx.createdAt,
  };
}

// ============================================================================
// Module: Analytics, Expense Tracking & Profit & Loss (P&L) Dashboard
// ============================================================================

export interface RestaurantExpenseRow {
  id: string;
  restaurant_id: string;
  title: string;
  category: string;
  amount: number | string;
  expense_date: string;
  payment_method?: string | null;
  is_recurring_monthly?: boolean | null;
  vendor_name?: string | null;
  note?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export function mapRestaurantExpenseFromRow(
  row: RestaurantExpenseRow
): import('@/src/types').RestaurantExpense {
  const c = row.category;
  const category: import('@/src/types').ExpenseCategory =
    c === 'rent' ||
    c === 'salaries' ||
    c === 'utilities' ||
    c === 'ingredients_direct' ||
    c === 'packaging' ||
    c === 'marketing' ||
    c === 'maintenance' ||
    c === 'software' ||
    c === 'delivery_payout' ||
    c === 'misc'
      ? c
      : 'misc';
  const pm = row.payment_method;
  const paymentMethod: import('@/src/types').ExpensePaymentMethod =
    pm === 'cash' || pm === 'upi' || pm === 'card' || pm === 'bank_transfer'
      ? pm
      : 'bank_transfer';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    title: typeof row.title === 'string' ? row.title : '',
    category,
    amount: Math.max(0, Number(row.amount ?? 0) || 0),
    expenseDate:
      typeof row.expense_date === 'string'
        ? row.expense_date.slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    paymentMethod,
    isRecurringMonthly: Boolean(row.is_recurring_monthly),
    vendorName: typeof row.vendor_name === 'string' ? row.vendor_name : '',
    note: typeof row.note === 'string' ? row.note : '',
    createdBy: typeof row.created_by === 'string' ? row.created_by : '',
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

export function mapRestaurantExpenseToInsertRow(
  expense: import('@/src/types').RestaurantExpense
): Record<string, unknown> {
  return {
    id: expense.id,
    restaurant_id: expense.restaurantId,
    title: expense.title,
    category: expense.category,
    amount: expense.amount,
    expense_date: expense.expenseDate,
    payment_method: expense.paymentMethod,
    is_recurring_monthly: Boolean(expense.isRecurringMonthly),
    vendor_name: expense.vendorName ?? '',
    note: expense.note ?? '',
    created_by: expense.createdBy ?? '',
    created_at: expense.createdAt,
    updated_at: expense.updatedAt,
  };
}

export function mapRestaurantExpensePatchToRow(
  patch: Partial<import('@/src/types').RestaurantExpense>
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    updated_at: patch.updatedAt ?? new Date().toISOString(),
  };
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.category !== undefined) row.category = patch.category;
  if (patch.amount !== undefined) row.amount = patch.amount;
  if (patch.expenseDate !== undefined) row.expense_date = patch.expenseDate;
  if (patch.paymentMethod !== undefined) row.payment_method = patch.paymentMethod;
  if (patch.isRecurringMonthly !== undefined) {
    row.is_recurring_monthly = Boolean(patch.isRecurringMonthly);
  }
  if (patch.vendorName !== undefined) row.vendor_name = patch.vendorName;
  if (patch.note !== undefined) row.note = patch.note;
  return row;
}

// ============================================================================
// Module: Table Reservations, Walk-In Waitlist & Live Floor Map
// ============================================================================

export interface TableReservationRow {
  id: string;
  restaurant_id: string;
  table_id?: string | null;
  booking_code: string;
  customer_name: string;
  customer_phone: string;
  party_size: number | string;
  reservation_date: string;
  slot_time: string;
  duration_minutes?: number | string | null;
  seating_preference?: string | null;
  occasion?: string | null;
  special_request?: string | null;
  status: string;
  source?: string | null;
  lookup_token_hash?: string | null;
  assigned_by?: string | null;
  seated_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export function mapTableReservationFromRow(
  row: TableReservationRow
): import('@/src/types').TableReservation {
  const occ = row.occasion;
  const occasion: import('@/src/types').ReservationOccasion =
    occ === 'birthday' || occ === 'anniversary' || occ === 'business' || occ === 'family'
      ? occ
      : '';
  const st = row.status;
  const status: import('@/src/types').ReservationStatus =
    st === 'pending' ||
    st === 'confirmed' ||
    st === 'seated' ||
    st === 'completed' ||
    st === 'cancelled' ||
    st === 'no_show'
      ? st
      : 'confirmed';
  const src = row.source;
  const source: import('@/src/types').ReservationSource =
    src === 'online' || src === 'walk_in' || src === 'phone' ? src : 'online';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableId: row.table_id ?? null,
    bookingCode: typeof row.booking_code === 'string' ? row.booking_code : '',
    customerName: typeof row.customer_name === 'string' ? row.customer_name : '',
    customerPhone: typeof row.customer_phone === 'string' ? row.customer_phone : '',
    partySize: Math.max(1, Math.round(Number(row.party_size ?? 2) || 2)),
    reservationDate:
      typeof row.reservation_date === 'string'
        ? row.reservation_date.slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    slotTime: typeof row.slot_time === 'string' ? row.slot_time : '19:30',
    durationMinutes: Math.max(30, Math.round(Number(row.duration_minutes ?? 75) || 75)),
    seatingPreference: typeof row.seating_preference === 'string' ? row.seating_preference : '',
    occasion,
    specialRequest: typeof row.special_request === 'string' ? row.special_request : '',
    status,
    source,
    lookupTokenHash: typeof row.lookup_token_hash === 'string' ? row.lookup_token_hash : '',
    assignedBy: typeof row.assigned_by === 'string' ? row.assigned_by : '',
    seatedAt: row.seated_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

export function mapTableReservationToInsertRow(
  res: import('@/src/types').TableReservation
): Record<string, unknown> {
  return {
    id: res.id,
    restaurant_id: res.restaurantId,
    table_id: res.tableId ?? null,
    booking_code: res.bookingCode,
    customer_name: res.customerName,
    customer_phone: res.customerPhone,
    party_size: res.partySize,
    reservation_date: res.reservationDate,
    slot_time: res.slotTime,
    duration_minutes: res.durationMinutes,
    seating_preference: res.seatingPreference ?? '',
    occasion: res.occasion ?? '',
    special_request: res.specialRequest ?? '',
    status: res.status,
    source: res.source,
    lookup_token_hash: res.lookupTokenHash ?? '',
    assigned_by: res.assignedBy ?? '',
    seated_at: res.seatedAt ?? null,
    cancelled_at: res.cancelledAt ?? null,
    created_at: res.createdAt,
    updated_at: res.updatedAt,
  };
}

export interface WalkinWaitlistRow {
  id: string;
  restaurant_id: string;
  customer_name: string;
  customer_phone: string;
  party_size: number | string;
  seating_preference?: string | null;
  quoted_wait_minutes?: number | string | null;
  position_number?: number | string | null;
  status: string;
  assigned_table_id?: string | null;
  note?: string | null;
  notified_at?: string | null;
  seated_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export function mapWalkinWaitlistFromRow(
  row: WalkinWaitlistRow
): import('@/src/types').WalkinWaitlistEntry {
  const st = row.status;
  const status: import('@/src/types').WaitlistStatus =
    st === 'waiting' ||
    st === 'notified' ||
    st === 'seated' ||
    st === 'cancelled' ||
    st === 'no_show'
      ? st
      : 'waiting';
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    customerName: typeof row.customer_name === 'string' ? row.customer_name : '',
    customerPhone: typeof row.customer_phone === 'string' ? row.customer_phone : '',
    partySize: Math.max(1, Math.round(Number(row.party_size ?? 2) || 2)),
    seatingPreference: typeof row.seating_preference === 'string' ? row.seating_preference : '',
    quotedWaitMinutes: Math.max(0, Math.round(Number(row.quoted_wait_minutes ?? 15) || 0)),
    positionNumber: Math.max(1, Math.round(Number(row.position_number ?? 1) || 1)),
    status,
    assignedTableId: row.assigned_table_id ?? null,
    note: typeof row.note === 'string' ? row.note : '',
    notifiedAt: row.notified_at ?? null,
    seatedAt: row.seated_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

export function mapWalkinWaitlistToInsertRow(
  entry: import('@/src/types').WalkinWaitlistEntry
): Record<string, unknown> {
  return {
    id: entry.id,
    restaurant_id: entry.restaurantId,
    customer_name: entry.customerName,
    customer_phone: entry.customerPhone,
    party_size: entry.partySize,
    seating_preference: entry.seatingPreference ?? '',
    quoted_wait_minutes: entry.quotedWaitMinutes,
    position_number: entry.positionNumber,
    status: entry.status,
    assigned_table_id: entry.assignedTableId ?? null,
    note: entry.note ?? '',
    notified_at: entry.notifiedAt ?? null,
    seated_at: entry.seatedAt ?? null,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
  };
}


