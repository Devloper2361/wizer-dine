import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  aggregateTenantCrmCustomers,
  buildWhatsappCampaignUrl,
  createLocalWinbackCampaign,
  getLocalCrmCampaigns,
  getLocalCrmProfiles,
  renderWinbackMessage,
  RFM_SEGMENTS,
} from '@/src/lib/crmEngine';
import { normalizeCouponCode } from '@/src/lib/couponsEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import {
  mapCrmWinbackCampaignFromRow,
  mapCrmWinbackCampaignToInsertRow,
  mapCustomerCrmProfileFromRow,
  mapOrderFromRow,
  type CrmWinbackCampaignRow,
  type CustomerCrmProfileRow,
  type OrderRow,
} from '@/src/lib/supabaseMappers';
import type { CrmWinbackChannel, RfmSegment } from '@/src/types';

export async function GET(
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

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'crm_customer_db');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'crm:view', {
    resource: 'crm:winback',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    return NextResponse.json(
      { mode: 'local', campaigns: getLocalCrmCampaigns(restaurantId) },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json(
      { error: 'Authentication required.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return NextResponse.json(
      { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }
  const { data: staffRows } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);
  const isAuthorized = (staffRows ?? []).some(
    (s) => s.role === 'super_admin' || s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return NextResponse.json({ error: 'Forbidden.', code: 'FORBIDDEN' }, { status: 403 });
  }

  const { data: rows } = await supabase
    .from('crm_winback_campaigns')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false });

  return NextResponse.json(
    {
      mode: 'supabase',
      campaigns: ((rows ?? []) as CrmWinbackCampaignRow[]).map(mapCrmWinbackCampaignFromRow),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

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

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'crm_customer_db');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'crm:edit', {
    resource: 'crm:winback:create',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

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

  const name = sanitizeText(body.name, 120);
  const messageTemplate = String(body.messageTemplate ?? '').trim().slice(0, 1000);
  const rawSeg = sanitizeText(body.targetSegment ?? 'at_risk', 24).toLowerCase();
  const targetSegment: RfmSegment | 'all' =
    rawSeg === 'all' || RFM_SEGMENTS.includes(rawSeg as RfmSegment)
      ? (rawSeg as RfmSegment | 'all')
      : 'at_risk';
  const channel: CrmWinbackChannel = body.channel === 'sms' ? 'sms' : 'whatsapp';
  const couponCode =
    typeof body.couponCode === 'string' && body.couponCode.trim()
      ? normalizeCouponCode(body.couponCode)
      : '';

  if (!name || !messageTemplate) {
    return NextResponse.json(
      { error: 'Campaign name and message template are required.', code: 'INVALID_CAMPAIGN' },
      { status: 400 }
    );
  }

  // Strictly enforce coupons_auto_discounts when attaching a promo code
  if (couponCode) {
    const couponGate = await assertTenantFeatureEnabled(restaurantId, 'coupons_auto_discounts');
    if (!couponGate.allowed) {
      return couponGate.response;
    }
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

    if (couponCode) {
      const matchingTenantCoupon = (seed.coupons ?? []).find(
        (c) => c.restaurantId === restaurantId && normalizeCouponCode(c.code) === couponCode
      );
      if (!matchingTenantCoupon) {
        const crossTenantCoupon = (seed.coupons ?? []).find(
          (c) => c.restaurantId !== restaurantId && normalizeCouponCode(c.code) === couponCode
        );
        if (crossTenantCoupon) {
          return NextResponse.json(
            {
              error: 'That coupon code belongs to another restaurant.',
              code: 'TENANT_SCOPE_VIOLATION',
            },
            { status: 403 }
          );
        }
      }
    }

    const { customers } = aggregateTenantCrmCustomers({
      restaurantId,
      orders: seed.orders,
      profiles: getLocalCrmProfiles(restaurantId),
    });

    const targeted = customers.filter(
      (c) => targetSegment === 'all' || c.segment === targetSegment
    );
    const eligible = targeted.filter((c) => c.whatsappOptIn);
    const excludedOptOutCount = targeted.length - eligible.length;

    const recipients = eligible.map((c) => {
      const message = renderWinbackMessage({
        template: messageTemplate,
        customerName: c.name,
        restaurantName: restaurant.name,
        couponCode: couponCode || null,
      });
      return {
        phone: c.phone,
        name: c.name,
        message,
        whatsappUrl: buildWhatsappCampaignUrl({ phone: c.phone, message }),
      };
    });

    const campaign = createLocalWinbackCampaign({
      restaurantId,
      name,
      targetSegment,
      channel,
      couponCode: couponCode || null,
      messageTemplate,
      recipientCount: recipients.length,
      excludedOptOutCount,
      recipientPhones: recipients.map((r) => r.phone),
      createdBy: 'owner',
    });

    return NextResponse.json(
      { mode: 'local', campaign, recipients },
      { status: 201 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json(
      { error: 'Authentication required.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return NextResponse.json(
      { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }
  const { data: staffRows } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);
  const isAuthorized = (staffRows ?? []).some(
    (s) => s.role === 'super_admin' || s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return NextResponse.json({ error: 'Forbidden.', code: 'FORBIDDEN' }, { status: 403 });
  }

  if (couponCode) {
    const { data: couponRow } = await supabase
      .from('coupons')
      .select('id, restaurant_id, code')
      .eq('code', couponCode)
      .maybeSingle();
    if (couponRow && couponRow.restaurant_id !== restaurantId) {
      return NextResponse.json(
        {
          error: 'That coupon code belongs to another restaurant.',
          code: 'TENANT_SCOPE_VIOLATION',
        },
        { status: 403 }
      );
    }
  }

  const [restRes, ordersRes, profilesRes] = await Promise.all([
    supabase.from('restaurants').select('name').eq('id', restaurantId).maybeSingle(),
    supabase.from('orders').select('*').eq('restaurant_id', restaurantId),
    supabase.from('customer_crm_profiles').select('*').eq('restaurant_id', restaurantId),
  ]);

  const restaurantName = String(restRes.data?.name || 'our restaurant');
  const { customers } = aggregateTenantCrmCustomers({
    restaurantId,
    orders: ((ordersRes.data ?? []) as OrderRow[]).map(mapOrderFromRow),
    profiles: ((profilesRes.data ?? []) as CustomerCrmProfileRow[]).map(mapCustomerCrmProfileFromRow),
  });

  const targeted = customers.filter(
    (c) => targetSegment === 'all' || c.segment === targetSegment
  );
  const eligible = targeted.filter((c) => c.whatsappOptIn);
  const excludedOptOutCount = targeted.length - eligible.length;

  const recipients = eligible.map((c) => {
    const message = renderWinbackMessage({
      template: messageTemplate,
      customerName: c.name,
      restaurantName,
      couponCode: couponCode || null,
    });
    return {
      phone: c.phone,
      name: c.name,
      message,
      whatsappUrl: buildWhatsappCampaignUrl({ phone: c.phone, message }),
    };
  });

  const now = new Date().toISOString();
  const campaignObj = {
    id: `camp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    restaurantId,
    name,
    targetSegment,
    channel,
    couponCode: couponCode || null,
    messageTemplate,
    recipientCount: recipients.length,
    excludedOptOutCount,
    createdBy: userData.user.email || userData.user.id,
    createdAt: now,
  };

  const { data: inserted, error: insertErr } = await supabase
    .from('crm_winback_campaigns')
    .insert(mapCrmWinbackCampaignToInsertRow(campaignObj))
    .select('*')
    .single();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: insertErr?.message || 'Could not record win-back campaign.', code: 'INSERT_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      mode: 'supabase',
      campaign: mapCrmWinbackCampaignFromRow(inserted as CrmWinbackCampaignRow),
      recipients,
    },
    { status: 201 }
  );
}
