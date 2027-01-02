import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  aggregateTenantCrmCustomers,
  buildCrmCustomersCsv,
  getLocalCrmProfiles,
  RFM_SEGMENTS,
} from '@/src/lib/crmEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import {
  mapCustomerCrmProfileFromRow,
  mapCustomerFavoriteFromRow,
  mapCustomerFeedbackFromRow,
  mapCustomerSavedAddressFromRow,
  mapLoyaltyTransactionFromRow,
  mapOrderFromRow,
  type CustomerCrmProfileRow,
  type CustomerFavoriteRow,
  type CustomerFeedbackRow,
  type CustomerSavedAddressRow,
  type LoyaltyTransactionRow,
  type OrderRow,
} from '@/src/lib/supabaseMappers';
import type { RfmSegment } from '@/src/types';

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

  const segParam = sanitizeText(req.nextUrl.searchParams.get('segment') ?? 'all', 24).toLowerCase();
  const segmentFilter: RfmSegment | 'all' = RFM_SEGMENTS.includes(segParam as RfmSegment)
    ? (segParam as RfmSegment)
    : 'all';
  const optInParam = sanitizeText(req.nextUrl.searchParams.get('optIn') ?? 'all', 24).toLowerCase();

  const supabaseConfig = readServerSupabaseConfig();
  let csv = '';
  let slug = restaurantId.replace(/[^a-z0-9-_]/gi, '-');

  if (!supabaseConfig) {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    slug = restaurant.slug;
    const { customers: allCustomers } = aggregateTenantCrmCustomers({
      restaurantId,
      orders: seed.orders,
      profiles: getLocalCrmProfiles(restaurantId),
      favorites: seed.customerFavorites ?? [],
      addresses: seed.customerSavedAddresses ?? [],
      loyaltyTransactions: seed.loyaltyTransactions ?? [],
      feedback: seed.customerFeedback ?? [],
    });
    const filtered = allCustomers.filter((c) => {
      if (segmentFilter !== 'all' && c.segment !== segmentFilter) return false;
      if (optInParam === 'opted_in' && !c.whatsappOptIn) return false;
      if (optInParam === 'opted_out' && c.whatsappOptIn) return false;
      return true;
    });
    csv = buildCrmCustomersCsv(filtered);
  } else {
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

    const [ordersRes, profilesRes, favsRes, addrsRes, loyaltyRes, feedbackRes] =
      await Promise.all([
        supabase.from('orders').select('*').eq('restaurant_id', restaurantId),
        supabase.from('customer_crm_profiles').select('*').eq('restaurant_id', restaurantId),
        supabase.from('customer_favorites').select('*').eq('restaurant_id', restaurantId),
        supabase.from('customer_saved_addresses').select('*').eq('restaurant_id', restaurantId),
        supabase.from('loyalty_transactions').select('*').eq('restaurant_id', restaurantId),
        supabase.from('customer_feedback').select('*').eq('restaurant_id', restaurantId),
      ]);

    const { customers: allCustomers } = aggregateTenantCrmCustomers({
      restaurantId,
      orders: ((ordersRes.data ?? []) as OrderRow[]).map(mapOrderFromRow),
      profiles: ((profilesRes.data ?? []) as CustomerCrmProfileRow[]).map(mapCustomerCrmProfileFromRow),
      favorites: ((favsRes.data ?? []) as CustomerFavoriteRow[]).map(mapCustomerFavoriteFromRow),
      addresses: ((addrsRes.data ?? []) as CustomerSavedAddressRow[]).map(mapCustomerSavedAddressFromRow),
      loyaltyTransactions: ((loyaltyRes.data ?? []) as LoyaltyTransactionRow[]).map(mapLoyaltyTransactionFromRow),
      feedback: ((feedbackRes.data ?? []) as CustomerFeedbackRow[]).map(mapCustomerFeedbackFromRow),
    });

    const filtered = allCustomers.filter((c) => {
      if (segmentFilter !== 'all' && c.segment !== segmentFilter) return false;
      if (optInParam === 'opted_in' && !c.whatsappOptIn) return false;
      if (optInParam === 'opted_out' && c.whatsappOptIn) return false;
      return true;
    });
    csv = buildCrmCustomersCsv(filtered);
  }

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}-crm-customers.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
