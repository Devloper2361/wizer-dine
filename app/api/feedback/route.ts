import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  constantTimeEquals,
  createRateLimiter,
  sanitizeCustomerName,
  sanitizeFeedbackComment,
  sanitizeIndianPhone,
  sanitizeOrderId,
  sanitizeText,
} from '@/src/lib/security';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { readServerSupabaseConfig } from '@/src/lib/supabase';
import {
  checkBillingAllowsPublicWrites,
  getLocalBillingState,
} from '@/src/lib/impersonation';
import { assertTenantFeatureEnabled, isValidTenantId } from '@/src/lib/featureGuard';
import {
  addLocalFeedback,
  classifyFeedbackRating,
  getLocalFeedbackSettings,
  getSafeGoogleReviewUrl,
  normalizeFeedbackThreshold,
  sanitizeFeedbackTags,
  validateFeedbackOrderScopeLocal,
} from '@/src/lib/feedbackShield';

// Sliding-window rate limiter: max 10 feedback submissions per IP/session per 10 minutes
const FEEDBACK_RATE_LIMIT_MAX = 10;
const FEEDBACK_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const feedbackRateLimiter = createRateLimiter({
  maxRequests: FEEDBACK_RATE_LIMIT_MAX,
  windowMs: FEEDBACK_RATE_LIMIT_WINDOW_MS,
});

