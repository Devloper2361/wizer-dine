import {
  calculateBill,
  getInitialPaymentStatus,
  isValidIndianMobile,
  normalizePaymentModes,
  roundCurrency,
} from './billing';
import {
  computeCustomizedUnitPrice,
  getStoreAvailability,
  normalizeCouponCode,
  validateAndCalculateCoupon,
} from './growth';
import {
  generatePickupCode,
  validateScheduledPickupSlot,
} from './pickupSlots';
import {
  selectBestDiscount,
  buildAppliedDiscountLabel,
} from './couponsEngine';
import type {
  Coupon,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  OrderItem,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantTable,
} from '../types';

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_ORDER_PAYLOAD_BYTES = 50 * 1024; // 50 KB

export const FIELD_LIMITS = {
  customerName: 80,
  customerPhone: 20,
  deliveryAddress: 300,
  deliveryLandmark: 120,
  deliveryPincode: 6,
  deliveryInstructions: 200,
  pickupInstructions: 240,
  pickupCode: 16,
  tableNumber: 16,
  cookingNote: 180,
  upiRef: 40,
  feedbackComment: 600,
  orderId: 40,
  couponCode: 24,
  maxItemsPerOrder: 50,
  maxQtyPerLine: 25,
} as const;

/**
 * Strips dangerous ASCII control characters, normalizes whitespace,
 * and caps length cleanly without corrupting Unicode (e.g., Indian names / ₹).
 */
export function sanitizeText(
  input: unknown,
  maxLength: number,
  options?: { allowNewlines?: boolean }
): string {
  if (typeof input !== 'string') return '';
  const pattern = options?.allowNewlines
    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
    : /[\u0000-\u001F\u007F]/g;
  const cleaned = input.replace(pattern, ' ');
  const normalized = options?.allowNewlines
    ? cleaned
        .split(/\r?\n/)
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .join('\n')
        .trim()
    : cleaned.replace(/\s+/g, ' ').trim();
  return normalized.slice(0, Math.max(0, maxLength));
}

export function sanitizeCustomerName(input: unknown): string {
  return sanitizeText(input, FIELD_LIMITS.customerName);
}

export function sanitizeIndianPhone(input: unknown): string {
  const raw = sanitizeText(input, FIELD_LIMITS.customerPhone);
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.slice(0, 15);
}

export function sanitizeCookingNote(input: unknown): string {
  return sanitizeText(input, FIELD_LIMITS.cookingNote);
}

export function sanitizeUpiRef(input: unknown): string {
  const raw = sanitizeText(input, FIELD_LIMITS.upiRef);
  return raw.replace(/[^a-zA-Z0-9._\-\/\s]/g, '').trim().slice(0, FIELD_LIMITS.upiRef);
}

export function sanitizeFeedbackComment(input: unknown): string {
  return sanitizeText(input, FIELD_LIMITS.feedbackComment, { allowNewlines: true });
}

export function sanitizeTableNumber(input: unknown): string {
  const raw = sanitizeText(input, FIELD_LIMITS.tableNumber);
  return raw.replace(/[^a-zA-Z0-9\-\s]/g, '').trim().slice(0, FIELD_LIMITS.tableNumber);
}

export function sanitizeDeliveryAddress(input: unknown): string {
  return sanitizeText(input, FIELD_LIMITS.deliveryAddress, { allowNewlines: true });
}

export function sanitizeDeliveryLandmark(input: unknown): string {
  return sanitizeText(input, FIELD_LIMITS.deliveryLandmark);
}

export function sanitizeDeliveryInstructions(input: unknown): string {
  return sanitizeText(input, FIELD_LIMITS.deliveryInstructions);
}

export function sanitizeDeliveryPincode(input: unknown): string {
  if (typeof input !== 'string' && typeof input !== 'number') return '';
  return String(input).replace(/\D/g, '').slice(0, FIELD_LIMITS.deliveryPincode);
}

export function isValidIndianPincode(pincode: string | undefined | null): boolean {
  return typeof pincode === 'string' && /^\d{6}$/.test(pincode.trim());
}

