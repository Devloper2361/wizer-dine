import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  buildSanitizedOrderSummaries,
  listLocalFavoriteItemIds,
  listLocalSavedAddresses,
  normalizeCustomerPhone,
} from '@/src/lib/customerQuickReorder';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  checkDistributedRateLimit,
  createRateLimiter,
  getClientIpKey,
} from '@/src/lib/rateLimit';

const profileReadLimiter = createRateLimiter({
  maxRequests: 40,
  windowMs: 60 * 1000,
});

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawId } = await context.params;
  const restaurantId = (rawId || '').trim();
  if (!isValidTenantId(restaurantId)) {
    return noStore({ error: 'Invalid restaurant ID.', code: 'INVALID_RESTAURANT_ID' }, 400);
  }

  // Enforce customer_quick_reorder feature flag FIRST (strict soft-disable)
  const gate = await assertTenantFeatureEnabled(restaurantId, 'customer_quick_reorder');
  if (!gate.allowed) {
    return gate.response;
  }

  const rl = await checkDistributedRateLimit({
    key: `${getClientIpKey(req.headers)}:${restaurantId}`,
    prefix: 'cust_profile_get',
    maxRequests: 40,
    windowMs: 60 * 1000,
    fallbackLimiter: profileReadLimiter,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again shortly.', code: 'RATE_LIMITED' },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds), 'Cache-Control': 'no-store' },
      }
    );
  }

  const rawPhone = req.nextUrl.searchParams.get('phone');
  const phone = normalizeCustomerPhone(rawPhone);
  if (!phone) {
    return noStore(
      { error: 'Please enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' },
      400
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (supabaseConfig) {
    try {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.rpc('get_customer_quick_profile', {
        p_restaurant_id: restaurantId,
        p_customer_phone: phone,
      });
      if (error || !data) {
        return noStore(
          { error: 'Unable to load customer profile right now.', code: 'PROFILE_LOOKUP_FAILED' },
          500
        );
      }
      const payload = data as Record<string, unknown>;
      return noStore({
        phone,
        recentOrders: Array.isArray(payload.recentOrders) ? payload.recentOrders : [],
        savedAddresses: Array.isArray(payload.savedAddresses) ? payload.savedAddresses : [],
        favoriteItemIds: Array.isArray(payload.favoriteItemIds) ? payload.favoriteItemIds : [],
        mode: 'supabase',
      });
    } catch {
      return noStore({ error: 'Unable to load customer profile.', code: 'SERVER_ERROR' }, 500);
    }
  }

  // Local Prototype Mode
  const seed = createSeedData();
  const restaurant = seed.restaurants.find((r) => r.id === restaurantId);
  if (!restaurant) {
    return noStore({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, 404);
  }

  const recentOrders = buildSanitizedOrderSummaries(seed.orders, restaurantId, phone, 3);
  const savedAddresses = listLocalSavedAddresses(createSeedData, restaurantId, phone);
  const favoriteItemIds = listLocalFavoriteItemIds(createSeedData, restaurantId, phone);

  return noStore({
    phone,
    recentOrders,
    savedAddresses,
    favoriteItemIds,
    mode: 'local',
  });
}
