import { createSeedData } from '@/src/data/seed';
import {
  sanitizeCustomerName,
  sanitizeFeedbackComment,
  sanitizeIndianPhone,
  sanitizeOrderId,
  sanitizeText,
} from '@/src/lib/security';
import type {
  CustomerFeedback,
  FeedbackMetrics,
  FeedbackPositiveThreshold,
  FeedbackResolutionStatus,
  FeedbackRoutingAction,
  FeedbackShieldSettings,
} from '@/src/types';

export const FEEDBACK_NEGATIVE_TAGS = [
  'Cold Food',
  'Late Delivery',
  'Missing Item',
  'Packaging Issue',
  'Taste / Spice Level',
  'Wrong Order',
  'Small Portion',
  'Staff Service',
] as const;

export const FEEDBACK_POSITIVE_TAGS = [
  'Delicious Food',
  'Fast Delivery',
  'Great Packaging',
  'Hot & Fresh',
  'Friendly Staff',
  'Good Value',
  'Easy Ordering',
] as const;

const NEGATIVE_TAG_SET = new Set<string>(FEEDBACK_NEGATIVE_TAGS);
const POSITIVE_TAG_SET = new Set<string>(FEEDBACK_POSITIVE_TAGS);

const TRUSTED_GOOGLE_REVIEW_HOSTS = new Set<string>([
  'g.page',
  'maps.app.goo.gl',
  'search.google.com',
  'google.com',
  'www.google.com',
  'maps.google.com',
  'goo.gl',
]);

export function normalizeFeedbackThreshold(
  value: unknown
): FeedbackPositiveThreshold {
  const num = Number(value);
  return num === 5 ? 5 : 4;
}

export function normalizeFeedbackResolutionStatus(
  value: unknown
): FeedbackResolutionStatus {
  if (value === 'acknowledged' || value === 'resolved' || value === 'open') {
    return value;
  }
  return 'open';
}

export function normalizeFeedbackRoutingAction(
  value: unknown,
  rating = 5,
  threshold: FeedbackPositiveThreshold = 4
): FeedbackRoutingAction {
  if (value === 'private_manager' || value === 'google_review') {
    return value;
  }
  return classifyFeedbackRating(rating, threshold);
}

/**
 * Classifies a star rating strictly on the server against the restaurant's threshold.
 */
export function classifyFeedbackRating(
  rating: number,
  threshold: FeedbackPositiveThreshold = 4
): FeedbackRoutingAction {
  const safeThreshold = normalizeFeedbackThreshold(threshold);
  const clamped = Math.max(1, Math.min(5, Math.round(Number(rating) || 0)));
  return clamped >= safeThreshold ? 'google_review' : 'private_manager';
}

export type GoogleReviewUrlValidationResult =
  | { valid: true; url: string }
  | { valid: false; error: string; code: 'INVALID_GOOGLE_REVIEW_URL' };

/**
 * Open-redirect hardened validator for Google Review redirect URLs.
 * Allows empty string (unset) or strict HTTPS URLs pointing to trusted Google review hosts.
 */
export function validateGoogleReviewUrl(
  rawUrl: unknown
): GoogleReviewUrlValidationResult {
  if (rawUrl === undefined || rawUrl === null) {
    return { valid: true, url: '' };
  }
  if (typeof rawUrl !== 'string') {
    return {
      valid: false,
      error: 'Google Review link must be a valid HTTPS URL.',
      code: 'INVALID_GOOGLE_REVIEW_URL',
    };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, url: '' };
  }
  if (trimmed.length > 500 || /\s/.test(trimmed)) {
    return {
      valid: false,
      error: 'Google Review link cannot contain spaces or exceed 500 characters.',
      code: 'INVALID_GOOGLE_REVIEW_URL',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Please enter a valid HTTPS Google Review link (e.g., https://g.page/... or https://search.google.com/local/writereview?placeid=...).',
      code: 'INVALID_GOOGLE_REVIEW_URL',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Google Review link must use https:// for diner safety.',
      code: 'INVALID_GOOGLE_REVIEW_URL',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: 'Google Review link cannot include embedded credentials.',
      code: 'INVALID_GOOGLE_REVIEW_URL',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!TRUSTED_GOOGLE_REVIEW_HOSTS.has(host)) {
    return {
      valid: false,
      error:
        'Only official Google Review hosts are allowed (g.page, maps.app.goo.gl, search.google.com, maps.google.com, google.com, goo.gl).',
      code: 'INVALID_GOOGLE_REVIEW_URL',
    };
  }

  return { valid: true, url: parsed.toString() };
}

/**
 * Safe helper that returns the validated HTTPS Google Review URL or empty string.
 */
export function getSafeGoogleReviewUrl(rawUrl: unknown): string {
  const result = validateGoogleReviewUrl(rawUrl);
  return result.valid ? result.url : '';
}

/**
 * Filters feedback tags to the strict allowlist matching the routing action, max 5 unique.
 */
export function sanitizeFeedbackTags(
  rawTags: unknown,
  routingAction: FeedbackRoutingAction
): string[] {
  if (!Array.isArray(rawTags)) return [];
  const allowlist =
    routingAction === 'google_review' ? POSITIVE_TAG_SET : NEGATIVE_TAG_SET;
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!allowlist.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    clean.push(trimmed);
    if (clean.length >= 5) break;
  }
  return clean;
}