export async function POST(req: NextRequest) {
  const limit = await checkDistributedRateLimit({
    key: getClientIpKey(req.headers),
    prefix: 'feedback',
    maxRequests: FEEDBACK_RATE_LIMIT_MAX,
    windowMs: FEEDBACK_RATE_LIMIT_WINDOW_MS,
    fallbackLimiter: feedbackRateLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many feedback submissions. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(limit.retryAfterSeconds),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 16 * 1024) {
      return NextResponse.json(
        { error: 'Feedback payload is too large.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Not an object');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid feedback payload.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const restaurantId = sanitizeText(body.restaurantId, 80);
  const rawOrderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const orderId = rawOrderId ? sanitizeOrderId(rawOrderId) : '';
  const orderToken = sanitizeText(body.orderToken ?? body.publicBillToken, 120);
  const rawRating = Number(body.rating);
  if (
    !restaurantId ||
    !isValidTenantId(restaurantId) ||
    !Number.isFinite(rawRating) ||
    !Number.isInteger(rawRating) ||
    rawRating < 1 ||
    rawRating > 5
  ) {
    return NextResponse.json(
      {
        error: 'Please provide a valid restaurantId and an integer rating from 1 to 5.',
        code: 'INVALID_FEEDBACK',
      },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    // Module #6: Preserve TENANT_BILLING_SUSPENDED kill-switch BEFORE feature flag check
    const localBilling = getLocalBillingState(restaurantId);
    const billingCheck = checkBillingAllowsPublicWrites(localBilling.billingStatus);
    if (!billingCheck.allowed) {
      return billingCheck.response;
    }

    // Module #17: Strictly enforce feedback_shield feature flag
    const featureGate = await assertTenantFeatureEnabled(restaurantId, 'feedback_shield');
    if (!featureGate.allowed) {
      return featureGate.response;
    }

    // Cross-tenant orderId protection
    const orderScope = validateFeedbackOrderScopeLocal(restaurantId, orderId);
    if (!orderScope.allowed) {
      return NextResponse.json(
        {
          error: 'This order does not belong to the specified restaurant.',
          code: 'TENANT_SCOPE_VIOLATION',
        },
        { status: 403 }
      );
    }

    const settings = getLocalFeedbackSettings(restaurantId);
    // Compute routingAction strictly server-side — ignore any client-supplied routingAction
    const routingAction = classifyFeedbackRating(
      rawRating,
      settings.feedbackPositiveThreshold
    );
    const safeTags = sanitizeFeedbackTags(body.tags, routingAction);
    const safeComment = sanitizeFeedbackComment(body.comment).slice(0, 500);
    const safeName = sanitizeCustomerName(body.customerName || 'Guest');
    const safePhone = sanitizeIndianPhone(body.customerPhone);
    const saved = addLocalFeedback({
      restaurantId,
      orderId,
      customerName: safeName,
      customerPhone: safePhone,
      rating: rawRating,
      comment: safeComment,
      tags: safeTags,
      routingAction,
    });

    const safeReviewUrl =
      routingAction === 'google_review'
        ? getSafeGoogleReviewUrl(settings.googleReviewUrl) || null
        : null;

    return NextResponse.json(
      {
        mode: 'local',
        feedbackId: saved.id,
        rating: saved.rating,
        routingAction,
        googleReviewUrl: safeReviewUrl,
        thankYouMessage:
          routingAction === 'google_review'
            ? 'Thank you for rating us so highly! Would you mind sharing your love on Google Reviews?'
            : 'Thank you for sharing this privately with our manager. We will review it right away.',
        feedback: saved,
        sanitized: {
          restaurantId: saved.restaurantId,
          orderId: saved.orderId,
          customerName: saved.customerName,
          customerPhone: saved.customerPhone,
          rating: saved.rating,
          comment: saved.comment,
        },
      },
      {
        status: 201,
        headers: { 'X-RateLimit-Remaining': String(limit.remaining) },
      }
    );
  }

  // Cloud Mode
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: restRow } = await supabase
    .from('restaurants')
    .select('id, billing_status, google_review_url, feedback_positive_threshold')
    .eq('id', restaurantId)
    .maybeSingle();

  if (restRow) {
    const cloudBillingCheck = checkBillingAllowsPublicWrites(
      (restRow as { billing_status?: string | null }).billing_status
    );
    if (!cloudBillingCheck.allowed) {
      return cloudBillingCheck.response;
    }
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'feedback_shield');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  // Verify orderId belongs to this restaurant when supplied
  if (orderId) {
    const { data: orderRow } = await supabase
      .from('orders')
      .select('id, restaurant_id, public_bill_token')
      .eq('id', orderId)
      .maybeSingle();
    if (orderRow) {
      const ord = orderRow as {
        id: string;
        restaurant_id: string;
        public_bill_token?: string | null;
      };
      if (ord.restaurant_id !== restaurantId) {
        return NextResponse.json(
          {
            error: 'This order does not belong to the specified restaurant.',
            code: 'TENANT_SCOPE_VIOLATION',
          },
          { status: 403 }
        );
      }
      if (
        orderToken &&
        ord.public_bill_token &&
        !constantTimeEquals(orderToken, ord.public_bill_token)
      ) {
        return NextResponse.json(
          {
            error: 'Order verification token mismatch.',
            code: 'TENANT_SCOPE_VIOLATION',
          },
          { status: 403 }
        );
      }
    }
  }

  const threshold = normalizeFeedbackThreshold(
    (restRow as { feedback_positive_threshold?: number | null } | null)
      ?.feedback_positive_threshold
  );
  const routingAction = classifyFeedbackRating(rawRating, threshold);
  const safeTags = sanitizeFeedbackTags(body.tags, routingAction);
  const safeComment = sanitizeFeedbackComment(body.comment).slice(0, 500);
  const safeName = sanitizeCustomerName(body.customerName || 'Guest');
  const safePhone = sanitizeIndianPhone(body.customerPhone);
  const id = `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const createdAt = new Date().toISOString();

  // Save via SECURITY DEFINER RPC (strict server-derived routing_action) with safe fallback
  const rpcRes = await supabase.rpc('submit_public_feedback', {
    p_id: id,
    p_restaurant_id: restaurantId,
    p_order_id: orderId,
    p_customer_name: safeName,
    p_customer_phone: safePhone,
    p_rating: rawRating,
    p_comment: safeComment,
    p_tags: safeTags,
  });

  if (rpcRes.error) {
    const { error: insertErr } = await supabase.from('customer_feedback').insert({
      id,
      restaurant_id: restaurantId,
      order_id: orderId,
      customer_name: safeName,
      customer_phone: safePhone,
      rating: rawRating,
      comment: safeComment,
      tags: safeTags,
      routing_action: routingAction,
      resolution_status: routingAction === 'google_review' ? 'resolved' : 'open',
      manager_note: '',
      google_click_tracked: false,
      resolved_at: routingAction === 'google_review' ? createdAt : null,
      updated_at: createdAt,
      created_at: createdAt,
    });
    if (insertErr) {
      return NextResponse.json(
        { error: insertErr.message || 'Could not save feedback.', code: 'FEEDBACK_REJECTED' },
        { status: 400 }
      );
    }
  } else {
    const rpcPayload = rpcRes.data as { ok?: boolean; code?: string } | null;
    if (rpcPayload && rpcPayload.ok === false) {
      const status = rpcPayload.code === 'TENANT_BILLING_SUSPENDED' ? 403 : 400;
      return NextResponse.json(
        { error: 'Feedback could not be accepted.', code: rpcPayload.code || 'FEEDBACK_REJECTED' },
        { status }
      );
    }
  }

  const safeReviewUrl =
    routingAction === 'google_review'
      ? getSafeGoogleReviewUrl(
          (restRow as { google_review_url?: string | null } | null)?.google_review_url
        ) || null
      : null;

  return NextResponse.json(
    {
      mode: 'supabase',
      feedbackId: id,
      rating: rawRating,
      routingAction,
      googleReviewUrl: safeReviewUrl,
      thankYouMessage:
        routingAction === 'google_review'
          ? 'Thank you for rating us so highly! Would you mind sharing your love on Google Reviews?'
          : 'Thank you for sharing this privately with our manager. We will review it right away.',
      feedback: {
        id,
        restaurantId,
        orderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: rawRating,
        comment: safeComment,
        tags: safeTags,
        routingAction,
        resolutionStatus: routingAction === 'google_review' ? 'resolved' : 'open',
        managerNote: '',
        googleClickTracked: false,
        resolvedAt: routingAction === 'google_review' ? createdAt : null,
        resolvedBy: null,
        updatedAt: createdAt,
        createdAt,
      },
    },
    {
      status: 201,
      headers: { 'X-RateLimit-Remaining': String(limit.remaining) },
    }
  );
}
