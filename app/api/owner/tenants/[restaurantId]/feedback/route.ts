import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  computeFeedbackMetrics,
  getLocalFeedbackList,
  getLocalFeedbackSettings,
  normalizeFeedbackThreshold,
} from '@/src/lib/feedbackShield';
import {
  mapCustomerFeedbackFromRow,
  type CustomerFeedbackRow,
} from '@/src/lib/supabaseMappers';
import { sanitizeText } from '@/src/lib/security';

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

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'feedback_shield');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const filter = sanitizeText(req.nextUrl.searchParams.get('filter') || 'all', 24).toLowerCase();

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const allFeedback = getLocalFeedbackList(restaurantId, 'all');
    const filtered = getLocalFeedbackList(restaurantId, filter);
    const metrics = computeFeedbackMetrics(allFeedback);
    const settings = getLocalFeedbackSettings(restaurantId);
    return NextResponse.json(
      {
        mode: 'local',
        restaurantId,
        feedback: filtered,
        metrics,
        settings,
      },
      { status: 200 }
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

  const { data: staffRows, error: staffErr } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);

  if (staffErr || !staffRows) {
    return NextResponse.json(
      { error: 'Could not verify staff permissions.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const isAuthorized = staffRows.some(
    (s) => s.role === 'super_admin' || s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return NextResponse.json(
      { error: 'Forbidden for this restaurant.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const [fbRes, restRes] = await Promise.all([
    supabase
      .from('customer_feedback')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false }),
    supabase
      .from('restaurants')
      .select('google_review_url, feedback_positive_threshold, feedback_shield_enabled')
      .eq('id', restaurantId)
      .maybeSingle(),
  ]);

  if (fbRes.error) {
    return NextResponse.json(
      { error: fbRes.error.message, code: 'FETCH_FAILED' },
      { status: 400 }
    );
  }

  const allFeedback = ((fbRes.data ?? []) as CustomerFeedbackRow[]).map(
    mapCustomerFeedbackFromRow
  );
  const metrics = computeFeedbackMetrics(allFeedback);

  const filtered = allFeedback.filter((f) => {
    switch (filter) {
      case 'private':
        return f.routingAction === 'private_manager';
      case 'open':
        return f.routingAction === 'private_manager' && f.resolutionStatus !== 'resolved';
      case 'resolved':
        return f.routingAction === 'private_manager' && f.resolutionStatus === 'resolved';
      case 'positive':
        return f.routingAction === 'google_review';
      default:
        return true;
    }
  });

  const rest = restRes.data as {
    google_review_url?: string | null;
    feedback_positive_threshold?: number | null;
    feedback_shield_enabled?: boolean | null;
  } | null;

  return NextResponse.json(
    {
      mode: 'supabase',
      restaurantId,
      feedback: filtered,
      metrics,
      settings: {
        googleReviewUrl: rest?.google_review_url ?? '',
        feedbackPositiveThreshold: normalizeFeedbackThreshold(
          rest?.feedback_positive_threshold
        ),
        feedbackShieldEnabled: rest?.feedback_shield_enabled !== false,
      },
    },
    { status: 200 }
  );
}