export function normalizeServiceablePincodes(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const clean = sanitizeDeliveryPincode(raw);
    if (isValidIndianPincode(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function parseServiceablePincodesInput(raw: string): {
  pincodes: string[];
  invalid: string[];
} {
  if (!raw || !raw.trim()) return { pincodes: [], invalid: [] };
  const tokens = raw
    .split(/[,\s;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const pincodes: string[] = [];
  const invalid: string[] = [];
  for (const token of tokens) {
    if (/^\d{6}$/.test(token)) {
      if (!seen.has(token)) {
        seen.add(token);
        pincodes.push(token);
      }
    } else {
      invalid.push(token);
    }
  }
  return { pincodes, invalid };
}

export function isPincodeServiceable(
  serviceablePincodes: string[] | undefined | null,
  pincode: string | undefined | null
): { serviceable: boolean; reason?: 'required' | 'invalid' | 'out_of_zone' } {
  const cleanAllowed = normalizeServiceablePincodes(serviceablePincodes);
  const raw = typeof pincode === 'string' ? pincode.trim() : '';
  const digits = sanitizeDeliveryPincode(raw);

  if (raw && !isValidIndianPincode(digits)) {
    return { serviceable: false, reason: 'invalid' };
  }
  if (cleanAllowed.length === 0) {
    return { serviceable: true };
  }
  if (!isValidIndianPincode(digits)) {
    return { serviceable: false, reason: 'required' };
  }
  if (!cleanAllowed.includes(digits)) {
    return { serviceable: false, reason: 'out_of_zone' };
  }
  return { serviceable: true };
}

export function sanitizeOrderId(input: unknown): string {
  const raw = sanitizeText(input, FIELD_LIMITS.orderId);
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, FIELD_LIMITS.orderId);
}

const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Generates a cryptographically random URL-safe table QR token (default 16 chars, ~95 bits entropy).
 */
export function generateSecureTableToken(length = 16): string {
  const safeLen = Math.max(12, Math.min(32, Math.floor(length)));
  const bytes = new Uint8Array(safeLen);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Cryptographic random generator is unavailable.');
  }
  let token = '';
  for (let i = 0; i < safeLen; i += 1) {
    token += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return token;
}

/**
 * Generates a cryptographically random 32-char lowercase hex token (128 bits entropy)
 * for non-enumerable public receipt URLs (/bill/[token]).
 */
export function generatePublicBillToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Cryptographic random generator is unavailable.');
  }
  let token = '';
  for (let i = 0; i < bytes.length; i += 1) {
    token += bytes[i].toString(16).padStart(2, '0');
  }
  return token;
}

/**
 * Masks customer phone numbers for public receipt displays (e.g. "+91 98450 54321" -> "******4321").
 * Returns empty string if fewer than 4 digits are present.
 */
export function maskPhoneNumber(phone: string | undefined | null): string {
  if (typeof phone !== 'string') return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '';
  const visible = digits.length >= 10 ? digits.slice(-10) : digits;
  const last4 = visible.slice(-4);
  const maskedPrefix = '*'.repeat(Math.max(0, visible.length - 4));
  return `${maskedPrefix}${last4}`;
}

/**
 * Validates raw payload byte size, unique line count, and per-line quantity caps.
 */
export function validateOrderPayloadLimits(
  payloadBytes: number,
  items: unknown
): { ok: true } | { ok: false; status: number; code: string; error: string } {
  if (!Number.isFinite(payloadBytes) || payloadBytes > MAX_ORDER_PAYLOAD_BYTES) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Order payload exceeds the 50 KB maximum limit.',
    };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_CART',
      error: 'Order must contain at least one item.',
    };
  }
  if (items.length > FIELD_LIMITS.maxItemsPerOrder) {
    return {
      ok: false,
      status: 400,
      code: 'TOO_MANY_ITEMS',
      error: `Too many items in one order (max ${FIELD_LIMITS.maxItemsPerOrder}).`,
    };
  }
  for (const entry of items) {
    const qty =
      entry && typeof entry === 'object'
        ? Number((entry as Record<string, unknown>).qty)
        : NaN;
    if (!Number.isInteger(qty) || qty < 1 || qty > FIELD_LIMITS.maxQtyPerLine) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_QTY',
        error: `Each item quantity must be a whole number between 1 and ${FIELD_LIMITS.maxQtyPerLine}.`,
      };
    }
  }
  return { ok: true };
}

/**
 * Generates a cryptographically random 4-digit Dine-in verification PIN.
 */
export function generateDineInPin(): string {
  const bytes = new Uint32Array(1);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Cryptographic random generator is unavailable.');
  }
  return String(bytes[0] % 10000).padStart(4, '0');
}

