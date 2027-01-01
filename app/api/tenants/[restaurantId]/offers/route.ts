import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  buildOffersOverview,
  getLocalCoupons,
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

const OFFERS_READ_MAX = 90;
const OFFERS_READ_WINDOW_MS = 10 * 60 * 1000;
const offersReadLimiter = createRateLimiter({
  maxRequests: OFFERS_READ_MAX,
  windowMs: OFFERS_READ_WINDOW_MS,
});

function parseOrderType(raw: string | null): OrderType | undefined {
  if (raw === 'delivery' || raw === 'pickup' || raw === 'dine_in') return raw;
  return undefined;
}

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
    prefix: 'offers_get',
    maxRequests: OFFERS_READ_MAX,
    windowMs: OFFERS_READ_WINDOW_MS,
    fallbackLimiter: offersReadLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many offer requests. Please retry in ${limit.retryAfterSeconds} seconds.`,
        code: 'RATE_LIMITED',
      },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const orderType = parseOrderType(req.nextUrl.searchParams.get('orderType'));
  const rawSubtotal = Number(req.nextUrl.searchParams.get('subtotal') ?? 0);
  const subtotal = Number.isFinite(rawSubtotal) && rawSubtotal >= 0 ? rawSubtotal : 0;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    const coupons = getLocalCoupons(restaurantId);
    const overview = buildOffersOverview({ coupons, orderType, subtotal });
    return NextResponse.json({ mode: 'local', ...overview }, { status: 200 });
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from('coupons')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .eq('is_active', true);

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not load offers.', code: 'OFFERS_LOAD_FAILED' },
      { status: 400 }
    );
  }

  const coupons = ((data ?? []) as CouponRow[]).map(mapCouponFromRow);
  const overview = buildOffersOverview({ coupons, orderType, subtotal });
  return NextResponse.json({ mode: 'supabase', ...overview }, { status: 200 });
}
