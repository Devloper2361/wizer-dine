import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  normalizeCustomerPhone,
  upsertLocalSavedAddress,
  validateSavedAddressInput,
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

const addressWriteLimiter = createRateLimiter({
  maxRequests: 25,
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
    prefix: 'cust_addr_post',
    maxRequests: 25,
    windowMs: 60 * 1000,
    fallbackLimiter: addressWriteLimiter,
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

  const check = validateSavedAddressInput({
    label: body.label,
    addressLine: body.addressLine ?? body.address_line,
    landmark: body.landmark,
    pincode: body.pincode,
    isDefault: body.isDefault ?? body.is_default,
  });
  if (!check.ok) {
    return noStore({ error: check.error, code: check.code }, 400);
  }

  const addressId = sanitizeText(body.id ?? body.addressId, 80) || undefined;

  const supabaseConfig = readServerSupabaseConfig();
  if (supabaseConfig) {
    try {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.rpc('upsert_customer_saved_address', {
        p_restaurant_id: restaurantId,
        p_customer_phone: phone,
        p_address_id: addressId ?? null,
        p_label: check.value.label,
        p_address_line: check.value.addressLine,
        p_landmark: check.value.landmark,
        p_pincode: check.value.pincode,
        p_is_default: check.value.isDefault ?? null,
      });
      if (error) {
        const msg = error.message || '';
        if (msg.includes('TENANT_SCOPE_VIOLATION')) {
          return noStore(
            { error: 'Cannot modify an address belonging to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
            403
          );
        }
        if (msg.includes('MAX_ADDRESSES_REACHED')) {
          return noStore(
            { error: 'You can save up to 5 addresses per restaurant.', code: 'MAX_ADDRESSES_REACHED' },
            400
          );
        }
        if (msg.includes('ADDRESS_NOT_FOUND')) {
          return noStore({ error: 'Saved address not found.', code: 'ADDRESS_NOT_FOUND' }, 404);
        }
        return noStore({ error: 'Could not save address.', code: 'SAVE_ADDRESS_FAILED' }, 400);
      }
      const payload = (data ?? {}) as Record<string, unknown>;
      const list = Array.isArray(payload.savedAddresses) ? payload.savedAddresses : [];
      const savedId = String(payload.savedAddressId ?? '');
      const address =
        list.find((a) => (a as { id?: string })?.id === savedId) ?? list[0] ?? null;
      return noStore({ address, savedAddresses: list, mode: 'supabase' }, addressId ? 200 : 201);
    } catch {
      return noStore({ error: 'Unable to save address.', code: 'SERVER_ERROR' }, 500);
    }
  }

  // Local Prototype Mode
  const seed = createSeedData();
  if (!seed.restaurants.some((r) => r.id === restaurantId)) {
    return noStore({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, 404);
  }

  const res = upsertLocalSavedAddress(createSeedData, {
    id: addressId,
    restaurantId,
    customerPhone: phone,
    label: check.value.label,
    addressLine: check.value.addressLine,
    landmark: check.value.landmark,
    pincode: check.value.pincode,
    isDefault: check.value.isDefault,
  });

  if (!res.ok) {
    return noStore({ error: res.error, code: res.code }, res.status);
  }

  return noStore(
    {
      address: res.address,
      savedAddresses: res.addresses,
      mode: 'local',
    },
    addressId ? 200 : 201
  );
}
