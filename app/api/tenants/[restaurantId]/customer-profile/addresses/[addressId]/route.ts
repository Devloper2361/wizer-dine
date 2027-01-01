import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  deleteLocalSavedAddress,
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
import { sanitizeText } from '@/src/lib/security';

const addressDeleteLimiter = createRateLimiter({
  maxRequests: 25,
  windowMs: 60 * 1000,
});

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; addressId: string }> }
) {
  const { restaurantId: rawId, addressId: rawAddressId } = await context.params;
  const restaurantId = (rawId || '').trim();
  const addressId = sanitizeText(rawAddressId, 80);

  if (!isValidTenantId(restaurantId)) {
    return noStore({ error: 'Invalid restaurant ID.', code: 'INVALID_RESTAURANT_ID' }, 400);
  }
  if (!addressId) {
    return noStore({ error: 'Invalid address ID.', code: 'INVALID_ADDRESS_ID' }, 400);
  }

  // Enforce customer_quick_reorder feature flag FIRST
  const gate = await assertTenantFeatureEnabled(restaurantId, 'customer_quick_reorder');
  if (!gate.allowed) {
    return gate.response;
  }

  const rl = await checkDistributedRateLimit({
    key: `${getClientIpKey(req.headers)}:${restaurantId}`,
    prefix: 'cust_addr_del',
    maxRequests: 25,
    windowMs: 60 * 1000,
    fallbackLimiter: addressDeleteLimiter,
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

  const phone = normalizeCustomerPhone(req.nextUrl.searchParams.get('phone'));
  if (!phone) {
    return noStore(
      { error: 'Please provide a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' },
      400
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (supabaseConfig) {
    try {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.rpc('delete_customer_saved_address', {
        p_restaurant_id: restaurantId,
        p_customer_phone: phone,
        p_address_id: addressId,
      });
      if (error) {
        const msg = error.message || '';
        if (msg.includes('TENANT_SCOPE_VIOLATION')) {
          return noStore(
            { error: 'Cannot delete an address belonging to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
            403
          );
        }
        return noStore({ error: 'Saved address not found.', code: 'ADDRESS_NOT_FOUND' }, 404);
      }
      const payload = (data ?? {}) as Record<string, unknown>;
      return noStore({
        deleted: true,
        savedAddresses: Array.isArray(payload.savedAddresses) ? payload.savedAddresses : [],
        mode: 'supabase',
      });
    } catch {
      return noStore({ error: 'Unable to delete address.', code: 'SERVER_ERROR' }, 500);
    }
  }

  const res = deleteLocalSavedAddress(createSeedData, {
    restaurantId,
    customerPhone: phone,
    addressId,
  });
  if (!res.ok) {
    return noStore({ error: res.error, code: res.code }, res.status);
  }

  return noStore({
    deleted: true,
    savedAddresses: res.addresses,
    mode: 'local',
  });
}