export function sanitizeTableToken(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function sanitizeDineInPin(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.replace(/\D/g, '').slice(0, 4);
}

export function isValidDineInPin(pin: string | undefined | null): boolean {
  return typeof pin === 'string' && /^\d{4}$/.test(pin.trim());
}

/**
 * Constant-time string equality check to prevent timing leaks on PIN verification.
 */
export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function buildSecureTableOrderingUrl(
  origin: string,
  slug: string,
  qrToken: string
): string {
  const cleanOrigin = (origin || '').trim().replace(/\/+$/, '');
  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const cleanToken = sanitizeTableToken(qrToken);
  return cleanToken
    ? `${cleanOrigin}/r/${cleanSlug}?t=${encodeURIComponent(cleanToken)}`
    : `${cleanOrigin}/r/${cleanSlug}`;
}

/**
 * Resolves an active restaurant table strictly scoped to restaurantId.
 * Returns null if missing, disabled, expired/rotated, or belonging to another tenant.
 */
export function resolveActiveTableByToken(params: {
  tables: RestaurantTable[] | undefined | null;
  restaurantId: string;
  tableToken: string | undefined | null;
}): RestaurantTable | null {
  const cleanToken = sanitizeTableToken(params.tableToken);
  if (!cleanToken || cleanToken.length < 12 || !params.restaurantId) return null;
  const list = Array.isArray(params.tables) ? params.tables : [];
  for (const tbl of list) {
    if (
      tbl.restaurantId === params.restaurantId &&
      tbl.isActive &&
      constantTimeEquals(tbl.qrToken, cleanToken)
    ) {
      return tbl;
    }
  }
  return null;
}

const DANGEROUS_EXT_REGEX = /\.(svg|svgz|html?|xhtml|xml|js|mjs|cjs|ts|tsx|php|py|sh|exe|bat|cmd|ps1|gif)$/i;

export function sanitizeFileName(fileName: string): string {
  const base = fileName.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\\/g, '/');
  const leaf = base.split('/').pop() ?? '';
  return leaf.replace(/\.\./g, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export interface ImageUploadValidationResult {
  valid: boolean;
  extension: 'jpg' | 'png' | 'webp' | null;
  error: string | null;
}

export function validateImageUpload(params: {
  mimeType: string;
  size: number;
  fileName?: string;
}): ImageUploadValidationResult {
  const mime = (params.mimeType || '').trim().toLowerCase();
  const fileName = (params.fileName || '').trim();

  if (fileName && (fileName.includes('..') || /[/\\]/.test(fileName))) {
    return {
      valid: false,
      extension: null,
      error: 'Invalid file name. Path characters are not allowed.',
    };
  }

  if (fileName && DANGEROUS_EXT_REGEX.test(fileName)) {
    return {
      valid: false,
      extension: null,
      error: 'Unsupported file extension. Upload only JPG, PNG, or WebP images.',
    };
  }

  let extension: 'jpg' | 'png' | 'webp' | null = null;
  if (mime === 'image/jpeg') extension = 'jpg';
  else if (mime === 'image/png') extension = 'png';
  else if (mime === 'image/webp') extension = 'webp';

  if (!extension) {
    return {
      valid: false,
      extension: null,
      error: 'Unsupported image format. Upload only JPG, PNG, or WebP (max 3 MB).',
    };
  }

  if (!Number.isFinite(params.size) || params.size <= 0) {
    return {
      valid: false,
      extension: null,
      error: 'Selected image file is empty or unreadable.',
    };
  }

  if (params.size > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      extension: null,
      error: 'Image must be 3 MB or smaller.',
    };
  }

  return { valid: true, extension, error: null };
}

// -----------------------------------------------------------------------------
// Sliding-window in-memory rate limiter (per IP / session key)
// -----------------------------------------------------------------------------

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check: (key: string, nowMs?: number) => RateLimitDecision;
  reset: (key?: string) => void;
}

export function createRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const windowMs = Math.max(1000, Math.floor(options.windowMs));
  const maxKeys = Math.max(100, options.maxKeys ?? 5000);
  const buckets = new Map<string, number[]>();

  const pruneStale = (nowMs: number) => {
    if (buckets.size <= maxKeys) return;
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of buckets) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, fresh);
    }
  };

  return {
    check(rawKey: string, nowMs: number = Date.now()): RateLimitDecision {
      const key = (rawKey || 'anonymous').slice(0, 128);
      const cutoff = nowMs - windowMs;
      const existing = (buckets.get(key) ?? []).filter((t) => t > cutoff);

      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? nowMs;
        const retryAfterMs = Math.max(1000, oldest + windowMs - nowMs);
        buckets.set(key, existing);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }

      existing.push(nowMs);
      buckets.set(key, existing);
      pruneStale(nowMs);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.length),
        retryAfterSeconds: 0,
      };
    },
    reset(key?: string) {
      if (key === undefined) buckets.clear();
      else buckets.delete(key);
    },
  };
}

// -----------------------------------------------------------------------------
// Server-side & Demo-mode Authoritative Order Validation & Pricing
// -----------------------------------------------------------------------------

export class OrderValidationError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'ORDER_INVALID') {
    super(message);
    this.name = 'OrderValidationError';
    this.status = status;
    this.code = code;
  }
}

