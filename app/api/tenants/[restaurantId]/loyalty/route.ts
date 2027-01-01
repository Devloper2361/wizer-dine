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
  generateDeterministicReferralCode,
  getLocalLoyaltySettings,
  getLocalReferralsByReferrer,
  getLocalWalletBalance,
  getLocalWalletTransactions,
  fromPaise,
  toPaise,
} from '@/src/lib/loyaltyWallet';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { createRateLimiter, sanitizeText } from '@/src/lib/security';

const LOYALTY_READ_MAX = 60;
const LOYALTY_READ_WINDOW_MS = 10 * 60 * 1000;
const loyaltyReadLimiter = createRateLimiter({
  maxRequests: LOYALTY_READ_MAX,
  windowMs: LOYALTY_READ_WINDOW_MS,
});

export async function GET(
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
    prefix: 'loyalty_get',
    maxRequests: LOYALTY_READ_MAX,
    windowMs: LOYALTY_READ_WINDOW_MS,
    fallbackLimiter: loyaltyReadLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many loyalty lookups. Please retry in ${limit.retryAfterSeconds} seconds.`,
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      }
    );
  }

  const rawPhone = req.nextUrl.searchParams.get('phone') ?? '';
  const phone = normalizeCustomerPhone(rawPhone);
  if (!phone) {
    return NextResponse.json(
      {
        error: 'Please enter a valid 10-digit Indian mobile number.',
        code: 'INVALID_PHONE',
      },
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
    const transactions = getLocalWalletTransactions(restaurantId, phone);
    const balance = getLocalWalletBalance(restaurantId, phone);
    const referrals = getLocalReferralsByReferrer(restaurantId, phone);
    const totalReferralEarnedPaise = referrals.reduce(
      (sum, r) => sum + toPaise(r.referrerCredit),
      0
    );

    return NextResponse.json(
      {
        mode: 'local',
        phone,
        balance,
        referralCode: generateDeterministicReferralCode(restaurant.slug, phone),
        totalReferrals: referrals.length,
        totalReferralEarned: fromPaise(totalReferralEarnedPaise),
        loyaltyEnabled: settings.loyaltyEnabled,
        loyaltyPercent: settings.loyaltyPercent,
        maxRedemptionPercent: settings.loyaltyMaxRedemptionPercent,
        referralEnabled: settings.referralEnabled,
        referralReferrerCredit: settings.referralReferrerCredit,
        referralRefereeCredit: settings.referralRefereeCredit,
        referralMinOrder: settings.referralMinOrder,
        recentTransactions: transactions.slice(0, 10),
      },
      { status: 200 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc('get_customer_loyalty_summary', {
    p_restaurant_id: restaurantId,
    p_customer_phone: phone,
  });

  if (error || !data) {
    const message = error?.message || 'Could not load loyalty wallet.';
    if (message.includes('RESTAURANT_NOT_FOUND')) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: message, code: 'LOYALTY_LOOKUP_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', ...(data as Record<string, unknown>) },
    { status: 200 }
  );
}
