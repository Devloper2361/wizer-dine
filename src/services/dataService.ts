import type { Session } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  calculateBill,
  DEFAULT_RECEIPT_FOOTER_NOTE,
  filterByRestaurant,
  generateDraftOrderId,
  getCartForRestaurant,
  getInitialPaymentStatus,
  normalizeGstin,
  normalizeHexColor,
  normalizePaymentModes,
  normalizeReceiptPaperSize,
  roundCurrency,
  sanitizeSlug,
  setCartForRestaurant,
} from '@/src/lib/billing';
import {
  buildCartLineKey,
  getCartLineKey,
  getCustomerProfileByPhone,
  normalizeCouponCode,
  validateAndCalculateCoupon,
} from '@/src/lib/growth';
import {
  buildOffersOverview,
  selectBestDiscount,
} from '@/src/lib/couponsEngine';
import type {
  FeedbackMetrics,
  FeedbackResolutionStatus,
  FeedbackRoutingAction,
  FeedbackShieldSettings,
  NextAutoDiscountHint,
  PublicOfferSummary,
} from '@/src/types';
import {
  classifyFeedbackRating,
  getSafeGoogleReviewUrl,
  normalizeFeedbackResolutionStatus,
  normalizeFeedbackRoutingAction,
  normalizeFeedbackThreshold,
  sanitizeFeedbackTags,
  sanitizeManagerNote,
} from '@/src/lib/feedbackShield';
import {
  applyFeatureOverridesPatch,
  findMissingParentDependencies,
  findSoftDisabledChildren,
  getFeatureDefinition,
  getRequiredAncestors,
  normalizePlanTier,
  overridesArrayToMap,
  resolveEffectiveFeature,
  type FeatureKey,
} from '@/src/lib/featureFlags';
import {
  normalizeAllergens,
  normalizeComboItems,
  normalizeCompareAtPrice,
  normalizeDietaryTags,
  normalizeSpiceLevel,
} from '@/src/lib/dynamicMenu';
import {
  validateCustomDomain,
  validateSubdomain,
} from '@/src/lib/tenantRouting';
import {
  generateDineInPin,
  generatePublicBillToken,
  generateSecureTableToken,
  isValidDineInPin,
  maskPhoneNumber,
  normalizeServiceablePincodes,
  sanitizeCustomerName,
  sanitizeDeliveryInstructions,
  sanitizeDeliveryLandmark,
  sanitizeDeliveryPincode,
  sanitizeDineInPin,
  sanitizeFeedbackComment,
  sanitizeIndianPhone,
  sanitizeOrderId,
  sanitizeTableNumber,
  validateAndPriceOrder,
} from '@/src/lib/security';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  uploadRestaurantAsset,
} from '@/src/lib/supabase';
import {
  mapCategoryFromRow,
  mapCouponFromRow,
  mapCustomerFeedbackFromRow,
  mapMenuItemFromRow,
  mapMenuItemPatchToRow,
  mapOrderFromRow,
  mapOrderToInsertRow,
  mapRestaurantFromRow,
  mapRestaurantPatchToRow,
  mapRestaurantTableFromRow,
  mapTenantFeatureOverrideFromRow,
  type CategoryRow,
  type CouponRow,
  type CustomerFeedbackRow,
  type MenuItemRow,
  type OrderRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type StaffRow,
  type TenantFeatureOverrideRow,
} from '@/src/lib/supabaseMappers';
import {
  auditActionForBillingStatus,
  BILLING_SUSPENDED_MESSAGE,
  normalizeBillingStatus,
} from '@/src/lib/impersonation';
import {
  generatePickupCode,
  isValidPickupCode,
  normalizeEstimatedPickupMins,
  normalizePreorderMaxDaysAhead,
  normalizeSlotInterval,
  sanitizePickupInstructions,
  validateScheduledPickupSlot,
} from '@/src/lib/pickupSlots';
import {
  applyTrackingPatchToOrder,
  deriveDefaultDestinationCoords,
  normalizeTrackingEvents,
  parseOptionalCoord,
  setLocalOrderTrackingOverride,
  type OrderTrackingPatch,
  type PublicTrackingPayload,
} from '@/src/lib/orderTracking';
import {
  buildOrderPaymentSplits,
  normalizeGatewayProvider,
  normalizeMaxBillSplits,
  summarizeOrderSplits,
} from '@/src/lib/paymentSplits';
import {
  computeWalletBalance,
  fromPaise,
  generateDeterministicReferralCode,
  normalizeLoyaltySettings,
  normalizeReferralCode,
  toPaise,
  validateReferralApplication,
  type LoyaltySettings,
} from '@/src/lib/loyaltyWallet';
import {
  DEFAULT_ESTIMATED_PREP_MINUTES,
  DEFAULT_KDS_OVERDUE_MINUTES,
  DEFAULT_KDS_STATIONS,
  DEFAULT_KDS_WARN_MINUTES,
  DEFAULT_PREP_STATION,
  applyKdsActionToOrder,
  buildMenuItemsByIdMap,
  getRestaurantKdsStations,
  normalizeEstimatedPrepMinutes,
  normalizeKdsPriority,
  normalizeKdsStationStatusMap,
  normalizePrepStation,
  sanitizeKdsStations,
  setLocalKdsOrderOverride,
  type KdsActionPayload,
} from '@/src/lib/kdsEngine';
import type {
  BillingStatus,
  BulkMenuImportItem,
  CartByRestaurant,
  CartItem,
  Category,
  Coupon,
  CouponDiscountType,
  CreateRestaurantInput,
  CrmCustomerListItem,
  CrmSummary,
  CrmWinbackCampaign,
  CrmWinbackChannel,
  Customer360Profile,
  CustomerCrmProfile,
  AddressLabel,
  CustomerFavorite,
  CustomerFeedback,
  CustomerLoyaltySummary,
  CustomerProfileOrderSummary,
  CustomerReferral,
  CustomerSavedAddress,
  DataMode,
  LoyaltyTransaction,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderItem,
  OrderPaymentSplit,
  OrderSplitSummary,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  PlanTier,
  PlatformData,
  ReconciledReorderItem,
  ReconcileReorderResult,
  Restaurant,
  RestaurantTable,
  RfmSegment,
  SplitMode,
  SplitPaymentMethod,
  StaffMembership,
  SuperAdminAuditLog,
  TenantFeatureOverride,
} from '@/src/types';

const DATA_STORAGE_KEY = 'thalidesk_v1_data';
const CART_STORAGE_KEY = 'thalidesk_v1_carts';

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function isValidPlatformData(value: unknown): value is PlatformData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.restaurants) &&
    Array.isArray(candidate.categories) &&
    Array.isArray(candidate.menuItems) &&
    Array.isArray(candidate.orders)
  );
}

/**
 * Ensures older localStorage records saved before UPI fields were added
 * remain fully compatible without crashing or wiping user data.
 */
function migratePlatformData(raw: PlatformData): PlatformData {
  const seed = createSeedData();
  const seedRestaurants = new Map(seed.restaurants.map((r) => [r.id, r]));
  const seedItems = new Map(seed.menuItems.map((m) => [m.id, m]));

  const restaurants: Restaurant[] = raw.restaurants.map((r) => {
    const seedFallback = seedRestaurants.get(r.id);
    return {
      ...r,
      latitude:
        parseOptionalCoord(r.latitude, -90, 90) ??
        seedFallback?.latitude ??
        undefined,
      longitude:
        parseOptionalCoord(r.longitude, -180, 180) ??
        seedFallback?.longitude ??
        undefined,
      freeDeliveryAbove:
        typeof r.freeDeliveryAbove === 'number' && Number.isFinite(r.freeDeliveryAbove)
          ? Math.max(0, roundCurrency(r.freeDeliveryAbove))
          : seedFallback?.freeDeliveryAbove ?? 0,
      estimatedDeliveryMins:
        typeof r.estimatedDeliveryMins === 'number' &&
        Number.isFinite(r.estimatedDeliveryMins)
          ? Math.min(180, Math.max(5, Math.round(r.estimatedDeliveryMins)))
          : seedFallback?.estimatedDeliveryMins ?? 35,
      serviceablePincodes: Array.isArray(r.serviceablePincodes)
        ? normalizeServiceablePincodes(r.serviceablePincodes)
        : seedFallback?.serviceablePincodes ?? [],
      estimatedPickupMins: normalizeEstimatedPickupMins(
        r.estimatedPickupMins ?? seedFallback?.estimatedPickupMins
      ),
      allowScheduledPreorders:
        typeof r.allowScheduledPreorders === 'boolean'
          ? r.allowScheduledPreorders
          : seedFallback?.allowScheduledPreorders ?? true,
      preorderSlotIntervalMins: normalizeSlotInterval(
        r.preorderSlotIntervalMins ?? seedFallback?.preorderSlotIntervalMins
      ),
      preorderMaxDaysAhead: normalizePreorderMaxDaysAhead(
        r.preorderMaxDaysAhead ?? seedFallback?.preorderMaxDaysAhead
      ),
      pickupInstructions:
        typeof r.pickupInstructions === 'string'
          ? sanitizePickupInstructions(r.pickupInstructions)
          : seedFallback?.pickupInstructions ?? '',
      upiId:
        typeof r.upiId === 'string'
          ? r.upiId
          : seedFallback?.upiId ?? '',
      upiQrImageUrl:
        typeof r.upiQrImageUrl === 'string' ? r.upiQrImageUrl : '',
      paymentModes: normalizePaymentModes(r.paymentModes),
      allowBillSplit:
        typeof r.allowBillSplit === 'boolean'
          ? r.allowBillSplit
          : seedFallback?.allowBillSplit ?? true,
      maxBillSplits: normalizeMaxBillSplits(
        r.maxBillSplits ?? seedFallback?.maxBillSplits
      ),
      paymentGatewayProvider: normalizeGatewayProvider(
        r.paymentGatewayProvider ?? seedFallback?.paymentGatewayProvider
      ),
      loyaltyPercent:
        typeof r.loyaltyPercent === 'number' && Number.isFinite(r.loyaltyPercent)
          ? r.loyaltyPercent
          : seedFallback?.loyaltyPercent ?? 5,
      loyaltyEnabled:
        typeof r.loyaltyEnabled === 'boolean' ? r.loyaltyEnabled : true,
      googleReviewUrl:
        typeof r.googleReviewUrl === 'string'
          ? r.googleReviewUrl
          : seedFallback?.googleReviewUrl ?? '',
      feedbackPositiveThreshold: normalizeFeedbackThreshold(
        r.feedbackPositiveThreshold ?? seedFallback?.feedbackPositiveThreshold
      ),
      feedbackShieldEnabled:
        typeof r.feedbackShieldEnabled === 'boolean'
          ? r.feedbackShieldEnabled
          : seedFallback?.feedbackShieldEnabled !== false,
      openingTime:
        typeof r.openingTime === 'string' && r.openingTime.trim()
          ? r.openingTime
          : seedFallback?.openingTime ?? '11:00',
      closingTime:
        typeof r.closingTime === 'string' && r.closingTime.trim()
          ? r.closingTime
          : seedFallback?.closingTime ?? '23:00',
      overrideHours:
        typeof r.overrideHours === 'boolean'
          ? r.overrideHours
          : seedFallback?.overrideHours ?? false,
      gstin:
        typeof r.gstin === 'string'
          ? normalizeGstin(r.gstin)
          : seedFallback?.gstin ?? '',
      fssaiNumber:
        typeof r.fssaiNumber === 'string'
          ? r.fssaiNumber.trim()
          : seedFallback?.fssaiNumber ?? '',
      receiptPaperSize: normalizeReceiptPaperSize(
        r.receiptPaperSize ?? seedFallback?.receiptPaperSize
      ),
      receiptFooterNote:
        typeof r.receiptFooterNote === 'string'
          ? r.receiptFooterNote
          : seedFallback?.receiptFooterNote ?? DEFAULT_RECEIPT_FOOTER_NOTE,
      requireDineInPin:
        typeof r.requireDineInPin === 'boolean'
          ? r.requireDineInPin
          : seedFallback?.requireDineInPin ?? false,
      dineInPin:
        typeof r.dineInPin === 'string' && isValidDineInPin(r.dineInPin)
          ? r.dineInPin
          : seedFallback?.dineInPin ?? '4829',
      dineInPayAtTable:
        typeof r.dineInPayAtTable === 'boolean'
          ? r.dineInPayAtTable
          : seedFallback?.dineInPayAtTable ?? true,
      dineInPayAtCounter:
        typeof r.dineInPayAtCounter === 'boolean'
          ? r.dineInPayAtCounter
          : seedFallback?.dineInPayAtCounter ?? true,
      dineInServiceChargePercent:
        typeof r.dineInServiceChargePercent === 'number' &&
        Number.isFinite(r.dineInServiceChargePercent)
          ? Math.min(15, Math.max(0, roundCurrency(r.dineInServiceChargePercent)))
          : seedFallback?.dineInServiceChargePercent ?? 0,
      planTier: normalizePlanTier(r.planTier, seedFallback?.planTier ?? 'growth'),
      billingStatus: normalizeBillingStatus(
        r.billingStatus,
        seedFallback?.billingStatus ?? 'active'
      ),
      suspendedReason:
        typeof r.suspendedReason === 'string'
          ? r.suspendedReason
          : seedFallback?.suspendedReason ?? '',
      suspendedAt:
        typeof r.suspendedAt === 'string' || r.suspendedAt === null
          ? r.suspendedAt
          : seedFallback?.suspendedAt ?? null,
      suspendedBy:
        typeof r.suspendedBy === 'string'
          ? r.suspendedBy
          : seedFallback?.suspendedBy ?? '',
      subdomain: (() => {
        if (typeof r.subdomain === 'string') {
          const check = validateSubdomain(r.subdomain);
          return check.valid && check.normalized ? check.normalized : undefined;
        }
        return seedFallback?.subdomain;
      })(),
      customDomain: (() => {
        if (typeof r.customDomain === 'string') {
          const check = validateCustomDomain(r.customDomain);
          return check.valid && check.normalized ? check.normalized : undefined;
        }
        return seedFallback?.customDomain;
      })(),
      kdsStations: (() => {
        const checked = sanitizeKdsStations(r.kdsStations);
        if (checked.ok) return checked.stations;
        if (seedFallback?.kdsStations && seedFallback.kdsStations.length > 0) {
          return [...seedFallback.kdsStations];
        }
        return [...DEFAULT_KDS_STATIONS];
      })(),
      kdsWarnMinutes:
        typeof r.kdsWarnMinutes === 'number' && Number.isFinite(r.kdsWarnMinutes)
          ? Math.min(60, Math.max(1, Math.round(r.kdsWarnMinutes)))
          : seedFallback?.kdsWarnMinutes ?? DEFAULT_KDS_WARN_MINUTES,
      kdsOverdueMinutes:
        typeof r.kdsOverdueMinutes === 'number' && Number.isFinite(r.kdsOverdueMinutes)
          ? Math.min(120, Math.max(2, Math.round(r.kdsOverdueMinutes)))
          : seedFallback?.kdsOverdueMinutes ?? DEFAULT_KDS_OVERDUE_MINUTES,
    };
  });

  // Backfill demo dish variants/addons and Module #10 dynamic menu metadata safely
  const menuItems: MenuItem[] = raw.menuItems.map((m) => {
    const seedItem = seedItems.get(m.id);
    return {
      ...m,
      variants:
        Array.isArray(m.variants)
          ? m.variants
          : seedItem?.variants,
      addons:
        Array.isArray(m.addons)
          ? m.addons
          : seedItem?.addons,
      dietaryTags:
        Array.isArray(m.dietaryTags)
          ? normalizeDietaryTags(m.dietaryTags)
          : seedItem?.dietaryTags ?? (m.isVeg ? ['veg'] : ['non_veg']),
      allergens:
        Array.isArray(m.allergens)
          ? normalizeAllergens(m.allergens)
          : seedItem?.allergens ?? [],
      spiceLevel:
        m.spiceLevel !== undefined
          ? normalizeSpiceLevel(m.spiceLevel)
          : seedItem?.spiceLevel ?? 'none',
      isCombo:
        typeof m.isCombo === 'boolean'
          ? m.isCombo
          : seedItem?.isCombo ?? false,
      comboItems:
        Array.isArray(m.comboItems)
          ? normalizeComboItems(m.comboItems)
          : seedItem?.comboItems ?? [],
      compareAtPrice:
        m.compareAtPrice !== undefined
          ? normalizeCompareAtPrice(m.compareAtPrice)
          : seedItem?.compareAtPrice ?? 0,
      prepStation: normalizePrepStation(
        m.prepStation,
        seedItem?.prepStation ?? DEFAULT_PREP_STATION
      ),
      estimatedPrepMinutes: normalizeEstimatedPrepMinutes(
        m.estimatedPrepMinutes ?? seedItem?.estimatedPrepMinutes ?? DEFAULT_ESTIMATED_PREP_MINUTES
      ),
    };
  });

  const orders: Order[] = raw.orders.map((o) => {
    const method: PaymentMethod =
      o.paymentMethod === 'upi_qr' ||
      o.paymentMethod === 'counter_cash' ||
      o.paymentMethod === 'card'
        ? o.paymentMethod
        : 'counter_cash';
    const paymentStatus: PaymentStatus =
      o.paymentStatus === 'unpaid' ||
      o.paymentStatus === 'pending_verification' ||
      o.paymentStatus === 'paid'
        ? o.paymentStatus
        : o.status === 'delivered'
          ? 'paid'
          : getInitialPaymentStatus(method);
    return {
      ...o,
      paymentMethod: method,
      paymentStatus,
      upiRef: typeof o.upiRef === 'string' ? o.upiRef : undefined,
      deliveryLandmark:
        typeof o.deliveryLandmark === 'string' && o.deliveryLandmark.trim()
          ? sanitizeDeliveryLandmark(o.deliveryLandmark)
          : undefined,
      deliveryPincode:
        typeof o.deliveryPincode === 'string' && o.deliveryPincode.trim()
          ? sanitizeDeliveryPincode(o.deliveryPincode) || undefined
          : undefined,
      deliveryInstructions:
        typeof o.deliveryInstructions === 'string' && o.deliveryInstructions.trim()
          ? sanitizeDeliveryInstructions(o.deliveryInstructions)
          : undefined,
      isScheduled: o.orderType === 'pickup' ? Boolean(o.isScheduled) : false,
      scheduledFor:
        o.orderType === 'pickup' &&
        o.isScheduled &&
        typeof o.scheduledFor === 'string' &&
        o.scheduledFor.trim()
          ? o.scheduledFor.trim()
          : undefined,
      pickupCode:
        o.orderType === 'pickup'
          ? typeof o.pickupCode === 'string' && isValidPickupCode(o.pickupCode)
            ? o.pickupCode.trim().toUpperCase()
            : generatePickupCode()
          : undefined,
      publicBillToken:
        typeof o.publicBillToken === 'string' && o.publicBillToken.trim().length >= 16
          ? o.publicBillToken.trim()
          : generatePublicBillToken(),
      riderName: typeof o.riderName === 'string' ? o.riderName : undefined,
      riderPhone: typeof o.riderPhone === 'string' ? o.riderPhone : undefined,
      riderLat: parseOptionalCoord(o.riderLat, -90, 90),
      riderLng: parseOptionalCoord(o.riderLng, -180, 180),
      riderHeading:
        typeof o.riderHeading === 'number' && Number.isFinite(o.riderHeading)
          ? o.riderHeading
          : undefined,
      riderLocationUpdatedAt:
        typeof o.riderLocationUpdatedAt === 'string' ? o.riderLocationUpdatedAt : null,
      deliveryLat:
        parseOptionalCoord(o.deliveryLat, -90, 90) ??
        (() => {
          const rest = restaurants.find((r) => r.id === o.restaurantId);
          return rest ? deriveDefaultDestinationCoords(rest, o.id).lat : null;
        })(),
      deliveryLng:
        parseOptionalCoord(o.deliveryLng, -180, 180) ??
        (() => {
          const rest = restaurants.find((r) => r.id === o.restaurantId);
          return rest ? deriveDefaultDestinationCoords(rest, o.id).lng : null;
        })(),
      etaMinutes:
        typeof o.etaMinutes === 'number' && Number.isFinite(o.etaMinutes)
          ? Math.max(0, Math.round(o.etaMinutes))
          : null,
      trackingEvents: normalizeTrackingEvents(o.trackingEvents),
      kdsStationStatus: normalizeKdsStationStatusMap(o.kdsStationStatus),
      kdsPriority: normalizeKdsPriority(o.kdsPriority),
      kitchenStartedAt:
        typeof o.kitchenStartedAt === 'string' || o.kitchenStartedAt === null
          ? o.kitchenStartedAt
          : null,
      kitchenReadyAt:
        typeof o.kitchenReadyAt === 'string' || o.kitchenReadyAt === null
          ? o.kitchenReadyAt
          : null,
      kdsBumpedAt:
        typeof o.kdsBumpedAt === 'string' || o.kdsBumpedAt === null
          ? o.kdsBumpedAt
          : null,
    };
  });

  // Backfill Module #12 & #13 seeded demo orders if missing in older localStorage
  const existingOrderIds = new Set(orders.map((o) => o.id));
  for (const seedOrder of seed.orders) {
    if (
      (seedOrder.status === 'out_for_delivery' ||
        seedOrder.id === 'ORD-1205' ||
        seedOrder.id === 'ORD-2205') &&
      !existingOrderIds.has(seedOrder.id)
    ) {
      orders.unshift(seedOrder);
      existingOrderIds.add(seedOrder.id);
    }
  }

  // Backfill Module #13 orderPaymentSplits
  const existingSplits: OrderPaymentSplit[] = Array.isArray(raw.orderPaymentSplits)
    ? raw.orderPaymentSplits
    : [];
  const existingSplitIds = new Set(existingSplits.map((s) => s.id));
  const orderPaymentSplits: OrderPaymentSplit[] = [...existingSplits];
  for (const seedSplit of seed.orderPaymentSplits ?? []) {
    if (!existingSplitIds.has(seedSplit.id)) {
      orderPaymentSplits.push(seedSplit);
      existingSplitIds.add(seedSplit.id);
    }
  }

  const splitsByOrderId = new Map<string, OrderPaymentSplit[]>();
  for (const split of orderPaymentSplits) {
    const bucket = splitsByOrderId.get(split.orderId) ?? [];
    bucket.push(split);
    splitsByOrderId.set(split.orderId, bucket);
  }
  const ordersWithSplits: Order[] = orders.map((order) => {
    const matched = splitsByOrderId.get(order.id);
    return matched && matched.length > 0 ? { ...order, paymentSplits: matched } : order;
  });

  const coupons: Coupon[] = Array.isArray(raw.coupons)
    ? raw.coupons.map((c) => ({
        ...c,
        title: typeof c.title === 'string' ? c.title : '',
        description: typeof c.description === 'string' ? c.description : '',
        maxDiscount: Number.isFinite(Number(c.maxDiscount)) ? Math.max(0, Number(c.maxDiscount)) : 0,
        isAutoApply: Boolean(c.isAutoApply ?? false),
        isHappyHour: Boolean(c.isHappyHour ?? false),
        happyHourStart: typeof c.happyHourStart === 'string' ? c.happyHourStart : '',
        happyHourEnd: typeof c.happyHourEnd === 'string' ? c.happyHourEnd : '',
        activeDays:
          Array.isArray(c.activeDays) && c.activeDays.length > 0
            ? c.activeDays
            : [0, 1, 2, 3, 4, 5, 6],
        applicableOrderTypes: Array.isArray(c.applicableOrderTypes)
          ? c.applicableOrderTypes
          : [],
        usageLimit: Number.isFinite(Number(c.usageLimit)) ? Math.max(0, Math.floor(Number(c.usageLimit))) : 0,
        usageCount: Number.isFinite(Number(c.usageCount)) ? Math.max(0, Math.floor(Number(c.usageCount))) : 0,
        startsAt: c.startsAt ?? null,
        expiresAt: c.expiresAt ?? null,
        priority: Number.isFinite(Number(c.priority)) ? Math.floor(Number(c.priority)) : 0,
      }))
    : seed.coupons ?? [];

  const customerFeedback: CustomerFeedback[] = Array.isArray(raw.customerFeedback)
    ? raw.customerFeedback.map((fb) => {
        const rating = Number(fb.rating ?? 0);
        const routingAction = normalizeFeedbackRoutingAction(
          fb.routingAction,
          rating,
          4
        );
        const resolutionStatus =
          routingAction === 'google_review'
            ? 'resolved'
            : normalizeFeedbackResolutionStatus(fb.resolutionStatus);
        return {
          ...fb,
          tags: sanitizeFeedbackTags(fb.tags, routingAction),
          routingAction,
          resolutionStatus,
          managerNote: sanitizeManagerNote(fb.managerNote),
          googleClickTracked: Boolean(fb.googleClickTracked),
          resolvedAt: fb.resolvedAt ?? null,
          resolvedBy: fb.resolvedBy ?? null,
          updatedAt: fb.updatedAt ?? fb.createdAt,
        };
      })
    : seed.customerFeedback ?? [];

  const tables: RestaurantTable[] = Array.isArray(raw.tables)
    ? raw.tables
    : seed.tables ?? [];

  const tenantFeatureOverrides: TenantFeatureOverride[] = Array.isArray(
    raw.tenantFeatureOverrides
  )
    ? raw.tenantFeatureOverrides
        .filter(
          (row): row is TenantFeatureOverride =>
            Boolean(row && typeof row === 'object' && typeof row.featureKey === 'string')
        )
        .map((row) => ({
          ...row,
          restaurantId: row.restaurantId || row.tenantId || '',
          tenantId: row.restaurantId || row.tenantId || '',
          isEnabled: Boolean(row.isEnabled),
          updatedAt:
            typeof row.updatedAt === 'string' && row.updatedAt
              ? row.updatedAt
              : new Date().toISOString(),
        }))
        .filter((row) => Boolean(row.restaurantId))
    : [];

  const superadminAuditLogs: SuperAdminAuditLog[] = Array.isArray(
    raw.superadminAuditLogs
  )
    ? raw.superadminAuditLogs.filter(
        (entry): entry is SuperAdminAuditLog =>
          Boolean(entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.restaurantId === 'string')
      )
    : [];

  const existingSavedAddresses: CustomerSavedAddress[] = Array.isArray(raw.customerSavedAddresses)
    ? raw.customerSavedAddresses
    : [];
  const existingAddressIds = new Set(existingSavedAddresses.map((a) => a.id));
  const customerSavedAddresses: CustomerSavedAddress[] = [...existingSavedAddresses];
  for (const seedAddr of seed.customerSavedAddresses ?? []) {
    if (!existingAddressIds.has(seedAddr.id)) {
      customerSavedAddresses.push(seedAddr);
      existingAddressIds.add(seedAddr.id);
    }
  }

  const existingFavorites: CustomerFavorite[] = Array.isArray(raw.customerFavorites)
    ? raw.customerFavorites
    : [];
  const existingFavKeys = new Set(
    existingFavorites.map((f) => `${f.restaurantId}:${f.customerPhone}:${f.menuItemId}`)
  );
  const customerFavorites: CustomerFavorite[] = [...existingFavorites];
  for (const seedFav of seed.customerFavorites ?? []) {
    const k = `${seedFav.restaurantId}:${seedFav.customerPhone}:${seedFav.menuItemId}`;
    if (!existingFavKeys.has(k)) {
      customerFavorites.push(seedFav);
      existingFavKeys.add(k);
    }
  }

  const existingLoyaltyTxs: LoyaltyTransaction[] = Array.isArray(raw.loyaltyTransactions)
    ? raw.loyaltyTransactions
    : [];
  const existingLoyaltyTxIds = new Set(existingLoyaltyTxs.map((t) => t.id));
  const loyaltyTransactions: LoyaltyTransaction[] = [...existingLoyaltyTxs];
  for (const seedTx of seed.loyaltyTransactions ?? []) {
    if (!existingLoyaltyTxIds.has(seedTx.id)) {
      loyaltyTransactions.push(seedTx);
      existingLoyaltyTxIds.add(seedTx.id);
    }
  }

  const existingReferrals: CustomerReferral[] = Array.isArray(raw.customerReferrals)
    ? raw.customerReferrals
    : [];
  const existingRefKeys = new Set(
    existingReferrals.map((r) => `${r.restaurantId}:${r.refereePhone}`)
  );
  const customerReferrals: CustomerReferral[] = [...existingReferrals];
  for (const seedRef of seed.customerReferrals ?? []) {
    const k = `${seedRef.restaurantId}:${seedRef.refereePhone}`;
    if (!existingRefKeys.has(k)) {
      customerReferrals.push(seedRef);
      existingRefKeys.add(k);
    }
  }

  const existingCrmProfiles: CustomerCrmProfile[] = Array.isArray(raw.customerCrmProfiles)
    ? raw.customerCrmProfiles
    : [];
  const existingCrmKeys = new Set(
    existingCrmProfiles.map((p) => `${p.restaurantId}:${p.customerPhone}`)
  );
  const customerCrmProfiles: CustomerCrmProfile[] = [...existingCrmProfiles];
  for (const seedProf of seed.customerCrmProfiles ?? []) {
    const k = `${seedProf.restaurantId}:${seedProf.customerPhone}`;
    if (!existingCrmKeys.has(k)) {
      customerCrmProfiles.push(seedProf);
      existingCrmKeys.add(k);
    }
  }

  const existingCampaigns: CrmWinbackCampaign[] = Array.isArray(raw.crmWinbackCampaigns)
    ? raw.crmWinbackCampaigns
    : [];
  const existingCampIds = new Set(existingCampaigns.map((c) => c.id));
  const crmWinbackCampaigns: CrmWinbackCampaign[] = [...existingCampaigns];
  for (const seedCamp of seed.crmWinbackCampaigns ?? []) {
    if (!existingCampIds.has(seedCamp.id)) {
      crmWinbackCampaigns.push(seedCamp);
      existingCampIds.add(seedCamp.id);
    }
  }

  return {
    ...raw,
    restaurants,
    menuItems,
    orders: ordersWithSplits,
    coupons,
    customerFeedback,
    tables,
    tenantFeatureOverrides,
    superadminAuditLogs,
    orderPaymentSplits,
    customerSavedAddresses,
    customerFavorites,
    loyaltyTransactions,
    customerReferrals,
    customerCrmProfiles,
    crmWinbackCampaigns,
  };
}