export interface IncomingOrderItemInput {
  menuItemId: string;
  qty: number;
  selectedVariantName?: string;
  selectedAddonNames?: string[];
  cookingNote?: string;
  submittedPrice?: number;
}

export interface IncomingPublicOrderRequest {
  orderId?: string;
  restaurantId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryLandmark?: string;
  deliveryPincode?: string;
  deliveryInstructions?: string;
  orderType: OrderType;
  isScheduled?: boolean;
  scheduledFor?: string;
  tableNumber?: string;
  tableToken?: string;
  dineInPin?: string;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus | string;
  upiRef?: string;
  couponCode?: string;
  referralCode?: string;
  loyaltyRedeemed?: number;
  submittedDeliveryFee?: number;
  submittedGrandTotal?: number;
  items: IncomingOrderItemInput[];
}

export interface ValidatedPublicOrderResult {
  orderId?: string;
  restaurantId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryLandmark?: string;
  deliveryPincode?: string;
  deliveryInstructions?: string;
  orderType: OrderType;
  isScheduled?: boolean;
  scheduledFor?: string;
  pickupCode?: string;
  tableNumber?: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  appliedCouponId?: string;
  autoDiscountApplied?: boolean;
  appliedDiscountLabel?: string;
  packagingFee: number;
  deliveryFee: number;
  serviceChargeAmount: number;
  gstAmount: number;
  loyaltyRedeemed: number;
  loyaltyEarned: number;
  referralCodeUsed?: string;
  referralDiscount: number;
  grandTotal: number;
  status: 'pending';
  paymentMethod: PaymentMethod;
  paymentStatus: 'unpaid' | 'pending_verification';
  upiRef?: string;
}

