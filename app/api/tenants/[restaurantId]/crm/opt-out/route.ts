import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  isValidIndianPhone,
  normalizeIndianPhone,
  setLocalWhatsappOptIn,
} from '@/src/lib/crmEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { createRateLimiter, sanitizeText } from '@/src/lib/security';

const optOutFallbackLimiter = createRateLimiter({
  maxRequests: 10,
  windowMs: 10 * 60 * 1000,
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawId } = await context.params;
  const restaurantId = sanitizeText(rawId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const limit = await checkDistributedRateLimit({
    key: `${getClientIpKey(req.headers)}:${restaurantId}`,
    prefix: 'crm_optout',
    maxRequests: 10,
    windowMs: 10 * 60 * 1000,
    fallbackLimiter: optOutFallbackLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' },
      { status: 429 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'crm_customer_db');
  if (!featureGate.allowed) {
    return featureGate.response;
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
  const phone = normalizeIndianPhone(String(body.phone ?? ''));
  if (!isValidIndianPhone(phone)) {
    return NextResponse.json(
      { error: 'Please enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    setLocalWhatsappOptIn({
      restaurantId,
      customerPhone: phone,
      whatsappOptIn: false,
    });
    // Uniform response prevents phone-number enumeration
    return NextResponse.json({ optedOut: true }, { status: 200 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceRoleKey) {
    const adminClient = createClient(supabaseConfig.url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const now = new Date().toISOString();
    await adminClient
      .from('customer_crm_profiles')
      .upsert(
        {
          restaurant_id: restaurantId,
          customer_phone: phone,
          whatsapp_opt_in: false,
          whatsapp_opt_out_at: now,
          updated_at: now,
        },
        { onConflict: 'restaurant_id,customer_phone' }
      );
  }

  // Uniform response prevents phone-number enumeration
  return NextResponse.json({ optedOut: true }, { status: 200 });
}