/**
 * Sanitizes a manager internal resolution note (max 400 chars).
 */
export function sanitizeManagerNote(input: unknown): string {
  if (typeof input !== 'string') return '';
  return sanitizeText(input.replace(/\r\n/g, '\n'), 400);
}

/**
 * Computes aggregated KPI metrics for a restaurant's Feedback Shield inbox.
 */
export function computeFeedbackMetrics(
  rows: CustomerFeedback[]
): FeedbackMetrics {
  const totalCount = rows.length;
  if (totalCount === 0) {
    return {
      totalCount: 0,
      averageRating: 0,
      privateCount: 0,
      openPrivateCount: 0,
      resolvedPrivateCount: 0,
      positiveCount: 0,
      googleClicksCount: 0,
      resolutionRatePercent: 100,
    };
  }

  let ratingSum = 0;
  let privateCount = 0;
  let openPrivateCount = 0;
  let resolvedPrivateCount = 0;
  let positiveCount = 0;
  let googleClicksCount = 0;

  for (const row of rows) {
    const rating = Math.max(1, Math.min(5, Number(row.rating) || 0));
    ratingSum += rating;
    const action = normalizeFeedbackRoutingAction(row.routingAction, rating, 4);
    const status = normalizeFeedbackResolutionStatus(row.resolutionStatus);

    if (action === 'private_manager') {
      privateCount += 1;
      if (status === 'resolved') {
        resolvedPrivateCount += 1;
      } else {
        openPrivateCount += 1;
      }
    } else {
      positiveCount += 1;
      if (row.googleClickTracked) {
        googleClicksCount += 1;
      }
    }
  }

  const averageRating = Math.round((ratingSum / totalCount) * 10) / 10;
  const resolutionRatePercent =
    privateCount === 0
      ? 100
      : Math.round((resolvedPrivateCount / privateCount) * 100);

  return {
    totalCount,
    averageRating,
    privateCount,
    openPrivateCount,
    resolvedPrivateCount,
    positiveCount,
    googleClicksCount,
    resolutionRatePercent,
  };
}

/**
 * Builds a pre-filled WhatsApp recovery link for apologizing to a 1-3★ diner.
 */
export function buildWhatsAppApologyUrl(
  phone: string,
  restaurantName: string,
  orderId?: string
): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  const orderRef = orderId ? ` regarding order ${orderId}` : '';
  const message = `Hi! Thank you for sharing your feedback with ${restaurantName}${orderRef}. We are truly sorry your experience wasn't up to our standards. Our manager would love to make it right for you—please reply here so we can help!`;
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}

// -----------------------------------------------------------------------------
// Local Prototype Mode in-memory store (persists across route calls in dev/tests)
// -----------------------------------------------------------------------------

interface LocalFeedbackStoreState {
  feedback: CustomerFeedback[];
  settingsByRestaurant: Record<string, FeedbackShieldSettings>;
}

const GLOBAL_STORE_KEY = '__thalideskLocalFeedbackState';

