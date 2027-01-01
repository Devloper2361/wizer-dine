import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createRateLimiter, sanitizeText } from '@/src/lib/security';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { assertTenantFeatureEnabled, isValidTenantId } from '@/src/lib/featureGuard';
import { readServerSupabaseConfig } from '@/src/lib/supabase';
import {
  getLocalFeedbackById,
  trackLocalGoogleClick,
} from '@/src/lib/feedbackShield';

const CLICK_LIMIT_MAX = 30;
const CLICK_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const clickLimiter = createRateLimiter({
  maxRequests: CLICK_LIMIT_MAX,
  windowMs: CLICK_LIMIT_WINDOW_MS,
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ feedbackId: string }> }
) {
  const limit = await checkDistributedRateLimit({
    key: getClientIpKey(req.headers),
    prefix: 'feedback_google_click',
    maxRequests: CLICK_LIMIT_MAX,
    windowMs: CLICK_LIMIT_WINDOW_MS,
    fallbackLimiter: clickLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests.', code: 'RATE_LIMITED' },
      { status: 429 }
    );
  }

  const { feedbackId: rawFeedbackId } = await context.params;
  const feedbackId = sanitizeText(rawFeedbackId, 100);
  if (!feedbackId) {
    return NextResponse.json(
      { error: 'Invalid feedbackId.', code: 'INVALID_FEEDBACK_ID' },
      { status: 400 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

  const restaurantId = sanitizeText(body.restaurantId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Valid restaurantId is required.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'feedback_shield');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const existing = getLocalFeedbackById(feedbackId);
    if (!existing) {
      return NextResponse.json(
        { error: 'Feedback entry not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    const tracked = trackLocalGoogleClick(feedbackId, restaurantId);
    if (!tracked.ok) {
      const status =
        tracked.code === 'TENANT_SCOPE_VIOLATION'
          ? 403
          : tracked.code === 'NOT_FOUND'
            ? 404
            : 400;
      return NextResponse.json(
        {
          error:
            tracked.code === 'TENANT_SCOPE_VIOLATION'
              ? 'Feedback does not belong to this restaurant.'
              : 'This feedback entry is not eligible for Google Review redirect tracking.',
          code: tracked.code,
        },
        { status }
      );
    }
    return NextResponse.json({ mode: 'local', tracked: true }, { status: 200 });
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.rpc('track_public_feedback_google_click', {
    p_feedback_id: feedbackId,
    p_restaurant_id: restaurantId,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not track review click.', code: 'TRACK_FAILED' },
      { status: 400 }
    );
  }

  const result = data as { ok?: boolean; code?: string } | null;
  if (!result || result.ok === false) {
    return NextResponse.json(
      {
        error: 'Feedback entry is not eligible for Google Review tracking.',
        code: result?.code || 'FEEDBACK_NOT_ELIGIBLE',
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ mode: 'supabase', tracked: true }, { status: 200 });
}
