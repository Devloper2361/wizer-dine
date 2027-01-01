import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  getLocalCoupons,
  normalizeCouponCode,
  selectBestDiscount,
} from '@/src/lib/couponsEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { createRateLimiter, sanitizeText } from '@/src/lib/security';
import { mapCouponFromRow, type CouponRow } from '@/src/lib/supabaseMappers';
import type { OrderType } from '@/src/types';

const VALIDATE_MAX = 60;
const VALIDATE_WINDOW_MS = 10 * 60 * 1000;
const validateLimiter = createRateLimiter({
  maxRequests: VALIDATE_MAX,
  windowMs: VALIDATE_WINDOW_MS,
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawRestaurantId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  // Enforce coupons_auto_discounts FIRST
  const featureGate = await assertTenantFeatureEnabled(
    restaurantId,
    'coupons_auto_discounts'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const limit = await checkDistributedRateLimit({
    key: getClientIpKey(req.headers),
    prefix: 'offers_validate',
    maxRequests: VALIDATE_MAX,
    windowMs: VALIDATE_WINDOW_MS,
    fallbackLimiter: validateLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many promo code checks. Please retry in ${limit.retryAfterSeconds} seconds.`,
        code: 'RATE_LIMITED',
      },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const code = normalizeCouponCode(body.code);
  if (!code) {
    return NextResponse.json(
      { valid: false, error: 'Please enter a promo code.', code: 'COUPON_REQUIRED' },
      { status: 400 }
    );
  }

  const rawOrderType = body.orderType;
  const orderType: OrderType | undefined =
    rawOrderType === 'delivery' || rawOrderType === 'pickup' || rawOrderType === 'dine_in'
      ? rawOrderType
      : undefined;
  const rawSubtotal = Number(body.subtotal ?? 0);
  const subtotal = Number.isFinite(rawSubtotal) && rawSubtotal >= 0 ? rawSubtotal : 0;

  let coupons;
  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    coupons = getLocalCoupons(restaurantId);
  } else {
    const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase
      .from('coupons')
      .select('*')
      .eq('restaurant_id', restaurantId);
    if (error) {
      return NextResponse.json(
        { error: error.message || 'Could not validate promo code.', code: 'VALIDATE_FAILED' },
        { status: 400 }
      );
    }
    coupons = ((data ?? []) as CouponRow[]).map(mapCouponFromRow);
  }

  const selection = selectBestDiscount({
    coupons,
    manualCode: code,
    orderType,
    subtotal,
  });

  if (selection.manualError) {
    return NextResponse.json(
      {
        valid: false,
        error: selection.manualError.reason,
        code: selection.manualError.code,
      },
      { status: 400 }
    );
  }

  if (!selection.appliedCoupon) {
    return NextResponse.json(
      { valid: false, error: 'Promo code is not applicable.', code: 'COUPON_NOT_FOUND' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      valid: true,
      mode: supabaseConfig ? 'supabase' : 'local',
      couponId: selection.appliedCoupon.id,
      code: selection.appliedCoupon.code,
      title: selection.appliedCoupon.title || selection.appliedCoupon.code,
      discountAmount: selection.discountAmount,
      appliedLabel: selection.appliedDiscountLabel,
      isHappyHour: Boolean(selection.appliedCoupon.isHappyHour),
      betterAutoAlternative: selection.betterAutoAlternative ?? null,
    },
    { status: 200 }
  );
}