function normalizeRestaurantInput(
  input: CreateRestaurantInput,
  existingSlugs: string[]
): Restaurant {
  const baseSlug = sanitizeSlug(input.slug || input.name) || `store-${Date.now()}`;
  const slugSet = new Set(existingSlugs);
  let finalSlug = baseSlug;
  let suffix = 2;
  while (slugSet.has(finalSlug)) {
    finalSlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const subCheck = validateSubdomain(input.subdomain);
  const domCheck = validateCustomDomain(input.customDomain);

  return {
    id: generateId('rest'),
    slug: finalSlug,
    subdomain: subCheck.valid && subCheck.normalized ? subCheck.normalized : undefined,
    customDomain: domCheck.valid && domCheck.normalized ? domCheck.normalized : undefined,
    name: input.name.trim(),
    tagline: input.tagline.trim() || 'Freshly prepared, delivered hot',
    logoUrl: input.logoUrl.trim(),
    bannerUrl: input.bannerUrl.trim(),
    primaryColor: normalizeHexColor(input.primaryColor, '#C2410C'),
    phone: input.phone.trim() || '+91 98000 00000',
    address: input.address.trim() || 'India',
    isOpen: true,
    isActive: true,
    deliveryFee: Math.max(0, roundCurrency(input.deliveryFee)),
    packagingFee: Math.max(0, roundCurrency(input.packagingFee)),
    gstPercent: Math.max(0, Math.min(28, roundCurrency(input.gstPercent))),
    minOrderAmount: Math.max(0, roundCurrency(input.minOrderAmount)),
    freeDeliveryAbove: Math.max(0, roundCurrency(input.freeDeliveryAbove ?? 0)),
    estimatedDeliveryMins: Math.min(
      180,
      Math.max(5, Math.round(input.estimatedDeliveryMins ?? 35) || 35)
    ),
    serviceablePincodes: normalizeServiceablePincodes(input.serviceablePincodes),
    estimatedPickupMins: normalizeEstimatedPickupMins(input.estimatedPickupMins),
    allowScheduledPreorders: input.allowScheduledPreorders !== false,
    preorderSlotIntervalMins: normalizeSlotInterval(input.preorderSlotIntervalMins),
    preorderMaxDaysAhead: normalizePreorderMaxDaysAhead(input.preorderMaxDaysAhead),
    pickupInstructions: sanitizePickupInstructions(input.pickupInstructions),
    upiId: input.upiId.trim(),
    upiQrImageUrl: input.upiQrImageUrl.trim(),
    paymentModes: normalizePaymentModes(input.paymentModes),
    loyaltyPercent: Math.max(0, Math.min(50, roundCurrency(input.loyaltyPercent ?? 5))),
    loyaltyEnabled: input.loyaltyEnabled !== false,
    googleReviewUrl: getSafeGoogleReviewUrl(input.googleReviewUrl),
    feedbackPositiveThreshold: normalizeFeedbackThreshold(
      input.feedbackPositiveThreshold
    ),
    feedbackShieldEnabled: input.feedbackShieldEnabled !== false,
    openingTime: (input.openingTime ?? '11:00').trim() || '11:00',
    closingTime: (input.closingTime ?? '23:00').trim() || '23:00',
    overrideHours: Boolean(input.overrideHours ?? false),
    gstin: normalizeGstin(input.gstin),
    fssaiNumber: (input.fssaiNumber ?? '').trim(),
    receiptPaperSize: normalizeReceiptPaperSize(input.receiptPaperSize),
    receiptFooterNote:
      (input.receiptFooterNote ?? '').trim() || DEFAULT_RECEIPT_FOOTER_NOTE,
    requireDineInPin: Boolean(input.requireDineInPin ?? false),
    dineInPin: isValidDineInPin(input.dineInPin)
      ? sanitizeDineInPin(input.dineInPin)
      : generateDineInPin(),
    dineInPayAtTable: input.dineInPayAtTable !== false,
    dineInPayAtCounter: input.dineInPayAtCounter !== false,
    dineInServiceChargePercent: Math.min(
      15,
      Math.max(0, roundCurrency(Number(input.dineInServiceChargePercent ?? 0) || 0))
    ),
    planTier: normalizePlanTier(input.planTier, 'growth'),
    billingStatus: normalizeBillingStatus(input.billingStatus, 'active'),
    suspendedReason: (input.suspendedReason ?? '').trim(),
    suspendedAt: input.suspendedAt ?? null,
    suspendedBy: (input.suspendedBy ?? '').trim(),
    createdAt: new Date().toISOString(),
  };
}

function sanitizeRestaurantPatch(
  patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>,
  fallback?: Restaurant
): Partial<Omit<Restaurant, 'id' | 'createdAt'>> {
  const out: Partial<Omit<Restaurant, 'id' | 'createdAt'>> = { ...patch };
  if (patch.slug !== undefined) {
    out.slug = sanitizeSlug(patch.slug) || fallback?.slug;
  }
  if (patch.subdomain !== undefined) {
    const subCheck = validateSubdomain(patch.subdomain);
    out.subdomain = subCheck.valid ? subCheck.normalized : fallback?.subdomain;
  }
  if (patch.customDomain !== undefined) {
    const domCheck = validateCustomDomain(patch.customDomain);
    out.customDomain = domCheck.valid ? domCheck.normalized : fallback?.customDomain;
  }
  if (patch.name !== undefined) out.name = patch.name.trim();
  if (patch.tagline !== undefined) out.tagline = patch.tagline.trim();
  if (patch.logoUrl !== undefined) out.logoUrl = patch.logoUrl.trim();
  if (patch.bannerUrl !== undefined) out.bannerUrl = patch.bannerUrl.trim();
  if (patch.phone !== undefined) out.phone = patch.phone.trim();
  if (patch.address !== undefined) out.address = patch.address.trim();
  if (patch.primaryColor !== undefined) {
    out.primaryColor = normalizeHexColor(
      patch.primaryColor,
      fallback?.primaryColor ?? '#C2410C'
    );
  }
  if (patch.deliveryFee !== undefined) {
    out.deliveryFee = Math.max(0, roundCurrency(patch.deliveryFee));
  }
  if (patch.packagingFee !== undefined) {
    out.packagingFee = Math.max(0, roundCurrency(patch.packagingFee));
  }
  if (patch.gstPercent !== undefined) {
    out.gstPercent = Math.max(0, Math.min(28, roundCurrency(patch.gstPercent)));
  }
  if (patch.minOrderAmount !== undefined) {
    out.minOrderAmount = Math.max(0, roundCurrency(patch.minOrderAmount));
  }
  if (patch.freeDeliveryAbove !== undefined) {
    out.freeDeliveryAbove = Math.max(0, roundCurrency(Number(patch.freeDeliveryAbove) || 0));
  }
  if (patch.estimatedDeliveryMins !== undefined) {
    out.estimatedDeliveryMins = Math.min(
      180,
      Math.max(5, Math.round(Number(patch.estimatedDeliveryMins) || 35))
    );
  }
  if (patch.serviceablePincodes !== undefined) {
    out.serviceablePincodes = normalizeServiceablePincodes(patch.serviceablePincodes);
  }
  if (patch.estimatedPickupMins !== undefined) {
    out.estimatedPickupMins = normalizeEstimatedPickupMins(patch.estimatedPickupMins);
  }
  if (patch.allowScheduledPreorders !== undefined) {
    out.allowScheduledPreorders = Boolean(patch.allowScheduledPreorders);
  }
  if (patch.preorderSlotIntervalMins !== undefined) {
    out.preorderSlotIntervalMins = normalizeSlotInterval(patch.preorderSlotIntervalMins);
  }
  if (patch.preorderMaxDaysAhead !== undefined) {
    out.preorderMaxDaysAhead = normalizePreorderMaxDaysAhead(patch.preorderMaxDaysAhead);
  }
  if (patch.pickupInstructions !== undefined) {
    out.pickupInstructions = sanitizePickupInstructions(patch.pickupInstructions);
  }
  if (patch.upiId !== undefined) out.upiId = patch.upiId.trim();
  if (patch.upiQrImageUrl !== undefined) out.upiQrImageUrl = patch.upiQrImageUrl.trim();
  if (patch.paymentModes !== undefined) {
    out.paymentModes = normalizePaymentModes(patch.paymentModes);
  }
  if (patch.loyaltyPercent !== undefined) {
    out.loyaltyPercent = Math.max(0, Math.min(50, roundCurrency(patch.loyaltyPercent)));
  }
  if (patch.googleReviewUrl !== undefined) {
    out.googleReviewUrl = getSafeGoogleReviewUrl(patch.googleReviewUrl);
  }
  if (patch.feedbackPositiveThreshold !== undefined) {
    out.feedbackPositiveThreshold = normalizeFeedbackThreshold(
      patch.feedbackPositiveThreshold
    );
  }
  if (patch.feedbackShieldEnabled !== undefined) {
    out.feedbackShieldEnabled = Boolean(patch.feedbackShieldEnabled);
  }
  if (patch.openingTime !== undefined) out.openingTime = patch.openingTime.trim();
  if (patch.closingTime !== undefined) out.closingTime = patch.closingTime.trim();
  if (patch.gstin !== undefined) out.gstin = normalizeGstin(patch.gstin);
  if (patch.fssaiNumber !== undefined) out.fssaiNumber = patch.fssaiNumber.trim();
  if (patch.receiptPaperSize !== undefined) {
    out.receiptPaperSize = normalizeReceiptPaperSize(patch.receiptPaperSize);
  }
  if (patch.receiptFooterNote !== undefined) {
    out.receiptFooterNote = patch.receiptFooterNote.trim();
  }
  if (patch.requireDineInPin !== undefined) {
    out.requireDineInPin = Boolean(patch.requireDineInPin);
  }
  if (patch.dineInPayAtTable !== undefined) {
    out.dineInPayAtTable = Boolean(patch.dineInPayAtTable);
  }
  if (patch.dineInPayAtCounter !== undefined) {
    out.dineInPayAtCounter = Boolean(patch.dineInPayAtCounter);
  }
  if (patch.dineInServiceChargePercent !== undefined) {
    const pct = Number(patch.dineInServiceChargePercent);
    out.dineInServiceChargePercent = Number.isFinite(pct)
      ? Math.min(15, Math.max(0, roundCurrency(pct)))
      : 0;
  }
  if (
    out.dineInPayAtTable === false &&
    (out.dineInPayAtCounter === false ||
      (out.dineInPayAtCounter === undefined && fallback?.dineInPayAtCounter === false))
  ) {
    out.dineInPayAtCounter = true;
  }
  if (
    out.dineInPayAtCounter === false &&
    (out.dineInPayAtTable === undefined && fallback?.dineInPayAtTable === false)
  ) {
    out.dineInPayAtTable = true;
  }
  if (patch.planTier !== undefined) {
    out.planTier = normalizePlanTier(patch.planTier, fallback?.planTier ?? 'growth');
  }
  if (patch.billingStatus !== undefined) {
    out.billingStatus = normalizeBillingStatus(
      patch.billingStatus,
      fallback?.billingStatus ?? 'active'
    );
  }
  if (patch.suspendedReason !== undefined) {
    out.suspendedReason = patch.suspendedReason.trim();
  }
  if (patch.suspendedAt !== undefined) {
    out.suspendedAt = patch.suspendedAt;
  }
  if (patch.suspendedBy !== undefined) {
    out.suspendedBy = patch.suspendedBy.trim();
  }
  if (patch.dineInPin !== undefined) {
    const cleanPin = sanitizeDineInPin(patch.dineInPin);
    if (isValidDineInPin(cleanPin)) {
      out.dineInPin = cleanPin;
    }
  }
  return out;
}

export interface OrderRealtimeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  order?: Order;
  orderId?: string;
}

