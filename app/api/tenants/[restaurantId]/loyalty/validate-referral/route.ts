import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import { normalizeCustomerPhone } from '@/src/lib/customerQuickReorder';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  findLocalReferrerByCode,
  getLocalLoyaltySettings,
  getLocalPriorOrderCount,
  hasLocalReferralForReferee,
  normalizeReferralCode,
  validateReferralApplication,
} from '@/src/lib/loyaltyWallet';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { createRateLimiter, sanitizeText } from '@/src/lib/security';

const REF_VALIDATE_MAX = 30;
const REF_VALIDATE_WINDOW_MS = 10 * 60 * 1000;
const refValidateLimiter = createRateLimiter({
  maxRequests: REF_VALIDATE_MAX,
  windowMs: REF_VALIDATE_WINDOW_MS,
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

  // Strictly enforce loyalty_wallet + parent crm_customer_db FIRST
  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'loyalty_wallet');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const limit = await checkDistributedRateLimit({
    key: getClientIpKey(req.headers),
    prefix: 'loyalty_ref_val',
    maxRequests: REF_VALIDATE_MAX,
    windowMs: REF_VALIDATE_WINDOW_MS,
    fallbackLimiter: refValidateLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many referral attempts. Please retry in ${limit.retryAfterSeconds} seconds.`,
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      }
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
  const phone = normalizeCustomerPhone(String(body.phone ?? ''));
  const referralCode = normalizeReferralCode(body.referralCode);
  const subtotal = Number(body.subtotal ?? 0);

  if (!phone) {
    return NextResponse.json(
      {
        error: 'Please enter a valid 10-digit Indian mobile number.',
        code: 'INVALID_PHONE',
      },
      { status: 400 }
    );
  }
  if (!referralCode || referralCode.length < 5) {
    return NextResponse.json(
      {
        error: 'Please enter a valid referral code.',
        code: 'INVALID_REFERRAL_CODE',
      },
      { status: 400 }
    );
  }
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    return NextResponse.json(
      { error: 'Invalid order subtotal.', code: 'INVALID_SUBTOTAL' },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const settings = getLocalLoyaltySettings(restaurantId);
    const referrerPhone = findLocalReferrerByCode(restaurantId, referralCode);
    const check = validateReferralApplication({
      restaurant: {
        ...restaurant,
        ...settings,
      },
      referralCode,
      referrerPhone,
      refereePhone: phone,
      subtotal,
      refereePriorOrderCount: getLocalPriorOrderCount(restaurantId, phone),
      existingReferralForReferee: hasLocalReferralForReferee(restaurantId, phone),
    });

    if (!check.valid) {
      return NextResponse.json(
        { valid: false, error: check.error, code: check.code },
        { status: 400 }
      );
    }

    // Never leak referrer phone number in public validation response
    return NextResponse.json(
      {
        valid: true,
        referralCode: check.referralCode,
        refereeDiscount: check.refereeDiscount,
        referrerCredit: check.referrerCredit,
      },
      { status: 200 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc('validate_public_referral_code', {
    p_restaurant_id: restaurantId,
    p_referee_phone: phone,
    p_referral_code: referralCode,
    p_subtotal: subtotal,
  });

  if (error || !data) {
    return NextResponse.json(
      {
        valid: false,
        error: error?.message || 'Unable to validate referral code.',
        code: 'INVALID_REFERRAL_CODE',
      },
      { status: 400 }
    );
  }

  const payload = data as {
    valid?: boolean;
    referralCode?: string;
    refereeDiscount?: number;
    referrerCredit?: number;
    code?: string;
    error?: string;
  };

  if (!payload.valid) {
    return NextResponse.json(
      {
        valid: false,
        error: payload.error || 'Referral code is not valid.',
        code: payload.code || 'INVALID_REFERRAL_CODE',
      },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      valid: true,
      referralCode: payload.referralCode ?? referralCode,
      refereeDiscount: Number(payload.refereeDiscount ?? 0),
      referrerCredit: Number(payload.referrerCredit ?? 0),
    },
    { status: 200 }
  );
}