export function validateAndPriceOrder(params: {
  restaurant: Restaurant | null | undefined;
  menuItems: MenuItem[];
  coupons: Coupon[];
  tables?: RestaurantTable[];
  request: IncomingPublicOrderRequest;
  availableLoyaltyBalance?: number;
  maxRedemptionPercent?: number;
  referralDiscount?: number;
  referralCodeUsed?: string;
  loyaltyEnabledByFlag?: boolean;
  couponsAutoDiscountsEnabled?: boolean;
  now?: Date;
  allowClosedOverride?: boolean;
}): ValidatedPublicOrderResult {
  const { restaurant, menuItems, coupons, tables, request } = params;

  if (!restaurant || restaurant.id !== request.restaurantId) {
    throw new OrderValidationError('Restaurant not found.', 404, 'RESTAURANT_NOT_FOUND');
  }

  if (!restaurant.isActive) {
    throw new OrderValidationError(
      `${restaurant.name} is temporarily unavailable and not accepting orders.`,
      403,
      'RESTAURANT_INACTIVE'
    );
  }

  const nowDate = params.now ?? new Date();
  let isScheduledPickup = false;
  let normalizedScheduledFor: string | undefined;

  if (request.orderType === 'pickup' && request.isScheduled) {
    if (restaurant.allowScheduledPreorders === false) {
      throw new OrderValidationError(
        'Scheduled pre-orders are currently disabled for this restaurant.',
        400,
        'PREORDERS_DISABLED'
      );
    }
    const slotCheck = validateScheduledPickupSlot({
      openingTime: restaurant.openingTime,
      closingTime: restaurant.closingTime,
      estimatedPickupMins: restaurant.estimatedPickupMins,
      slotIntervalMins: restaurant.preorderSlotIntervalMins,
      maxDaysAhead: restaurant.preorderMaxDaysAhead,
      scheduledForIso: request.scheduledFor,
      now: nowDate,
    });
    if (!slotCheck.valid) {
      throw new OrderValidationError(slotCheck.error, 400, slotCheck.code);
    }
    isScheduledPickup = true;
    normalizedScheduledFor = slotCheck.normalizedIso;
  }

  if (!params.allowClosedOverride && !isScheduledPickup) {
    const availability = getStoreAvailability(restaurant, nowDate);
    if (!availability.isOpenNow) {
      throw new OrderValidationError(
        availability.reason || `${restaurant.name} is currently closed.`,
        403,
        'KITCHEN_CLOSED'
      );
    }
  }

  // Block client attempts to mark public orders as paid
  if (
    request.paymentStatus !== undefined &&
    request.paymentStatus !== null &&
    String(request.paymentStatus).trim().toLowerCase() === 'paid'
  ) {
    throw new OrderValidationError(
      'Public orders cannot be marked as paid from checkout.',
      400,
      'PAYMENT_STATUS_TAMPERING'
    );
  }

  if (
    request.orderType !== 'delivery' &&
    request.orderType !== 'pickup' &&
    request.orderType !== 'dine_in'
  ) {
    throw new OrderValidationError('Invalid order type.', 400, 'INVALID_ORDER_TYPE');
  }

  if (
    request.paymentMethod !== 'upi_qr' &&
    request.paymentMethod !== 'counter_cash' &&
    request.paymentMethod !== 'card'
  ) {
    throw new OrderValidationError('Invalid payment method.', 400, 'INVALID_PAYMENT_METHOD');
  }

  const modes = normalizePaymentModes(restaurant.paymentModes);
  if (request.paymentMethod === 'upi_qr' && !modes.upi_qr) {
    throw new OrderValidationError(
      'UPI QR payment is currently disabled for this restaurant.',
      400,
      'PAYMENT_MODE_DISABLED'
    );
  }
  if (request.paymentMethod === 'card') {
    if (modes.card === false || restaurant.paymentGatewayProvider === 'none') {
      throw new OrderValidationError(
        'Card / Netbanking payment is currently disabled for this restaurant.',
        400,
        'PAYMENT_MODE_DISABLED'
      );
    }
  }
  if (request.paymentMethod === 'counter_cash' && !modes.pay_at_counter) {
    throw new OrderValidationError(
      'Pay at Counter / Cash is currently disabled for this restaurant.',
      400,
      'PAYMENT_MODE_DISABLED'
    );
  }
  if (request.orderType === 'dine_in') {
    const payAtTableAllowed = restaurant.dineInPayAtTable !== false;
    const payAtCounterAllowed = restaurant.dineInPayAtCounter !== false;
    if (request.paymentMethod === 'upi_qr' && !payAtTableAllowed) {
      throw new OrderValidationError(
        'Pay-at-Table UPI QR is currently disabled for dine-in orders.',
        400,
        'PAYMENT_MODE_DISABLED'
      );
    }
    if (request.paymentMethod === 'card' && !payAtTableAllowed) {
      throw new OrderValidationError(
        'Pay-at-Table Card payment is currently disabled for dine-in orders.',
        400,
        'PAYMENT_MODE_DISABLED'
      );
    }
    if (request.paymentMethod === 'counter_cash' && !payAtCounterAllowed) {
      throw new OrderValidationError(
        'Pay at Counter is currently disabled for dine-in orders.',
        400,
        'PAYMENT_MODE_DISABLED'
      );
    }
  }

  const customerName = sanitizeCustomerName(request.customerName);
  if (customerName.length < 2) {
    throw new OrderValidationError(
      'Please enter a valid customer name (at least 2 characters).',
      400,
      'INVALID_CUSTOMER_NAME'
    );
  }

  const customerPhone = sanitizeIndianPhone(request.customerPhone);
  if (!isValidIndianMobile(customerPhone)) {
    throw new OrderValidationError(
      'Please enter a valid 10-digit Indian mobile number.',
      400,
      'INVALID_CUSTOMER_PHONE'
    );
  }

  const deliveryAddress =
    request.orderType === 'delivery'
      ? sanitizeDeliveryAddress(request.deliveryAddress)
      : '';
  let deliveryLandmark = '';
  let deliveryPincode = '';
  let deliveryInstructions = '';
  if (request.orderType === 'delivery') {
    if (deliveryAddress.length < 5) {
      throw new OrderValidationError(
        'Please enter a valid delivery address.',
        400,
        'INVALID_DELIVERY_ADDRESS'
      );
    }
    deliveryLandmark = sanitizeDeliveryLandmark(request.deliveryLandmark);
    deliveryInstructions = sanitizeDeliveryInstructions(request.deliveryInstructions);
    const rawPinInput =
      typeof request.deliveryPincode === 'string'
        ? request.deliveryPincode.trim()
        : '';
    deliveryPincode = sanitizeDeliveryPincode(rawPinInput);
    const allowedPincodes = normalizeServiceablePincodes(restaurant.serviceablePincodes);
    if (rawPinInput && !/^\d{6}$/.test(rawPinInput)) {
      throw new OrderValidationError(
        'Please enter a valid 6-digit Indian PIN code.',
        400,
        'OUT_OF_DELIVERY_ZONE'
      );
    }
    if (allowedPincodes.length > 0) {
      if (!isValidIndianPincode(deliveryPincode)) {
        throw new OrderValidationError(
          'Please enter a valid 6-digit Indian PIN code to verify delivery availability.',
          400,
          'OUT_OF_DELIVERY_ZONE'
        );
      }
      if (!allowedPincodes.includes(deliveryPincode)) {
        throw new OrderValidationError(
          `Sorry, this restaurant does not deliver to PIN code ${deliveryPincode} yet.`,
          400,
          'OUT_OF_DELIVERY_ZONE'
        );
      }
    }
  }

  let tableNumber = '';
  if (request.orderType === 'dine_in') {
    const cleanToken = sanitizeTableToken(request.tableToken);
    if (!cleanToken) {
      throw new OrderValidationError(
        'Invalid or expired table QR. Please scan the QR code on your table.',
        400,
        'MISSING_TABLE_TOKEN'
      );
    }
    const verifiedTable = resolveActiveTableByToken({
      tables,
      restaurantId: restaurant.id,
      tableToken: cleanToken,
    });
    if (!verifiedTable) {
      throw new OrderValidationError(
        'Invalid or expired table QR. Please scan the QR code on your table.',
        400,
        'INVALID_TABLE_TOKEN'
      );
    }
    // Always use the authoritative tableNumber from restaurant_tables; ignore client-sent tableNumber.
    tableNumber = verifiedTable.tableNumber;

    if (restaurant.requireDineInPin) {
      const expectedPin = sanitizeDineInPin(restaurant.dineInPin);
      const submittedPin = sanitizeDineInPin(request.dineInPin);
      if (
        !isValidDineInPin(expectedPin) ||
        !isValidDineInPin(submittedPin) ||
        !constantTimeEquals(submittedPin, expectedPin)
      ) {
        throw new OrderValidationError(
          'Invalid 4-digit Table PIN. Please ask your server for today’s Dine-In PIN.',
          400,
          'INVALID_DINE_IN_PIN'
        );
      }
    }
  }

  if (!Array.isArray(request.items) || request.items.length === 0) {
    throw new OrderValidationError('Cart cannot be empty.', 400, 'EMPTY_CART');
  }
  if (request.items.length > FIELD_LIMITS.maxItemsPerOrder) {
    throw new OrderValidationError(
      `Too many distinct items in a single order (max ${FIELD_LIMITS.maxItemsPerOrder}).`,
      400,
      'TOO_MANY_ITEMS'
    );
  }

  const menuById = new Map<string, MenuItem>();
  for (const m of menuItems) {
    if (m.restaurantId === restaurant.id) {
      menuById.set(m.id, m);
    }
  }

  const verifiedItems: OrderItem[] = [];
  for (const line of request.items) {
    const qty = Number(line.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > FIELD_LIMITS.maxQtyPerLine) {
      throw new OrderValidationError(
        `Invalid quantity for dish. Must be a whole number between 1 and ${FIELD_LIMITS.maxQtyPerLine}.`,
        400,
        'INVALID_QTY'
      );
    }

    const menuItem = menuById.get(line.menuItemId);
    if (!menuItem || menuItem.restaurantId !== restaurant.id) {
      throw new OrderValidationError(
        'One or more items do not belong to this restaurant menu.',
        400,
        'CROSS_TENANT_OR_MISSING_ITEM'
      );
    }

    if (!menuItem.inStock) {
      throw new OrderValidationError(
        `${menuItem.name} is currently out of stock. Please remove it from your cart.`,
        409,
        'OUT_OF_STOCK'
      );
    }

    let selectedVariant: MenuItemVariant | undefined;
    const reqVariantName = sanitizeText(line.selectedVariantName, 80);
    if (reqVariantName) {
      const matched = (menuItem.variants ?? []).find(
        (v) => v.name.trim().toLowerCase() === reqVariantName.toLowerCase()
      );
      if (!matched) {
        throw new OrderValidationError(
          `Invalid portion option "${reqVariantName}" for ${menuItem.name}.`,
          400,
          'INVALID_VARIANT'
        );
      }
      selectedVariant = { name: matched.name, price: roundCurrency(Number(matched.price)) };
    }

    const selectedAddons: MenuItemAddon[] = [];
    if (Array.isArray(line.selectedAddonNames) && line.selectedAddonNames.length > 0) {
      const seenAddons = new Set<string>();
      for (const rawAddon of line.selectedAddonNames) {
        const cleanAddonName = sanitizeText(rawAddon, 80);
        if (!cleanAddonName) continue;
        const key = cleanAddonName.toLowerCase();
        if (seenAddons.has(key)) continue;
        const matchedAddon = (menuItem.addons ?? []).find(
          (a) => a.name.trim().toLowerCase() === key
        );
        if (!matchedAddon) {
          throw new OrderValidationError(
            `Invalid add-on "${cleanAddonName}" for ${menuItem.name}.`,
            400,
            'INVALID_ADDON'
          );
        }
        seenAddons.add(key);
        selectedAddons.push({
          name: matchedAddon.name,
          price: roundCurrency(Number(matchedAddon.price)),
        });
      }
    }

    const authoritativeUnitPrice = computeCustomizedUnitPrice(
      roundCurrency(Number(menuItem.price)),
      selectedVariant,
      selectedAddons
    );

    if (
      line.submittedPrice !== undefined &&
      line.submittedPrice !== null &&
      Number.isFinite(Number(line.submittedPrice))
    ) {
      if (Math.abs(roundCurrency(Number(line.submittedPrice)) - authoritativeUnitPrice) > 0.05) {
        throw new OrderValidationError(
          `Price mismatch detected for ${menuItem.name}. Please refresh your cart and try again.`,
          400,
          'PRICE_TAMPERING'
        );
      }
    }

    const cookingNote = sanitizeCookingNote(line.cookingNote);
    verifiedItems.push({
      menuItemId: menuItem.id,
      name: sanitizeText(menuItem.name, 120),
      price: authoritativeUnitPrice,
      qty,
      isVeg: Boolean(menuItem.isVeg),
      selectedVariant,
      selectedAddons: selectedAddons.length > 0 ? selectedAddons : undefined,
      cookingNote: cookingNote || undefined,
    });
  }

  const subtotal = roundCurrency(
    verifiedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
  );

  // Authoritative coupon & auto-discount lookup strictly scoped to restaurantId
  let appliedCouponCode: string | undefined;
  let appliedCouponId: string | undefined;
  let autoDiscountApplied = false;
  let appliedDiscountLabel: string | undefined;
  let discountAmount = 0;
  const normalizedCoupon = request.couponCode
    ? normalizeCouponCode(request.couponCode)
    : '';

  if (params.couponsAutoDiscountsEnabled === false) {
    // Soft-disabled: never apply coupons or auto-discounts
    appliedCouponCode = undefined;
    appliedCouponId = undefined;
    autoDiscountApplied = false;
    appliedDiscountLabel = undefined;
    discountAmount = 0;
  } else if (params.couponsAutoDiscountsEnabled === true) {
    const selection = selectBestDiscount({
      coupons: coupons.filter((c) => c.restaurantId === restaurant.id),
      orderType: request.orderType,
      subtotal,
      manualCode: normalizedCoupon || undefined,
      now: nowDate,
    });
    if (selection.appliedCoupon) {
      appliedCouponId = selection.appliedCoupon.id;
      appliedCouponCode = selection.appliedCoupon.code;
      autoDiscountApplied = selection.autoDiscountApplied;
      appliedDiscountLabel = selection.appliedDiscountLabel;
      discountAmount = selection.discountAmount;
    }
  } else if (normalizedCoupon) {
    // Legacy backward-compatible path for existing callers/tests
    const matchedCoupon = coupons.find(
      (c) =>
        c.restaurantId === restaurant.id &&
        c.isActive &&
        normalizeCouponCode(c.code) === normalizedCoupon
    );
    if (matchedCoupon) {
      const check = validateAndCalculateCoupon(matchedCoupon, subtotal);
      if (check.valid) {
        appliedCouponId = matchedCoupon.id;
        appliedCouponCode = matchedCoupon.code;
        autoDiscountApplied = false;
        appliedDiscountLabel = buildAppliedDiscountLabel(matchedCoupon);
        discountAmount = check.discount;
      }
    }
  }

  // Clamp loyalty redemption strictly to enabled restaurant + available balance (if provided)
  const rawLoyaltyRequested = Number(request.loyaltyRedeemed ?? 0);
  if (!Number.isFinite(rawLoyaltyRequested) || rawLoyaltyRequested < 0) {
    throw new OrderValidationError(
      'Invalid loyalty redemption amount.',
      400,
      'INVALID_LOYALTY'
    );
  }
  const loyaltyFeatureActive = params.loyaltyEnabledByFlag !== false;
  const loyaltyRestaurantEnabled =
    loyaltyFeatureActive && restaurant.loyaltyEnabled !== false;
  const referralDiscountAmount =
    loyaltyFeatureActive && Number.isFinite(Number(params.referralDiscount ?? 0))
      ? Math.min(
          Math.max(0, roundCurrency(subtotal - discountAmount)),
          Math.max(0, roundCurrency(Number(params.referralDiscount ?? 0)))
        )
      : 0;
  const postCouponAndReferralSubtotal = roundCurrency(
    Math.max(0, subtotal - discountAmount - referralDiscountAmount)
  );
  const effectiveMaxRedeemPct =
    params.maxRedemptionPercent !== undefined
      ? Math.max(5, Math.min(100, Number(params.maxRedemptionPercent)))
      : 100;
  const pctCeiling =
    params.maxRedemptionPercent !== undefined
      ? Math.floor(Math.round(postCouponAndReferralSubtotal * 100) * effectiveMaxRedeemPct / 100) / 100
      : Number.POSITIVE_INFINITY;

  const maxLoyaltyAllowed =
    !loyaltyRestaurantEnabled
      ? 0
      : Math.min(
          pctCeiling,
          params.availableLoyaltyBalance !== undefined
            ? Math.max(0, roundCurrency(params.availableLoyaltyBalance))
            : roundCurrency(rawLoyaltyRequested)
        );
  const clampedLoyaltyRedeemed = Math.min(
    roundCurrency(rawLoyaltyRequested),
    Math.max(0, maxLoyaltyAllowed)
  );

  if (
    request.orderType === 'delivery' &&
    Math.max(0, roundCurrency(Number(restaurant.minOrderAmount ?? 0))) > 0 &&
    subtotal < roundCurrency(Number(restaurant.minOrderAmount ?? 0))
  ) {
    throw new OrderValidationError(
      `Minimum order value for delivery is ₹${roundCurrency(Number(restaurant.minOrderAmount))}.`,
      400,
      'MIN_ORDER_NOT_MET'
    );
  }

  const loyaltyPct =
    !loyaltyRestaurantEnabled ? 0 : Math.max(0, Number(restaurant.loyaltyPercent ?? 5));
  const bill = calculateBill({
    subtotal,
    discountAmount,
    referralDiscount: referralDiscountAmount,
    deliveryFee: restaurant.deliveryFee,
    freeDeliveryAbove: restaurant.freeDeliveryAbove,
    packagingFee: restaurant.packagingFee,
    serviceChargePercent: restaurant.dineInServiceChargePercent,
    gstPercent: restaurant.gstPercent,
    orderType: request.orderType,
    loyaltyRedeemed: clampedLoyaltyRedeemed,
    loyaltyPercent: loyaltyPct,
  });

  if (
    request.orderType === 'delivery' &&
    request.submittedDeliveryFee !== undefined &&
    request.submittedDeliveryFee !== null &&
    Number.isFinite(Number(request.submittedDeliveryFee))
  ) {
    if (Math.abs(roundCurrency(Number(request.submittedDeliveryFee)) - bill.deliveryFee) > 0.05) {
      throw new OrderValidationError(
        'Delivery fee does not match current restaurant pricing. Please refresh your cart and try again.',
        400,
        'DELIVERY_FEE_TAMPERING'
      );
    }
  }

  if (
    request.submittedGrandTotal !== undefined &&
    request.submittedGrandTotal !== null &&
    Number.isFinite(Number(request.submittedGrandTotal))
  ) {
    if (Math.abs(roundCurrency(Number(request.submittedGrandTotal)) - bill.grandTotal) > 0.5) {
      throw new OrderValidationError(
        'Order total does not match current menu pricing. Please refresh your cart and try again.',
        400,
        'TOTAL_TAMPERING'
      );
    }
  }

  const sanitizedOrderId = request.orderId ? sanitizeOrderId(request.orderId) : '';
  const sanitizedRef =
    request.paymentMethod === 'upi_qr' ? sanitizeUpiRef(request.upiRef) : '';
  const initialPaymentStatus = getInitialPaymentStatus(request.paymentMethod) as
    | 'unpaid'
    | 'pending_verification';

  return {
    orderId: sanitizedOrderId || undefined,
    restaurantId: restaurant.id,
    customerName,
    customerPhone,
    deliveryAddress: deliveryAddress || undefined,
    deliveryLandmark: deliveryLandmark || undefined,
    deliveryPincode: deliveryPincode || undefined,
    deliveryInstructions: deliveryInstructions || undefined,
    orderType: request.orderType,
    isScheduled: isScheduledPickup ? true : undefined,
    scheduledFor: normalizedScheduledFor,
    pickupCode: request.orderType === 'pickup' ? generatePickupCode() : undefined,
    tableNumber: tableNumber || undefined,
    items: verifiedItems,
    subtotal: bill.subtotal,
    discountAmount: bill.discountAmount ?? 0,
    couponCode: appliedCouponCode,
    appliedCouponId,
    autoDiscountApplied: autoDiscountApplied || undefined,
    appliedDiscountLabel,
    packagingFee: bill.packagingFee,
    deliveryFee: bill.deliveryFee,
    serviceChargeAmount: bill.serviceChargeAmount ?? 0,
    gstAmount: bill.gstAmount,
    loyaltyRedeemed: bill.loyaltyRedeemed ?? 0,
    loyaltyEarned: bill.loyaltyEarned ?? 0,
    referralCodeUsed:
      referralDiscountAmount > 0 && params.referralCodeUsed
        ? params.referralCodeUsed
        : undefined,
    referralDiscount: bill.referralDiscount ?? 0,
    grandTotal: bill.grandTotal,
    status: 'pending',
    paymentMethod: request.paymentMethod,
    paymentStatus: initialPaymentStatus,
    upiRef: sanitizedRef || undefined,
  };
}
