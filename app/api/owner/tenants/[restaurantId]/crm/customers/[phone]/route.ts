import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  buildCustomer360,
  getLocalCrmCampaigns,
  getLocalCrmProfiles,
  isValidIndianPhone,
  normalizeIndianPhone,
  sanitizeCrmNotes,
  sanitizeCrmTags,
  upsertLocalCrmProfile,
} from '@/src/lib/crmEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import {
  mapCrmWinbackCampaignFromRow,
  mapCustomerCrmProfileFromRow,
  mapCustomerFavoriteFromRow,
  mapCustomerFeedbackFromRow,
  mapCustomerSavedAddressFromRow,
  mapLoyaltyTransactionFromRow,
  mapMenuItemFromRow,
  mapOrderFromRow,
  type CrmWinbackCampaignRow,
  type CustomerCrmProfileRow,
  type CustomerFavoriteRow,
  type CustomerFeedbackRow,
  type CustomerSavedAddressRow,
  type LoyaltyTransactionRow,
  type MenuItemRow,
  type OrderRow,
} from '@/src/lib/supabaseMappers';
import type { OrderType } from '@/src/types';

async function authorizeStaff(req: NextRequest, restaurantId: string) {
  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) return { mode: 'local' as const, supabase: null };

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      error: NextResponse.json(
        { error: 'Authentication required.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      error: NextResponse.json(
        { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const { data: staffRows } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);

  const isAuthorized = (staffRows ?? []).some(
    (s) => s.role === 'super_admin' || s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return {
      error: NextResponse.json({ error: 'Forbidden.', code: 'FORBIDDEN' }, { status: 403 }),
    };
  }

  return { mode: 'supabase' as const, supabase };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; phone: string }> }
) {
  const { restaurantId: rawId, phone: rawPhone } = await context.params;
  const restaurantId = sanitizeText(rawId, 80);
  const phone = normalizeIndianPhone(rawPhone);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }
  if (!isValidIndianPhone(phone)) {
    return NextResponse.json(
      { error: 'Invalid Indian mobile number.', code: 'INVALID_PHONE' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'crm_customer_db');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'crm:view', {
    resource: 'crm:customer360',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  const auth = await authorizeStaff(req, restaurantId);
  if ('error' in auth && auth.error) return auth.error;

  if (auth.mode === 'local' || !auth.supabase) {
    const seed = createSeedData();
    const customer360 = buildCustomer360({
      restaurantId,
      customerPhone: phone,
      orders: seed.orders,
      profiles: getLocalCrmProfiles(restaurantId),
      favorites: seed.customerFavorites ?? [],
      addresses: seed.customerSavedAddresses ?? [],
      loyaltyTransactions: seed.loyaltyTransactions ?? [],
      feedback: seed.customerFeedback ?? [],
      campaigns: getLocalCrmCampaigns(restaurantId),
      menuItems: seed.menuItems,
    });
    if (!customer360) {
      return NextResponse.json(
        { error: 'Customer not found.', code: 'CUSTOMER_NOT_FOUND' },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { mode: 'local', customer360 },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const supabase = auth.supabase;
  const [ordersRes, profilesRes, favsRes, addrsRes, loyaltyRes, feedbackRes, campaignsRes, menuRes] =
    await Promise.all([
      supabase.from('orders').select('*').eq('restaurant_id', restaurantId).eq('customer_phone', phone),
      supabase
        .from('customer_crm_profiles')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('customer_phone', phone),
      supabase
        .from('customer_favorites')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('customer_phone', phone),
      supabase
        .from('customer_saved_addresses')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('customer_phone', phone),
      supabase
        .from('loyalty_transactions')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('customer_phone', phone),
      supabase
        .from('customer_feedback')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('customer_phone', phone),
      supabase.from('crm_winback_campaigns').select('*').eq('restaurant_id', restaurantId),
      supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
    ]);

  const customer360 = buildCustomer360({
    restaurantId,
    customerPhone: phone,
    orders: ((ordersRes.data ?? []) as OrderRow[]).map(mapOrderFromRow),
    profiles: ((profilesRes.data ?? []) as CustomerCrmProfileRow[]).map(mapCustomerCrmProfileFromRow),
    favorites: ((favsRes.data ?? []) as CustomerFavoriteRow[]).map(mapCustomerFavoriteFromRow),
    addresses: ((addrsRes.data ?? []) as CustomerSavedAddressRow[]).map(mapCustomerSavedAddressFromRow),
    loyaltyTransactions: ((loyaltyRes.data ?? []) as LoyaltyTransactionRow[]).map(mapLoyaltyTransactionFromRow),
    feedback: ((feedbackRes.data ?? []) as CustomerFeedbackRow[]).map(mapCustomerFeedbackFromRow),
    campaigns: ((campaignsRes.data ?? []) as CrmWinbackCampaignRow[]).map(mapCrmWinbackCampaignFromRow),
    menuItems: ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow),
  });

  if (!customer360) {
    return NextResponse.json(
      { error: 'Customer not found.', code: 'CUSTOMER_NOT_FOUND' },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', customer360 },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; phone: string }> }
) {
  const { restaurantId: rawId, phone: rawPhone } = await context.params;
  const restaurantId = sanitizeText(rawId, 80);
  const phone = normalizeIndianPhone(rawPhone);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }
  if (!isValidIndianPhone(phone)) {
    return NextResponse.json(
      { error: 'Invalid Indian mobile number.', code: 'INVALID_PHONE' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'crm_customer_db');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'crm:edit', {
    resource: 'crm:customer360:update',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  const auth = await authorizeStaff(req, restaurantId);
  if ('error' in auth && auth.error) return auth.error;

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

  const displayName =
    typeof body.displayName === 'string' ? sanitizeText(body.displayName, 80) : undefined;
  const tags = Array.isArray(body.tags) ? sanitizeCrmTags(body.tags) : undefined;
  const notes = typeof body.notes === 'string' ? sanitizeCrmNotes(body.notes) : undefined;
  const whatsappOptIn =
    typeof body.whatsappOptIn === 'boolean' ? body.whatsappOptIn : undefined;
  const preferredOrderType: OrderType | null | undefined =
    body.preferredOrderType === 'delivery' ||
    body.preferredOrderType === 'pickup' ||
    body.preferredOrderType === 'dine_in'
      ? body.preferredOrderType
      : body.preferredOrderType === null
        ? null
        : undefined;

  if (auth.mode === 'local' || !auth.supabase) {
    const profile = upsertLocalCrmProfile({
      restaurantId,
      customerPhone: phone,
      displayName,
      tags,
      notes,
      whatsappOptIn,
      preferredOrderType,
    });
    return NextResponse.json({ mode: 'local', profile }, { status: 200 });
  }

  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    restaurant_id: restaurantId,
    customer_phone: phone,
    updated_at: now,
  };
  if (displayName !== undefined) payload.display_name = displayName;
  if (tags !== undefined) payload.tags = tags;
  if (notes !== undefined) payload.notes = notes;
  if (preferredOrderType !== undefined) payload.preferred_order_type = preferredOrderType;
  if (whatsappOptIn !== undefined) {
    payload.whatsapp_opt_in = whatsappOptIn;
    if (whatsappOptIn) {
      payload.whatsapp_opt_in_at = now;
      payload.whatsapp_opt_out_at = null;
    } else {
      payload.whatsapp_opt_out_at = now;
    }
  }

  const { data: upserted, error: upsertErr } = await auth.supabase
    .from('customer_crm_profiles')
    .upsert(payload, { onConflict: 'restaurant_id,customer_phone' })
    .select('*')
    .single();

  if (upsertErr || !upserted) {
    return NextResponse.json(
      { error: upsertErr?.message || 'Could not save CRM profile.', code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      mode: 'supabase',
      profile: mapCustomerCrmProfileFromRow(upserted as CustomerCrmProfileRow),
    },
    { status: 200 }
  );
}