function buildInitialLocalFeedbackState(): LocalFeedbackStoreState {
  const seed = createSeedData();
  const settingsByRestaurant: Record<string, FeedbackShieldSettings> = {};
  for (const r of seed.restaurants) {
    settingsByRestaurant[r.id] = {
      googleReviewUrl: getSafeGoogleReviewUrl(r.googleReviewUrl ?? ''),
      feedbackPositiveThreshold: normalizeFeedbackThreshold(
        r.feedbackPositiveThreshold
      ),
      feedbackShieldEnabled: r.feedbackShieldEnabled !== false,
    };
  }
  const feedback: CustomerFeedback[] = (seed.customerFeedback ?? []).map((fb) => {
    const restSettings = settingsByRestaurant[fb.restaurantId];
    const threshold = restSettings?.feedbackPositiveThreshold ?? 4;
    const routingAction = normalizeFeedbackRoutingAction(
      fb.routingAction,
      fb.rating,
      threshold
    );
    const resolutionStatus =
      routingAction === 'google_review'
        ? 'resolved'
        : normalizeFeedbackResolutionStatus(fb.resolutionStatus);
    return {
      ...fb,
      tags: sanitizeFeedbackTags(fb.tags, routingAction),
      routingAction,
      resolutionStatus,
      managerNote: sanitizeManagerNote(fb.managerNote),
      googleClickTracked: Boolean(fb.googleClickTracked),
      resolvedAt: fb.resolvedAt ?? null,
      resolvedBy: fb.resolvedBy ?? null,
      updatedAt: fb.updatedAt ?? fb.createdAt,
    };
  });

  return {
    feedback,
    settingsByRestaurant,
  };
}

function getLocalFeedbackState(): LocalFeedbackStoreState {
  const g = globalThis as unknown as Record<string, LocalFeedbackStoreState | undefined>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = buildInitialLocalFeedbackState();
  }
  return g[GLOBAL_STORE_KEY]!;
}

export function resetLocalFeedbackStore(): void {
  const g = globalThis as unknown as Record<string, LocalFeedbackStoreState | undefined>;
  g[GLOBAL_STORE_KEY] = buildInitialLocalFeedbackState();
}

export function getLocalFeedbackSettings(
  restaurantId: string
): FeedbackShieldSettings {
  const state = getLocalFeedbackState();
  const existing = state.settingsByRestaurant[restaurantId];
  if (existing) return { ...existing };
  return {
    googleReviewUrl: '',
    feedbackPositiveThreshold: 4,
    feedbackShieldEnabled: true,
  };
}

export function updateLocalFeedbackSettings(
  restaurantId: string,
  patch: Partial<FeedbackShieldSettings>
): FeedbackShieldSettings {
  const state = getLocalFeedbackState();
  const current = getLocalFeedbackSettings(restaurantId);
  const next: FeedbackShieldSettings = {
    googleReviewUrl:
      patch.googleReviewUrl !== undefined
        ? getSafeGoogleReviewUrl(patch.googleReviewUrl)
        : current.googleReviewUrl,
    feedbackPositiveThreshold:
      patch.feedbackPositiveThreshold !== undefined
        ? normalizeFeedbackThreshold(patch.feedbackPositiveThreshold)
        : current.feedbackPositiveThreshold,
    feedbackShieldEnabled:
      patch.feedbackShieldEnabled !== undefined
        ? Boolean(patch.feedbackShieldEnabled)
        : current.feedbackShieldEnabled,
  };
  state.settingsByRestaurant[restaurantId] = next;
  return { ...next };
}

export function getLocalFeedbackList(
  restaurantId: string,
  filter?: string
): CustomerFeedback[] {
  const state = getLocalFeedbackState();
  const scoped = state.feedback
    .filter((f) => f.restaurantId === restaurantId)
    .sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  if (!filter || filter === 'all') return scoped.map((f) => ({ ...f }));

  return scoped
    .filter((f) => {
      const action = normalizeFeedbackRoutingAction(f.routingAction, f.rating, 4);
      const status = normalizeFeedbackResolutionStatus(f.resolutionStatus);
      switch (filter) {
        case 'private':
          return action === 'private_manager';
        case 'open':
          return action === 'private_manager' && status !== 'resolved';
        case 'resolved':
          return action === 'private_manager' && status === 'resolved';
        case 'positive':
          return action === 'google_review';
        default:
          return true;
      }
    })
    .map((f) => ({ ...f }));
}

export function getLocalFeedbackById(feedbackId: string): CustomerFeedback | null {
  const state = getLocalFeedbackState();
  const found = state.feedback.find((f) => f.id === feedbackId);
  return found ? { ...found } : null;
}

