import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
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
  const orderId = sanitizeOrderId(body.orderId);
  const rating = Number(body.rating);
  if (!restaurantId || !orderId || !Number.isFinite(rating)) {
    return NextResponse.json(
      { error: 'Missing required feedback fields.', code: 'INVALID_FEEDBACK' },
      { status: 400 }
    );
  }

  const clampedRating = Math.max(1, Math.min(5, Math.round(rating)));
  const sanitized = {
    restaurantId,
    orderId,
    customerName: sanitizeCustomerName(body.customerName),
    customerPhone: sanitizeIndianPhone(body.customerPhone),
    rating: clampedRating,
    comment: sanitizeFeedbackComment(body.comment),
  };

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const localBilling = getLocalBillingState(restaurantId);
    const billingCheck = checkBillingAllowsPublicWrites(localBilling.billingStatus);
    if (!billingCheck.allowed) {
      return billingCheck.response;
    }
    return NextResponse.json(
      { mode: 'local', sanitized },
      {
        status: 200,
        headers: { 'X-RateLimit-Remaining': String(limit.remaining) },
      }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: restRow } = await supabase
    .from('restaurants')
    .select('id, billing_status')
    .eq('id', sanitized.restaurantId)
    .maybeSingle();
  if (restRow) {
    const cloudBillingCheck = checkBillingAllowsPublicWrites(
      (restRow as { billing_status?: string | null }).billing_status
    );
    if (!cloudBillingCheck.allowed) {
      return cloudBillingCheck.response;
    }
  }

  if (clampedRating <= 3) {
    const id = `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = new Date().toISOString();
    const { error } = await supabase.from('customer_feedback').insert({
      id,
      restaurant_id: sanitized.restaurantId,
      order_id: sanitized.orderId,
      customer_name: sanitized.customerName,
      customer_phone: sanitized.customerPhone,
      rating: sanitized.rating,
      comment: sanitized.comment,
      created_at: createdAt,
    });
    if (error) {
      return NextResponse.json(
        { error: error.message || 'Could not save feedback.', code: 'FEEDBACK_REJECTED' },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { mode: 'supabase', feedback: { id, createdAt, ...sanitized } },
      {
        status: 201,
        headers: { 'X-RateLimit-Remaining': String(limit.remaining) },
      }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', sanitized },
    {
      status: 200,
      headers: { 'X-RateLimit-Remaining': String(limit.remaining) },
    }
  );
}
