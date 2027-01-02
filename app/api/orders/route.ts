import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  FIELD_LIMITS,
  MAX_ORDER_PAYLOAD_BYTES,
  OrderValidationError,
  constantTimeEquals,
  createRateLimiter,
  isValidDineInPin,
  isValidIndianPincode,
  normalizeServiceablePincodes,
  resolveActiveTableByToken,
  sanitizeCookingNote,
  sanitizeCustomerName,
  sanitizeDeliveryAddress,
  sanitizeDeliveryInstructions,
  sanitizeDeliveryLandmark,
  sanitizeDeliveryPincode,
  sanitizeDineInPin,
  sanitizeIndianPhone,
  sanitizeOrderId,
  sanitizeTableToken,
  sanitizeText,
  sanitizeUpiRef,
  validateAndPriceOrder,
  validateOrderPayloadLimits,
  type IncomingOrderItemInput,
  type IncomingPublicOrderRequest,
} from '@/src/lib/security';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import {
  calculateBill,
  isValidIndianMobile,
  normalizePaymentModes,
  roundCurrency,
} from '@/src/lib/billing';
import {
  generatePickupCode,
  validateScheduledPickupSlot,
} from '@/src/lib/pickupSlots';
import {
  buildOrderPaymentSplits,
  setLocalOrderSplitsOverride,
  validateMixedTenderSplits,
} from '@/src/lib/paymentSplits';
import {
  mapCouponFromRow,
  mapMenuItemFromRow,
  mapOrderFromRow,
  mapOrderPaymentSplitToInsertRow,
  mapRestaurantFromRow,
  type CouponRow,
  type MenuItemRow,
  type OrderRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';
import { readServerSupabaseConfig } from '@/src/lib/supabase';
import {
  applyCloudOrderInventoryDeductions,
  applyLocalOrderInventoryDeductions,
} from '@/src/lib/inventoryEngine';
import {
  checkBillingAllowsPublicWrites,
  getLocalBillingState,
} from '@/src/lib/impersonation';
import { assertTenantFeatureEnabled } from '@/src/lib/featureGuard';
import { applyLocalDynamicOverridesToMenu } from '@/src/lib/dynamicMenu';
import {
  computeCashbackEarned,
  computeMaxRedeemableAmount,
  findLocalReferrerByCode,
  getLocalLoyaltySettings,
  getLocalPriorOrderCount,
  getLocalWalletBalance,
  hasLocalReferralForReferee,
  normalizeReferralCode,
  recordLocalLoyaltyOrderLedger,
  validateReferralApplication,
} from '@/src/lib/loyaltyWallet';
import {
  getLocalCoupons,
  incrementLocalCouponUsage,
  normalizeCouponCode,
  selectBestDiscount,
} from '@/src/lib/couponsEngine';
import { createSeedData } from '@/src/data/seed';
import {
  isValidIndianPhone,
  normalizeIndianPhone,
  setLocalWhatsappOptIn,
} from '@/src/lib/crmEngine';

// Sliding-window rate limiter: max 5 public orders per IP/session per 10 minutes
const ORDER_RATE_LIMIT_MAX = 5;
const ORDER_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const orderRateLimiter = createRateLimiter({
  maxRequests: ORDER_RATE_LIMIT_MAX,
  windowMs: ORDER_RATE_LIMIT_WINDOW_MS,
});

export async function POST(req: NextRequest) {
  const clientKey = getClientIpKey(req.headers);
  const limit = await checkDistributedRateLimit({
    key: clientKey,
    prefix: 'orders',
    maxRequests: ORDER_RATE_LIMIT_MAX,
    windowMs: ORDER_RATE_LIMIT_WINDOW_MS,
    fallbackLimiter: orderRateLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many order attempts. Please wait ${limit.retryAfterSeconds} seconds before placing another order.`,
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(limit.retryAfterSeconds),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  let rawBody: unknown;
  let payloadByteLength = 0;
  try {
    const declaredLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_ORDER_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Order payload exceeds the 50 KB maximum limit.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    const text = await req.text();
    payloadByteLength = Buffer.byteLength(text, 'utf8');
    if (payloadByteLength > MAX_ORDER_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Order payload exceeds the 50 KB maximum limit.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return NextResponse.json(
      { error: 'Invalid order payload.', code: 'INVALID_PAYLOAD' },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;

  // Hard reject any attempt to force paymentStatus = 'paid' from public checkout
  if (
    body.paymentStatus !== undefined &&
    body.paymentStatus !== null &&
    String(body.paymentStatus).trim().toLowerCase() === 'paid'
  ) {
    return NextResponse.json(
      {
        error: 'Public orders cannot be marked as paid from checkout.',
        code: 'PAYMENT_STATUS_TAMPERING',
      },
      { status: 400 }
    );
  }

  const restaurantId = sanitizeText(body.restaurantId, 80);
  if (!restaurantId) {
    return NextResponse.json(
      { error: 'Missing restaurantId.', code: 'MISSING_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const orderType = body.orderType;
  if (orderType !== 'delivery' && orderType !== 'pickup' && orderType !== 'dine_in') {
    return NextResponse.json(
      { error: 'Invalid order type.', code: 'INVALID_ORDER_TYPE' },
      { status: 400 }
    );
  }

  // Strictly enforce channel_delivery / channel_takeaway / channel_qr_dinein feature flags FIRST
  if (orderType === 'delivery') {
    const featureGate = await assertTenantFeatureEnabled(restaurantId, 'channel_delivery');
    if (!featureGate.allowed) {
      return featureGate.response;
    }
  }
  if (orderType === 'pickup') {
    const featureGate = await assertTenantFeatureEnabled(restaurantId, 'channel_takeaway');
    if (!featureGate.allowed) {
      return featureGate.response;
    }
  }
  if (orderType === 'dine_in') {
    const featureGate = await assertTenantFeatureEnabled(restaurantId, 'channel_qr_dinein');
    if (!featureGate.allowed) {
      return featureGate.response;
    }
  }
  const menuDynamicGate = await assertTenantFeatureEnabled(restaurantId, 'menu_dynamic');
  const menuDynamicEnabled = menuDynamicGate.allowed;
  const paymentsSplitGate = await assertTenantFeatureEnabled(restaurantId, 'payments_split');
  const paymentsSplitEnabled = paymentsSplitGate.allowed;
  const loyaltyWalletGate = await assertTenantFeatureEnabled(restaurantId, 'loyalty_wallet');
  const loyaltyWalletEnabled = loyaltyWalletGate.allowed;
  const couponsGate = await assertTenantFeatureEnabled(restaurantId, 'coupons_auto_discounts');
  const couponsAutoDiscountsEnabled = couponsGate.allowed;
  const crmGate = await assertTenantFeatureEnabled(restaurantId, 'crm_customer_db');
  const crmEnabled = crmGate.allowed;

  const requestedCouponCodeRaw =
    typeof body.couponCode === 'string' ? normalizeCouponCode(body.couponCode) : '';
  const claimedDiscountRaw =
    body.discountAmount !== undefined && body.discountAmount !== null
      ? Number(body.discountAmount)
      : body.submittedDiscountAmount !== undefined && body.submittedDiscountAmount !== null
        ? Number(body.submittedDiscountAmount)
        : 0;

  if (
    !couponsAutoDiscountsEnabled &&
    (requestedCouponCodeRaw.length > 0 ||
      (Number.isFinite(claimedDiscountRaw) && claimedDiscountRaw > 0))
  ) {
    return couponsGate.response;
  }

  const requestedLoyaltyPointsRaw =
    body.redeemLoyaltyPoints !== undefined && body.redeemLoyaltyPoints !== null
      ? Number(body.redeemLoyaltyPoints)
      : body.loyaltyRedeemed !== undefined && body.loyaltyRedeemed !== null
        ? Number(body.loyaltyRedeemed)
        : 0;
  const requestedReferralCode =
    typeof body.referralCode === 'string'
      ? normalizeReferralCode(body.referralCode)
      : '';

  if (
    !loyaltyWalletEnabled &&
    ((Number.isFinite(requestedLoyaltyPointsRaw) && requestedLoyaltyPointsRaw > 0) ||
      requestedReferralCode.length > 0)
  ) {
    return loyaltyWalletGate.response;
  }

  const rawItems = body.items;
  const limitCheck = validateOrderPayloadLimits(payloadByteLength, rawItems);
  if (!limitCheck.ok) {
    return NextResponse.json(
      { error: limitCheck.error, code: limitCheck.code },
      { status: limitCheck.status }
    );
  }
  const validatedRawItems = rawItems as unknown[];
  const uniqueLineKeys = new Set(
    validatedRawItems.map((entry) => {
      const line = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const variant = typeof line.selectedVariantName === 'string' ? line.selectedVariantName.trim().toLowerCase() : '';
      const addons = Array.isArray(line.selectedAddonNames)
        ? line.selectedAddonNames.filter((n): n is string => typeof n === 'string').map((n) => n.trim().toLowerCase()).sort().join(',')
        : '';
      const note = typeof line.cookingNote === 'string' ? line.cookingNote.trim().toLowerCase() : '';
      return `${sanitizeText(line.menuItemId, 80)}|${variant}|${addons}|${note}`;
    })
  );
  if (uniqueLineKeys.size > FIELD_LIMITS.maxItemsPerOrder) {
    return NextResponse.json(
      {
        error: `Too many unique items in one order (max ${FIELD_LIMITS.maxItemsPerOrder}).`,
        code: 'TOO_MANY_ITEMS',
      },
      { status: 400 }
    );
  }

  const items: IncomingOrderItemInput[] = validatedRawItems.map((entry) => {
    const line = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const rawAddons = Array.isArray(line.selectedAddonNames)
      ? line.selectedAddonNames
          .filter((n): n is string => typeof n === 'string')
          .map((n) => sanitizeText(n, 80))
          .filter(Boolean)
      : undefined;

    return {
      menuItemId: sanitizeText(line.menuItemId, 80),
      qty: Number(line.qty),
      selectedVariantName:
        typeof line.selectedVariantName === 'string'
          ? sanitizeText(line.selectedVariantName, 80)
          : undefined,
      selectedAddonNames: rawAddons,
      cookingNote:
        typeof line.cookingNote === 'string'
          ? sanitizeCookingNote(line.cookingNote)
          : undefined,
      submittedPrice:
        line.submittedPrice !== undefined && line.submittedPrice !== null
          ? Number(line.submittedPrice)
          : undefined,
    };
  });

  // Structural validation on quantities before branching
  for (const item of items) {
    if (!item.menuItemId) {
      return NextResponse.json(
        { error: 'Each order item must specify a valid menuItemId.', code: 'INVALID_ITEM' },
        { status: 400 }
      );
    }
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > FIELD_LIMITS.maxQtyPerLine) {
      return NextResponse.json(
        {
          error: `Each item quantity must be a whole number between 1 and ${FIELD_LIMITS.maxQtyPerLine}.`,
          code: 'INVALID_QTY',
        },
        { status: 400 }
      );
    }
  }

  const paymentMethod = body.paymentMethod;
  if (
    paymentMethod !== 'upi_qr' &&
    paymentMethod !== 'counter_cash' &&
    paymentMethod !== 'card'
  ) {
    return NextResponse.json(
      { error: 'Invalid payment method.', code: 'INVALID_PAYMENT_METHOD' },
      { status: 400 }
    );
  }

  const hasSubmittedSplits =
    Array.isArray(body.paymentSplits) && body.paymentSplits.length > 0;
  if (!paymentsSplitEnabled && (paymentMethod === 'card' || hasSubmittedSplits)) {
    return NextResponse.json(
      {
        error: 'Multi-mode card & split payments are currently disabled for this restaurant.',
        code: 'FEATURE_DISABLED',
        featureKey: 'payments_split',
      },
      { status: 403 }
    );
  }

  const customerName = sanitizeCustomerName(body.customerName);
  if (customerName.length < 2) {
    return NextResponse.json(
      {
        error: 'Please enter a valid customer name (at least 2 characters).',
        code: 'INVALID_CUSTOMER_NAME',
      },
      { status: 400 }
    );
  }

  const customerPhone = sanitizeIndianPhone(body.customerPhone);
  if (!isValidIndianMobile(customerPhone)) {
    return NextResponse.json(
      {
        error: 'Please enter a valid 10-digit Indian mobile number.',
        code: 'INVALID_CUSTOMER_PHONE',
      },
      { status: 400 }
    );
  }

  const deliveryAddress =
    orderType === 'delivery' ? sanitizeDeliveryAddress(body.deliveryAddress) : '';
  const deliveryLandmark =
    orderType === 'delivery' ? sanitizeDeliveryLandmark(body.deliveryLandmark) : '';
  const deliveryInstructions =
    orderType === 'delivery'
      ? sanitizeDeliveryInstructions(body.deliveryInstructions)
      : '';
  const rawDeliveryPincode =
    orderType === 'delivery' &&
    (typeof body.deliveryPincode === 'string' || typeof body.deliveryPincode === 'number')
      ? String(body.deliveryPincode).trim()
      : '';
  const deliveryPincode =
    orderType === 'delivery' ? sanitizeDeliveryPincode(rawDeliveryPincode) : '';

  if (orderType === 'delivery' && deliveryAddress.length < 5) {
    return NextResponse.json(
      {
        error: 'Please enter a valid delivery address.',
        code: 'INVALID_DELIVERY_ADDRESS',
      },
      { status: 400 }
    );
  }
  if (orderType === 'delivery' && rawDeliveryPincode && !/^\d{6}$/.test(rawDeliveryPincode)) {
    return NextResponse.json(
      {
        error: 'Please enter a valid 6-digit Indian PIN code.',
        code: 'OUT_OF_DELIVERY_ZONE',
      },
      { status: 400 }
    );
  }

  const tableToken =
    orderType === 'dine_in' ? sanitizeTableToken(body.tableToken) : '';
  if (orderType === 'dine_in' && (!tableToken || tableToken.length < 12)) {
    return NextResponse.json(
      {
        error: 'Invalid or expired table QR. Please scan the QR code on your table.',
        code: 'MISSING_TABLE_TOKEN',
      },
      { status: 400 }
    );
  }

  const dineInPin =
    orderType === 'dine_in' ? sanitizeDineInPin(body.dineInPin) : '';

  const submittedDeliveryFee =
    orderType === 'delivery'
      ? body.deliveryFee !== undefined && body.deliveryFee !== null
        ? Number(body.deliveryFee)
        : body.submittedDeliveryFee !== undefined && body.submittedDeliveryFee !== null
          ? Number(body.submittedDeliveryFee)
          : undefined
      : undefined;

  const isScheduled = orderType === 'pickup' && Boolean(body.isScheduled);
  const scheduledFor =
    isScheduled && typeof body.scheduledFor === 'string'
      ? sanitizeText(body.scheduledFor, 64)
      : '';

  const sanitizedRequest: IncomingPublicOrderRequest = {
    orderId: typeof body.orderId === 'string' ? sanitizeOrderId(body.orderId) : undefined,
    restaurantId,
    customerName,
    customerPhone,
    deliveryAddress: deliveryAddress || undefined,
    deliveryLandmark: deliveryLandmark || undefined,
    deliveryPincode: deliveryPincode || undefined,
    deliveryInstructions: deliveryInstructions || undefined,
    orderType,
    isScheduled: isScheduled ? true : undefined,
    scheduledFor: isScheduled && scheduledFor ? scheduledFor : undefined,
    // Intentionally ignore client-supplied tableNumber for dine_in orders & client pickupCode.
    tableToken: orderType === 'dine_in' ? tableToken : undefined,
    dineInPin: orderType === 'dine_in' && dineInPin ? dineInPin : undefined,
    paymentMethod,
    paymentStatus: typeof body.paymentStatus === 'string' ? body.paymentStatus : undefined,
    upiRef:
      paymentMethod === 'upi_qr' && typeof body.upiRef === 'string'
        ? sanitizeUpiRef(body.upiRef)
        : undefined,
    couponCode:
      typeof body.couponCode === 'string' ? sanitizeText(body.couponCode, FIELD_LIMITS.couponCode) : undefined,
    referralCode: requestedReferralCode || undefined,
    loyaltyRedeemed:
      Number.isFinite(requestedLoyaltyPointsRaw) && requestedLoyaltyPointsRaw > 0
        ? requestedLoyaltyPointsRaw
        : 0,
    submittedDeliveryFee:
      submittedDeliveryFee !== undefined && Number.isFinite(submittedDeliveryFee)
        ? submittedDeliveryFee
        : undefined,
    submittedGrandTotal:
      body.submittedGrandTotal !== undefined && body.submittedGrandTotal !== null
        ? Number(body.submittedGrandTotal)
        : undefined,
    items,
  };

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const localBilling = getLocalBillingState(restaurantId);
    const billingCheck = checkBillingAllowsPublicWrites(localBilling.billingStatus);
    if (!billingCheck.allowed) {
      return billingCheck.response;
    }

    const seed = createSeedData();
    const localSeedRestaurant = seed.restaurants.find((r) => r.id === restaurantId);
    if (localSeedRestaurant) {
      const localModes = normalizePaymentModes(localSeedRestaurant.paymentModes);
      if (paymentMethod === 'upi_qr' && !localModes.upi_qr) {
        return NextResponse.json(
          {
            error: 'UPI QR payment is currently disabled for this restaurant.',
            code: 'PAYMENT_MODE_DISABLED',
          },
          { status: 400 }
        );
      }
      if (
        paymentMethod === 'card' &&
        (localModes.card === false || localSeedRestaurant.paymentGatewayProvider === 'none')
      ) {
        return NextResponse.json(
          {
            error: 'Card / Netbanking payment is currently disabled for this restaurant.',
            code: 'PAYMENT_MODE_DISABLED',
          },
          { status: 400 }
        );
      }
      if (paymentMethod === 'counter_cash' && !localModes.pay_at_counter) {
        return NextResponse.json(
          {
            error: 'Pay at Counter / Cash is currently disabled for this restaurant.',
            code: 'PAYMENT_MODE_DISABLED',
          },
          { status: 400 }
        );
      }
    }
    const localMenu = applyLocalDynamicOverridesToMenu(restaurantId, seed.menuItems);
    const localMenuById = new Map(
      localMenu
        .filter((m) => m.restaurantId === restaurantId)
        .map((m) => [m.id, m])
    );

    // Module #10: Real-time Out-of-Stock & Dynamic Menu soft-disable guards
    for (const line of items) {
      const menuItem = localMenuById.get(line.menuItemId);
      if (!menuItem) continue;
      if (menuDynamicEnabled && !menuItem.inStock) {
        return NextResponse.json(
          {
            error: `Item '${menuItem.name}' is currently out of stock.`,
            code: 'ITEM_OUT_OF_STOCK',
            itemId: menuItem.id,
          },
          { status: 409 }
        );
      }
      if (!menuDynamicEnabled) {
        const hasVariant = Boolean(
          line.selectedVariantName && line.selectedVariantName.trim()
        );
        const hasAddons = Boolean(
          line.selectedAddonNames && line.selectedAddonNames.length > 0
        );
        if (menuItem.isCombo || hasVariant || hasAddons) {
          return NextResponse.json(
            {
              error: 'Dynamic menu options are currently disabled for this restaurant.',
              code: 'FEATURE_DISABLED',
              featureKey: 'menu_dynamic',
            },
            { status: 403 }
          );
        }
      }
    }

    // Local Prototype Mode: also verify serviceablePincodes and deliveryFee tampering
    // against seeded restaurant config when present (without restricting custom local edits).
    if (orderType === 'delivery') {
      const seedRestaurant = localSeedRestaurant;
      if (seedRestaurant) {
        const allowedPincodes = normalizeServiceablePincodes(
          seedRestaurant.serviceablePincodes
        );
        if (allowedPincodes.length > 0) {
          if (!isValidIndianPincode(deliveryPincode)) {
            return NextResponse.json(
              {
                error:
                  'Please enter a valid 6-digit Indian PIN code to check delivery serviceability.',
                code: 'OUT_OF_DELIVERY_ZONE',
              },
              { status: 400 }
            );
          }
          if (!allowedPincodes.includes(deliveryPincode)) {
            return NextResponse.json(
              {
                error: `Sorry, this restaurant does not deliver to PIN code ${deliveryPincode} yet.`,
                code: 'OUT_OF_DELIVERY_ZONE',
              },
              { status: 400 }
            );
          }
        }
        if (sanitizedRequest.submittedDeliveryFee !== undefined) {
          const seedMenuById = localMenuById;
          const allItemsKnown = items.every((line) => seedMenuById.has(line.menuItemId));
          if (allItemsKnown) {
            const estSubtotal = roundCurrency(
              items.reduce((sum, line) => {
                const menu = seedMenuById.get(line.menuItemId)!;
                const variantPrice = line.selectedVariantName
                  ? menu.variants?.find(
                      (v) =>
                        v.name.toLowerCase() ===
                        line.selectedVariantName!.toLowerCase()
                    )?.price
                  : undefined;
                const addonTotal = (line.selectedAddonNames ?? []).reduce(
                  (aSum, addonName) => {
                    const matched = menu.addons?.find(
                      (a) => a.name.toLowerCase() === addonName.toLowerCase()
                    );
                    return aSum + (matched ? matched.price : 0);
                  },
                  0
                );
                return sum + ((variantPrice ?? menu.price) + addonTotal) * line.qty;
              }, 0)
            );
            const expectedBill = calculateBill({
              subtotal: estSubtotal,
              deliveryFee: seedRestaurant.deliveryFee,
              freeDeliveryAbove: seedRestaurant.freeDeliveryAbove,
              packagingFee: seedRestaurant.packagingFee,
              gstPercent: seedRestaurant.gstPercent,
              orderType: 'delivery',
            });
            if (
              Math.abs(
                roundCurrency(sanitizedRequest.submittedDeliveryFee) -
                  expectedBill.deliveryFee
              ) > 0.05 &&
              sanitizedRequest.submittedDeliveryFee < seedRestaurant.deliveryFee
            ) {
              return NextResponse.json(
                {
                  error:
                    'Delivery fee does not match current restaurant pricing. Please refresh your cart and try again.',
                  code: 'DELIVERY_FEE_TAMPERING',
                },
                { status: 400 }
              );
            }
          }
        }
      }
    }

    let localPickupCode: string | undefined;
    if (orderType === 'pickup') {
      localPickupCode = generatePickupCode();
      if (isScheduled) {
        const seedRestaurant = seed.restaurants.find((r) => r.id === restaurantId);
        if (seedRestaurant) {
          if (seedRestaurant.allowScheduledPreorders === false) {
            return NextResponse.json(
              {
                error: 'Scheduled pre-orders are currently disabled for this restaurant.',
                code: 'PREORDERS_DISABLED',
              },
              { status: 400 }
            );
          }
          const slotCheck = validateScheduledPickupSlot({
            openingTime: seedRestaurant.openingTime,
            closingTime: seedRestaurant.closingTime,
            estimatedPickupMins: seedRestaurant.estimatedPickupMins,
            slotIntervalMins: seedRestaurant.preorderSlotIntervalMins,
            maxDaysAhead: seedRestaurant.preorderMaxDaysAhead,
            scheduledForIso: scheduledFor,
          });
          if (!slotCheck.valid) {
            return NextResponse.json(
              { error: slotCheck.error, code: slotCheck.code },
              { status: 400 }
            );
          }
          sanitizedRequest.scheduledFor = slotCheck.normalizedIso;
        } else if (!scheduledFor) {
          return NextResponse.json(
            {
              error: 'Please choose a valid pickup time slot.',
              code: 'INVALID_SCHEDULE_SLOT',
            },
            { status: 400 }
          );
        }
      }
    }

    let localDineInTableNumber: string | undefined;
    let localDineInServiceChargeAmount: number | undefined;
    if (orderType === 'dine_in') {
      const seedRestaurant = seed.restaurants.find((r) => r.id === restaurantId);
      const verifiedTable = resolveActiveTableByToken({
        tables: seed.tables,
        restaurantId,
        tableToken,
      });
      if (!verifiedTable) {
        return NextResponse.json(
          {
            error: 'Invalid or expired table QR. Please scan the QR code on your table.',
            code: 'INVALID_TABLE_TOKEN',
          },
          { status: 400 }
        );
      }
      localDineInTableNumber = verifiedTable.tableNumber;

      if (seedRestaurant) {
        const payAtTableAllowed = seedRestaurant.dineInPayAtTable !== false;
        const payAtCounterAllowed = seedRestaurant.dineInPayAtCounter !== false;
        if (paymentMethod === 'upi_qr' && !payAtTableAllowed) {
          return NextResponse.json(
            {
              error: 'Pay-at-Table UPI QR is currently disabled for dine-in orders.',
              code: 'PAYMENT_MODE_DISABLED',
            },
            { status: 400 }
          );
        }
        if (paymentMethod === 'counter_cash' && !payAtCounterAllowed) {
          return NextResponse.json(
            {
              error: 'Pay at Counter is currently disabled for dine-in orders.',
              code: 'PAYMENT_MODE_DISABLED',
            },
            { status: 400 }
          );
        }
        if (seedRestaurant.requireDineInPin) {
          const expectedPin = sanitizeDineInPin(seedRestaurant.dineInPin);
          if (
            !isValidDineInPin(expectedPin) ||
            !isValidDineInPin(dineInPin) ||
            !constantTimeEquals(dineInPin, expectedPin)
          ) {
            return NextResponse.json(
              {
                error: 'Invalid 4-digit Table PIN. Please ask your server for today’s Dine-In PIN.',
                code: 'INVALID_DINE_IN_PIN',
              },
              { status: 400 }
            );
          }
        }
        const seedMenuById = localMenuById;
        if (items.every((line) => seedMenuById.has(line.menuItemId))) {
          const estSubtotal = roundCurrency(
            items.reduce((sum, line) => {
              const menu = seedMenuById.get(line.menuItemId)!;
              const variantPrice = line.selectedVariantName
                ? menu.variants?.find(
                    (v) =>
                      v.name.toLowerCase() ===
                      line.selectedVariantName!.toLowerCase()
                  )?.price
                : undefined;
              const addonTotal = (line.selectedAddonNames ?? []).reduce(
                (aSum, addonName) => {
                  const matched = menu.addons?.find(
                    (a) => a.name.toLowerCase() === addonName.toLowerCase()
                  );
                  return aSum + (matched ? matched.price : 0);
                },
                0
              );
              return sum + ((variantPrice ?? menu.price) + addonTotal) * line.qty;
            }, 0)
          );
          const expectedBill = calculateBill({
            subtotal: estSubtotal,
            deliveryFee: seedRestaurant.deliveryFee,
            packagingFee: seedRestaurant.packagingFee,
            serviceChargePercent: seedRestaurant.dineInServiceChargePercent,
            gstPercent: seedRestaurant.gstPercent,
            orderType: 'dine_in',
          });
          localDineInServiceChargeAmount = expectedBill.serviceChargeAmount ?? 0;
        } else {
          localDineInServiceChargeAmount = 0;
        }
      }
    }

    let localValidatedSplits = undefined;
    if (hasSubmittedSplits && paymentsSplitEnabled) {
      const splitBaseTotal =
        sanitizedRequest.submittedGrandTotal !== undefined &&
        Number.isFinite(sanitizedRequest.submittedGrandTotal) &&
        sanitizedRequest.submittedGrandTotal > 0
          ? sanitizedRequest.submittedGrandTotal
          : 0;
      if (splitBaseTotal <= 0) {
        return NextResponse.json(
          {
            error: 'Order grand total is required when submitting payment splits.',
            code: 'INVALID_ORDER_TOTAL',
          },
          { status: 400 }
        );
      }
      const splitCheck = validateMixedTenderSplits(splitBaseTotal, body.paymentSplits);
      if (!splitCheck.ok) {
        return NextResponse.json(
          { error: splitCheck.error, code: splitCheck.code },
          { status: 400 }
        );
      }
      const orderIdForSplits = sanitizedRequest.orderId || `ORD-${Date.now().toString(36).toUpperCase()}`;
      localValidatedSplits = buildOrderPaymentSplits({
        orderId: orderIdForSplits,
        restaurantId,
        splitMode: 'mixed_tender',
        shares: splitCheck.legs.map((leg) => ({
          label: leg.label,
          paymentMethod: leg.paymentMethod,
          amount: leg.amount,
          transactionRef: leg.transactionRef,
          status: 'pending',
        })),
      });
      setLocalOrderSplitsOverride(orderIdForSplits, localValidatedSplits);
    }

    // Module #16: Authoritative server-side coupon & auto-discount computation (Local Mode)
    const localEstSubtotal = roundCurrency(
      items.reduce((sum, line) => {
        const menu = localMenuById.get(line.menuItemId);
        if (!menu) return sum;
        const variantPrice = line.selectedVariantName
          ? menu.variants?.find(
              (v) =>
                v.name.toLowerCase() === line.selectedVariantName!.toLowerCase()
            )?.price
          : undefined;
        const addonTotal = (line.selectedAddonNames ?? []).reduce(
          (aSum, addonName) => {
            const matched = menu.addons?.find(
              (a) => a.name.toLowerCase() === addonName.toLowerCase()
            );
            return aSum + (matched ? matched.price : 0);
          },
          0
        );
        return sum + ((variantPrice ?? menu.price) + addonTotal) * line.qty;
      }, 0)
    );

    let localCouponMeta: {
      appliedCouponId?: string;
      couponCode?: string;
      autoDiscountApplied: boolean;
      appliedDiscountLabel?: string;
      discountAmount: number;
    } = {
      autoDiscountApplied: false,
      discountAmount: 0,
    };

    if (couponsAutoDiscountsEnabled) {
      const localCouponsList = getLocalCoupons(restaurantId);
      const selection = selectBestDiscount({
        coupons: localCouponsList,
        manualCode: requestedCouponCodeRaw || undefined,
        orderType,
        subtotal: localEstSubtotal,
      });

      if (requestedCouponCodeRaw && selection.manualError) {
        return NextResponse.json(
          {
            error: selection.manualError.reason,
            code: selection.manualError.code,
          },
          { status: 400 }
        );
      }

      if (selection.appliedCoupon && selection.discountAmount > 0) {
        const incremented = incrementLocalCouponUsage(
          restaurantId,
          selection.appliedCoupon.id
        );
        if (!incremented) {
          return NextResponse.json(
            {
              error: 'This offer has reached its usage limit.',
              code: 'COUPON_USAGE_LIMIT_REACHED',
            },
            { status: 409 }
          );
        }
        localCouponMeta = {
          appliedCouponId: selection.appliedCoupon.id,
          couponCode: selection.appliedCoupon.code,
          autoDiscountApplied: selection.autoDiscountApplied,
          appliedDiscountLabel: selection.appliedDiscountLabel,
          discountAmount: selection.discountAmount,
        };
      }
    }

    const postCouponSubtotalLocal = Math.max(
      0,
      roundCurrency(localEstSubtotal - localCouponMeta.discountAmount)
    );

    let localLoyaltyMeta: {
      loyaltyRedeemed: number;
      loyaltyEarned: number;
      referralCodeUsed?: string;
      referralDiscount: number;
      walletBalanceAfter?: number;
      referrerCredit?: number;
    } = {
      loyaltyRedeemed: 0,
      loyaltyEarned: 0,
      referralDiscount: 0,
    };

    const localOrderIdForLedger =
      sanitizedRequest.orderId || `ORD-${Date.now().toString(36).toUpperCase()}`;

    if (loyaltyWalletEnabled && localSeedRestaurant) {
      const loyaltySettings = getLocalLoyaltySettings(restaurantId);

      let referralDiscount = 0;
      let referrerPhone = '';
      let referrerCredit = 0;
      let appliedReferralCode = '';
      if (requestedReferralCode) {
        const matchedReferrer = findLocalReferrerByCode(
          restaurantId,
          requestedReferralCode
        );
        const refCheck = validateReferralApplication({
          restaurant: {
            ...localSeedRestaurant,
            ...loyaltySettings,
          },
          referralCode: requestedReferralCode,
          referrerPhone: matchedReferrer,
          refereePhone: customerPhone,
          subtotal: localEstSubtotal,
          refereePriorOrderCount: getLocalPriorOrderCount(restaurantId, customerPhone),
          existingReferralForReferee: hasLocalReferralForReferee(
            restaurantId,
            customerPhone
          ),
        });
        if (!refCheck.valid) {
          return NextResponse.json(
            { error: refCheck.error, code: refCheck.code },
            { status: 400 }
          );
        }
        referralDiscount = refCheck.refereeDiscount;
        referrerPhone = refCheck.referrerPhone;
        referrerCredit = refCheck.referrerCredit;
        appliedReferralCode = refCheck.referralCode;
      }

      const postCouponAndReferralSubtotal = Math.max(
        0,
        roundCurrency(postCouponSubtotalLocal - referralDiscount)
      );
      const availableBalance = getLocalWalletBalance(restaurantId, customerPhone);
      const maxRedeemable = loyaltySettings.loyaltyEnabled
        ? computeMaxRedeemableAmount({
            availableBalance,
            postCouponSubtotal: postCouponAndReferralSubtotal,
            maxRedemptionPercent: loyaltySettings.loyaltyMaxRedemptionPercent,
          })
        : 0;
      const requestedRedeem =
        Number.isFinite(requestedLoyaltyPointsRaw) && requestedLoyaltyPointsRaw > 0
          ? roundCurrency(requestedLoyaltyPointsRaw)
          : 0;
      const serverLoyaltyRedeemed = Math.min(requestedRedeem, maxRedeemable);
      const eligibleForCashback = Math.max(
        0,
        roundCurrency(postCouponAndReferralSubtotal - serverLoyaltyRedeemed)
      );
      const serverCashbackEarned = loyaltySettings.loyaltyEnabled
        ? computeCashbackEarned({
            eligibleSubtotal: eligibleForCashback,
            loyaltyPercent: loyaltySettings.loyaltyPercent,
          })
        : 0;

      const ledgerResult = recordLocalLoyaltyOrderLedger({
        restaurantId,
        customerPhone,
        orderId: localOrderIdForLedger,
        walletRedeemed: serverLoyaltyRedeemed,
        cashbackEarned: serverCashbackEarned,
        referralCodeUsed: appliedReferralCode || undefined,
        referrerPhone: referrerPhone || undefined,
        refereeCredit: referralDiscount,
        referrerCredit,
      });

      localLoyaltyMeta = {
        loyaltyRedeemed: serverLoyaltyRedeemed,
        loyaltyEarned: serverCashbackEarned,
        referralCodeUsed: appliedReferralCode || undefined,
        referralDiscount,
        walletBalanceAfter: ledgerResult.balanceAfter,
        referrerCredit: ledgerResult.referral ? referrerCredit : 0,
      };
    }

    // Demo Mode: server still enforced feature flags, billing kill-switch, rate limit,
    // input sanitization, server-side coupon/auto-discount math, loyalty/referral anti-abuse,
    // and structural anti-tampering.
    if (
      crmEnabled &&
      typeof body.whatsappOptIn === 'boolean' &&
      isValidIndianPhone(sanitizedRequest.customerPhone)
    ) {
      setLocalWhatsappOptIn({
        restaurantId,
        customerPhone: sanitizedRequest.customerPhone,
        whatsappOptIn: body.whatsappOptIn,
        displayName: sanitizedRequest.customerName,
      });
    }

    let localInventoryDeduction: {
      skipped: boolean;
      deductedCount: number;
      auto86MenuItemIds: string[];
    } | null = null;
    try {
      localInventoryDeduction = await applyLocalOrderInventoryDeductions({
        restaurantId,
        orderId: localOrderIdForLedger,
        orderItems: sanitizedRequest.items.map((item) => ({
          menuItemId: item.menuItemId,
          qty: item.qty,
        })),
        actorName: sanitizedRequest.customerName || 'Guest Order',
      });
    } catch {
      // Non-blocking: never fail checkout because of optional inventory deductions
    }

    return NextResponse.json(
      {
        mode: 'local',
        orderId: localOrderIdForLedger,
        ...(localInventoryDeduction && !localInventoryDeduction.skipped
          ? { inventoryDeduction: localInventoryDeduction }
          : {}),
        sanitized: {
          ...sanitizedRequest,
          couponCode: localCouponMeta.couponCode,
          appliedCouponId: localCouponMeta.appliedCouponId,
          autoDiscountApplied: localCouponMeta.autoDiscountApplied,
          appliedDiscountLabel: localCouponMeta.appliedDiscountLabel,
          discountAmount: localCouponMeta.discountAmount,
          loyaltyRedeemed: localLoyaltyMeta.loyaltyRedeemed,
        },
        discount: localCouponMeta,
        loyalty: localLoyaltyMeta,
        ...(localValidatedSplits ? { paymentSplits: localValidatedSplits } : {}),
        ...(orderType === 'pickup' ? { deliveryFee: 0, pickupCode: localPickupCode } : {}),
        ...(orderType === 'dine_in'
          ? {
              deliveryFee: 0,
              packagingFee: 0,
              tableNumber: localDineInTableNumber,
              serviceChargeAmount: localDineInServiceChargeAmount ?? 0,
            }
          : {}),
      },
      {
        status: 200,
        headers: {
          'X-RateLimit-Remaining': String(limit.remaining),
        },
      }
    );
  }

  // Live Cloud mode: use anon key only (zero service_role exposure).
  // Fetch authoritative restaurant/menu/coupon rows (public RLS allows active rows only)
  // and finalize via SECURITY DEFINER RPC place_public_order so DB enforces identical pricing/status rules.
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const [restRes, menuRes, couponRes] = await Promise.all([
      supabase
        .from('restaurants')
        .select('*')
        .eq('id', restaurantId)
        .eq('is_active', true)
        .maybeSingle(),
      supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
      supabase
        .from('coupons')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('is_active', true),
    ]);

    if (restRes.error || !restRes.data) {
      return NextResponse.json(
        { error: 'Restaurant not found or currently unavailable.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const restaurant = mapRestaurantFromRow(restRes.data as RestaurantRow);
    const cloudBillingCheck = checkBillingAllowsPublicWrites(restaurant.billingStatus);
    if (!cloudBillingCheck.allowed) {
      return cloudBillingCheck.response;
    }
    const menuItems = ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);
    const cloudMenuById = new Map(menuItems.map((m) => [m.id, m]));
    for (const line of items) {
      const menuItem = cloudMenuById.get(line.menuItemId);
      if (!menuItem) continue;
      if (menuDynamicEnabled && !menuItem.inStock) {
        return NextResponse.json(
          {
            error: `Item '${menuItem.name}' is currently out of stock.`,
            code: 'ITEM_OUT_OF_STOCK',
            itemId: menuItem.id,
          },
          { status: 409 }
        );
      }
      if (!menuDynamicEnabled) {
        const hasVariant = Boolean(
          line.selectedVariantName && line.selectedVariantName.trim()
        );
        const hasAddons = Boolean(
          line.selectedAddonNames && line.selectedAddonNames.length > 0
        );
        if (menuItem.isCombo || hasVariant || hasAddons) {
          return NextResponse.json(
            {
              error: 'Dynamic menu options are currently disabled for this restaurant.',
              code: 'FEATURE_DISABLED',
              featureKey: 'menu_dynamic',
            },
            { status: 403 }
          );
        }
      }
    }
    const coupons = ((couponRes.data ?? []) as CouponRow[]).map(mapCouponFromRow);

    let verifiedTables = undefined;
    if (sanitizedRequest.orderType === 'dine_in') {
      const { data: resolvedTable, error: tableError } = await supabase.rpc(
        'resolve_public_table_qr',
        {
          p_restaurant_id: restaurant.id,
          p_qr_token: sanitizedRequest.tableToken ?? '',
        }
      );
      if (tableError || !resolvedTable) {
        return NextResponse.json(
          {
            error: 'Invalid or expired table QR. Please scan the QR code on your table.',
            code: 'INVALID_TABLE_TOKEN',
          },
          { status: 400 }
        );
      }
      const tbl = resolvedTable as {
        id: string;
        restaurant_id: string;
        table_number: string;
        is_active: boolean;
      };
      verifiedTables = [
        {
          id: tbl.id,
          restaurantId: tbl.restaurant_id,
          tableNumber: tbl.table_number,
          qrToken: sanitizedRequest.tableToken ?? '',
          isActive: Boolean(tbl.is_active),
          createdAt: '',
        },
      ];
    }

    let cloudAvailableLoyaltyBalance: number | undefined;
    let cloudReferralCheck: {
      referralCode?: string;
      referrerPhone?: string;
      refereeDiscount: number;
      referrerCredit: number;
    } = { refereeDiscount: 0, referrerCredit: 0 };

    if (loyaltyWalletEnabled) {
      const { data: loyaltySummary } = await supabase.rpc(
        'get_customer_loyalty_summary',
        {
          p_restaurant_id: restaurant.id,
          p_customer_phone: sanitizedRequest.customerPhone,
        }
      );
      if (loyaltySummary && typeof loyaltySummary === 'object') {
        cloudAvailableLoyaltyBalance = Number(
          (loyaltySummary as { balance?: number }).balance ?? 0
        );
      }

      if (requestedReferralCode) {
        const preEstSubtotal = validateAndPriceOrder({
          restaurant,
          menuItems,
          coupons,
          tables: verifiedTables,
          request: { ...sanitizedRequest, loyaltyRedeemed: 0, submittedGrandTotal: undefined },
          loyaltyEnabledByFlag: false,
        }).subtotal;

        const { data: refData, error: refErr } = await supabase.rpc(
          'validate_public_referral_code',
          {
            p_restaurant_id: restaurant.id,
            p_referee_phone: sanitizedRequest.customerPhone,
            p_referral_code: requestedReferralCode,
            p_subtotal: preEstSubtotal,
          }
        );
        const refPayload = (refData ?? {}) as {
          valid?: boolean;
          referralCode?: string;
          referrerPhone?: string;
          refereeDiscount?: number;
          referrerCredit?: number;
          code?: string;
          error?: string;
        };
        if (refErr || !refPayload.valid) {
          return NextResponse.json(
            {
              error: refPayload.error || refErr?.message || 'Invalid referral code.',
              code: refPayload.code || 'INVALID_REFERRAL_CODE',
            },
            { status: 400 }
          );
        }
        cloudReferralCheck = {
          referralCode: refPayload.referralCode ?? requestedReferralCode,
          referrerPhone: refPayload.referrerPhone,
          refereeDiscount: Number(refPayload.refereeDiscount ?? 0),
          referrerCredit: Number(refPayload.referrerCredit ?? 0),
        };
      }
    }

    const validated = validateAndPriceOrder({
      restaurant,
      menuItems,
      coupons,
      tables: verifiedTables,
      request: sanitizedRequest,
      availableLoyaltyBalance: loyaltyWalletEnabled
        ? cloudAvailableLoyaltyBalance
        : 0,
      maxRedemptionPercent: loyaltyWalletEnabled
        ? restaurant.loyaltyMaxRedemptionPercent ?? 30
        : undefined,
      referralDiscount: cloudReferralCheck.refereeDiscount,
      referralCodeUsed: cloudReferralCheck.referralCode,
      loyaltyEnabledByFlag: loyaltyWalletEnabled,
      couponsAutoDiscountsEnabled,
    });

    if (couponsAutoDiscountsEnabled && validated.appliedCouponId) {
      const { data: usageData, error: usageErr } = await supabase.rpc(
        'increment_coupon_usage_safe',
        {
          p_restaurant_id: validated.restaurantId,
          p_coupon_id: validated.appliedCouponId,
        }
      );
      const usageRes = (usageData ?? {}) as { ok?: boolean; code?: string };
      if (usageErr || usageRes.ok === false) {
        return NextResponse.json(
          {
            error: 'This offer has reached its usage limit.',
            code: usageRes.code || 'COUPON_USAGE_LIMIT_REACHED',
          },
          { status: 409 }
        );
      }
    }

    const { data: rpcOrder, error: rpcError } = await supabase.rpc('place_public_order', {
      p_order_id: validated.orderId ?? null,
      p_restaurant_id: validated.restaurantId,
      p_customer_name: validated.customerName,
      p_customer_phone: validated.customerPhone,
      p_delivery_address: validated.deliveryAddress ?? null,
      p_delivery_landmark: validated.deliveryLandmark ?? null,
      p_delivery_pincode: validated.deliveryPincode ?? null,
      p_delivery_instructions: validated.deliveryInstructions ?? null,
      p_order_type: validated.orderType,
      p_table_number: null,
      p_is_scheduled: Boolean(validated.isScheduled),
      p_scheduled_for: validated.scheduledFor ?? null,
      p_payment_method: validated.paymentMethod,
      p_payment_status: sanitizedRequest.paymentStatus ?? null,
      p_upi_ref: validated.upiRef ?? null,
      p_coupon_code: couponsAutoDiscountsEnabled ? (validated.couponCode ?? null) : null,
      p_loyalty_redeemed: loyaltyWalletEnabled ? validated.loyaltyRedeemed : 0,
      p_submitted_grand_total: sanitizedRequest.submittedGrandTotal ?? null,
      p_table_token: sanitizedRequest.tableToken ?? null,
      p_dine_in_pin: sanitizedRequest.dineInPin ?? null,
      p_items: sanitizedRequest.items.map((item) => ({
        menuItemId: item.menuItemId,
        qty: item.qty,
        selectedVariantName: item.selectedVariantName ?? null,
        selectedAddonNames: item.selectedAddonNames ?? [],
        cookingNote: item.cookingNote ?? null,
        submittedPrice: item.submittedPrice ?? null,
      })),
    });

    if (rpcError || !rpcOrder) {
      const msg = rpcError?.message || 'Unable to place order at this time.';
      if (msg.includes('ITEM_OUT_OF_STOCK')) {
        return NextResponse.json(
          { error: msg.replace(/^.*ITEM_OUT_OF_STOCK:\s*/i, ''), code: 'ITEM_OUT_OF_STOCK' },
          { status: 409 }
        );
      }
      if (msg.includes('FEATURE_DISABLED')) {
        return NextResponse.json(
          { error: msg.replace(/^.*FEATURE_DISABLED:\s*/i, ''), code: 'FEATURE_DISABLED' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        {
          error: msg,
          code: 'ORDER_REJECTED',
        },
        { status: 400 }
      );
    }

    const order = mapOrderFromRow(rpcOrder as OrderRow);
    if (couponsAutoDiscountsEnabled && validated.appliedCouponId) {
      await supabase
        .from('orders')
        .update({
          applied_coupon_id: validated.appliedCouponId,
          auto_discount_applied: Boolean(validated.autoDiscountApplied),
          applied_discount_label: validated.appliedDiscountLabel ?? '',
          discount_amount: validated.discountAmount,
        })
        .eq('id', order.id)
        .eq('restaurant_id', order.restaurantId);
      order.appliedCouponId = validated.appliedCouponId;
      order.couponCode = validated.couponCode;
      order.autoDiscountApplied = validated.autoDiscountApplied;
      order.appliedDiscountLabel = validated.appliedDiscountLabel;
      order.discountAmount = validated.discountAmount;
    }
    if (loyaltyWalletEnabled) {
      const cashbackToAward =
        restaurant.loyaltyEnabled !== false
          ? computeCashbackEarned({
              eligibleSubtotal: Math.max(
                0,
                order.subtotal -
                  (order.discountAmount ?? 0) -
                  cloudReferralCheck.refereeDiscount -
                  validated.loyaltyRedeemed
              ),
              loyaltyPercent: restaurant.loyaltyPercent ?? 5,
            })
          : 0;
      await supabase.rpc('apply_order_loyalty_and_referral', {
        p_order_id: order.id,
        p_restaurant_id: order.restaurantId,
        p_customer_phone: order.customerPhone,
        p_wallet_redeemed: validated.loyaltyRedeemed,
        p_cashback_earned: cashbackToAward,
        p_referral_code: cloudReferralCheck.referralCode ?? '',
        p_referrer_phone: cloudReferralCheck.referrerPhone ?? '',
        p_referee_discount: cloudReferralCheck.refereeDiscount,
        p_referrer_credit: cloudReferralCheck.referrerCredit,
      });
      if (cloudReferralCheck.referralCode) {
        order.referralCodeUsed = cloudReferralCheck.referralCode;
        order.referralDiscount = cloudReferralCheck.refereeDiscount;
      }
    }
    if (hasSubmittedSplits && paymentsSplitEnabled) {
      const splitCheck = validateMixedTenderSplits(order.grandTotal, body.paymentSplits);
      if (!splitCheck.ok) {
        return NextResponse.json(
          { error: splitCheck.error, code: splitCheck.code },
          { status: 400 }
        );
      }
      const builtSplits = buildOrderPaymentSplits({
        orderId: order.id,
        restaurantId: order.restaurantId,
        splitMode: 'mixed_tender',
        shares: splitCheck.legs.map((leg) => ({
          label: leg.label,
          paymentMethod: leg.paymentMethod,
          amount: leg.amount,
          transactionRef: leg.transactionRef,
          status: 'pending',
        })),
      });
      await supabase
        .from('order_payment_splits')
        .insert(builtSplits.map(mapOrderPaymentSplitToInsertRow));
      order.paymentSplits = builtSplits;
    }
    if (
      crmEnabled &&
      typeof body.whatsappOptIn === 'boolean' &&
      isValidIndianPhone(order.customerPhone)
    ) {
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      const crmClient = serviceRoleKey
        ? createClient(supabaseConfig.url, serviceRoleKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          })
        : supabase;
      const now = new Date().toISOString();
      const normalizedPhone = normalizeIndianPhone(order.customerPhone);
      try {
        await crmClient.from('customer_crm_profiles').upsert(
          {
            restaurant_id: order.restaurantId,
            customer_phone: normalizedPhone,
            display_name: order.customerName,
            whatsapp_opt_in: body.whatsappOptIn,
            ...(body.whatsappOptIn
              ? { whatsapp_opt_in_at: now, whatsapp_opt_out_at: null }
              : { whatsapp_opt_out_at: now }),
            updated_at: now,
          },
          { onConflict: 'restaurant_id,customer_phone' }
        );
      } catch {
        // Non-blocking: never fail checkout because of optional CRM opt-in upsert
      }
    }
    try {
      await applyCloudOrderInventoryDeductions({
        supabase,
        restaurantId: order.restaurantId,
        orderId: order.id,
        orderItems: order.items.map((item) => ({
          menuItemId: item.menuItemId,
          qty: item.qty,
        })),
        actorName: order.customerName || 'Guest Order',
      });
    } catch {
      // Non-blocking: never fail checkout because of optional inventory deductions
    }
    return NextResponse.json(
      { mode: 'supabase', order },
      {
        status: 201,
        headers: {
          'X-RateLimit-Remaining': String(limit.remaining),
        },
      }
    );
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: 'Unexpected error while validating order.', code: 'SERVER_ERROR' },
      { status: 500 }
    );
  }
}