export function addLocalFeedback(input: {
  id?: string;
  restaurantId: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment: string;
  tags?: string[];
  routingAction: FeedbackRoutingAction;
}): CustomerFeedback {
  const state = getLocalFeedbackState();
  const now = new Date().toISOString();
  const id =
    input.id ||
    `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const clampedRating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const entry: CustomerFeedback = {
    id,
    restaurantId: input.restaurantId,
    orderId: sanitizeOrderId(input.orderId),
    customerName: sanitizeCustomerName(input.customerName),
    customerPhone: sanitizeIndianPhone(input.customerPhone),
    rating: clampedRating,
    comment: sanitizeFeedbackComment(input.comment),
    tags: sanitizeFeedbackTags(input.tags, input.routingAction),
    routingAction: input.routingAction,
    resolutionStatus:
      input.routingAction === 'google_review' ? 'resolved' : 'open',
    managerNote: '',
    googleClickTracked: false,
    resolvedAt: input.routingAction === 'google_review' ? now : null,
    resolvedBy: null,
    updatedAt: now,
    createdAt: now,
  };
  state.feedback.unshift(entry);
  return { ...entry };
}

export function updateLocalFeedbackResolution(
  restaurantId: string,
  feedbackId: string,
  patch: {
    resolutionStatus?: FeedbackResolutionStatus;
    managerNote?: string;
    resolvedBy?: string | null;
  }
): { ok: true; feedback: CustomerFeedback } | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION' } {
  const state = getLocalFeedbackState();
  const idx = state.feedback.findIndex((f) => f.id === feedbackId);
  if (idx === -1) return { ok: false, code: 'NOT_FOUND' };
  const current = state.feedback[idx];
  if (current.restaurantId !== restaurantId) {
    return { ok: false, code: 'TENANT_SCOPE_VIOLATION' };
  }

  const now = new Date().toISOString();
  const nextStatus =
    patch.resolutionStatus !== undefined
      ? normalizeFeedbackResolutionStatus(patch.resolutionStatus)
      : normalizeFeedbackResolutionStatus(current.resolutionStatus);
  const nextNote =
    patch.managerNote !== undefined
      ? sanitizeManagerNote(patch.managerNote)
      : current.managerNote ?? '';

  const updated: CustomerFeedback = {
    ...current,
    resolutionStatus: nextStatus,
    managerNote: nextNote,
    resolvedAt: nextStatus === 'resolved' ? current.resolvedAt ?? now : null,
    resolvedBy:
      nextStatus === 'resolved'
        ? patch.resolvedBy ?? current.resolvedBy ?? 'Owner'
        : null,
    updatedAt: now,
  };
  state.feedback[idx] = updated;
  return { ok: true, feedback: { ...updated } };
}

export function trackLocalGoogleClick(
  feedbackId: string,
  restaurantId: string
):
  | { ok: true; feedback: CustomerFeedback }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION' | 'NOT_GOOGLE_REVIEW' } {
  const state = getLocalFeedbackState();
  const idx = state.feedback.findIndex((f) => f.id === feedbackId);
  if (idx === -1) return { ok: false, code: 'NOT_FOUND' };
  const current = state.feedback[idx];
  if (current.restaurantId !== restaurantId) {
    return { ok: false, code: 'TENANT_SCOPE_VIOLATION' };
  }
  const action = normalizeFeedbackRoutingAction(
    current.routingAction,
    current.rating,
    getLocalFeedbackSettings(restaurantId).feedbackPositiveThreshold
  );
  if (action !== 'google_review') {
    return { ok: false, code: 'NOT_GOOGLE_REVIEW' };
  }

  const updated: CustomerFeedback = {
    ...current,
    googleClickTracked: true,
    updatedAt: new Date().toISOString(),
  };
  state.feedback[idx] = updated;
  return { ok: true, feedback: { ...updated } };
}

export function validateFeedbackOrderScopeLocal(
  restaurantId: string,
  orderId: string
): { allowed: true } | { allowed: false; code: 'TENANT_SCOPE_VIOLATION' } {
  if (!orderId) return { allowed: true };
  const seed = createSeedData();
  const matching = seed.orders.find((o) => o.id === orderId);
  if (matching && matching.restaurantId !== restaurantId) {
    return { allowed: false, code: 'TENANT_SCOPE_VIOLATION' };
  }
  return { allowed: true };
}
