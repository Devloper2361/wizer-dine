import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  normalizeCustomerPhone,
  reconcileReorderItems,
} from '@/src/lib/customerQuickReorder';
import {
  assertTenantFeatureEnabled,
  isTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  checkDistributedRateLimit,
  createRateLimiter,
  getClientIpKey,
} from '@/src/lib/rateLimit';
import { sanitizeOrderId } from '@/src/lib/security';
import {
  mapMenuItemFromRow,
  type MenuItemRow,
} from '@/src/lib/supabaseMappers';
import type { MenuItem, OrderItem } from '@/src/types';

const reorderLimiter = createRateLimiter({
  maxRequests: 30,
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
    prefix: 'cust_reorder',
    maxRequests: 30,
    windowMs: 60 * 1000,
    fallbackLimiter: reorderLimiter,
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

  const orderId = sanitizeOrderId(body.orderId);
  if (!orderId) {
    return noStore({ error: 'Valid order ID is required.', code: 'INVALID_ORDER_ID' }, 400);
  }

  const menuDynamicEnabled = await isTenantFeatureEnabled(restaurantId, 'menu_dynamic');

  const supabaseConfig = readServerSupabaseConfig();
  if (supabaseConfig) {
    try {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const [{ data: profileData, error: profileErr }, { data: menuRows, error: menuErr }] =
        await Promise.all([
          supabase.rpc('get_customer_quick_profile', {
            p_restaurant_id: restaurantId,
            p_customer_phone: phone,
          }),
          supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
        ]);

      if (profileErr || menuErr) {
        return noStore({ error: 'Unable to reconcile reorder.', code: 'REORDER_FAILED' }, 500);
      }

      const recentOrders = Array.isArray((profileData as { recentOrders?: unknown })?.recentOrders)
        ? ((profileData as { recentOrders: Array<{ id: string; items: OrderItem[] }> }).recentOrders)
        : [];
      const targetOrder = recentOrders.find((o) => o.id === orderId);
      if (!targetOrder) {
        return noStore({ error: 'Past order not found for this phone number.', code: 'ORDER_NOT_FOUND' }, 404);
      }

      const liveMenuItems: MenuItem[] = ((menuRows ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);
      const result = reconcileReorderItems(targetOrder.items ?? [], liveMenuItems, {
        menuDynamicEnabled,
        restaurantId,
      });

      return noStore({
        orderId,
        ...result,
        mode: 'supabase',
      });
    } catch {
      return noStore({ error: 'Unable to reconcile reorder.', code: 'SERVER_ERROR' }, 500);
    }
  }

  // Local Prototype Mode
  const seed = createSeedData();
  const order = seed.orders.find((o) => o.id === orderId);
  if (!order) {
    return noStore({ error: 'Past order not found.', code: 'ORDER_NOT_FOUND' }, 404);
  }
  if (order.restaurantId !== restaurantId) {
    return noStore(
      { error: 'This order belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      403
    );
  }
  if (normalizeCustomerPhone(order.customerPhone) !== phone) {
    return noStore(
      { error: 'Past order not found for this phone number.', code: 'ORDER_NOT_FOUND' },
      404
    );
  }

  const result = reconcileReorderItems(order.items, seed.menuItems, {
    menuDynamicEnabled,
    restaurantId,
  });

  return noStore({
    orderId: order.id,
    ...result,
    mode: 'local',
  });
}
