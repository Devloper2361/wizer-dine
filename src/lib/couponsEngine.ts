import { createSeedData } from '@/src/data/seed';
import type {
  Coupon,
  CouponDiscountType,
  CouponLifecycleStatus,
  NextAutoDiscountHint,
  OrderType,
  PublicOfferSummary,
} from '@/src/types';

export const CANONICAL_ORDER_TYPES: readonly OrderType[] = [
  'delivery',
  'pickup',
  'dine_in',
] as const;

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function toPaise(amount: number): number {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function normalizeCouponCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

export function isValidHhmm(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function parseHhmmToMinutes(value: string): number {
  const trimmed = value.trim();
  if (!isValidHhmm(trimmed)) return -1;
  const [hh, mm] = trimmed.split(':').map(Number);
  return hh * 60 + mm;
}

export function formatHhmm12Hour(value: string): string {
  if (!isValidHhmm(value)) return value;
  const [hh, mm] = value.split(':').map(Number);
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
}

export interface IstClockParts {
  dayOfWeek: number; // 0=Sun .. 6=Sat
  minutesSinceMidnight: number; // 0 .. 1439
  hhmm: string;
}

/**
 * Computes exact IST (Asia/Kolkata, UTC+5:30) weekday and time-of-day.
 * Uses pure UTC arithmetic so behavior is 100% deterministic across Node, Bun, and browsers.
 */
export function getIstClockParts(now: Date = new Date()): IstClockParts {
  const utcMs = now.getTime();
  const istOffsetMs = (5 * 60 + 30) * 60 * 1000;
  const istDate = new Date(utcMs + istOffsetMs);
  const dayOfWeek = istDate.getUTCDay();
  const hours = istDate.getUTCHours();
  const minutes = istDate.getUTCMinutes();
  const minutesSinceMidnight = hours * 60 + minutes;
  const hhmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return { dayOfWeek, minutesSinceMidnight, hhmm };
}

function normalizeActiveDays(raw?: number[]): number[] {
  if (!Array.isArray(raw) || raw.length === 0) return [0, 1, 2, 3, 4, 5, 6];
  const valid = Array.from(
    new Set(
      raw
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);
  return valid.length > 0 ? valid : [0, 1, 2, 3, 4, 5, 6];
}

function normalizeApplicableOrderTypes(raw?: string[]): OrderType[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return Array.from(
    new Set(
      raw.filter((t): t is OrderType =>
        CANONICAL_ORDER_TYPES.includes(t as OrderType)
      )
    )
  );
}

/**
 * Checks whether a time-of-day falls inside [start, end), supporting BOTH:
 * - Daytime windows (e.g. 15:00 -> 18:00)
 * - Overnight windows (e.g. 22:00 -> 02:00)
 */
export function isWithinHappyHourWindow(
  startHhmm: string,
  endHhmm: string,
  minutesSinceMidnight: number
): boolean {
  const startMin = parseHhmmToMinutes(startHhmm);
  const endMin = parseHhmmToMinutes(endHhmm);
  if (startMin < 0 || endMin < 0) return false;
  if (startMin === endMin) return true; // full 24h window
  if (startMin < endMin) {
    return minutesSinceMidnight >= startMin && minutesSinceMidnight < endMin;
  }
  // Overnight window (e.g. 22:00 -> 02:00)
  return minutesSinceMidnight >= startMin || minutesSinceMidnight < endMin;
}

export function isCouponScheduleActive(
  coupon: Coupon,
  now: Date = new Date()
): boolean {
  if (!coupon.isActive) return false;

  const nowMs = now.getTime();
  if (coupon.startsAt) {
    const startMs = new Date(coupon.startsAt).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (coupon.expiresAt) {
    const expMs = new Date(coupon.expiresAt).getTime();
    if (Number.isFinite(expMs) && nowMs > expMs) return false;
  }

  const ist = getIstClockParts(now);
  const days = normalizeActiveDays(coupon.activeDays);

  if (coupon.isHappyHour) {
    if (!isValidHhmm(coupon.happyHourStart) || !isValidHhmm(coupon.happyHourEnd)) {
      return false;
    }
    const startMin = parseHhmmToMinutes(coupon.happyHourStart);
    const endMin = parseHhmmToMinutes(coupon.happyHourEnd);
    const isOvernight = startMin > endMin;
    if (isOvernight) {
      // After midnight in an overnight window (e.g. 01:00 of 22:00–02:00), check previous day too
      const prevDay = (ist.dayOfWeek + 6) % 7;
      if (ist.minutesSinceMidnight >= startMin) {
        if (!days.includes(ist.dayOfWeek)) return false;
      } else if (ist.minutesSinceMidnight < endMin) {
        if (!days.includes(prevDay)) return false;
      } else {
        return false;
      }
    } else {
      if (!days.includes(ist.dayOfWeek)) return false;
      if (!isWithinHappyHourWindow(coupon.happyHourStart, coupon.happyHourEnd, ist.minutesSinceMidnight)) {
        return false;
      }
    }
  } else {
    if (!days.includes(ist.dayOfWeek)) return false;
  }

  return true;
}

export function getCouponLifecycleStatus(
  coupon: Coupon,
  now: Date = new Date()
): CouponLifecycleStatus {
  if (!coupon.isActive) return 'paused';

  const nowMs = now.getTime();
  if (coupon.expiresAt) {
    const expMs = new Date(coupon.expiresAt).getTime();
    if (Number.isFinite(expMs) && nowMs > expMs) return 'expired';
  }
  const usageLimit = Math.max(0, Math.floor(Number(coupon.usageLimit ?? 0)));
  const usageCount = Math.max(0, Math.floor(Number(coupon.usageCount ?? 0)));
  if (usageLimit > 0 && usageCount >= usageLimit) return 'limit_reached';

  if (coupon.startsAt) {
    const startMs = new Date(coupon.startsAt).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) return 'scheduled';
  }

  if (coupon.isHappyHour && !isCouponScheduleActive(coupon, now)) {
    return 'happy_hour_waiting';
  }

  if (!isCouponScheduleActive(coupon, now)) {
    return 'scheduled';
  }

  return 'live';
}

export type CouponIneligibleCode =
  | 'COUPON_NOT_FOUND'
  | 'COUPON_PAUSED'
  | 'COUPON_EXPIRED'
  | 'COUPON_NOT_STARTED'
  | 'COUPON_OUTSIDE_HAPPY_HOUR'
  | 'COUPON_CHANNEL_MISMATCH'
  | 'COUPON_MIN_ORDER_NOT_MET'
  | 'COUPON_USAGE_LIMIT_REACHED';

export type CouponEligibilityResult =
  | { eligible: true }
  | { eligible: false; code: CouponIneligibleCode; reason: string };

export function isCouponEligible(params: {
  coupon: Coupon | null | undefined;
  subtotal: number;
  orderType?: OrderType;
  now?: Date;
}): CouponEligibilityResult {
  const { coupon, subtotal, orderType } = params;
  const now = params.now ?? new Date();

  if (!coupon) {
    return {
      eligible: false,
      code: 'COUPON_NOT_FOUND',
      reason: 'Coupon code not found for this restaurant.',
    };
  }
  if (!coupon.isActive) {
    return {
      eligible: false,
      code: 'COUPON_PAUSED',
      reason: `Offer ${coupon.code} is currently paused.`,
    };
  }

  const nowMs = now.getTime();
  if (coupon.startsAt) {
    const startMs = new Date(coupon.startsAt).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return {
        eligible: false,
        code: 'COUPON_NOT_STARTED',
        reason: `Offer ${coupon.code} has not started yet.`,
      };
    }
  }
  if (coupon.expiresAt) {
    const expMs = new Date(coupon.expiresAt).getTime();
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return {
        eligible: false,
        code: 'COUPON_EXPIRED',
        reason: `Offer ${coupon.code} has expired.`,
      };
    }
  }

  const usageLimit = Math.max(0, Math.floor(Number(coupon.usageLimit ?? 0)));
  const usageCount = Math.max(0, Math.floor(Number(coupon.usageCount ?? 0)));
  if (usageLimit > 0 && usageCount >= usageLimit) {
    return {
      eligible: false,
      code: 'COUPON_USAGE_LIMIT_REACHED',
      reason: `Offer ${coupon.code} has reached its maximum redemptions.`,
    };
  }

  if (coupon.isHappyHour && !isCouponScheduleActive(coupon, now)) {
    const windowStr =
      isValidHhmm(coupon.happyHourStart) && isValidHhmm(coupon.happyHourEnd)
        ? `${formatHhmm12Hour(coupon.happyHourStart)}–${formatHhmm12Hour(coupon.happyHourEnd)} IST`
        : 'scheduled Happy Hour';
    return {
      eligible: false,
      code: 'COUPON_OUTSIDE_HAPPY_HOUR',
      reason: `Available only during Happy Hour (${windowStr}).`,
    };
  }

  if (!isCouponScheduleActive(coupon, now)) {
    return {
      eligible: false,
      code: 'COUPON_OUTSIDE_HAPPY_HOUR',
      reason: `Offer ${coupon.code} is not active today.`,
    };
  }

  const allowedChannels = normalizeApplicableOrderTypes(coupon.applicableOrderTypes);
  if (orderType && allowedChannels.length > 0 && !allowedChannels.includes(orderType)) {
    const channelNames = allowedChannels
      .map((c) => (c === 'dine_in' ? 'Dine-In' : c === 'pickup' ? 'Pickup' : 'Delivery'))
      .join(', ');
    return {
      eligible: false,
      code: 'COUPON_CHANNEL_MISMATCH',
      reason: `Valid only on ${channelNames} orders.`,
    };
  }

  const subtotalPaise = Math.max(0, toPaise(subtotal));
  const minOrderPaise = Math.max(0, toPaise(coupon.minOrderAmount));
  if (subtotalPaise < minOrderPaise) {
    const diff = fromPaise(minOrderPaise - subtotalPaise);
    return {
      eligible: false,
      code: 'COUPON_MIN_ORDER_NOT_MET',
      reason: `Add ₹${diff % 1 === 0 ? diff.toFixed(0) : diff.toFixed(2)} more to unlock ${coupon.code}.`,
    };
  }

  return { eligible: true };
}

/**
 * Exact integer-paise discount computation:
 * - percent respects optional maxDiscount cap (0 = no cap)
 * - flat is clamped cleanly to [0, subtotalPaise]
 */
export function computeCouponDiscountPaise(
  coupon: Pick<Coupon, 'discountType' | 'value' | 'maxDiscount'>,
  subtotalPaise: number
): number {
  const safeSubPaise = Math.max(0, Math.round(subtotalPaise));
  if (safeSubPaise <= 0) return 0;

  let rawPaise = 0;
  if (coupon.discountType === 'percent') {
    const pct = Math.max(0, Math.min(100, Number(coupon.value) || 0));
    rawPaise = Math.round((safeSubPaise * pct) / 100);
    const capPaise = Math.max(0, toPaise(coupon.maxDiscount ?? 0));
    if (capPaise > 0) {
      rawPaise = Math.min(rawPaise, capPaise);
    }
  } else {
    rawPaise = Math.max(0, toPaise(coupon.value));
  }

  return Math.max(0, Math.min(safeSubPaise, rawPaise));
}

export function formatOfferBadge(coupon: Coupon): string {
  if (coupon.discountType === 'percent') {
    const cap = Number(coupon.maxDiscount ?? 0);
    return cap > 0 ? `${coupon.value}% OFF (up to ₹${cap})` : `${coupon.value}% OFF`;
  }
  return `₹${coupon.value} OFF`;
}

export function buildAppliedDiscountLabel(coupon: Coupon): string {
  const title = (coupon.title ?? '').trim();
  if (coupon.isHappyHour) {
    return title ? `Happy Hour: ${title}` : `Happy Hour (${coupon.code})`;
  }
  if (coupon.isAutoApply) {
    return title ? `Auto-Discount: ${title}` : `Auto-Discount: Orders ₹${coupon.minOrderAmount}+`;
  }
  return title ? `${coupon.code} · ${title}` : coupon.code;
}

export function toPublicOfferSummary(
  coupon: Coupon,
  now: Date = new Date()
): PublicOfferSummary {
  return {
    id: coupon.id,
    code: coupon.code,
    title: (coupon.title ?? '').trim() || formatOfferBadge(coupon),
    description: (coupon.description ?? '').trim(),
    discountType: coupon.discountType,
    value: Number(coupon.value ?? 0),
    maxDiscount: Math.max(0, Number(coupon.maxDiscount ?? 0)),
    minOrderAmount: Math.max(0, Number(coupon.minOrderAmount ?? 0)),
    isAutoApply: Boolean(coupon.isAutoApply),
    isHappyHour: Boolean(coupon.isHappyHour),
    happyHourStart: coupon.happyHourStart ?? '',
    happyHourEnd: coupon.happyHourEnd ?? '',
    activeDays: normalizeActiveDays(coupon.activeDays),
    applicableOrderTypes: normalizeApplicableOrderTypes(coupon.applicableOrderTypes),
    priority: Number(coupon.priority ?? 0),
    lifecycleStatus: getCouponLifecycleStatus(coupon, now),
    discountLabel: formatOfferBadge(coupon),
    appliedLabel: buildAppliedDiscountLabel(coupon),
  };
}

export interface BestDiscountSelection {
  appliedCoupon: Coupon | null;
  discountPaise: number;
  discountAmount: number;
  autoDiscountApplied: boolean;
  appliedDiscountLabel: string;
  manualError?: { code: CouponIneligibleCode; reason: string };
  betterAutoAlternative?: {
    couponId: string;
    code: string;
    title: string;
    discountAmount: number;
    appliedDiscountLabel: string;
  } | null;
  nextAutoDiscountHint: NextAutoDiscountHint | null;
}

/**
 * Selects the single best offer under a strict NO-DOUBLE-STACKING rule:
 * - If `manualCode` is supplied and eligible, applies it and reports if an auto-discount saves more.
 * - If no `manualCode` is supplied (or omitted), automatically picks the highest-value eligible
 *   auto-apply / happy-hour auto-apply offer (tie-break: priority desc, then code asc).
 * - Always computes the closest locked min-cart auto-discount hint above `subtotal`.
 */
export function selectBestDiscount(params: {
  coupons: Coupon[];
  manualCode?: string;
  subtotal: number;
  orderType?: OrderType;
  now?: Date;
}): BestDiscountSelection {
  const now = params.now ?? new Date();
  const subtotalPaise = Math.max(0, toPaise(params.subtotal));
  const cleanManual = normalizeCouponCode(params.manualCode);

  // Find best eligible auto-apply offer
  const eligibleAuto = params.coupons
    .filter((c) => Boolean(c.isAutoApply))
    .map((c) => {
      const check = isCouponEligible({
        coupon: c,
        subtotal: params.subtotal,
        orderType: params.orderType,
        now,
      });
      if (!check.eligible) return null;
      const discountPaise = computeCouponDiscountPaise(c, subtotalPaise);
      if (discountPaise <= 0) return null;
      return { coupon: c, discountPaise };
    })
    .filter((x): x is { coupon: Coupon; discountPaise: number } => Boolean(x))
    .sort((a, b) => {
      if (b.discountPaise !== a.discountPaise) return b.discountPaise - a.discountPaise;
      const prioDiff = Number(b.coupon.priority ?? 0) - Number(a.coupon.priority ?? 0);
      if (prioDiff !== 0) return prioDiff;
      return a.coupon.code.localeCompare(b.coupon.code);
    });

  const bestAuto = eligibleAuto[0] ?? null;

  // Closest locked min-cart auto-discount hint above current subtotal
  let nextAutoDiscountHint: NextAutoDiscountHint | null = null;
  const upcomingMinCart = params.coupons
    .filter((c) => {
      if (!c.isAutoApply || !c.isActive) return false;
      const minPaise = toPaise(c.minOrderAmount);
      if (minPaise <= subtotalPaise) return false;
      const lifecycle = getCouponLifecycleStatus(c, now);
      if (lifecycle !== 'live') return false;
      const allowed = normalizeApplicableOrderTypes(c.applicableOrderTypes);
      if (params.orderType && allowed.length > 0 && !allowed.includes(params.orderType)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => toPaise(a.minOrderAmount) - toPaise(b.minOrderAmount));

  if (upcomingMinCart[0]) {
    const target = upcomingMinCart[0];
    const diffPaise = Math.max(0, toPaise(target.minOrderAmount) - subtotalPaise);
    nextAutoDiscountHint = {
      couponId: target.id,
      code: target.code,
      title: (target.title ?? '').trim() || formatOfferBadge(target),
      minOrderAmount: target.minOrderAmount,
      amountNeeded: fromPaise(diffPaise),
      potentialDiscountLabel: formatOfferBadge(target),
    };
  }

  // Manual promo code path (strict no-double-stacking)
  if (cleanManual) {
    const matched = params.coupons.find(
      (c) => normalizeCouponCode(c.code) === cleanManual
    );
    const check = isCouponEligible({
      coupon: matched,
      subtotal: params.subtotal,
      orderType: params.orderType,
      now,
    });
    if (!check.eligible) {
      return {
        appliedCoupon: bestAuto ? bestAuto.coupon : null,
        discountPaise: bestAuto ? bestAuto.discountPaise : 0,
        discountAmount: bestAuto ? fromPaise(bestAuto.discountPaise) : 0,
        autoDiscountApplied: Boolean(bestAuto),
        appliedDiscountLabel: bestAuto ? buildAppliedDiscountLabel(bestAuto.coupon) : '',
        manualError: { code: check.code, reason: check.reason },
        betterAutoAlternative: null,
        nextAutoDiscountHint,
      };
    }

    const manualPaise = computeCouponDiscountPaise(matched!, subtotalPaise);
    const betterAuto =
      bestAuto &&
      bestAuto.coupon.id !== matched!.id &&
      bestAuto.discountPaise > manualPaise
        ? {
            couponId: bestAuto.coupon.id,
            code: bestAuto.coupon.code,
            title: (bestAuto.coupon.title ?? '').trim() || formatOfferBadge(bestAuto.coupon),
            discountAmount: fromPaise(bestAuto.discountPaise),
            appliedDiscountLabel: buildAppliedDiscountLabel(bestAuto.coupon),
          }
        : null;

    return {
      appliedCoupon: matched!,
      discountPaise: manualPaise,
      discountAmount: fromPaise(manualPaise),
      autoDiscountApplied: false,
      appliedDiscountLabel: buildAppliedDiscountLabel(matched!),
      betterAutoAlternative: betterAuto,
      nextAutoDiscountHint,
    };
  }

  if (bestAuto) {
    return {
      appliedCoupon: bestAuto.coupon,
      discountPaise: bestAuto.discountPaise,
      discountAmount: fromPaise(bestAuto.discountPaise),
      autoDiscountApplied: true,
      appliedDiscountLabel: buildAppliedDiscountLabel(bestAuto.coupon),
      betterAutoAlternative: null,
      nextAutoDiscountHint,
    };
  }

  return {
    appliedCoupon: null,
    discountPaise: 0,
    discountAmount: 0,
    autoDiscountApplied: false,
    appliedDiscountLabel: '',
    betterAutoAlternative: null,
    nextAutoDiscountHint,
  };
}

export function buildOffersOverview(params: {
  coupons: Coupon[];
  orderType?: OrderType;
  subtotal: number;
  now?: Date;
}): {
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
} {
  const now = params.now ?? new Date();
  const activeOffers: PublicOfferSummary[] = [];
  const upcomingHappyHours: PublicOfferSummary[] = [];

  for (const c of params.coupons) {
    const lifecycle = getCouponLifecycleStatus(c, now);
    if (lifecycle === 'live') {
      const allowed = normalizeApplicableOrderTypes(c.applicableOrderTypes);
      if (!params.orderType || allowed.length === 0 || allowed.includes(params.orderType)) {
        activeOffers.push(toPublicOfferSummary(c, now));
      }
    } else if (lifecycle === 'happy_hour_waiting' && c.isHappyHour) {
      upcomingHappyHours.push(toPublicOfferSummary(c, now));
    }
  }

  const selection = selectBestDiscount({
    coupons: params.coupons,
    subtotal: params.subtotal,
    orderType: params.orderType,
    now,
  });

  return {
    activeOffers,
    upcomingHappyHours,
    bestAutoDiscount:
      selection.appliedCoupon && selection.autoDiscountApplied
        ? {
            couponId: selection.appliedCoupon.id,
            code: selection.appliedCoupon.code,
            title:
              (selection.appliedCoupon.title ?? '').trim() ||
              formatOfferBadge(selection.appliedCoupon),
            discountAmount: selection.discountAmount,
            appliedDiscountLabel: selection.appliedDiscountLabel,
            isHappyHour: Boolean(selection.appliedCoupon.isHappyHour),
          }
        : null,
    nextAutoDiscountHint: selection.nextAutoDiscountHint,
  };
}

export function validateCouponPayload(
  raw: Record<string, unknown>,
  options: { isCreate: boolean; existingCodes?: string[]; currentCode?: string }
):
  | { ok: true; data: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>> }
  | { ok: false; error: string; code: string } {
  const data: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>> = {};

  if (options.isCreate || raw.code !== undefined) {
    const code = normalizeCouponCode(raw.code);
    if (code.length < 3) {
      return {
        ok: false,
        error: 'Offer code must be at least 3 characters (letters, numbers, -, _).',
        code: 'INVALID_CODE',
      };
    }
    const existingSet = new Set(
      (options.existingCodes ?? [])
        .map((c) => normalizeCouponCode(c))
        .filter((c) => c !== normalizeCouponCode(options.currentCode))
    );
    if (existingSet.has(code)) {
      return {
        ok: false,
        error: `Offer code "${code}" already exists for this restaurant.`,
        code: 'DUPLICATE_CODE',
      };
    }
    data.code = code;
  }

  if (raw.title !== undefined) {
    data.title = String(raw.title ?? '').trim().slice(0, 80);
  }
  if (raw.description !== undefined) {
    data.description = String(raw.description ?? '').trim().slice(0, 200);
  }

  let effectiveType: CouponDiscountType | undefined;
  if (options.isCreate || raw.discountType !== undefined) {
    const t = raw.discountType;
    if (t !== 'percent' && t !== 'flat') {
      return { ok: false, error: 'Discount type must be percent or flat.', code: 'INVALID_DISCOUNT_TYPE' };
    }
    effectiveType = t;
    data.discountType = t;
  }

  if (options.isCreate || raw.value !== undefined) {
    const v = Number(raw.value);
    if (!Number.isFinite(v) || v <= 0) {
      return { ok: false, error: 'Discount value must be greater than 0.', code: 'INVALID_VALUE' };
    }
    if ((effectiveType ?? raw.discountType) === 'percent' && v > 100) {
      return { ok: false, error: 'Percentage discount cannot exceed 100%.', code: 'INVALID_VALUE' };
    }
    data.value = fromPaise(toPaise(v));
  }

  if (raw.maxDiscount !== undefined) {
    const m = Number(raw.maxDiscount);
    if (!Number.isFinite(m) || m < 0) {
      return { ok: false, error: 'Max discount cap must be ₹0 or higher.', code: 'INVALID_MAX_DISCOUNT' };
    }
    data.maxDiscount = fromPaise(toPaise(m));
  }

  if (options.isCreate || raw.minOrderAmount !== undefined) {
    const min = Number(raw.minOrderAmount ?? 0);
    if (!Number.isFinite(min) || min < 0) {
      return { ok: false, error: 'Minimum cart amount must be ₹0 or higher.', code: 'INVALID_MIN_ORDER' };
    }
    data.minOrderAmount = fromPaise(toPaise(min));
  }

  if (raw.isAutoApply !== undefined) data.isAutoApply = Boolean(raw.isAutoApply);
  if (raw.isHappyHour !== undefined) data.isHappyHour = Boolean(raw.isHappyHour);

  if (raw.isHappyHour === true) {
    const start = String(raw.happyHourStart ?? '').trim();
    const end = String(raw.happyHourEnd ?? '').trim();
    if (!isValidHhmm(start) || !isValidHhmm(end)) {
      return {
        ok: false,
        error: 'Happy Hour start and end must use valid 24-hour HH:MM format (e.g. 15:00).',
        code: 'INVALID_HAPPY_HOUR_WINDOW',
      };
    }
    data.happyHourStart = start;
    data.happyHourEnd = end;
  } else {
    if (raw.happyHourStart !== undefined) {
      const s = String(raw.happyHourStart ?? '').trim();
      if (s && !isValidHhmm(s)) {
        return { ok: false, error: 'Invalid happyHourStart HH:MM format.', code: 'INVALID_HAPPY_HOUR_WINDOW' };
      }
      data.happyHourStart = s;
    }
    if (raw.happyHourEnd !== undefined) {
      const e = String(raw.happyHourEnd ?? '').trim();
      if (e && !isValidHhmm(e)) {
        return { ok: false, error: 'Invalid happyHourEnd HH:MM format.', code: 'INVALID_HAPPY_HOUR_WINDOW' };
      }
      data.happyHourEnd = e;
    }
  }

  if (raw.activeDays !== undefined) {
    data.activeDays = normalizeActiveDays(
      Array.isArray(raw.activeDays) ? raw.activeDays.map(Number) : undefined
    );
  }
  if (raw.applicableOrderTypes !== undefined) {
    data.applicableOrderTypes = normalizeApplicableOrderTypes(
      Array.isArray(raw.applicableOrderTypes)
        ? raw.applicableOrderTypes.map(String)
        : undefined
    );
  }
  if (raw.usageLimit !== undefined) {
    const u = Number(raw.usageLimit);
    if (!Number.isFinite(u) || u < 0) {
      return { ok: false, error: 'Usage limit must be 0 (unlimited) or higher.', code: 'INVALID_USAGE_LIMIT' };
    }
    data.usageLimit = Math.floor(u);
  }
  if (raw.priority !== undefined) {
    const p = Number(raw.priority);
    data.priority = Number.isFinite(p) ? Math.floor(Math.max(-100, Math.min(1000, p))) : 0;
  }
  if (raw.startsAt !== undefined) {
    data.startsAt = raw.startsAt ? String(raw.startsAt) : null;
  }
  if (raw.expiresAt !== undefined) {
    data.expiresAt = raw.expiresAt ? String(raw.expiresAt) : null;
  }
  if (raw.isActive !== undefined) {
    data.isActive = Boolean(raw.isActive);
  } else if (options.isCreate) {
    data.isActive = true;
  }

  return { ok: true, data };
}

// -----------------------------------------------------------------------------
// Local Prototype Mode server-side in-memory store (seeded from src/data/seed.ts)
// -----------------------------------------------------------------------------
const globalForCoupons = globalThis as typeof globalThis & {
  __thalideskLocalCouponsState?: Coupon[];
};

function ensureLocalCoupons(): Coupon[] {
  if (!globalForCoupons.__thalideskLocalCouponsState) {
    const seed = createSeedData();
    globalForCoupons.__thalideskLocalCouponsState = [...(seed.coupons ?? [])];
  }
  return globalForCoupons.__thalideskLocalCouponsState;
}

export function resetLocalCouponsStore(): void {
  globalForCoupons.__thalideskLocalCouponsState = undefined;
}

export function getLocalCoupons(restaurantId: string): Coupon[] {
  return ensureLocalCoupons()
    .filter((c) => c.restaurantId === restaurantId)
    .map((c) => ({ ...c }));
}

export function getLocalCouponById(couponId: string): Coupon | null {
  const found = ensureLocalCoupons().find((c) => c.id === couponId);
  return found ? { ...found } : null;
}

export function createLocalCoupon(
  restaurantId: string,
  input: Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>
): Coupon {
  const list = ensureLocalCoupons();
  const created: Coupon = {
    ...input,
    id: `cpn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    restaurantId,
    usageCount: Math.max(0, Number(input.usageCount ?? 0)),
    createdAt: new Date().toISOString(),
  };
  list.unshift(created);
  return { ...created };
}

export function updateLocalCoupon(
  restaurantId: string,
  couponId: string,
  patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
): Coupon | null {
  const list = ensureLocalCoupons();
  const idx = list.findIndex((c) => c.id === couponId && c.restaurantId === restaurantId);
  if (idx === -1) return null;
  const updated: Coupon = {
    ...list[idx],
    ...patch,
    id: list[idx].id,
    restaurantId: list[idx].restaurantId,
    createdAt: list[idx].createdAt,
  };
  list[idx] = updated;
  return { ...updated };
}

export function deleteLocalCoupon(restaurantId: string, couponId: string): boolean {
  const list = ensureLocalCoupons();
  const idx = list.findIndex((c) => c.id === couponId && c.restaurantId === restaurantId);
  if (idx === -1) return false;
  list.splice(idx, 1);
  return true;
}

export function incrementLocalCouponUsage(
  restaurantId: string,
  couponId: string
): boolean {
  const list = ensureLocalCoupons();
  const idx = list.findIndex((c) => c.id === couponId && c.restaurantId === restaurantId);
  if (idx === -1) return false;
  const current = list[idx];
  const limit = Math.max(0, Number(current.usageLimit ?? 0));
  const count = Math.max(0, Number(current.usageCount ?? 0));
  if (limit > 0 && count >= limit) return false;
  list[idx] = { ...current, usageCount: count + 1 };
  return true;
}
