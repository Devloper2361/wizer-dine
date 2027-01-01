import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  normalizeCustomerPhone,
  toggleLocalFavorite,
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
import { sanitizeText } from '@/src/lib/security';

const favToggleLimiter = createRateLimiter({
  maxRequests: 40,
  windowMs: 60 * 1000,
});

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawId } = await context.params;
  const restaurantId = (rawId || '').trim();
  if (!isValidTenantId(restaurantId)) {
    return noStore({ error: 'Invalid restaurant ID.', code: 'INVALID_RESTAURANT_ID' }, 400);
  }

  // Enforce customer_quick_reorder feature flag FIRST
  const gate = await assertTenantFeatureEnabled(restaurantId, 'customer_quick_reorder');
  if (!gate.allowed) {
    return gate.response;
  }

  const rl = await checkDistributedRateLimit({
    key: `${getClientIpKey(req.headers)}:${restaurantId}`,
    prefix: 'cust_fav_toggle',
    maxRequests: 40,
    windowMs: 60 * 1000,
    fallbackLimiter: favToggleLimiter,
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

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return noStore({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return noStore({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' }, 400);
  }

  const phone = normalizeCustomerPhone(body.phone ?? body.customerPhone);
  if (!phone) {
    return noStore(
      { error: 'Please enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' },
      400
    );
  }

  const menuItemId = sanitizeText(body.menuItemId, 80);
  if (!menuItemId) {
    return noStore({ error: 'Menu item ID is required.', code: 'INVALID_MENU_ITEM' }, 400);
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (supabaseConfig) {
    try {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.rpc('toggle_customer_favorite', {
        p_restaurant_id: restaurantId,
        p_customer_phone: phone,
        p_menu_item_id: menuItemId,
      });
      if (error) {
        const msg = error.message || '';
        if (msg.includes('TENANT_SCOPE_VIOLATION')) {
          return noStore(
            { error: 'This dish does not belong to this restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
            403
          );
        }
        return noStore({ error: 'Dish not found.', code: 'MENU_ITEM_NOT_FOUND' }, 404);
      }
      const payload = (data ?? {}) as Record<string, unknown>;
      return noStore({
        favorited: Boolean(payload.favorited),
        favoriteItemIds: Array.isArray(payload.favoriteItemIds) ? payload.favoriteItemIds : [],
        mode: 'supabase',
      });
    } catch {
      return noStore({ error: 'Unable to update favourite.', code: 'SERVER_ERROR' }, 500);
    }
  }

  // Local Prototype Mode
  const seed = createSeedData();
  const menuItem = seed.menuItems.find((m) => m.id === menuItemId);
  if (!menuItem) {
    return noStore({ error: 'Menu item not found.', code: 'MENU_ITEM_NOT_FOUND' }, 404);
  }
  if (menuItem.restaurantId !== restaurantId) {
    return noStore(
      { error: 'This dish belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      403
    );
  }

  const result = toggleLocalFavorite(createSeedData, {
    restaurantId,
    customerPhone: phone,
    menuItemId,
  });

  return noStore({
    ...result,
    mode: 'local',
  });
}