export const dataService = {
  getDataMode(): DataMode {
    return isSupabaseConfigured() ? 'supabase' : 'local';
  },

  // ---------------------------------------------------------------------------
  // Local synchronous helpers (Demo Mode & cart persistence)
  // ---------------------------------------------------------------------------
  loadPlatformData(): PlatformData {
    if (!canUseStorage()) {
      return createSeedData();
    }
    try {
      const raw = window.localStorage.getItem(DATA_STORAGE_KEY);
      if (!raw) {
        const seed = createSeedData();
        window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isValidPlatformData(parsed)) {
        const seed = createSeedData();
        window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      return migratePlatformData(parsed);
    } catch {
      return createSeedData();
    }
  },

  savePlatformData(data: PlatformData): void {
    if (!canUseStorage()) return;
    try {
      window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Gracefully ignore storage quota errors so UI remains usable
    }
  },

  loadCarts(): CartByRestaurant {
    if (!canUseStorage()) return {};
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }
      return parsed as CartByRestaurant;
    } catch {
      return {};
    }
  },

  saveCarts(carts: CartByRestaurant): void {
    if (!canUseStorage()) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(carts));
    } catch {
      // Ignore quota errors
    }
  },

  resetDemoData(): { data: PlatformData; carts: CartByRestaurant } {
    const seed = createSeedData();
    const carts: CartByRestaurant = {};
    this.savePlatformData(seed);
    this.saveCarts(carts);
    return { data: seed, carts };
  },

  createRestaurant(
    data: PlatformData,
    input: CreateRestaurantInput
  ): { data: PlatformData; restaurant: Restaurant } {
    const restaurant = normalizeRestaurantInput(
      input,
      data.restaurants.map((r) => r.slug)
    );
    const next: PlatformData = {
      ...data,
      restaurants: [restaurant, ...data.restaurants],
    };
    this.savePlatformData(next);
    return { data: next, restaurant };
  },

  updateRestaurant(
    data: PlatformData,
    restaurantId: string,
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ): PlatformData {
    const nextRestaurants = data.restaurants.map((r) => {
      if (r.id !== restaurantId) return r;
      const clean = sanitizeRestaurantPatch(patch, r);
      return {
        ...r,
        ...clean,
      };
    });

    const next: PlatformData = { ...data, restaurants: nextRestaurants };
    this.savePlatformData(next);
    return next;
  },

  createCategory(data: PlatformData, restaurantId: string, name: string): PlatformData {
    const scoped = filterByRestaurant(data.categories, restaurantId);
    const maxOrder = scoped.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    const category: Category = {
      id: generateId('cat'),
      restaurantId,
      name: name.trim(),
      sortOrder: maxOrder + 1,
    };
    const next: PlatformData = {
      ...data,
      categories: [...data.categories, category],
    };
    this.savePlatformData(next);
    return next;
  },

  updateCategory(
    data: PlatformData,
    restaurantId: string,
    categoryId: string,
    name: string
  ): PlatformData {
    const nextCategories = data.categories.map((c) =>
      c.id === categoryId && c.restaurantId === restaurantId
        ? { ...c, name: name.trim() }
        : c
    );
    const next: PlatformData = { ...data, categories: nextCategories };
    this.savePlatformData(next);
    return next;
  },

  deleteCategory(
    data: PlatformData,
    restaurantId: string,
    categoryId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      categories: data.categories.filter(
        (c) => !(c.id === categoryId && c.restaurantId === restaurantId)
      ),
      menuItems: data.menuItems.filter(
        (m) => !(m.categoryId === categoryId && m.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  createMenuItem(
    data: PlatformData,
    restaurantId: string,
    input: Omit<MenuItem, 'id' | 'restaurantId'>
  ): PlatformData {
    const item: MenuItem = {
      ...input,
      id: generateId('item'),
      restaurantId,
      name: input.name.trim(),
      description: input.description.trim(),
      price: Math.max(0, roundCurrency(input.price)),
      imageUrl: input.imageUrl.trim(),
    };
    const next: PlatformData = {
      ...data,
      menuItems: [...data.menuItems, item],
    };
    this.savePlatformData(next);
    return next;
  },

  updateMenuItem(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ): PlatformData {
    const nextItems = data.menuItems.map((m) => {
      if (m.id !== menuItemId || m.restaurantId !== restaurantId) return m;
      return {
        ...m,
        ...patch,
        price:
          patch.price !== undefined
            ? Math.max(0, roundCurrency(patch.price))
            : m.price,
      };
    });
    const next: PlatformData = { ...data, menuItems: nextItems };
    this.savePlatformData(next);
    return next;
  },

  deleteMenuItem(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      menuItems: data.menuItems.filter(
        (m) => !(m.id === menuItemId && m.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  bulkImportMenu(
    data: PlatformData,
    restaurantId: string,
    items: BulkMenuImportItem[]
  ): { data: PlatformData; createdCategories: number; createdItems: number } {
    const existingCategories = filterByRestaurant(data.categories, restaurantId);
    const catIdByName = new Map<string, string>();
    for (const c of existingCategories) {
      catIdByName.set(c.name.trim().toLowerCase(), c.id);
    }

    let nextOrder = existingCategories.reduce(
      (max, c) => Math.max(max, c.sortOrder),
      0
    );
    const newCategories: Category[] = [];
    const newMenuItems: MenuItem[] = [];

    for (const item of items) {
      const catName = item.categoryName.trim();
      const catKey = catName.toLowerCase();
      let categoryId = catIdByName.get(catKey);
      if (!categoryId) {
        nextOrder += 1;
        categoryId = generateId('cat');
        catIdByName.set(catKey, categoryId);
        newCategories.push({
          id: categoryId,
          restaurantId,
          name: catName,
          sortOrder: nextOrder,
        });
      }
      newMenuItems.push({
        id: generateId('item'),
        restaurantId,
        categoryId,
        name: item.name.trim(),
        description: item.description.trim(),
        price: Math.max(0, roundCurrency(item.price)),
        imageUrl: item.imageUrl.trim(),
        isVeg: Boolean(item.isVeg),
        inStock: Boolean(item.inStock),
      });
    }

    const next: PlatformData = {
      ...data,
      categories: [...data.categories, ...newCategories],
      menuItems: [...data.menuItems, ...newMenuItems],
    };
    this.savePlatformData(next);
    return {
      data: next,
      createdCategories: newCategories.length,
      createdItems: newMenuItems.length,
    };
  },

  placeOrder(
    data: PlatformData,
    carts: CartByRestaurant,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      customerName: string;
      customerPhone: string;
      deliveryAddress?: string;
      deliveryLandmark?: string;
      deliveryPincode?: string;
      deliveryInstructions?: string;
      orderType: OrderType;
      tableNumber?: string;
      tableToken?: string;
      dineInPin?: string;
      paymentMethod: PaymentMethod;
      upiRef?: string;
      couponCode?: string;
      couponsAutoDiscountsEnabled?: boolean;
      referralCode?: string;
      referralDiscount?: number;
      loyaltyRedeemed?: number;
      loyaltyWalletEnabled?: boolean;
      loyaltyServerMeta?: {
        loyaltyRedeemed: number;
        loyaltyEarned: number;
        referralCodeUsed?: string;
        referralDiscount: number;
        referrerCredit?: number;
      };
      isScheduled?: boolean;
      scheduledFor?: string;
      pickupCodeOverride?: string;
    }
  ): { data: PlatformData; carts: CartByRestaurant; order: Order } {
    const { restaurant } = params;
    if (normalizeBillingStatus(restaurant.billingStatus, 'active') === 'suspended') {
      throw new Error(BILLING_SUSPENDED_MESSAGE);
    }
    if (params.orderType === 'delivery') {
      const deliveryFeature = resolveEffectiveFeature(
        'channel_delivery',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!deliveryFeature.effective) {
        throw new Error('Delivery ordering is currently disabled for this restaurant.');
      }
    }
    if (params.orderType === 'pickup') {
      const takeawayFeature = resolveEffectiveFeature(
        'channel_takeaway',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!takeawayFeature.effective) {
        throw new Error('Takeaway / Pickup ordering is currently disabled for this restaurant.');
      }
    }
    if (params.orderType === 'dine_in') {
      const dineInFeature = resolveEffectiveFeature(
        'channel_qr_dinein',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!dineInFeature.effective) {
        throw new Error('QR Code Dine-In ordering is currently disabled for this restaurant.');
      }
    }
    const cartItems = getCartForRestaurant(carts, restaurant.id);
    const menuDynamicFeature = resolveEffectiveFeature(
      'menu_dynamic',
      restaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
    );
    for (const c of cartItems) {
      const liveItem = data.menuItems.find(
        (m) => m.id === c.menuItemId && m.restaurantId === restaurant.id
      );
      if (!liveItem) continue;
      if (menuDynamicFeature.effective && !liveItem.inStock) {
        throw new Error(`Item '${liveItem.name}' is currently out of stock.`);
      }
      if (!menuDynamicFeature.effective) {
        const hasVariant = Boolean(c.selectedVariant?.name);
        const hasAddons = Boolean(c.selectedAddons && c.selectedAddons.length > 0);
        if (liveItem.isCombo || hasVariant || hasAddons) {
          throw new Error(
            'Dynamic menu options are currently disabled for this restaurant.'
          );
        }
      }
    }
    const loyaltyWalletFeature = resolveEffectiveFeature(
      'loyalty_wallet',
      restaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
    );
    const loyaltyWalletEnabled =
      params.loyaltyWalletEnabled !== undefined
        ? params.loyaltyWalletEnabled
        : loyaltyWalletFeature.effective;
    const requestedRefCode = normalizeReferralCode(params.referralCode);
    const requestedRedeem = Math.max(0, Number(params.loyaltyRedeemed ?? 0) || 0);

    if (!loyaltyWalletEnabled && (requestedRedeem > 0 || requestedRefCode.length > 0)) {
      throw new Error(
        'Loyalty Wallet & Referral Credits are currently disabled for this restaurant.'
      );
    }

    const couponsFeature = resolveEffectiveFeature(
      'coupons_auto_discounts',
      restaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
    );
    const couponsAutoDiscountsEnabled =
      params.couponsAutoDiscountsEnabled !== undefined
        ? params.couponsAutoDiscountsEnabled
        : couponsFeature.effective;
    if (!couponsAutoDiscountsEnabled && params.couponCode && params.couponCode.trim()) {
      throw new Error(
        'Smart Coupons & Auto-Discounts are currently disabled for this restaurant.'
      );
    }

    const loyaltySettings = normalizeLoyaltySettings(restaurant);
    const cleanPhone = sanitizeIndianPhone(params.customerPhone) || params.customerPhone;
    const scopedTxs = (data.loyaltyTransactions ?? []).filter(
      (t) => t.restaurantId === restaurant.id && t.customerPhone === cleanPhone
    );
    const loyaltyPct =
      !loyaltyWalletEnabled || !loyaltySettings.loyaltyEnabled
        ? 0
        : loyaltySettings.loyaltyPercent;
    const customerProfile = getCustomerProfileByPhone(
      data.orders,
      restaurant.id,
      params.customerPhone,
      loyaltyPct
    );
    const availableLoyaltyBalance = !loyaltyWalletEnabled
      ? 0
      : scopedTxs.length > 0
        ? computeWalletBalance(scopedTxs)
        : customerProfile?.loyaltyBalance ?? 0;

    // Resolve referral discount strictly inside this restaurant
    let appliedReferralCode: string | undefined;
    let appliedReferralDiscount = 0;
    let matchedReferrerPhone: string | undefined;
    let appliedReferrerCredit = 0;
    if (loyaltyWalletEnabled && requestedRefCode) {
      const estSubtotal = roundCurrency(
        cartItems.reduce((s, c) => s + Number(c.price) * c.qty, 0)
      );
      const existingRefs = data.customerReferrals ?? [];
      const refFromTable = existingRefs.find(
        (r) =>
          r.restaurantId === restaurant.id &&
          normalizeReferralCode(r.referralCode) === requestedRefCode
      );
      let candidateReferrer: string | null = refFromTable?.referrerPhone ?? null;
      if (!candidateReferrer) {
        const knownPhones = new Set<string>();
        for (const o of data.orders) {
          if (o.restaurantId === restaurant.id) {
            const p = sanitizeIndianPhone(o.customerPhone);
            if (p) knownPhones.add(p);
          }
        }
        for (const t of data.loyaltyTransactions ?? []) {
          if (t.restaurantId === restaurant.id) {
            const p = sanitizeIndianPhone(t.customerPhone);
            if (p) knownPhones.add(p);
          }
        }
        for (const p of knownPhones) {
          if (generateDeterministicReferralCode(restaurant.slug, p) === requestedRefCode) {
            candidateReferrer = p;
            break;
          }
        }
      }
      const priorOrderCount = data.orders.filter(
        (o) =>
          o.restaurantId === restaurant.id &&
          o.status !== 'cancelled' &&
          sanitizeIndianPhone(o.customerPhone) === cleanPhone
      ).length;
      const alreadyReferred = existingRefs.some(
        (r) => r.restaurantId === restaurant.id && r.refereePhone === cleanPhone
      );

      if (params.loyaltyServerMeta?.referralCodeUsed) {
        appliedReferralCode = params.loyaltyServerMeta.referralCodeUsed;
        appliedReferralDiscount = Math.max(0, params.loyaltyServerMeta.referralDiscount);
        matchedReferrerPhone = candidateReferrer ?? undefined;
        appliedReferrerCredit = params.loyaltyServerMeta.referrerCredit ?? loyaltySettings.referralReferrerCredit;
      } else {
        const refCheck = validateReferralApplication({
          restaurant: { ...restaurant, ...loyaltySettings },
          referralCode: requestedRefCode,
          referrerPhone: candidateReferrer,
          refereePhone: cleanPhone,
          subtotal: estSubtotal,
          refereePriorOrderCount: priorOrderCount,
          existingReferralForReferee: alreadyReferred,
        });
        if (!refCheck.valid) {
          throw new Error(refCheck.error);
        }
        appliedReferralCode = refCheck.referralCode;
        appliedReferralDiscount = refCheck.refereeDiscount;
        matchedReferrerPhone = refCheck.referrerPhone;
        appliedReferrerCredit = refCheck.referrerCredit;
      }
    }

    const validated = validateAndPriceOrder({
      restaurant,
      menuItems: data.menuItems,
      coupons: data.coupons ?? [],
      tables: data.tables ?? [],
      availableLoyaltyBalance,
      maxRedemptionPercent: loyaltyWalletEnabled
        ? loyaltySettings.loyaltyMaxRedemptionPercent
        : undefined,
      referralDiscount: appliedReferralDiscount,
      referralCodeUsed: appliedReferralCode,
      loyaltyEnabledByFlag: loyaltyWalletEnabled,
      couponsAutoDiscountsEnabled,
      request: {
        orderId: params.orderId,
        restaurantId: restaurant.id,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        deliveryAddress: params.deliveryAddress,
        deliveryLandmark: params.deliveryLandmark,
        deliveryPincode: params.deliveryPincode,
        deliveryInstructions: params.deliveryInstructions,
        orderType: params.orderType,
        tableToken: params.tableToken,
        dineInPin: params.dineInPin,
        paymentMethod: params.paymentMethod,
        upiRef: params.upiRef,
        couponCode: params.couponCode,
        referralCode: appliedReferralCode,
        loyaltyRedeemed: params.loyaltyServerMeta
          ? Math.min(requestedRedeem, params.loyaltyServerMeta.loyaltyRedeemed)
          : requestedRedeem,
        isScheduled: params.orderType === 'pickup' ? Boolean(params.isScheduled) : false,
        scheduledFor:
          params.orderType === 'pickup' && params.isScheduled
            ? params.scheduledFor
            : undefined,
        items: cartItems.map((c) => ({
          menuItemId: c.menuItemId,
          qty: c.qty,
          selectedVariantName: c.selectedVariant?.name,
          selectedAddonNames: c.selectedAddons?.map((a) => a.name),
          cookingNote: c.cookingNote,
          submittedPrice: c.price,
        })),
      },
    });

    const authoritativePickupCode =
      validated.orderType === 'pickup'
        ? params.pickupCodeOverride && isValidPickupCode(params.pickupCodeOverride)
          ? params.pickupCodeOverride.trim().toUpperCase()
          : validated.pickupCode || generatePickupCode()
        : undefined;

    const nowIso = new Date().toISOString();
    const order: Order = {
      id: validated.orderId || generateDraftOrderId(),
      restaurantId: validated.restaurantId,
      customerName: validated.customerName,
      customerPhone: validated.customerPhone,
      deliveryAddress: validated.deliveryAddress,
      deliveryLandmark: validated.deliveryLandmark,
      deliveryPincode: validated.deliveryPincode,
      deliveryInstructions: validated.deliveryInstructions,
      orderType: validated.orderType,
      tableNumber: validated.tableNumber,
      isScheduled: validated.orderType === 'pickup' ? Boolean(validated.isScheduled) : false,
      scheduledFor:
        validated.orderType === 'pickup' && validated.isScheduled
          ? validated.scheduledFor
          : undefined,
      pickupCode: authoritativePickupCode,
      items: validated.items,
      subtotal: validated.subtotal,
      deliveryFee: validated.deliveryFee,
      packagingFee: validated.packagingFee,
      serviceChargeAmount:
        validated.serviceChargeAmount > 0 ? validated.serviceChargeAmount : undefined,
      gstAmount: validated.gstAmount,
      grandTotal: validated.grandTotal,
      couponCode: validated.couponCode,
      appliedCouponId: validated.appliedCouponId,
      autoDiscountApplied: validated.autoDiscountApplied,
      appliedDiscountLabel: validated.appliedDiscountLabel,
      discountAmount:
        validated.discountAmount > 0 ? validated.discountAmount : undefined,
      referralCodeUsed: validated.referralCodeUsed,
      referralDiscount:
        validated.referralDiscount > 0 ? validated.referralDiscount : undefined,
      loyaltyRedeemed:
        validated.loyaltyRedeemed > 0 ? validated.loyaltyRedeemed : undefined,
      loyaltyEarned:
        validated.loyaltyEarned > 0 ? validated.loyaltyEarned : undefined,
      status: 'pending',
      paymentMethod: validated.paymentMethod,
      paymentStatus: validated.paymentStatus,
      upiRef: validated.upiRef,
      publicBillToken: generatePublicBillToken(),
      createdAt: nowIso,
    };

    // Persist matching loyalty wallet ledger rows & referral row in Local Mode
    const nextLoyaltyTxs = [...(data.loyaltyTransactions ?? [])];
    const nextReferrals = [...(data.customerReferrals ?? [])];
    if (loyaltyWalletEnabled) {
      let runningPaise = toPaise(availableLoyaltyBalance);
      const redeemedAmt = order.loyaltyRedeemed ?? 0;
      if (redeemedAmt > 0) {
        const redeemPaise = Math.min(runningPaise, toPaise(redeemedAmt));
        if (redeemPaise > 0) {
          runningPaise -= redeemPaise;
          nextLoyaltyTxs.unshift({
            id: generateId('ltx_r'),
            restaurantId: restaurant.id,
            customerPhone: cleanPhone,
            orderId: order.id,
            txType: 'wallet_redeem',
            amount: -fromPaise(redeemPaise),
            balanceAfter: fromPaise(runningPaise),
            note: `Redeemed on order ${order.id}`,
            createdAt: nowIso,
          });
        }
      }
      const earnedAmt = order.loyaltyEarned ?? 0;
      if (earnedAmt > 0) {
        runningPaise += toPaise(earnedAmt);
        nextLoyaltyTxs.unshift({
          id: generateId('ltx_e'),
          restaurantId: restaurant.id,
          customerPhone: cleanPhone,
          orderId: order.id,
          txType: 'cashback_earn',
          amount: earnedAmt,
          balanceAfter: fromPaise(runningPaise),
          note: `Cashback earned on order ${order.id}`,
          createdAt: nowIso,
        });
      }
      if (
        order.referralCodeUsed &&
        matchedReferrerPhone &&
        matchedReferrerPhone !== cleanPhone
      ) {
        const alreadyRecorded = nextReferrals.some(
          (r) => r.restaurantId === restaurant.id && r.refereePhone === cleanPhone
        );
        if (!alreadyRecorded) {
          nextReferrals.unshift({
            id: generateId('ref'),
            restaurantId: restaurant.id,
            referralCode: order.referralCodeUsed,
            referrerPhone: matchedReferrerPhone,
            refereePhone: cleanPhone,
            orderId: order.id,
            referrerCredit: appliedReferrerCredit,
            refereeCredit: order.referralDiscount ?? 0,
            createdAt: nowIso,
          });
          if (appliedReferrerCredit > 0) {
            const refBalPaise = toPaise(
              computeWalletBalance(
                nextLoyaltyTxs.filter(
                  (t) =>
                    t.restaurantId === restaurant.id &&
                    t.customerPhone === matchedReferrerPhone
                )
              )
            );
            nextLoyaltyTxs.unshift({
              id: generateId('ltx_rb'),
              restaurantId: restaurant.id,
              customerPhone: matchedReferrerPhone,
              orderId: order.id,
              txType: 'referral_referrer_bonus',
              amount: appliedReferrerCredit,
              balanceAfter: fromPaise(refBalPaise + toPaise(appliedReferrerCredit)),
              note: `Referral bonus (${order.referralCodeUsed})`,
              createdAt: nowIso,
            });
          }
          if ((order.referralDiscount ?? 0) > 0) {
            nextLoyaltyTxs.unshift({
              id: generateId('ltx_rf'),
              restaurantId: restaurant.id,
              customerPhone: cleanPhone,
              orderId: order.id,
              txType: 'referral_referee_credit',
              amount: 0,
              balanceAfter: fromPaise(runningPaise),
              note: `Instant ₹${order.referralDiscount} referral discount (${order.referralCodeUsed})`,
              createdAt: nowIso,
            });
          }
        }
      }
    }

    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders],
      loyaltyTransactions: nextLoyaltyTxs,
      customerReferrals: nextReferrals,
    };
    const nextCarts = setCartForRestaurant(carts, restaurant.id, []);

    this.savePlatformData(nextData);
    this.saveCarts(nextCarts);
    return { data: nextData, carts: nextCarts, order };
  },

  /**
   * Creates a walk-in / takeaway / phone order from the Owner Counter POS tab
   * strictly scoped to restaurant.id without disturbing the Customer Storefront cart.
   */
  createDirectOrder(
    data: PlatformData,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      items: CartItem[];
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      deliveryLandmark?: string;
      deliveryPincode?: string;
      deliveryInstructions?: string;
      orderType: OrderType;
      tableNumber?: string;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      upiRef?: string;
      status?: OrderStatus;
      isScheduled?: boolean;
      scheduledFor?: string;
      couponCode?: string;
      couponsAutoDiscountsEnabled?: boolean;
      paymentSplits?: Array<{
        label: string;
        paymentMethod: SplitPaymentMethod;
        amount: number;
        status?: 'pending' | 'paid' | 'failed';
        transactionRef?: string;
      }>;
    }
  ): { data: PlatformData; order: Order } {
    const { restaurant } = params;
    if (params.orderType === 'delivery') {
      const deliveryFeature = resolveEffectiveFeature(
        'channel_delivery',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!deliveryFeature.effective) {
        throw new Error('Delivery Channel is currently turned OFF for this restaurant.');
      }
    }
    let normalizedScheduledFor: string | undefined;
    const isScheduledPickup = params.orderType === 'pickup' && Boolean(params.isScheduled);
    if (params.orderType === 'pickup') {
      const takeawayFeature = resolveEffectiveFeature(
        'channel_takeaway',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!takeawayFeature.effective) {
        throw new Error('Takeaway / Pickup Channel is currently turned OFF for this restaurant.');
      }
      if (isScheduledPickup) {
        if (restaurant.allowScheduledPreorders === false) {
          throw new Error('Scheduled pickup pre-orders are currently turned off for this restaurant.');
        }
        const slotCheck = validateScheduledPickupSlot({
          openingTime: restaurant.openingTime,
          closingTime: restaurant.closingTime,
          estimatedPickupMins: restaurant.estimatedPickupMins,
          slotIntervalMins: restaurant.preorderSlotIntervalMins,
          maxDaysAhead: restaurant.preorderMaxDaysAhead,
          scheduledForIso: params.scheduledFor,
        });
        if (!slotCheck.valid) {
          throw new Error(slotCheck.error);
        }
        normalizedScheduledFor = slotCheck.normalizedIso;
      }
    }
    const isolatedItems = params.items.filter(
      (item) => item.restaurantId === restaurant.id && item.qty > 0
    );
    if (isolatedItems.length === 0) {
      throw new Error('Add at least one dish to create an order.');
    }

    const subtotal = roundCurrency(
      isolatedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
    );
    const posCouponsFeature = resolveEffectiveFeature(
      'coupons_auto_discounts',
      restaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
    );
    const posCouponsEnabled =
      params.couponsAutoDiscountsEnabled !== undefined
        ? params.couponsAutoDiscountsEnabled
        : posCouponsFeature.effective;
    const posDiscount = posCouponsEnabled
      ? selectBestDiscount({
          coupons: (data.coupons ?? []).filter((c) => c.restaurantId === restaurant.id),
          manualCode: params.couponCode || undefined,
          orderType: params.orderType,
          subtotal,
        })
      : null;
    const bill = calculateBill({
      subtotal,
      discountAmount: posDiscount?.discountAmount ?? 0,
      deliveryFee: restaurant.deliveryFee,
      freeDeliveryAbove: restaurant.freeDeliveryAbove,
      packagingFee: restaurant.packagingFee,
      serviceChargePercent: restaurant.dineInServiceChargePercent,
      gstPercent: restaurant.gstPercent,
      orderType: params.orderType,
    });

    const trimmedRef = params.upiRef?.trim();
    const orderId = params.orderId?.trim() || generateDraftOrderId();
    const builtSplits =
      Array.isArray(params.paymentSplits) && params.paymentSplits.length > 0
        ? buildOrderPaymentSplits({
            orderId,
            restaurantId: restaurant.id,
            splitMode: 'mixed_tender',
            shares: params.paymentSplits.map((s) => ({
              label: s.label,
              paymentMethod: s.paymentMethod,
              amount: s.amount,
              status: s.status ?? (params.paymentStatus === 'paid' ? 'paid' : 'pending'),
              transactionRef: s.transactionRef,
            })),
          })
        : [];
    const order: Order = {
      id: orderId,
      restaurantId: restaurant.id,
      customerName: params.customerName?.trim() || 'Walk-in Guest',
      customerPhone: params.customerPhone?.trim() || '',
      deliveryAddress:
        params.orderType === 'delivery'
          ? params.deliveryAddress?.trim() || undefined
          : undefined,
      deliveryLandmark:
        params.orderType === 'delivery'
          ? sanitizeDeliveryLandmark(params.deliveryLandmark) || undefined
          : undefined,
      deliveryPincode:
        params.orderType === 'delivery'
          ? sanitizeDeliveryPincode(params.deliveryPincode) || undefined
          : undefined,
      deliveryInstructions:
        params.orderType === 'delivery'
          ? sanitizeDeliveryInstructions(params.deliveryInstructions) || undefined
          : undefined,
      orderType: params.orderType,
      tableNumber:
        params.orderType === 'dine_in'
          ? params.tableNumber?.trim() || undefined
          : undefined,
      isScheduled: isScheduledPickup,
      scheduledFor: isScheduledPickup ? normalizedScheduledFor : undefined,
      pickupCode: params.orderType === 'pickup' ? generatePickupCode() : undefined,
      items: isolatedItems.map((c) => ({
        menuItemId: c.menuItemId,
        name: c.name,
        price: c.price,
        qty: c.qty,
        isVeg: c.isVeg,
        selectedVariant: c.selectedVariant,
        selectedAddons: c.selectedAddons,
        cookingNote: c.cookingNote?.trim() || undefined,
      })),
      subtotal: bill.subtotal,
      deliveryFee: bill.deliveryFee,
      packagingFee: bill.packagingFee,
      serviceChargeAmount:
        (bill.serviceChargeAmount ?? 0) > 0 ? bill.serviceChargeAmount : undefined,
      gstAmount: bill.gstAmount,
      grandTotal: bill.grandTotal,
      couponCode: posDiscount?.appliedCoupon?.code,
      appliedCouponId: posDiscount?.appliedCoupon?.id,
      autoDiscountApplied: posDiscount?.autoDiscountApplied || undefined,
      appliedDiscountLabel: posDiscount?.appliedDiscountLabel || undefined,
      discountAmount:
        (posDiscount?.discountAmount ?? 0) > 0 ? posDiscount?.discountAmount : undefined,
      status: params.status ?? 'accepted',
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      upiRef:
        params.paymentMethod === 'upi_qr' && trimmedRef ? trimmedRef : undefined,
      publicBillToken: generatePublicBillToken(),
      paymentSplits: builtSplits.length > 0 ? builtSplits : undefined,
      createdAt: new Date().toISOString(),
    };

    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders],
      orderPaymentSplits:
        builtSplits.length > 0
          ? [...builtSplits, ...(data.orderPaymentSplits ?? [])]
          : data.orderPaymentSplits ?? [],
    };
    this.savePlatformData(nextData);
    return { data: nextData, order };
  },

  updateOrderStatus(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    status: OrderStatus
  ): PlatformData {
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId ? { ...o, status } : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    if (status === 'cancelled' && typeof window !== 'undefined') {
      void fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/cancel`,
        { method: 'POST', credentials: 'same-origin' }
      ).catch(() => {
        // Non-blocking: order remains cancelled even if optional inventory restore fails
      });
    }
    return next;
  },

  updateOrderTracking(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    patch: OrderTrackingPatch
  ): PlatformData {
    const restaurant = data.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) return data;
    const nextOrders = data.orders.map((o) => {
      if (o.id !== orderId || o.restaurantId !== restaurantId) return o;
      const updated = applyTrackingPatchToOrder(o, restaurant, patch);
      setLocalOrderTrackingOverride(updated);
      return updated;
    });
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return next;
  },

  updateOrderKds(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    payload: KdsActionPayload,
    options?: { trackingEnabled?: boolean }
  ): { data: PlatformData; updatedOrder?: Order; error?: string; code?: string } {
    const restaurant = data.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) {
      return { data, error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' };
    }
    const existing = data.orders.find(
      (o) => o.id === orderId && o.restaurantId === restaurantId
    );
    if (!existing) {
      return { data, error: 'Order not found.', code: 'ORDER_NOT_FOUND' };
    }
    const stations = getRestaurantKdsStations(restaurant);
    const menuItemsById = buildMenuItemsByIdMap(
      data.menuItems.filter((m) => m.restaurantId === restaurantId)
    );
    const applied = applyKdsActionToOrder({
      order: existing,
      payload,
      menuItemsById,
      fallbackStation: stations[0],
      trackingEnabled: options?.trackingEnabled,
    });
    if (!applied.ok) {
      return { data, error: applied.error, code: applied.code };
    }
    setLocalKdsOrderOverride(applied.updatedOrder);
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId ? applied.updatedOrder : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return { data: next, updatedOrder: applied.updatedOrder };
  },

  updateOrderPaymentStatus(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    paymentStatus: PaymentStatus
  ): PlatformData {
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId
        ? { ...o, paymentStatus }
        : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return next;
  },

  markOrderEBillSent(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    customerPhone?: string
  ): PlatformData {
    const sentAt = new Date().toISOString();
    const cleanPhone = customerPhone?.trim();
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId
        ? {
            ...o,
            ebillSentAt: sentAt,
            customerPhone: cleanPhone ? cleanPhone : o.customerPhone,
          }
        : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return next;
  },

  createCoupon(
    data: PlatformData,
    restaurantId: string,
    input: {
      code: string;
      title?: string;
      description?: string;
      discountType: CouponDiscountType;
      value: number;
      maxDiscount?: number;
      minOrderAmount: number;
      isAutoApply?: boolean;
      isHappyHour?: boolean;
      happyHourStart?: string;
      happyHourEnd?: string;
      activeDays?: number[];
      applicableOrderTypes?: OrderType[];
      usageLimit?: number;
      startsAt?: string | null;
      expiresAt?: string | null;
      priority?: number;
      isActive: boolean;
    }
  ): PlatformData {
    const coupon: Coupon = {
      id: generateId('cpn'),
      restaurantId,
      code: normalizeCouponCode(input.code),
      title: input.title?.trim() ?? '',
      description: input.description?.trim() ?? '',
      discountType: input.discountType,
      value:
        input.discountType === 'percent'
          ? Math.max(1, Math.min(100, roundCurrency(input.value)))
          : Math.max(1, roundCurrency(input.value)),
      maxDiscount: Math.max(0, roundCurrency(input.maxDiscount ?? 0)),
      minOrderAmount: Math.max(0, roundCurrency(input.minOrderAmount)),
      isAutoApply: Boolean(input.isAutoApply ?? false),
      isHappyHour: Boolean(input.isHappyHour ?? false),
      happyHourStart: input.happyHourStart ?? '',
      happyHourEnd: input.happyHourEnd ?? '',
      activeDays:
        Array.isArray(input.activeDays) && input.activeDays.length > 0
          ? input.activeDays
          : [0, 1, 2, 3, 4, 5, 6],
      applicableOrderTypes: Array.isArray(input.applicableOrderTypes)
        ? input.applicableOrderTypes
        : [],
      usageLimit: Math.max(0, Math.floor(Number(input.usageLimit ?? 0))),
      usageCount: 0,
      startsAt: input.startsAt ?? null,
      expiresAt: input.expiresAt ?? null,
      priority: Math.floor(Number(input.priority ?? 0)),
      isActive: Boolean(input.isActive),
      createdAt: new Date().toISOString(),
    };
    const next: PlatformData = {
      ...data,
      coupons: [coupon, ...(data.coupons ?? [])],
    };
    this.savePlatformData(next);
    return next;
  },

  updateCoupon(
    data: PlatformData,
    restaurantId: string,
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ): PlatformData {
    const nextCoupons = (data.coupons ?? []).map((c) => {
      if (c.id !== couponId || c.restaurantId !== restaurantId) return c;
      const discountType = patch.discountType ?? c.discountType;
      const nextValue = patch.value !== undefined ? patch.value : c.value;
      return {
        ...c,
        ...patch,
        code: patch.code !== undefined ? normalizeCouponCode(patch.code) : c.code,
        discountType,
        value:
          discountType === 'percent'
            ? Math.max(1, Math.min(100, roundCurrency(nextValue)))
            : Math.max(1, roundCurrency(nextValue)),
        minOrderAmount:
          patch.minOrderAmount !== undefined
            ? Math.max(0, roundCurrency(patch.minOrderAmount))
            : c.minOrderAmount,
      };
    });
    const next: PlatformData = { ...data, coupons: nextCoupons };
    this.savePlatformData(next);
    return next;
  },

  deleteCoupon(
    data: PlatformData,
    restaurantId: string,
    couponId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      coupons: (data.coupons ?? []).filter(
        (c) => !(c.id === couponId && c.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  submitOrderRatingFeedback(
    data: PlatformData,
    restaurantId: string,
    params: {
      orderId: string;
      customerName: string;
      customerPhone: string;
      rating: number;
      comment: string;
      tags?: string[];
    }
  ): PlatformData {
    const clampedRating = Math.max(1, Math.min(5, Math.round(params.rating)));
    const safeOrderId = sanitizeOrderId(params.orderId);
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const routingAction = classifyFeedbackRating(
      clampedRating,
      normalizeFeedbackThreshold(rest?.feedbackPositiveThreshold)
    );
    const nextOrders = data.orders.map((o) =>
      o.id === safeOrderId && o.restaurantId === restaurantId
        ? { ...o, customerRating: clampedRating }
        : o
    );

    const now = new Date().toISOString();
    const fb: CustomerFeedback = {
      id: generateId('fb'),
      restaurantId,
      orderId: safeOrderId,
      customerName: sanitizeCustomerName(params.customerName),
      customerPhone: sanitizeIndianPhone(params.customerPhone),
      rating: clampedRating,
      comment: sanitizeFeedbackComment(params.comment),
      tags: sanitizeFeedbackTags(params.tags, routingAction),
      routingAction,
      resolutionStatus: routingAction === 'google_review' ? 'resolved' : 'open',
      managerNote: '',
      googleClickTracked: false,
      resolvedAt: routingAction === 'google_review' ? now : null,
      resolvedBy: null,
      updatedAt: now,
      createdAt: now,
    };
    const nextFeedback = [fb, ...(data.customerFeedback ?? [])];

    const next: PlatformData = {
      ...data,
      orders: nextOrders,
      customerFeedback: nextFeedback,
    };
    this.savePlatformData(next);
    return next;
  },

  createRestaurantTable(
    data: PlatformData,
    restaurantId: string,
    tableNumberRaw: string
  ): { data: PlatformData; table: RestaurantTable } {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const tableNumber = sanitizeTableNumber(tableNumberRaw);
    if (!tableNumber) {
      throw new Error('Please enter a valid table number or label (e.g., 7, A1).');
    }
    const existing = (data.tables ?? []).find(
      (t) =>
        t.restaurantId === restaurantId &&
        t.tableNumber.toLowerCase() === tableNumber.toLowerCase()
    );
    if (existing) {
      throw new Error(`Table "${tableNumber}" already exists.`);
    }
    const table: RestaurantTable = {
      id: generateId('tbl'),
      restaurantId,
      tableNumber,
      qrToken: generateSecureTableToken(16),
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const next: PlatformData = {
      ...data,
      tables: [...(data.tables ?? []), table],
    };
    this.savePlatformData(next);
    return { data: next, table };
  },

  regenerateTableToken(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): { data: PlatformData; table: RestaurantTable | null } {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    let updated: RestaurantTable | null = null;
    const nextTables = (data.tables ?? []).map((t) => {
      if (t.id === tableId && t.restaurantId === restaurantId) {
        updated = { ...t, qrToken: generateSecureTableToken(16) };
        return updated;
      }
      return t;
    });
    const next: PlatformData = { ...data, tables: nextTables };
    this.savePlatformData(next);
    return { data: next, table: updated };
  },

  toggleTableActive(
    data: PlatformData,
    restaurantId: string,
    tableId: string,
    isActive: boolean
  ): PlatformData {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const next: PlatformData = {
      ...data,
      tables: (data.tables ?? []).map((t) =>
        t.id === tableId && t.restaurantId === restaurantId
          ? { ...t, isActive: Boolean(isActive) }
          : t
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  deleteRestaurantTable(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): PlatformData {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const next: PlatformData = {
      ...data,
      tables: (data.tables ?? []).filter(
        (t) => !(t.id === tableId && t.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  updateCartItemQty(
    carts: CartByRestaurant,
    restaurantId: string,
    item: MenuItem,
    delta: number
  ): CartByRestaurant {
    if (item.restaurantId !== restaurantId) return carts;
    const current = getCartForRestaurant(carts, restaurantId);
    const existingIndex = current.findIndex(
      (c) => getCartLineKey(c) === item.id
    );
    let nextItems: CartItem[];

    if (existingIndex === -1) {
      if (delta <= 0) return carts;
      nextItems = [
        ...current,
        {
          cartKey: item.id,
          menuItemId: item.id,
          restaurantId,
          name: item.name,
          price: item.price,
          qty: delta,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
        },
      ];
    } else {
      const nextQty = current[existingIndex].qty + delta;
      if (nextQty <= 0) {
        nextItems = current.filter((_, idx) => idx !== existingIndex);
      } else {
        nextItems = current.map((c, idx) =>
          idx === existingIndex
            ? { ...c, qty: nextQty, price: item.price, name: item.name }
            : c
        );
      }
    }

    const nextCarts = setCartForRestaurant(carts, restaurantId, nextItems);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  addCustomizedCartItem(
    carts: CartByRestaurant,
    restaurantId: string,
    item: MenuItem,
    options: {
      unitPrice: number;
      qty?: number;
      selectedVariant?: MenuItemVariant;
      selectedAddons?: MenuItemAddon[];
      cookingNote?: string;
    }
  ): CartByRestaurant {
    if (item.restaurantId !== restaurantId) return carts;
    const qtyToAdd = Math.max(1, Math.floor(options.qty ?? 1));
    const trimmedNote = options.cookingNote?.trim() || undefined;
    const addons = options.selectedAddons?.length ? options.selectedAddons : undefined;
    const cartKey = buildCartLineKey({
      menuItemId: item.id,
      selectedVariant: options.selectedVariant,
      selectedAddons: addons,
      cookingNote: trimmedNote,
    });

    const current = getCartForRestaurant(carts, restaurantId);
    const existingIndex = current.findIndex((c) => getCartLineKey(c) === cartKey);

    let nextItems: CartItem[];
    if (existingIndex === -1) {
      nextItems = [
        ...current,
        {
          cartKey,
          menuItemId: item.id,
          restaurantId,
          name: item.name,
          price: Math.max(0, roundCurrency(options.unitPrice)),
          qty: qtyToAdd,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
          selectedVariant: options.selectedVariant,
          selectedAddons: addons,
          cookingNote: trimmedNote,
        },
      ];
    } else {
      nextItems = current.map((c, idx) =>
        idx === existingIndex
          ? {
              ...c,
              qty: c.qty + qtyToAdd,
              price: Math.max(0, roundCurrency(options.unitPrice)),
            }
          : c
      );
    }

    const nextCarts = setCartForRestaurant(carts, restaurantId, nextItems);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  updateCartLineQty(
    carts: CartByRestaurant,
    restaurantId: string,
    cartKey: string,
    delta: number
  ): CartByRestaurant {
    const current = getCartForRestaurant(carts, restaurantId);
    const idx = current.findIndex((c) => getCartLineKey(c) === cartKey);
    if (idx === -1) return carts;

    const nextQty = current[idx].qty + delta;
    const nextItems =
      nextQty <= 0
        ? current.filter((_, i) => i !== idx)
        : current.map((c, i) => (i === idx ? { ...c, qty: nextQty } : c));

    const nextCarts = setCartForRestaurant(carts, restaurantId, nextItems);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  reorderItemsToCart(
    carts: CartByRestaurant,
    restaurantId: string,
    orderItems: OrderItem[],
    menuItems: MenuItem[]
  ): CartByRestaurant {
    const menuById = new Map(
      menuItems.filter((m) => m.restaurantId === restaurantId).map((m) => [m.id, m])
    );
    let nextCarts = carts;
    for (const orderItem of orderItems) {
      const liveItem = menuById.get(orderItem.menuItemId);
      if (!liveItem || !liveItem.inStock) continue;
      nextCarts = this.addCustomizedCartItem(nextCarts, restaurantId, liveItem, {
        unitPrice: orderItem.price,
        qty: orderItem.qty,
        selectedVariant: orderItem.selectedVariant,
        selectedAddons: orderItem.selectedAddons,
        cookingNote: orderItem.cookingNote,
      });
    }
    return nextCarts;
  },

  applyReconciledReorderToCart(
    carts: CartByRestaurant,
    restaurantId: string,
    reconciledItems: ReconciledReorderItem[],
    menuItems: MenuItem[]
  ): CartByRestaurant {
    const menuById = new Map(
      menuItems.filter((m) => m.restaurantId === restaurantId).map((m) => [m.id, m])
    );
    let nextCarts = carts;
    for (const item of reconciledItems) {
      const liveItem = menuById.get(item.menuItemId);
      if (!liveItem) continue;
      nextCarts = this.addCustomizedCartItem(nextCarts, restaurantId, liveItem, {
        unitPrice: item.unitPrice,
        qty: item.qty,
        selectedVariant: item.selectedVariant,
        selectedAddons: item.selectedAddons,
        cookingNote: item.cookingNote,
      });
    }
    return nextCarts;
  },

  clearRestaurantCart(
    carts: CartByRestaurant,
    restaurantId: string
  ): CartByRestaurant {
    const nextCarts = setCartForRestaurant(carts, restaurantId, []);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  // ---------------------------------------------------------------------------
  // Dual-mode async operations (Supabase when configured, else localStorage)
  // ---------------------------------------------------------------------------
  async fetchPlatformData(): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.loadPlatformData();
    }

    const [restRes, catRes, itemRes, couponRes, overridesRes, sessionRes] =
      await Promise.all([
        client.from('restaurants').select('*').order('created_at', { ascending: false }),
        client.from('categories').select('*').order('sort_order', { ascending: true }),
        client.from('menu_items').select('*').order('name', { ascending: true }),
        client.from('coupons').select('*').order('created_at', { ascending: false }),
        client
          .from('tenant_feature_overrides')
          .select('id, restaurant_id, feature_key, is_enabled, updated_by, updated_at'),
        client.auth.getSession(),
      ]);

    if (restRes.error) throw new Error(restRes.error.message);
    if (catRes.error) throw new Error(catRes.error.message);
    if (itemRes.error) throw new Error(itemRes.error.message);

    const coupons: Coupon[] =
      !couponRes.error && couponRes.data
        ? (couponRes.data as CouponRow[]).map(mapCouponFromRow)
        : [];

    const tenantFeatureOverrides: TenantFeatureOverride[] =
      !overridesRes.error && overridesRes.data
        ? (overridesRes.data as TenantFeatureOverrideRow[]).map(
            mapTenantFeatureOverrideFromRow
          )
        : [];

    // Orders, customer feedback & table QR tokens are protected by RLS; fetch only when authenticated as staff.
    let orders: Order[] = [];
    let customerFeedback: CustomerFeedback[] = [];
    let tables: RestaurantTable[] = [];
    if (sessionRes.data.session) {
      const [orderRes, fbRes, tableRes] = await Promise.all([
        client.from('orders').select('*').order('created_at', { ascending: false }),
        client
          .from('customer_feedback')
          .select('*')
          .order('created_at', { ascending: false }),
        client
          .from('restaurant_tables')
          .select('*')
          .order('created_at', { ascending: true }),
      ]);
      if (!orderRes.error && orderRes.data) {
        orders = (orderRes.data as OrderRow[]).map(mapOrderFromRow);
      }
      if (!fbRes.error && fbRes.data) {
        customerFeedback = (fbRes.data as CustomerFeedbackRow[]).map(
          mapCustomerFeedbackFromRow
        );
      }
      if (!tableRes.error && tableRes.data) {
        tables = (tableRes.data as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
      }
    }

    return {
      restaurants: ((restRes.data ?? []) as RestaurantRow[]).map(mapRestaurantFromRow),
      categories: ((catRes.data ?? []) as CategoryRow[]).map(mapCategoryFromRow),
      menuItems: ((itemRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow),
      orders,
      coupons,
      customerFeedback,
      tables,
      tenantFeatureOverrides,
    };
  },

  async createRestaurantAsync(
    data: PlatformData,
    input: CreateRestaurantInput
  ): Promise<{ data: PlatformData; restaurant: Restaurant }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createRestaurant(data, input);
    }

    const restaurant = normalizeRestaurantInput(
      input,
      data.restaurants.map((r) => r.slug)
    );
    const { data: inserted, error } = await client
      .from('restaurants')
      .insert({
        id: restaurant.id,
        ...mapRestaurantPatchToRow({
          slug: restaurant.slug,
          subdomain: restaurant.subdomain,
          customDomain: restaurant.customDomain,
          name: restaurant.name,
          tagline: restaurant.tagline,
          logoUrl: restaurant.logoUrl,
          bannerUrl: restaurant.bannerUrl,
          primaryColor: restaurant.primaryColor,
          phone: restaurant.phone,
          address: restaurant.address,
          isOpen: restaurant.isOpen,
          isActive: restaurant.isActive,
          deliveryFee: restaurant.deliveryFee,
          packagingFee: restaurant.packagingFee,
          gstPercent: restaurant.gstPercent,
          minOrderAmount: restaurant.minOrderAmount,
          freeDeliveryAbove: restaurant.freeDeliveryAbove,
          estimatedDeliveryMins: restaurant.estimatedDeliveryMins,
          serviceablePincodes: restaurant.serviceablePincodes,
          estimatedPickupMins: restaurant.estimatedPickupMins,
          allowScheduledPreorders: restaurant.allowScheduledPreorders,
          preorderSlotIntervalMins: restaurant.preorderSlotIntervalMins,
          preorderMaxDaysAhead: restaurant.preorderMaxDaysAhead,
          pickupInstructions: restaurant.pickupInstructions,
          upiId: restaurant.upiId,
          upiQrImageUrl: restaurant.upiQrImageUrl,
          paymentModes: restaurant.paymentModes,
          loyaltyPercent: restaurant.loyaltyPercent,
          loyaltyEnabled: restaurant.loyaltyEnabled,
          googleReviewUrl: restaurant.googleReviewUrl,
          openingTime: restaurant.openingTime,
          closingTime: restaurant.closingTime,
          overrideHours: restaurant.overrideHours,
          gstin: restaurant.gstin,
          fssaiNumber: restaurant.fssaiNumber,
          receiptPaperSize: restaurant.receiptPaperSize,
          receiptFooterNote: restaurant.receiptFooterNote,
          requireDineInPin: restaurant.requireDineInPin,
          dineInPin: restaurant.dineInPin,
          dineInPayAtTable: restaurant.dineInPayAtTable,
          dineInPayAtCounter: restaurant.dineInPayAtCounter,
          dineInServiceChargePercent: restaurant.dineInServiceChargePercent,
        }),
        created_at: restaurant.createdAt,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapRestaurantFromRow(inserted as RestaurantRow);
    return {
      data: { ...data, restaurants: [mapped, ...data.restaurants] },
      restaurant: mapped,
    };
  },

  async updateRestaurantAsync(
    data: PlatformData,
    restaurantId: string,
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateRestaurant(data, restaurantId, patch);
    }

    const existing = data.restaurants.find((r) => r.id === restaurantId);
    const clean = sanitizeRestaurantPatch(patch, existing);
    const { data: updated, error } = await client
      .from('restaurants')
      .update(mapRestaurantPatchToRow(clean))
      .eq('id', restaurantId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapRestaurantFromRow(updated as RestaurantRow);
    return {
      ...data,
      restaurants: data.restaurants.map((r) => (r.id === restaurantId ? mapped : r)),
    };
  },

  async createCategoryAsync(
    data: PlatformData,
    restaurantId: string,
    name: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createCategory(data, restaurantId, name);
    }

    const scoped = filterByRestaurant(data.categories, restaurantId);
    const maxOrder = scoped.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    const payload = {
      id: generateId('cat'),
      restaurant_id: restaurantId,
      name: name.trim(),
      sort_order: maxOrder + 1,
    };

    const { data: inserted, error } = await client
      .from('categories')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return {
      ...data,
      categories: [...data.categories, mapCategoryFromRow(inserted as CategoryRow)],
    };
  },

  async updateCategoryAsync(
    data: PlatformData,
    restaurantId: string,
    categoryId: string,
    name: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateCategory(data, restaurantId, categoryId, name);
    }

    const { data: updated, error } = await client
      .from('categories')
      .update({ name: name.trim() })
      .eq('id', categoryId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapCategoryFromRow(updated as CategoryRow);
    return {
      ...data,
      categories: data.categories.map((c) =>
        c.id === categoryId && c.restaurantId === restaurantId ? mapped : c
      ),
    };
  },

  async deleteCategoryAsync(
    data: PlatformData,
    restaurantId: string,
    categoryId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteCategory(data, restaurantId, categoryId);
    }

    const { error } = await client
      .from('categories')
      .delete()
      .eq('id', categoryId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      categories: data.categories.filter(
        (c) => !(c.id === categoryId && c.restaurantId === restaurantId)
      ),
      menuItems: data.menuItems.filter(
        (m) => !(m.categoryId === categoryId && m.restaurantId === restaurantId)
      ),
    };
  },

  async createMenuItemAsync(
    data: PlatformData,
    restaurantId: string,
    input: Omit<MenuItem, 'id' | 'restaurantId'>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createMenuItem(data, restaurantId, input);
    }

    const payload = {
      id: generateId('item'),
      restaurant_id: restaurantId,
      category_id: input.categoryId,
      name: input.name.trim(),
      description: input.description.trim(),
      price: Math.max(0, roundCurrency(input.price)),
      image_url: input.imageUrl.trim(),
      is_veg: Boolean(input.isVeg),
      in_stock: Boolean(input.inStock),
      variants: input.variants ?? [],
      addons: input.addons ?? [],
    };

    const { data: inserted, error } = await client
      .from('menu_items')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return {
      ...data,
      menuItems: [...data.menuItems, mapMenuItemFromRow(inserted as MenuItemRow)],
    };
  },

  async updateMenuItemAsync(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateMenuItem(data, restaurantId, menuItemId, patch);
    }

    const cleanPatch = {
      ...patch,
      ...(patch.price !== undefined
        ? { price: Math.max(0, roundCurrency(patch.price)) }
        : {}),
    };
    const { data: updated, error } = await client
      .from('menu_items')
      .update(mapMenuItemPatchToRow(cleanPatch))
      .eq('id', menuItemId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapMenuItemFromRow(updated as MenuItemRow);
    return {
      ...data,
      menuItems: data.menuItems.map((m) =>
        m.id === menuItemId && m.restaurantId === restaurantId ? mapped : m
      ),
    };
  },

  async deleteMenuItemAsync(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteMenuItem(data, restaurantId, menuItemId);
    }

    const { error } = await client
      .from('menu_items')
      .delete()
      .eq('id', menuItemId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      menuItems: data.menuItems.filter(
        (m) => !(m.id === menuItemId && m.restaurantId === restaurantId)
      ),
    };
  },

  async bulkImportMenuAsync(
    data: PlatformData,
    restaurantId: string,
    items: BulkMenuImportItem[]
  ): Promise<{ data: PlatformData; createdCategories: number; createdItems: number }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.bulkImportMenu(data, restaurantId, items);
    }
    if (items.length === 0) {
      return { data, createdCategories: 0, createdItems: 0 };
    }

    const existingCategories = filterByRestaurant(data.categories, restaurantId);
    const catIdByName = new Map<string, string>();
    for (const c of existingCategories) {
      catIdByName.set(c.name.trim().toLowerCase(), c.id);
    }

    let nextOrder = existingCategories.reduce(
      (max, c) => Math.max(max, c.sortOrder),
      0
    );
    const missingCategoryRows: {
      id: string;
      restaurant_id: string;
      name: string;
      sort_order: number;
    }[] = [];

    for (const item of items) {
      const catName = item.categoryName.trim();
      const catKey = catName.toLowerCase();
      if (!catIdByName.has(catKey)) {
        nextOrder += 1;
        const newId = generateId('cat');
        catIdByName.set(catKey, newId);
        missingCategoryRows.push({
          id: newId,
          restaurant_id: restaurantId,
          name: catName,
          sort_order: nextOrder,
        });
      }
    }

    let insertedCategories: Category[] = [];
    if (missingCategoryRows.length > 0) {
      const { data: catData, error: catErr } = await client
        .from('categories')
        .insert(missingCategoryRows)
        .select();
      if (catErr) throw new Error(catErr.message);
      insertedCategories = ((catData ?? []) as CategoryRow[]).map(mapCategoryFromRow);
      for (const c of insertedCategories) {
        catIdByName.set(c.name.trim().toLowerCase(), c.id);
      }
    }

    const menuRows = items.map((item) => {
      const categoryId = catIdByName.get(item.categoryName.trim().toLowerCase()) || '';
      return {
        id: generateId('item'),
        restaurant_id: restaurantId,
        category_id: categoryId,
        name: item.name.trim(),
        description: item.description.trim(),
        price: Math.max(0, roundCurrency(item.price)),
        image_url: item.imageUrl.trim(),
        is_veg: Boolean(item.isVeg),
        in_stock: Boolean(item.inStock),
      };
    });

    const { data: itemData, error: itemErr } = await client
      .from('menu_items')
      .insert(menuRows)
      .select();
    if (itemErr) throw new Error(itemErr.message);
    const insertedItems = ((itemData ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);

    return {
      data: {
        ...data,
        categories: [...data.categories, ...insertedCategories],
        menuItems: [...data.menuItems, ...insertedItems],
      },
      createdCategories: insertedCategories.length,
      createdItems: insertedItems.length,
    };
  },

  async placeOrderAsync(
    data: PlatformData,
    carts: CartByRestaurant,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      customerName: string;
      customerPhone: string;
      deliveryAddress?: string;
      deliveryLandmark?: string;
      deliveryPincode?: string;
      deliveryInstructions?: string;
      orderType: OrderType;
      tableNumber?: string;
      tableToken?: string;
      dineInPin?: string;
      paymentMethod: PaymentMethod;
      upiRef?: string;
      couponCode?: string;
      couponsAutoDiscountsEnabled?: boolean;
      referralCode?: string;
      referralDiscount?: number;
      loyaltyRedeemed?: number;
      loyaltyWalletEnabled?: boolean;
      isScheduled?: boolean;
      scheduledFor?: string;
      whatsappOptIn?: boolean;
    }
  ): Promise<{ data: PlatformData; carts: CartByRestaurant; order: Order }> {
    const { restaurant } = params;
    if (normalizeBillingStatus(restaurant.billingStatus, 'active') === 'suspended') {
      throw new Error(BILLING_SUSPENDED_MESSAGE);
    }
    if (params.orderType === 'delivery') {
      const deliveryFeature = resolveEffectiveFeature(
        'channel_delivery',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!deliveryFeature.effective) {
        throw new Error('Delivery ordering is currently disabled for this restaurant.');
      }
    }
    if (params.orderType === 'pickup') {
      const takeawayFeature = resolveEffectiveFeature(
        'channel_takeaway',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!takeawayFeature.effective) {
        throw new Error('Takeaway / Pickup ordering is currently disabled for this restaurant.');
      }
    }
    if (params.orderType === 'dine_in') {
      const dineInFeature = resolveEffectiveFeature(
        'channel_qr_dinein',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!dineInFeature.effective) {
        throw new Error('QR Code Dine-In ordering is currently disabled for this restaurant.');
      }
    }
    const loyaltyWalletFeature = resolveEffectiveFeature(
      'loyalty_wallet',
      restaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
    );
    const loyaltyWalletEnabled =
      params.loyaltyWalletEnabled !== undefined
        ? params.loyaltyWalletEnabled
        : loyaltyWalletFeature.effective;
    const requestedReferralCode = normalizeReferralCode(params.referralCode);
    const requestedRedeem = Math.max(0, Number(params.loyaltyRedeemed ?? 0) || 0);
    if (!loyaltyWalletEnabled && (requestedRedeem > 0 || requestedReferralCode.length > 0)) {
      throw new Error(
        'Loyalty Wallet & Referral Credits are currently disabled for this restaurant.'
      );
    }
    const loyaltySettings = normalizeLoyaltySettings(restaurant);
    const cleanPhone = sanitizeIndianPhone(params.customerPhone) || params.customerPhone;
    const cartItems = getCartForRestaurant(carts, restaurant.id);
    const loyaltyPct =
      !loyaltyWalletEnabled || !loyaltySettings.loyaltyEnabled
        ? 0
        : loyaltySettings.loyaltyPercent;
    const customerProfile = getCustomerProfileByPhone(
      data.orders,
      restaurant.id,
      params.customerPhone,
      loyaltyPct
    );
    const scopedTxs = (data.loyaltyTransactions ?? []).filter(
      (t) => t.restaurantId === restaurant.id && t.customerPhone === cleanPhone
    );
    const availableLoyaltyBalance = !loyaltyWalletEnabled
      ? 0
      : scopedTxs.length > 0
        ? computeWalletBalance(scopedTxs)
        : customerProfile?.loyaltyBalance ?? 0;

    const client = getSupabaseClient();

    // In Demo Mode validate strictly against data.tables before calling /api/orders.
    // In Live Cloud mode, anon visitors cannot read restaurant_tables directly, so /api/orders
    // and place_public_order RPC perform authoritative tableToken + Dine-in PIN verification.
    const tablesForLocalCheck: RestaurantTable[] =
      !client
        ? data.tables ?? []
        : params.orderType === 'dine_in' && params.tableToken
          ? [
              {
                id: 'pending_server_check',
                restaurantId: restaurant.id,
                tableNumber: params.tableNumber || 'Verified',
                qrToken: params.tableToken,
                isActive: true,
                createdAt: '',
              },
            ]
          : [];

    const couponsFeature = resolveEffectiveFeature(
      'coupons_auto_discounts',
      restaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
    );
    const couponsAutoDiscountsEnabled =
      params.couponsAutoDiscountsEnabled !== undefined
        ? params.couponsAutoDiscountsEnabled
        : couponsFeature.effective;
    if (!couponsAutoDiscountsEnabled && params.couponCode && params.couponCode.trim()) {
      throw new Error(
        'Smart Coupons & Auto-Discounts are currently disabled for this restaurant.'
      );
    }

    const clientValidated = validateAndPriceOrder({
      restaurant,
      menuItems: data.menuItems,
      coupons: data.coupons ?? [],
      tables: tablesForLocalCheck,
      availableLoyaltyBalance,
      maxRedemptionPercent: loyaltyWalletEnabled
        ? loyaltySettings.loyaltyMaxRedemptionPercent
        : undefined,
      referralDiscount: loyaltyWalletEnabled ? params.referralDiscount ?? 0 : 0,
      referralCodeUsed: loyaltyWalletEnabled && requestedReferralCode ? requestedReferralCode : undefined,
      loyaltyEnabledByFlag: loyaltyWalletEnabled,
      couponsAutoDiscountsEnabled,
      request: {
        orderId: params.orderId,
        restaurantId: restaurant.id,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        deliveryAddress: params.deliveryAddress,
        deliveryLandmark: params.deliveryLandmark,
        deliveryPincode: params.deliveryPincode,
        deliveryInstructions: params.deliveryInstructions,
        orderType: params.orderType,
        tableToken: params.tableToken,
        dineInPin: params.dineInPin,
        paymentMethod: params.paymentMethod,
        upiRef: params.upiRef,
        couponCode: params.couponCode,
        referralCode: requestedReferralCode || undefined,
        loyaltyRedeemed: requestedRedeem,
        isScheduled: params.orderType === 'pickup' ? Boolean(params.isScheduled) : false,
        scheduledFor:
          params.orderType === 'pickup' && params.isScheduled
            ? params.scheduledFor
            : undefined,
        items: cartItems.map((c) => ({
          menuItemId: c.menuItemId,
          qty: c.qty,
          selectedVariantName: c.selectedVariant?.name,
          selectedAddonNames: c.selectedAddons?.map((a) => a.name),
          cookingNote: c.cookingNote,
          submittedPrice: c.price,
        })),
      },
    });

    // Always route public customer checkout through /api/orders for rate limiting,
    // server-side anti-tampering validation, tableToken + PIN check, and authoritative RPC insertion.
    const apiPayload = {
      orderId: clientValidated.orderId,
      restaurantId: clientValidated.restaurantId,
      customerName: clientValidated.customerName,
      customerPhone: clientValidated.customerPhone,
      deliveryAddress: clientValidated.deliveryAddress,
      deliveryLandmark: clientValidated.deliveryLandmark,
      deliveryPincode: clientValidated.deliveryPincode,
      deliveryInstructions: clientValidated.deliveryInstructions,
      orderType: clientValidated.orderType,
      isScheduled: clientValidated.orderType === 'pickup' ? Boolean(clientValidated.isScheduled) : false,
      scheduledFor:
        clientValidated.orderType === 'pickup' && clientValidated.isScheduled
          ? clientValidated.scheduledFor
          : undefined,
      tableToken: params.orderType === 'dine_in' ? params.tableToken : undefined,
      dineInPin: params.orderType === 'dine_in' ? params.dineInPin : undefined,
      paymentMethod: clientValidated.paymentMethod,
      upiRef: clientValidated.upiRef,
      couponCode: clientValidated.couponCode,
      referralCode: requestedReferralCode || undefined,
      loyaltyRedeemed: clientValidated.loyaltyRedeemed,
      redeemLoyaltyPoints: clientValidated.loyaltyRedeemed,
      submittedDeliveryFee: clientValidated.deliveryFee,
      submittedGrandTotal: clientValidated.grandTotal,
      ...(typeof params.whatsappOptIn === 'boolean'
        ? { whatsappOptIn: params.whatsappOptIn }
        : {}),
      items: cartItems.map((c) => ({
        menuItemId: c.menuItemId,
        qty: c.qty,
        selectedVariantName: c.selectedVariant?.name,
        selectedAddonNames: c.selectedAddons?.map((a) => a.name),
        cookingNote: c.cookingNote,
        submittedPrice: c.price,
      })),
    };

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      const json = (await response.json().catch(() => null)) as
        | {
            mode?: string;
            order?: Order;
            pickupCode?: string;
            loyalty?: {
              loyaltyRedeemed: number;
              loyaltyEarned: number;
              referralCodeUsed?: string;
              referralDiscount: number;
              referrerCredit?: number;
            };
            error?: string;
          }
        | null;

      if (!response.ok) {
        throw new Error(
          json?.error || 'Could not place your order right now. Please try again.'
        );
      }

      if (json?.mode === 'supabase' && json.order) {
        const nextCarts = setCartForRestaurant(carts, restaurant.id, []);
        this.saveCarts(nextCarts);
        const nextData: PlatformData = {
          ...data,
          orders: [
            json.order,
            ...data.orders.filter((o) => o.id !== json.order!.id),
          ],
        };
        return { data: nextData, carts: nextCarts, order: json.order };
      }

      if (!client) {
        return this.placeOrder(data, carts, {
          ...params,
          couponsAutoDiscountsEnabled,
          loyaltyWalletEnabled,
          loyaltyServerMeta: json?.loyalty,
          pickupCodeOverride: json?.pickupCode,
        });
      }
    }

    if (!client) {
      return this.placeOrder(data, carts, {
        ...params,
        couponsAutoDiscountsEnabled,
      });
    }

    // Fallback when called outside browser fetch context in Live Cloud mode:
    // invoke the authoritative SECURITY DEFINER RPC directly (never raw INSERT).
    const { data: rpcOrder, error } = await client.rpc('place_public_order', {
      p_order_id: clientValidated.orderId ?? null,
      p_restaurant_id: clientValidated.restaurantId,
      p_customer_name: clientValidated.customerName,
      p_customer_phone: clientValidated.customerPhone,
      p_delivery_address: clientValidated.deliveryAddress ?? null,
      p_delivery_landmark: clientValidated.deliveryLandmark ?? null,
      p_delivery_pincode: clientValidated.deliveryPincode ?? null,
      p_delivery_instructions: clientValidated.deliveryInstructions ?? null,
      p_order_type: clientValidated.orderType,
      p_table_number: null,
      p_payment_method: clientValidated.paymentMethod,
      p_payment_status: null,
      p_upi_ref: clientValidated.upiRef ?? null,
      p_coupon_code: clientValidated.couponCode ?? null,
      p_loyalty_redeemed: clientValidated.loyaltyRedeemed,
      p_submitted_grand_total: clientValidated.grandTotal,
      p_table_token: params.orderType === 'dine_in' ? params.tableToken ?? null : null,
      p_dine_in_pin: params.orderType === 'dine_in' ? params.dineInPin ?? null : null,
      p_items: apiPayload.items,
      p_is_scheduled:
        clientValidated.orderType === 'pickup' ? Boolean(clientValidated.isScheduled) : false,
      p_scheduled_for:
        clientValidated.orderType === 'pickup' && clientValidated.isScheduled
          ? clientValidated.scheduledFor ?? null
          : null,
    });
    if (error || !rpcOrder) {
      throw new Error(error?.message || 'Unable to place order at this time.');
    }

    const order = mapOrderFromRow(rpcOrder as OrderRow);
    const nextCarts = setCartForRestaurant(carts, restaurant.id, []);
    this.saveCarts(nextCarts);
    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders.filter((o) => o.id !== order.id)],
    };
    return { data: nextData, carts: nextCarts, order };
  },

  async createDirectOrderAsync(
    data: PlatformData,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      items: CartItem[];
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      deliveryLandmark?: string;
      deliveryPincode?: string;
      deliveryInstructions?: string;
      orderType: OrderType;
      tableNumber?: string;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      upiRef?: string;
      status?: OrderStatus;
      isScheduled?: boolean;
      scheduledFor?: string;
      couponCode?: string;
      couponsAutoDiscountsEnabled?: boolean;
      paymentSplits?: Array<{
        label: string;
        paymentMethod: SplitPaymentMethod;
        amount: number;
        status?: 'pending' | 'paid' | 'failed';
        transactionRef?: string;
      }>;
    }
  ): Promise<{ data: PlatformData; order: Order }> {
    const { restaurant } = params;
    if (params.orderType === 'delivery') {
      const deliveryFeature = resolveEffectiveFeature(
        'channel_delivery',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!deliveryFeature.effective) {
        throw new Error('Delivery Channel is currently turned OFF for this restaurant.');
      }
    }
    let normalizedScheduledFor: string | undefined;
    const isScheduledPickup = params.orderType === 'pickup' && Boolean(params.isScheduled);
    if (params.orderType === 'pickup') {
      const takeawayFeature = resolveEffectiveFeature(
        'channel_takeaway',
        restaurant.planTier,
        overridesArrayToMap(data.tenantFeatureOverrides, restaurant.id)
      );
      if (!takeawayFeature.effective) {
        throw new Error('Takeaway / Pickup Channel is currently turned OFF for this restaurant.');
      }
      if (isScheduledPickup) {
        if (restaurant.allowScheduledPreorders === false) {
          throw new Error('Scheduled pickup pre-orders are currently turned off for this restaurant.');
        }
        const slotCheck = validateScheduledPickupSlot({
          openingTime: restaurant.openingTime,
          closingTime: restaurant.closingTime,
          estimatedPickupMins: restaurant.estimatedPickupMins,
          slotIntervalMins: restaurant.preorderSlotIntervalMins,
          maxDaysAhead: restaurant.preorderMaxDaysAhead,
          scheduledForIso: params.scheduledFor,
        });
        if (!slotCheck.valid) {
          throw new Error(slotCheck.error);
        }
        normalizedScheduledFor = slotCheck.normalizedIso;
      }
    }
    const client = getSupabaseClient();
    if (!client) {
      return this.createDirectOrder(data, params);
    }

    const isolatedItems = params.items.filter(
      (item) => item.restaurantId === restaurant.id && item.qty > 0
    );
    if (isolatedItems.length === 0) {
      throw new Error('Add at least one dish to create an order.');
    }

    const subtotal = roundCurrency(
      isolatedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
    );
    const bill = calculateBill({
      subtotal,
      deliveryFee: restaurant.deliveryFee,
      freeDeliveryAbove: restaurant.freeDeliveryAbove,
      packagingFee: restaurant.packagingFee,
      serviceChargePercent: restaurant.dineInServiceChargePercent,
      gstPercent: restaurant.gstPercent,
      orderType: params.orderType,
    });

    const trimmedRef = params.upiRef?.trim();
    const order: Order = {
      id: params.orderId?.trim() || generateDraftOrderId(),
      restaurantId: restaurant.id,
      customerName: params.customerName?.trim() || 'Walk-in Guest',
      customerPhone: params.customerPhone?.trim() || '',
      deliveryAddress:
        params.orderType === 'delivery'
          ? params.deliveryAddress?.trim() || undefined
          : undefined,
      deliveryLandmark:
        params.orderType === 'delivery'
          ? sanitizeDeliveryLandmark(params.deliveryLandmark) || undefined
          : undefined,
      deliveryPincode:
        params.orderType === 'delivery'
          ? sanitizeDeliveryPincode(params.deliveryPincode) || undefined
          : undefined,
      deliveryInstructions:
        params.orderType === 'delivery'
          ? sanitizeDeliveryInstructions(params.deliveryInstructions) || undefined
          : undefined,
      orderType: params.orderType,
      tableNumber:
        params.orderType === 'dine_in'
          ? params.tableNumber?.trim() || undefined
          : undefined,
      isScheduled: isScheduledPickup,
      scheduledFor: isScheduledPickup ? normalizedScheduledFor : undefined,
      pickupCode: params.orderType === 'pickup' ? generatePickupCode() : undefined,
      items: isolatedItems.map((c) => ({
        menuItemId: c.menuItemId,
        name: c.name,
        price: c.price,
        qty: c.qty,
        isVeg: c.isVeg,
        selectedVariant: c.selectedVariant,
        selectedAddons: c.selectedAddons,
        cookingNote: c.cookingNote?.trim() || undefined,
      })),
      subtotal: bill.subtotal,
      deliveryFee: bill.deliveryFee,
      packagingFee: bill.packagingFee,
      serviceChargeAmount:
        (bill.serviceChargeAmount ?? 0) > 0 ? bill.serviceChargeAmount : undefined,
      gstAmount: bill.gstAmount,
      grandTotal: bill.grandTotal,
      status: params.status ?? 'accepted',
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      upiRef:
        params.paymentMethod === 'upi_qr' && trimmedRef ? trimmedRef : undefined,
      publicBillToken: generatePublicBillToken(),
      createdAt: new Date().toISOString(),
    };

    const { error } = await client.from('orders').insert(mapOrderToInsertRow(order));
    if (error) throw new Error(error.message);

    let createdSplits: OrderPaymentSplit[] = [];
    if (Array.isArray(params.paymentSplits) && params.paymentSplits.length > 0) {
      createdSplits = buildOrderPaymentSplits({
        orderId: order.id,
        restaurantId: restaurant.id,
        splitMode: 'mixed_tender',
        shares: params.paymentSplits.map((s) => ({
          label: s.label,
          paymentMethod: s.paymentMethod,
          amount: s.amount,
          status: s.status ?? (params.paymentStatus === 'paid' ? 'paid' : 'pending'),
          transactionRef: s.transactionRef,
        })),
      });
      await client.from('order_payment_splits').insert(
        createdSplits.map((s) => ({
          id: s.id,
          order_id: s.orderId,
          restaurant_id: s.restaurantId,
          split_mode: s.splitMode,
          label: s.label,
          payment_method: s.paymentMethod,
          amount: s.amount,
          assigned_items: s.assignedItems,
          status: s.status,
          transaction_ref: s.transactionRef,
          paid_at: s.paidAt ?? null,
        }))
      );
      order.paymentSplits = createdSplits;
    }

    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders.filter((o) => o.id !== order.id)],
      orderPaymentSplits:
        createdSplits.length > 0
          ? [...createdSplits, ...(data.orderPaymentSplits ?? [])]
          : data.orderPaymentSplits ?? [],
    };
    return { data: nextData, order };
  },

  async updateOrderStatusAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    status: OrderStatus
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateOrderStatus(data, restaurantId, orderId, status);
    }

    const { error } = await client
      .from('orders')
      .update({ status })
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    if (status === 'cancelled' && typeof window !== 'undefined') {
      try {
        const { data: sessionData } = await client.auth.getSession();
        const token = sessionData?.session?.access_token;
        await fetch(
          `/api/owner/tenants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/cancel`,
          {
            method: 'POST',
            credentials: 'same-origin',
            ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
          }
        );
      } catch {
        // Non-blocking: order stays cancelled even if optional inventory restore fails
      }
    }
    return {
      ...data,
      orders: data.orders.map((o) =>
        o.id === orderId && o.restaurantId === restaurantId ? { ...o, status } : o
      ),
    };
  },

  async updateOrderPaymentStatusAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    paymentStatus: PaymentStatus
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateOrderPaymentStatus(data, restaurantId, orderId, paymentStatus);
    }

    const { error } = await client
      .from('orders')
      .update({ payment_status: paymentStatus })
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      orders: data.orders.map((o) =>
        o.id === orderId && o.restaurantId === restaurantId
          ? { ...o, paymentStatus }
          : o
      ),
    };
  },

  async markOrderEBillSentAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    customerPhone?: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.markOrderEBillSent(data, restaurantId, orderId, customerPhone);
    }

    const sentAt = new Date().toISOString();
    const cleanPhone = customerPhone?.trim();
    const patch: Record<string, unknown> = { ebill_sent_at: sentAt };
    if (cleanPhone) patch.customer_phone = cleanPhone;

    const { error } = await client
      .from('orders')
      .update(patch)
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      orders: data.orders.map((o) =>
        o.id === orderId && o.restaurantId === restaurantId
          ? {
              ...o,
              ebillSentAt: sentAt,
              customerPhone: cleanPhone ? cleanPhone : o.customerPhone,
            }
          : o
      ),
    };
  },

  async fetchPublicInvoice(
    orderIdOrToken: string
  ): Promise<PublicInvoicePayload | null> {
    const cleanToken = (orderIdOrToken || '').trim();
    if (!cleanToken) return null;

    const client = getSupabaseClient();
    if (client) {
      let result = await client.rpc('get_public_order_receipt', {
        p_order_id: cleanToken,
      });
      if (result.error) {
        result = await client.rpc('get_public_invoice', {
          target_order_id: cleanToken,
        });
      }
      if (result.error || !result.data) return null;
      const payload = result.data as { order?: OrderRow; restaurant?: RestaurantRow };
      if (!payload.order || !payload.restaurant) return null;
      const mappedOrder = mapOrderFromRow(payload.order);
      return {
        order: {
          ...mappedOrder,
          customerPhone: maskPhoneNumber(mappedOrder.customerPhone),
          deliveryAddress: undefined,
        },
        restaurant: mapRestaurantFromRow(payload.restaurant),
      };
    }

    const localData = this.loadPlatformData();
    const order = localData.orders.find(
      (o) => (o.publicBillToken && o.publicBillToken === cleanToken) || o.id === cleanToken
    );
    if (!order) return null;
    const restaurant = localData.restaurants.find((r) => r.id === order.restaurantId);
    if (!restaurant) return null;
    return {
      order: {
        ...order,
        customerPhone: maskPhoneNumber(order.customerPhone),
        deliveryAddress: undefined,
      },
      restaurant,
    };
  },

  async updateOrderTrackingAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    patch: OrderTrackingPatch
  ): Promise<PlatformData> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const client = getSupabaseClient();
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/tracking`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );

    const payload = (await res.json().catch(() => null)) as
      | { order?: Order; error?: string; code?: string }
      | null;

    if (!res.ok) {
      throw new Error(payload?.error || 'Unable to update rider tracking.');
    }

    if (payload?.order) {
      const updatedOrder = payload.order;
      const next: PlatformData = {
        ...data,
        orders: data.orders.map((o) =>
          o.id === orderId && o.restaurantId === restaurantId ? updatedOrder : o
        ),
      };
      if (!client) {
        this.savePlatformData(next);
      }
      return next;
    }

    return this.updateOrderTracking(data, restaurantId, orderId, patch);
  },

  async fetchOrderTracking(
    orderId: string,
    token: string
  ): Promise<
    | { ok: true; tracking: PublicTrackingPayload }
    | { ok: false; status: number; code?: string; error: string }
  > {
    const cleanOrderId = (orderId || '').trim();
    const cleanToken = (token || '').trim();
    if (!cleanOrderId || !cleanToken) {
      return {
        ok: false,
        status: 403,
        code: 'MISSING_TRACKING_TOKEN',
        error: 'Tracking token missing.',
      };
    }

    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(cleanOrderId)}/tracking?token=${encodeURIComponent(cleanToken)}`,
        { cache: 'no-store' }
      );
      const body = (await res.json().catch(() => null)) as
        | { tracking?: PublicTrackingPayload; error?: string; code?: string }
        | null;

      if (!res.ok || !body?.tracking) {
        return {
          ok: false,
          status: res.status,
          code: body?.code,
          error: body?.error || 'Tracking details unavailable.',
        };
      }
      return { ok: true, tracking: body.tracking };
    } catch {
      return {
        ok: false,
        status: 500,
        code: 'NETWORK_ERROR',
        error: 'Unable to reach tracking service.',
      };
    }
  },

  async fetchOrderSplits(
    orderId: string,
    token?: string,
    authToken?: string
  ): Promise<
    | { ok: true; summary: OrderSplitSummary }
    | { ok: false; status: number; code?: string; error: string }
  > {
    const cleanOrderId = (orderId || '').trim();
    const cleanToken = (token || '').trim();
    if (!cleanOrderId) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_ORDER_ID',
        error: 'Order identifier is required.',
      };
    }
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const query = cleanToken ? `?token=${encodeURIComponent(cleanToken)}` : '';
      const res = await fetch(
        `/api/orders/${encodeURIComponent(cleanOrderId)}/splits${query}`,
        { cache: 'no-store', headers }
      );
      const body = (await res.json().catch(() => null)) as
        | { summary?: OrderSplitSummary; error?: string; code?: string }
        | null;
      if (!res.ok || !body?.summary) {
        return {
          ok: false,
          status: res.status,
          code: body?.code,
          error: body?.error || 'Split details unavailable.',
        };
      }
      return { ok: true, summary: body.summary };
    } catch {
      return {
        ok: false,
        status: 500,
        code: 'NETWORK_ERROR',
        error: 'Unable to reach split payments service.',
      };
    }
  },

  async createOrderSplitsAsync(
    data: PlatformData,
    params: {
      order: Order;
      splitMode: SplitMode;
      splitCount?: number;
      guestAssignments?: Array<{
        label: string;
        itemIndices: number[];
        paymentMethod?: SplitPaymentMethod;
      }>;
      legs?: Array<{
        label?: string;
        paymentMethod: SplitPaymentMethod;
        amount: number;
        status?: 'pending' | 'paid' | 'failed';
        transactionRef?: string;
      }>;
      token?: string;
      actor?: 'guest' | 'staff';
      authToken?: string;
    }
  ): Promise<{ data: PlatformData; summary: OrderSplitSummary }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;

    const res = await fetch(
      `/api/orders/${encodeURIComponent(params.order.id)}/splits`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          restaurantId: params.order.restaurantId,
          token: params.token || params.order.publicBillToken,
          splitMode: params.splitMode,
          splitCount: params.splitCount,
          guestAssignments: params.guestAssignments,
          legs: params.legs,
          actor: params.actor,
        }),
      }
    );
    const body = (await res.json().catch(() => null)) as
      | { summary?: OrderSplitSummary; error?: string }
      | null;
    if (!res.ok || !body?.summary) {
      throw new Error(body?.error || 'Unable to create bill split.');
    }

    const mappedSplits: OrderPaymentSplit[] = body.summary.splits.map((s) => ({
      ...s,
      orderId: params.order.id,
      restaurantId: params.order.restaurantId,
      createdAt: new Date().toISOString(),
    }));
    const otherSplits = (data.orderPaymentSplits ?? []).filter(
      (s) => s.orderId !== params.order.id
    );
    const nextOrders = data.orders.map((o) =>
      o.id === params.order.id ? { ...o, paymentSplits: mappedSplits } : o
    );
    const nextData: PlatformData = {
      ...data,
      orders: nextOrders,
      orderPaymentSplits: [...mappedSplits, ...otherSplits],
    };
    if (!getSupabaseClient()) {
      this.savePlatformData(nextData);
    }
    return { data: nextData, summary: body.summary };
  },

  async payOrderSplitAsync(
    data: PlatformData,
    params: {
      order: Order;
      splitId: string;
      paymentMethod: SplitPaymentMethod;
      transactionRef?: string;
      token?: string;
      actor?: 'guest' | 'staff';
      authToken?: string;
    }
  ): Promise<{ data: PlatformData; summary: OrderSplitSummary; orderSettled: boolean }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;

    const res = await fetch(
      `/api/orders/${encodeURIComponent(params.order.id)}/splits/${encodeURIComponent(params.splitId)}/pay`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          restaurantId: params.order.restaurantId,
          token: params.token || params.order.publicBillToken,
          paymentMethod: params.paymentMethod,
          transactionRef: params.transactionRef,
          actor: params.actor,
        }),
      }
    );
    const body = (await res.json().catch(() => null)) as
      | { summary?: OrderSplitSummary; orderSettled?: boolean; error?: string }
      | null;
    if (!res.ok || !body?.summary) {
      throw new Error(body?.error || 'Unable to settle payment share.');
    }

    const mappedSplits: OrderPaymentSplit[] = body.summary.splits.map((s) => ({
      ...s,
      orderId: params.order.id,
      restaurantId: params.order.restaurantId,
      createdAt: new Date().toISOString(),
    }));
    const otherSplits = (data.orderPaymentSplits ?? []).filter(
      (s) => s.orderId !== params.order.id
    );
    const orderSettled = Boolean(body.orderSettled || body.summary.allPaid);
    const nextOrders = data.orders.map((o) =>
      o.id === params.order.id
        ? {
            ...o,
            paymentSplits: mappedSplits,
            paymentStatus: orderSettled ? ('paid' as const) : o.paymentStatus,
          }
        : o
    );
    const nextData: PlatformData = {
      ...data,
      orders: nextOrders,
      orderPaymentSplits: [...mappedSplits, ...otherSplits],
    };
    if (!getSupabaseClient()) {
      this.savePlatformData(nextData);
    }
    return {
      data: nextData,
      summary: summarizeOrderSplits(params.order.id, params.order.grandTotal, mappedSplits),
      orderSettled,
    };
  },

  async createCouponAsync(
    data: PlatformData,
    restaurantId: string,
    input: {
      code: string;
      discountType: CouponDiscountType;
      value: number;
      minOrderAmount: number;
      isActive: boolean;
    }
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createCoupon(data, restaurantId, input);
    }

    const payload = {
      id: generateId('cpn'),
      restaurant_id: restaurantId,
      code: normalizeCouponCode(input.code),
      discount_type: input.discountType,
      value:
        input.discountType === 'percent'
          ? Math.max(1, Math.min(100, roundCurrency(input.value)))
          : Math.max(1, roundCurrency(input.value)),
      min_order_amount: Math.max(0, roundCurrency(input.minOrderAmount)),
      is_active: Boolean(input.isActive),
      created_at: new Date().toISOString(),
    };
    const { data: inserted, error } = await client
      .from('coupons')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);

    return {
      ...data,
      coupons: [mapCouponFromRow(inserted as CouponRow), ...(data.coupons ?? [])],
    };
  },

  async updateCouponAsync(
    data: PlatformData,
    restaurantId: string,
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateCoupon(data, restaurantId, couponId, patch);
    }

    const row: Record<string, unknown> = {};
    if (patch.code !== undefined) row.code = normalizeCouponCode(patch.code);
    if (patch.discountType !== undefined) row.discount_type = patch.discountType;
    if (patch.value !== undefined) row.value = Math.max(1, roundCurrency(patch.value));
    if (patch.minOrderAmount !== undefined) {
      row.min_order_amount = Math.max(0, roundCurrency(patch.minOrderAmount));
    }
    if (patch.isActive !== undefined) row.is_active = Boolean(patch.isActive);

    const { data: updated, error } = await client
      .from('coupons')
      .update(row)
      .eq('id', couponId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapCouponFromRow(updated as CouponRow);
    return {
      ...data,
      coupons: (data.coupons ?? []).map((c) =>
        c.id === couponId && c.restaurantId === restaurantId ? mapped : c
      ),
    };
  },

  async deleteCouponAsync(
    data: PlatformData,
    restaurantId: string,
    couponId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteCoupon(data, restaurantId, couponId);
    }

    const { error } = await client
      .from('coupons')
      .delete()
      .eq('id', couponId)
      .eq('restaurant_id', restaurantId);
    if (error) throw new Error(error.message);
    return {
      ...data,
      coupons: (data.coupons ?? []).filter(
        (c) => !(c.id === couponId && c.restaurantId === restaurantId)
      ),
    };
  },

  async submitOrderRatingFeedbackAsync(
    data: PlatformData,
    restaurantId: string,
    params: {
      orderId: string;
      customerName: string;
      customerPhone: string;
      rating: number;
      comment: string;
    }
  ): Promise<PlatformData> {
    const clampedRating = Math.max(1, Math.min(5, Math.round(params.rating)));
    const safeOrderId = sanitizeOrderId(params.orderId);
    const safeName = sanitizeCustomerName(params.customerName);
    const safePhone = sanitizeIndianPhone(params.customerPhone);
    const safeComment = sanitizeFeedbackComment(params.comment);

    const client = getSupabaseClient();

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantId,
          orderId: safeOrderId,
          customerName: safeName,
          customerPhone: safePhone,
          rating: clampedRating,
          comment: safeComment,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { mode?: string; feedback?: CustomerFeedback; error?: string }
        | null;
      if (!res.ok) {
        throw new Error(json?.error || 'Could not submit feedback right now.');
      }

      if (json?.mode === 'supabase') {
        const nextOrders = data.orders.map((o) =>
          o.id === safeOrderId && o.restaurantId === restaurantId
            ? { ...o, customerRating: clampedRating }
            : o
        );
        const nextFeedback = json.feedback
          ? [json.feedback, ...(data.customerFeedback ?? [])]
          : [...(data.customerFeedback ?? [])];
        return {
          ...data,
          orders: nextOrders,
          customerFeedback: nextFeedback,
        };
      }

      return this.submitOrderRatingFeedback(data, restaurantId, {
        orderId: safeOrderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: clampedRating,
        comment: safeComment,
      });
    }

    if (!client) {
      return this.submitOrderRatingFeedback(data, restaurantId, {
        orderId: safeOrderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: clampedRating,
        comment: safeComment,
      });
    }

    const nextOrders = data.orders.map((o) =>
      o.id === safeOrderId && o.restaurantId === restaurantId
        ? { ...o, customerRating: clampedRating }
        : o
    );

    const nextFeedback = [...(data.customerFeedback ?? [])];
    if (clampedRating <= 3) {
      const fb: CustomerFeedback = {
        id: generateId('fb'),
        restaurantId,
        orderId: safeOrderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: clampedRating,
        comment: safeComment,
        createdAt: new Date().toISOString(),
      };
      // Anon customers have INSERT-only RLS on customer_feedback; omit .select().
      const { error } = await client.from('customer_feedback').insert({
        id: fb.id,
        restaurant_id: fb.restaurantId,
        order_id: fb.orderId,
        customer_name: fb.customerName,
        customer_phone: fb.customerPhone,
        rating: fb.rating,
        comment: fb.comment,
        created_at: fb.createdAt,
      });
      if (error) throw new Error(error.message);
      nextFeedback.unshift(fb);
    }

    return {
      ...data,
      orders: nextOrders,
      customerFeedback: nextFeedback,
    };
  },

  async createRestaurantTableAsync(
    data: PlatformData,
    restaurantId: string,
    tableNumberRaw: string
  ): Promise<{ data: PlatformData; table: RestaurantTable }> {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const client = getSupabaseClient();
    if (!client) {
      return this.createRestaurantTable(data, restaurantId, tableNumberRaw);
    }

    const tableNumber = sanitizeTableNumber(tableNumberRaw);
    if (!tableNumber) {
      throw new Error('Please enter a valid table number or label (e.g., 7, A1).');
    }

    const payload = {
      id: generateId('tbl'),
      restaurant_id: restaurantId,
      table_number: tableNumber,
      qr_token: generateSecureTableToken(16),
      is_active: true,
      created_at: new Date().toISOString(),
    };

    const { data: inserted, error } = await client
      .from('restaurant_tables')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapRestaurantTableFromRow(inserted as RestaurantTableRow);
    return {
      data: {
        ...data,
        tables: [...(data.tables ?? []), mapped],
      },
      table: mapped,
    };
  },

  async regenerateTableTokenAsync(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): Promise<{ data: PlatformData; table: RestaurantTable | null }> {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const client = getSupabaseClient();
    if (!client) {
      return this.regenerateTableToken(data, restaurantId, tableId);
    }

    const nextToken = generateSecureTableToken(16);
    const { data: updated, error } = await client
      .from('restaurant_tables')
      .update({ qr_token: nextToken })
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapRestaurantTableFromRow(updated as RestaurantTableRow);
    return {
      data: {
        ...data,
        tables: (data.tables ?? []).map((t) =>
          t.id === tableId && t.restaurantId === restaurantId ? mapped : t
        ),
      },
      table: mapped,
    };
  },

  async toggleTableActiveAsync(
    data: PlatformData,
    restaurantId: string,
    tableId: string,
    isActive: boolean
  ): Promise<PlatformData> {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const client = getSupabaseClient();
    if (!client) {
      return this.toggleTableActive(data, restaurantId, tableId, isActive);
    }

    const { data: updated, error } = await client
      .from('restaurant_tables')
      .update({ is_active: Boolean(isActive) })
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapRestaurantTableFromRow(updated as RestaurantTableRow);
    return {
      ...data,
      tables: (data.tables ?? []).map((t) =>
        t.id === tableId && t.restaurantId === restaurantId ? mapped : t
      ),
    };
  },

  async deleteRestaurantTableAsync(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): Promise<PlatformData> {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    const dineInFeature = resolveEffectiveFeature(
      'channel_qr_dinein',
      rest?.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, restaurantId)
    );
    if (!dineInFeature.effective) {
      throw new Error('QR Code Dine-In & Pay-at-Table is currently turned OFF for this restaurant.');
    }
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteRestaurantTable(data, restaurantId, tableId);
    }

    const { error } = await client
      .from('restaurant_tables')
      .delete()
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId);
    if (error) throw new Error(error.message);
    return {
      ...data,
      tables: (data.tables ?? []).filter(
        (t) => !(t.id === tableId && t.restaurantId === restaurantId)
      ),
    };
  },

  // ---------------------------------------------------------------------------
  // Storage Upload (Supabase Storage in Live Cloud, returns null in Demo Mode)
  // ---------------------------------------------------------------------------
  async uploadAsset(
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ): Promise<string | null> {
    if (!isSupabaseConfigured()) return null;
    return uploadRestaurantAsset({ file, restaurantId, folder });
  },

  // ---------------------------------------------------------------------------
  // Supabase Realtime Orders Subscription (strictly scoped by restaurant_id)
  // ---------------------------------------------------------------------------
  subscribeToRestaurantOrders(
    restaurantId: string,
    onEvent: (event: OrderRealtimeEvent) => void
  ): () => void {
    const client = getSupabaseClient();
    if (!client || !restaurantId) return () => {};

    const channel = client
      .channel(`orders:${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            onEvent({
              eventType: 'INSERT',
              order: mapOrderFromRow(payload.new as OrderRow),
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            onEvent({
              eventType: 'UPDATE',
              order: mapOrderFromRow(payload.new as OrderRow),
            });
          } else if (payload.eventType === 'DELETE' && payload.old) {
            const oldRow = payload.old as Partial<OrderRow>;
            if (oldRow.id) {
              onEvent({
                eventType: 'DELETE',
                orderId: oldRow.id,
              });
            }
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  },

  // ---------------------------------------------------------------------------
  // Supabase Auth & Staff Membership Helpers (Live Cloud mode)
  // ---------------------------------------------------------------------------
  async getSession(): Promise<Session | null> {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) return null;
    return data.session;
  },

  async fetchStaffMemberships(userId: string): Promise<StaffMembership[]> {
    const client = getSupabaseClient();
    if (!client || !userId) return [];
    const { data, error } = await client
      .from('restaurant_staff')
      .select('id, user_id, restaurant_id, role')
      .eq('user_id', userId);
    if (error || !data) return [];
    return (data as StaffRow[]).map((row) => ({
      id: row.id,
      userId: row.user_id,
      restaurantId: row.restaurant_id,
      role: row.role,
    }));
  },

  async signInWithPassword(email: string, password: string): Promise<Session> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured in this environment.');
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.session) {
      throw new Error(error?.message || 'Sign-in failed. Check your email and password.');
    }
    return data.session;
  },

  async signOut(): Promise<void> {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
  },

  onAuthStateChange(callback: (session: Session | null) => void): () => void {
    const client = getSupabaseClient();
    if (!client) return () => {};
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      callback(session);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  },

  // ---------------------------------------------------------------------------
  // Module #2: Plan Defaults & Per-Tenant Feature Overrides (core_feature_flags)
  // ---------------------------------------------------------------------------
  getTenantFeatureOverridesMap(
    data: PlatformData,
    restaurantId: string
  ): Record<string, boolean> {
    return overridesArrayToMap(data.tenantFeatureOverrides, restaurantId);
  },

  /**
   * Pure soft-disable update in Demo Mode / localStorage.
   * Only updates planTier and tenantFeatureOverrides — never touches orders,
   * menu items, categories, tables, or restaurant settings.
   */
  updateTenantFeaturesLocal(
    data: PlatformData,
    restaurantId: string,
    patch: { planTier?: PlanTier; overrides?: Record<string, boolean | null> }
  ): PlatformData {
    const nextRestaurants =
      patch.planTier !== undefined
        ? data.restaurants.map((r) =>
            r.id === restaurantId
              ? { ...r, planTier: normalizePlanTier(patch.planTier, r.planTier ?? 'growth') }
              : r
          )
        : data.restaurants;

    const nextOverrides =
      patch.overrides !== undefined
        ? applyFeatureOverridesPatch(
            data.tenantFeatureOverrides ?? [],
            restaurantId,
            patch.overrides
          )
        : data.tenantFeatureOverrides ?? [];

    const nextData: PlatformData = {
      ...data,
      restaurants: nextRestaurants,
      tenantFeatureOverrides: nextOverrides,
    };
    this.savePlatformData(nextData);
    return nextData;
  },

  async updateTenantFeaturesAsync(
    data: PlatformData,
    restaurantId: string,
    patch: {
      planTier?: PlanTier;
      overrides?: Record<string, boolean | null>;
      cascadeEnableParents?: boolean;
    }
  ): Promise<{
    data: PlatformData;
    autoEnabledParents: FeatureKey[];
    softDisabledChildren: FeatureKey[];
  }> {
    const client = getSupabaseClient();
    if (!client) {
      const currentRest = data.restaurants.find((r) => r.id === restaurantId);
      const currentPlan = normalizePlanTier(currentRest?.planTier, 'growth');
      const currentOverrides = overridesArrayToMap(
        data.tenantFeatureOverrides,
        restaurantId
      );
      const nextPlan = patch.planTier ?? currentPlan;
      const finalPatch: Record<string, boolean | null> = { ...(patch.overrides ?? {}) };
      const autoEnabled = new Set<FeatureKey>();

      let guard = 0;
      while (guard < 20) {
        guard += 1;
        const missing = findMissingParentDependencies(
          nextPlan,
          currentOverrides,
          finalPatch
        );
        if (!missing) break;
        if (!patch.cascadeEnableParents) {
          const err = new Error('Required parent feature(s) are currently disabled.') as Error & {
            code?: string;
            featureKey?: FeatureKey;
            missingParents?: FeatureKey[];
            status?: number;
          };
          err.code = 'MISSING_PARENT_DEPENDENCIES';
          err.featureKey = missing.featureKey;
          err.missingParents = missing.missingParents;
          err.status = 409;
          throw err;
        }
        for (const parent of getRequiredAncestors(missing.featureKey)) {
          if (missing.missingParents.includes(parent)) {
            const def = getFeatureDefinition(parent);
            if (!def?.isCoreAlwaysOn) {
              finalPatch[parent] = true;
              autoEnabled.add(parent);
            }
          }
        }
      }

      const softDisabledChildren = findSoftDisabledChildren(
        nextPlan,
        currentOverrides,
        finalPatch
      );
      const nextData = this.updateTenantFeaturesLocal(data, restaurantId, {
        planTier: patch.planTier,
        overrides: finalPatch,
      });
      return {
        data: nextData,
        autoEnabledParents: Array.from(autoEnabled),
        softDisabledChildren,
      };
    }

    const session = await this.getSession();
    const accessToken = session?.access_token;
    if (!accessToken) {
      throw new Error('Super Admin sign-in is required to update feature flags.');
    }

    const res = await fetch(
      `/api/admin/tenants/${encodeURIComponent(restaurantId)}/features`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(patch),
      }
    );

    const payload = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      featureKey?: FeatureKey;
      missingParents?: FeatureKey[];
      planTier?: PlanTier;
      overrides?: Record<string, boolean>;
      autoEnabledParents?: FeatureKey[];
      softDisabledChildren?: FeatureKey[];
    };

    if (!res.ok) {
      const err = new Error(
        payload.error || `Failed to update feature flags (HTTP ${res.status}).`
      ) as Error & {
        code?: string;
        featureKey?: FeatureKey;
        missingParents?: FeatureKey[];
        status?: number;
      };
      err.code = payload.code;
      err.featureKey = payload.featureKey;
      err.missingParents = payload.missingParents;
      err.status = res.status;
      throw err;
    }

    const nextPlanTier = normalizePlanTier(
      payload.planTier ?? patch.planTier,
      data.restaurants.find((r) => r.id === restaurantId)?.planTier ?? 'growth'
    );
    const nextRestaurants = data.restaurants.map((r) =>
      r.id === restaurantId ? { ...r, planTier: nextPlanTier } : r
    );
    const otherOverrides = (data.tenantFeatureOverrides ?? []).filter(
      (row) => (row.restaurantId || row.tenantId) !== restaurantId
    );
    const nowIso = new Date().toISOString();
    const refreshedRows: TenantFeatureOverride[] = Object.entries(
      payload.overrides ?? {}
    ).map(([featureKey, isEnabled]) => ({
      id: `tfo_${restaurantId}_${featureKey}`,
      restaurantId,
      tenantId: restaurantId,
      featureKey,
      isEnabled: Boolean(isEnabled),
      updatedBy: session?.user?.id ?? null,
      updatedAt: nowIso,
    }));

    return {
      data: {
        ...data,
        restaurants: nextRestaurants,
        tenantFeatureOverrides: [...otherOverrides, ...refreshedRows],
      },
      autoEnabledParents: Array.isArray(payload.autoEnabledParents)
        ? payload.autoEnabledParents
        : [],
      softDisabledChildren: Array.isArray(payload.softDisabledChildren)
        ? payload.softDisabledChildren
        : [],
    };
  },

  // ---------------------------------------------------------------------------
  // Module #6: Super Admin Audit Logs & Billing Status Local Helpers
  // ---------------------------------------------------------------------------
  appendAuditLogLocal(
    data: PlatformData,
    entry: Omit<SuperAdminAuditLog, 'id' | 'createdAt'> & {
      id?: string;
      createdAt?: string;
    }
  ): PlatformData {
    const log: SuperAdminAuditLog = {
      id: entry.id || generateId('audit'),
      restaurantId: entry.restaurantId,
      actorId: entry.actorId || 'local_super_admin',
      action: entry.action,
      reason: entry.reason || '',
      metadata: entry.metadata ?? {},
      createdAt: entry.createdAt || new Date().toISOString(),
    };
    const nextData: PlatformData = {
      ...data,
      superadminAuditLogs: [log, ...(data.superadminAuditLogs ?? [])].slice(0, 500),
    };
    this.savePlatformData(nextData);
    return nextData;
  },

  updateBillingStatusLocal(
    data: PlatformData,
    restaurantId: string,
    params: {
      billingStatus: BillingStatus;
      reason?: string;
      actorId?: string;
      auditLog?: SuperAdminAuditLog;
    }
  ): PlatformData {
    const nowIso = new Date().toISOString();
    const cleanReason = (params.reason ?? '').trim();
    const actorId = params.actorId || 'local_super_admin';
    const nextRestaurants = data.restaurants.map((r) => {
      if (r.id !== restaurantId) return r;
      return {
        ...r,
        billingStatus: params.billingStatus,
        suspendedReason:
          params.billingStatus === 'active' ? '' : cleanReason,
        suspendedAt: params.billingStatus === 'suspended' ? nowIso : null,
        suspendedBy: params.billingStatus === 'suspended' ? actorId : '',
      };
    });
    const log: SuperAdminAuditLog = params.auditLog ?? {
      id: generateId('audit'),
      restaurantId,
      actorId,
      action: auditActionForBillingStatus(params.billingStatus),
      reason:
        cleanReason ||
        (params.billingStatus === 'active'
          ? 'Restaurant billing reactivated'
          : params.billingStatus === 'past_due'
            ? 'Marked payment past due (grace period)'
            : 'Suspended by Super Admin'),
      metadata: { nextStatus: params.billingStatus },
      createdAt: nowIso,
    };
    const nextData: PlatformData = {
      ...data,
      restaurants: nextRestaurants,
      superadminAuditLogs: [log, ...(data.superadminAuditLogs ?? [])].slice(0, 500),
    };
    this.savePlatformData(nextData);
    return nextData;
  },

  // ── Module #14: Quick Reorder, Saved Address Book & Favourites ─────────────
  async fetchCustomerQuickProfile(
    restaurantId: string,
    phone: string
  ): Promise<{
    phone: string;
    recentOrders: CustomerProfileOrderSummary[];
    savedAddresses: CustomerSavedAddress[];
    favoriteItemIds: string[];
  }> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/customer-profile?phone=${encodeURIComponent(phone)}`,
      { cache: 'no-store' }
    );
    const json = (await res.json().catch(() => null)) as {
      phone?: string;
      recentOrders?: CustomerProfileOrderSummary[];
      savedAddresses?: CustomerSavedAddress[];
      favoriteItemIds?: string[];
      error?: string;
      code?: string;
    } | null;
    if (!res.ok) {
      const err = new Error(json?.error || 'Could not load saved profile.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return {
      phone: json?.phone ?? phone,
      recentOrders: Array.isArray(json?.recentOrders) ? json!.recentOrders : [],
      savedAddresses: Array.isArray(json?.savedAddresses) ? json!.savedAddresses : [],
      favoriteItemIds: Array.isArray(json?.favoriteItemIds) ? json!.favoriteItemIds : [],
    };
  },

  async saveCustomerSavedAddress(
    restaurantId: string,
    params: {
      phone: string;
      id?: string;
      label: AddressLabel;
      addressLine: string;
      landmark?: string;
      pincode?: string;
      isDefault?: boolean;
    }
  ): Promise<{ address: CustomerSavedAddress; savedAddresses: CustomerSavedAddress[] }> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/customer-profile/addresses`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      address?: CustomerSavedAddress;
      savedAddresses?: CustomerSavedAddress[];
      error?: string;
      code?: string;
    } | null;
    if (!res.ok || !json?.address) {
      const err = new Error(json?.error || 'Could not save address.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return {
      address: json.address,
      savedAddresses: Array.isArray(json.savedAddresses) ? json.savedAddresses : [],
    };
  },

  async deleteCustomerSavedAddress(
    restaurantId: string,
    addressId: string,
    phone: string
  ): Promise<CustomerSavedAddress[]> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/customer-profile/addresses/${encodeURIComponent(addressId)}?phone=${encodeURIComponent(phone)}`,
      { method: 'DELETE' }
    );
    const json = (await res.json().catch(() => null)) as {
      savedAddresses?: CustomerSavedAddress[];
      error?: string;
      code?: string;
    } | null;
    if (!res.ok) {
      const err = new Error(json?.error || 'Could not delete address.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return Array.isArray(json?.savedAddresses) ? json!.savedAddresses : [];
  },

  async toggleCustomerFavorite(
    restaurantId: string,
    phone: string,
    menuItemId: string
  ): Promise<{ favorited: boolean; favoriteItemIds: string[] }> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/customer-profile/favorites/toggle`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, menuItemId }),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      favorited?: boolean;
      favoriteItemIds?: string[];
      error?: string;
      code?: string;
    } | null;
    if (!res.ok) {
      const err = new Error(json?.error || 'Could not update favourite.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return {
      favorited: Boolean(json?.favorited),
      favoriteItemIds: Array.isArray(json?.favoriteItemIds) ? json!.favoriteItemIds : [],
    };
  },

  async reconcileCustomerReorder(
    restaurantId: string,
    phone: string,
    orderId: string
  ): Promise<ReconcileReorderResult & { orderId: string }> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/customer-profile/reorder`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, orderId }),
      }
    );
    const json = (await res.json().catch(() => null)) as (ReconcileReorderResult & {
      orderId?: string;
      error?: string;
      code?: string;
    }) | null;
    if (!res.ok) {
      const err = new Error(json?.error || 'Could not reorder items.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return {
      orderId: json?.orderId ?? orderId,
      itemsToAdd: Array.isArray(json?.itemsToAdd) ? json!.itemsToAdd : [],
      skippedItems: Array.isArray(json?.skippedItems) ? json!.skippedItems : [],
      priceChanged: Boolean(json?.priceChanged),
    };
  },

  async fetchCustomerLoyaltySummary(
    restaurantId: string,
    phone: string
  ): Promise<CustomerLoyaltySummary> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/loyalty?phone=${encodeURIComponent(phone)}`,
      { method: 'GET', cache: 'no-store' }
    );
    const json = (await res.json().catch(() => null)) as (CustomerLoyaltySummary & {
      error?: string;
      code?: string;
    }) | null;
    if (!res.ok) {
      const err = new Error(json?.error || 'Could not load loyalty wallet.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return {
      phone: json?.phone ?? phone,
      balance: Number(json?.balance ?? 0),
      referralCode: json?.referralCode ?? '',
      totalReferrals: Number(json?.totalReferrals ?? 0),
      totalReferralEarned: Number(json?.totalReferralEarned ?? 0),
      loyaltyEnabled: json?.loyaltyEnabled !== false,
      loyaltyPercent: Number(json?.loyaltyPercent ?? 5),
      maxRedemptionPercent: Number(json?.maxRedemptionPercent ?? 30),
      referralEnabled: json?.referralEnabled !== false,
      referralReferrerCredit: Number(json?.referralReferrerCredit ?? 50),
      referralRefereeCredit: Number(json?.referralRefereeCredit ?? 50),
      referralMinOrder: Number(json?.referralMinOrder ?? 249),
      recentTransactions: Array.isArray(json?.recentTransactions)
        ? json!.recentTransactions
        : [],
    };
  },

  async validateReferralCode(
    restaurantId: string,
    payload: { phone: string; referralCode: string; subtotal: number }
  ): Promise<
    | {
        valid: true;
        referralCode: string;
        refereeDiscount: number;
        referrerCredit: number;
      }
    | { valid: false; code?: string; error: string }
  > {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/loyalty/validate-referral`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      valid?: boolean;
      referralCode?: string;
      refereeDiscount?: number;
      referrerCredit?: number;
      code?: string;
      error?: string;
    } | null;
    if (!res.ok || !json?.valid) {
      return {
        valid: false,
        code: json?.code,
        error: json?.error || 'Could not apply referral code.',
      };
    }
    return {
      valid: true,
      referralCode: json.referralCode ?? payload.referralCode.trim().toUpperCase(),
      refereeDiscount: Number(json.refereeDiscount ?? 0),
      referrerCredit: Number(json.referrerCredit ?? 0),
    };
  },

  async updateOwnerLoyaltySettings(
    restaurantId: string,
    patch: Partial<LoyaltySettings>
  ): Promise<Partial<LoyaltySettings>> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/loyalty-settings`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      settings?: Partial<LoyaltySettings>;
      error?: string;
      code?: string;
    } | null;
    if (!res.ok) {
      const err = new Error(json?.error || 'Could not update loyalty settings.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = json?.code;
      throw err;
    }
    return json?.settings ?? patch;
  },

  async fetchPublicOffers(
    restaurantId: string,
    params: { orderType?: OrderType; subtotal?: number; fallbackCoupons?: Coupon[] } = {}
  ): Promise<{
    activeOffers: PublicOfferSummary[];
    upcomingHappyHours: PublicOfferSummary[];
    bestAutoDiscount: {
      couponId: string;
      code: string;
      title: string;
      discountAmount: number;
      appliedDiscountLabel: string;
      isHappyHour: boolean;
    } | null;
    nextAutoDiscountHint: NextAutoDiscountHint | null;
  }> {
    const qs = new URLSearchParams();
    if (params.orderType) qs.set('orderType', params.orderType);
    if (params.subtotal !== undefined && Number.isFinite(params.subtotal)) {
      qs.set('subtotal', String(Math.max(0, params.subtotal)));
    }
    try {
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(restaurantId)}/offers?${qs.toString()}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          activeOffers?: PublicOfferSummary[];
          upcomingHappyHours?: PublicOfferSummary[];
          bestAutoDiscount?: {
            couponId: string;
            code: string;
            title: string;
            discountAmount: number;
            appliedDiscountLabel: string;
            isHappyHour: boolean;
          } | null;
          nextAutoDiscountHint?: NextAutoDiscountHint | null;
        };
        return {
          activeOffers: Array.isArray(json.activeOffers) ? json.activeOffers : [],
          upcomingHappyHours: Array.isArray(json.upcomingHappyHours)
            ? json.upcomingHappyHours
            : [],
          bestAutoDiscount: json.bestAutoDiscount ?? null,
          nextAutoDiscountHint: json.nextAutoDiscountHint ?? null,
        };
      }
      if (res.status === 403) {
        return {
          activeOffers: [],
          upcomingHappyHours: [],
          bestAutoDiscount: null,
          nextAutoDiscountHint: null,
        };
      }
    } catch {
      // Fallback below
    }
    return buildOffersOverview({
      coupons: (params.fallbackCoupons ?? []).filter(
        (c) => c.restaurantId === restaurantId
      ),
      orderType: params.orderType,
      subtotal: params.subtotal ?? 0,
    });
  },

  async validateOfferCode(
    restaurantId: string,
    payload: { code: string; orderType?: OrderType; subtotal: number }
  ): Promise<
    | {
        valid: true;
        couponId: string;
        code: string;
        title: string;
        discountAmount: number;
        appliedLabel: string;
        isHappyHour: boolean;
        betterAutoAlternative?: {
          couponId: string;
          code: string;
          title: string;
          discountAmount: number;
          appliedDiscountLabel: string;
        } | null;
      }
    | { valid: false; code?: string; error: string }
  > {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/offers/validate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      valid?: boolean;
      couponId?: string;
      code?: string;
      title?: string;
      discountAmount?: number;
      appliedLabel?: string;
      isHappyHour?: boolean;
      betterAutoAlternative?: {
        couponId: string;
        code: string;
        title: string;
        discountAmount: number;
        appliedDiscountLabel: string;
      } | null;
      error?: string;
    } | null;
    if (!res.ok || !json?.valid) {
      return {
        valid: false,
        code: json?.code,
        error: json?.error || 'Could not apply this promo code.',
      };
    }
    return {
      valid: true,
      couponId: json.couponId ?? '',
      code: json.code ?? payload.code.trim().toUpperCase(),
      title: json.title ?? payload.code.trim().toUpperCase(),
      discountAmount: Number(json.discountAmount ?? 0),
      appliedLabel: json.appliedLabel ?? json.code ?? '',
      isHappyHour: Boolean(json.isHappyHour),
      betterAutoAlternative: json.betterAutoAlternative ?? null,
    };
  },

  async fetchOwnerCoupons(restaurantId: string): Promise<Coupon[]> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = {};
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/coupons`,
      { headers, cache: 'no-store' }
    );
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(json?.error || 'Could not load offers.');
    }
    const json = (await res.json()) as { coupons?: Coupon[] };
    return Array.isArray(json.coupons) ? json.coupons : [];
  },

  async createOwnerCoupon(
    restaurantId: string,
    payload: Omit<Coupon, 'id' | 'restaurantId' | 'createdAt' | 'usageCount'>
  ): Promise<Coupon> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/coupons`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      coupon?: Coupon;
      error?: string;
    } | null;
    if (!res.ok || !json?.coupon) {
      throw new Error(json?.error || 'Could not create offer.');
    }
    return json.coupon;
  },

  async updateOwnerCoupon(
    restaurantId: string,
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ): Promise<Coupon> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/coupons/${encodeURIComponent(couponId)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      coupon?: Coupon;
      error?: string;
    } | null;
    if (!res.ok || !json?.coupon) {
      throw new Error(json?.error || 'Could not update offer.');
    }
    return json.coupon;
  },

  async deleteOwnerCoupon(restaurantId: string, couponId: string): Promise<void> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = {};
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/coupons/${encodeURIComponent(couponId)}`,
      { method: 'DELETE', headers }
    );
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(json?.error || 'Could not delete offer.');
    }
  },

  // ── Module #17: Private Feedback Shield API Helpers ──────────────────────

  async submitFeedbackShield(params: {
    restaurantId: string;
    orderId?: string;
    orderToken?: string;
    customerName?: string;
    customerPhone?: string;
    rating: number;
    comment?: string;
    tags?: string[];
  }): Promise<{
    feedbackId: string;
    rating: number;
    routingAction: FeedbackRoutingAction;
    googleReviewUrl: string | null;
    thankYouMessage: string;
    feedback?: CustomerFeedback;
  }> {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => null)) as {
      feedbackId?: string;
      rating?: number;
      routingAction?: FeedbackRoutingAction;
      googleReviewUrl?: string | null;
      thankYouMessage?: string;
      feedback?: CustomerFeedback;
      error?: string;
    } | null;
    if (!res.ok || !json?.feedbackId || !json.routingAction) {
      throw new Error(json?.error || 'Could not submit feedback right now.');
    }
    return {
      feedbackId: json.feedbackId,
      rating: json.rating ?? params.rating,
      routingAction: json.routingAction,
      googleReviewUrl: json.googleReviewUrl ?? null,
      thankYouMessage: json.thankYouMessage ?? 'Thank you for your feedback!',
      feedback: json.feedback,
    };
  },

  async trackFeedbackGoogleClick(
    feedbackId: string,
    restaurantId: string
  ): Promise<boolean> {
    try {
      const res = await fetch(
        `/api/feedback/${encodeURIComponent(feedbackId)}/google-click`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restaurantId }),
        }
      );
      return res.ok;
    } catch {
      return false;
    }
  },

  async fetchOwnerFeedback(
    restaurantId: string,
    filter: 'all' | 'open' | 'resolved' | 'private' | 'positive' = 'all'
  ): Promise<
    | {
        ok: true;
        feedback: CustomerFeedback[];
        metrics: FeedbackMetrics;
        settings: FeedbackShieldSettings;
      }
    | { ok: false; code?: string; error: string }
  > {
    try {
      const client = getSupabaseClient();
      const headers: Record<string, string> = {};
      if (client) {
        const { data: sessionData } = await client.auth.getSession();
        const token = sessionData.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurantId)}/feedback?filter=${encodeURIComponent(filter)}`,
        { headers, cache: 'no-store' }
      );
      const json = (await res.json().catch(() => null)) as {
        feedback?: CustomerFeedback[];
        metrics?: FeedbackMetrics;
        settings?: FeedbackShieldSettings;
        code?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.feedback || !json.metrics || !json.settings) {
        return {
          ok: false,
          code: json?.code,
          error: json?.error || 'Could not load feedback inbox.',
        };
      }
      return {
        ok: true,
        feedback: json.feedback,
        metrics: json.metrics,
        settings: json.settings,
      };
    } catch {
      return { ok: false, error: 'Network error while loading feedback inbox.' };
    }
  },

  async updateOwnerFeedbackItem(
    restaurantId: string,
    feedbackId: string,
    patch: { resolutionStatus?: FeedbackResolutionStatus; managerNote?: string }
  ): Promise<CustomerFeedback> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/feedback/${encodeURIComponent(feedbackId)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      feedback?: CustomerFeedback;
      error?: string;
    } | null;
    if (!res.ok || !json?.feedback) {
      throw new Error(json?.error || 'Could not update feedback status.');
    }
    return json.feedback;
  },

  async updateOwnerFeedbackSettings(
    restaurantId: string,
    patch: Partial<FeedbackShieldSettings>
  ): Promise<FeedbackShieldSettings> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/feedback-settings`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      settings?: FeedbackShieldSettings;
      error?: string;
    } | null;
    if (!res.ok || !json?.settings) {
      throw new Error(json?.error || 'Could not save Feedback Shield settings.');
    }
    return json.settings;
  },

  async fetchCrmCustomers(
    restaurantId: string,
    params?: {
      segment?: RfmSegment | 'all';
      optIn?: 'all' | 'opted_in' | 'opted_out';
      search?: string;
    }
  ): Promise<{
    customers: CrmCustomerListItem[];
    summary: CrmSummary;
    campaigns: CrmWinbackCampaign[];
  }> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = {};
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const qs = new URLSearchParams();
    if (params?.segment && params.segment !== 'all') qs.set('segment', params.segment);
    if (params?.optIn && params.optIn !== 'all') qs.set('optIn', params.optIn);
    if (params?.search && params.search.trim()) qs.set('search', params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/crm/customers${suffix}`,
      { headers, cache: 'no-store' }
    );
    const json = (await res.json().catch(() => null)) as {
      customers?: CrmCustomerListItem[];
      summary?: CrmSummary;
      campaigns?: CrmWinbackCampaign[];
      error?: string;
    } | null;
    if (!res.ok || !json?.summary) {
      throw new Error(json?.error || 'Could not load CRM customers.');
    }
    return {
      customers: json.customers ?? [],
      summary: json.summary,
      campaigns: json.campaigns ?? [],
    };
  },

  async fetchCustomer360(
    restaurantId: string,
    phone: string
  ): Promise<Customer360Profile> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = {};
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/crm/customers/${encodeURIComponent(phone)}`,
      { headers, cache: 'no-store' }
    );
    const json = (await res.json().catch(() => null)) as {
      customer360?: Customer360Profile;
      error?: string;
    } | null;
    if (!res.ok || !json?.customer360) {
      throw new Error(json?.error || 'Could not load Customer 360 profile.');
    }
    return json.customer360;
  },

  async updateCustomerCrmProfile(
    restaurantId: string,
    phone: string,
    patch: {
      displayName?: string;
      tags?: string[];
      notes?: string;
      whatsappOptIn?: boolean;
      preferredOrderType?: OrderType | null;
    }
  ): Promise<CustomerCrmProfile> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/crm/customers/${encodeURIComponent(phone)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      profile?: CustomerCrmProfile;
      error?: string;
    } | null;
    if (!res.ok || !json?.profile) {
      throw new Error(json?.error || 'Could not update CRM profile.');
    }
    return json.profile;
  },

  async exportCrmCustomersCsv(
    restaurantId: string,
    params?: { segment?: RfmSegment | 'all'; optIn?: 'all' | 'opted_in' | 'opted_out' }
  ): Promise<string> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = {};
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const qs = new URLSearchParams();
    if (params?.segment && params.segment !== 'all') qs.set('segment', params.segment);
    if (params?.optIn && params.optIn !== 'all') qs.set('optIn', params.optIn);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/crm/export${suffix}`,
      { headers, cache: 'no-store' }
    );
    if (!res.ok) {
      const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errJson?.error || 'Could not export CSV.');
    }
    return res.text();
  },

  async createWinbackCampaign(
    restaurantId: string,
    input: {
      name: string;
      targetSegment: RfmSegment | 'all';
      channel: CrmWinbackChannel;
      couponCode?: string;
      messageTemplate: string;
    }
  ): Promise<{
    campaign: CrmWinbackCampaign;
    recipients: Array<{ phone: string; name: string; message: string; whatsappUrl: string }>;
  }> {
    const client = getSupabaseClient();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (client) {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/owner/tenants/${encodeURIComponent(restaurantId)}/crm/winback`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      campaign?: CrmWinbackCampaign;
      recipients?: Array<{ phone: string; name: string; message: string; whatsappUrl: string }>;
      error?: string;
    } | null;
    if (!res.ok || !json?.campaign) {
      throw new Error(json?.error || 'Could not launch win-back campaign.');
    }
    return {
      campaign: json.campaign,
      recipients: json.recipients ?? [],
    };
  },

  async optOutCrmWhatsapp(restaurantId: string, phone: string): Promise<{ optedOut: boolean }> {
    const res = await fetch(
      `/api/tenants/${encodeURIComponent(restaurantId)}/crm/opt-out`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      }
    );
    const json = (await res.json().catch(() => null)) as { optedOut?: boolean; error?: string } | null;
    if (!res.ok) {
      throw new Error(json?.error || 'Could not update WhatsApp opt-out preference.');
    }
    return { optedOut: Boolean(json?.optedOut ?? true) };
  },
};

export interface PublicInvoicePayload {
  order: Order;
  restaurant: Restaurant;
}
