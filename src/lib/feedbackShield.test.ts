import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  buildWhatsAppApologyUrl,
  classifyFeedbackRating,
  computeFeedbackMetrics,
  resetLocalFeedbackStore,
  sanitizeFeedbackTags,
  validateGoogleReviewUrl,
} from './feedbackShield';
import { resetLocalTenantFeatures } from './featureGuard';
import { setLocalBillingState } from './impersonation';
import { PATCH as adminFeaturesPatch } from '../../app/api/admin/tenants/[restaurantId]/features/route';
import { POST as feedbackPost } from '../../app/api/feedback/route';
import { POST as googleClickPost } from '../../app/api/feedback/[feedbackId]/google-click/route';
import { GET as ownerFeedbackGet } from '../../app/api/owner/tenants/[restaurantId]/feedback/route';
import { PATCH as ownerFeedbackPatch } from '../../app/api/owner/tenants/[restaurantId]/feedback/[feedbackId]/route';
import { PATCH as ownerFeedbackSettingsPatch } from '../../app/api/owner/tenants/[restaurantId]/feedback-settings/route';

const TENANT_A = 'rest_spice_route';
const TENANT_B = 'rest_brew_crumb';

let ipCounter = 1;
function makeIpHeaders(): Record<string, string> {
  ipCounter += 1;
  return {
    'content-type': 'application/json',
    'x-forwarded-for': `198.51.100.${(ipCounter % 240) + 1}`,
  };
}

async function setFeatureOverride(restaurantId: string, enabled: boolean | null) {
  const req = new NextRequest(
    `http://localhost:3000/api/admin/tenants/${restaurantId}/features`,
    {
      method: 'PATCH',
      headers: makeIpHeaders(),
      body: JSON.stringify({ overrides: { feedback_shield: enabled } }),
    }
  );
  const res = await adminFeaturesPatch(req, {
    params: Promise.resolve({ restaurantId }),
  });
  assert.equal(res.status, 200);
}

describe('Module #17: Private Feedback Shield & Google Review Booster', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalFeedbackStore();
    setLocalBillingState(TENANT_A, { billingStatus: 'active' });
    setLocalBillingState(TENANT_B, { billingStatus: 'active' });
  });

  it('validates Google Review URLs strictly against open-redirect and XSS vectors', () => {
    assert.deepEqual(validateGoogleReviewUrl(''), { valid: true, url: '' });
    assert.equal(
      validateGoogleReviewUrl('https://g.page/r/spice-route-kitchen-demo/review').valid,
      true
    );
    assert.equal(
      validateGoogleReviewUrl('https://maps.app.goo.gl/abc123XYZ').valid,
      true
    );
    assert.equal(
      validateGoogleReviewUrl('https://search.google.com/local/writereview?placeid=ChIJ123')
        .valid,
      true
    );

    const invalidCases = [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://search.google.com/local/writereview?placeid=123',
      'https://evil.com/review',
      'https://g.page.evil.com/review',
      'https://user:pass@g.page/r/demo/review',
      'https://g.page/r/demo review',
    ];
    for (const badUrl of invalidCases) {
      const check = validateGoogleReviewUrl(badUrl);
      assert.equal(check.valid, false, `Should reject: ${badUrl}`);
      if (!check.valid) {
        assert.equal(check.code, 'INVALID_GOOGLE_REVIEW_URL');
      }
    }
  });

  it('classifies ratings server-side, sanitizes tags, and builds WhatsApp apology URLs', () => {
    assert.equal(classifyFeedbackRating(1, 4), 'private_manager');
    assert.equal(classifyFeedbackRating(3, 4), 'private_manager');
    assert.equal(classifyFeedbackRating(4, 4), 'google_review');
    assert.equal(classifyFeedbackRating(5, 4), 'google_review');
    assert.equal(classifyFeedbackRating(4, 5), 'private_manager');
    assert.equal(classifyFeedbackRating(5, 5), 'google_review');

    const cleanedNeg = sanitizeFeedbackTags(
      ['Cold Food', 'Cold Food', 'Fake Hack Tag', 'Late Delivery'],
      'private_manager'
    );
    assert.deepEqual(cleanedNeg, ['Cold Food', 'Late Delivery']);

    const waUrl = buildWhatsAppApologyUrl('9876543210', 'Spice Route', 'ORD-1105');
    assert.ok(waUrl.startsWith('https://wa.me/919876543210?text='));
    assert.ok(waUrl.includes('ORD-1105'));
  });

  it('enforces feature flag 403 FEATURE_DISABLED across all Feedback Shield routes and preserves data on soft-disable', async () => {
    // Turn feedback_shield OFF for TENANT_A
    await setFeatureOverride(TENANT_A, false);

    // 1. POST /api/feedback
    const fbRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({
          restaurantId: TENANT_A,
          orderId: 'ORD-1104',
          rating: 5,
          comment: 'Great!',
        }),
      })
    );
    assert.equal(fbRes.status, 403);
    assert.equal(((await fbRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    // 2. POST /api/feedback/[feedbackId]/google-click
    const clickRes = await googleClickPost(
      new NextRequest('http://localhost:3000/api/feedback/fb_sr_1/google-click', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({ restaurantId: TENANT_A }),
      }),
      { params: Promise.resolve({ feedbackId: 'fb_sr_1' }) }
    );
    assert.equal(clickRes.status, 403);
    assert.equal(((await clickRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    // 3. GET /api/owner/tenants/[restaurantId]/feedback
    const listOffRes = await ownerFeedbackGet(
      new NextRequest(`http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback`, {
        method: 'GET',
      }),
      { params: Promise.resolve({ restaurantId: TENANT_A }) }
    );
    assert.equal(listOffRes.status, 403);

    // 4. PATCH /api/owner/tenants/[restaurantId]/feedback/[feedbackId]
    const patchOffRes = await ownerFeedbackPatch(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback/fb_sr_2`,
        {
          method: 'PATCH',
          headers: makeIpHeaders(),
          body: JSON.stringify({ resolutionStatus: 'resolved' }),
        }
      ),
      { params: Promise.resolve({ restaurantId: TENANT_A, feedbackId: 'fb_sr_2' }) }
    );
    assert.equal(patchOffRes.status, 403);

    // 5. PATCH /api/owner/tenants/[restaurantId]/feedback-settings
    const settingsOffRes = await ownerFeedbackSettingsPatch(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback-settings`,
        {
          method: 'PATCH',
          headers: makeIpHeaders(),
          body: JSON.stringify({ feedbackPositiveThreshold: 5 }),
        }
      ),
      { params: Promise.resolve({ restaurantId: TENANT_A }) }
    );
    assert.equal(settingsOffRes.status, 403);

    // Turn feedback_shield back ON and confirm seeded data is completely intact
    await setFeatureOverride(TENANT_A, null);
    const listOnRes = await ownerFeedbackGet(
      new NextRequest(`http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback`, {
        method: 'GET',
      }),
      { params: Promise.resolve({ restaurantId: TENANT_A }) }
    );
    assert.equal(listOnRes.status, 200);
    const listJson = (await listOnRes.json()) as {
      feedback: Array<{ id: string }>;
      metrics: { totalCount: number; privateCount: number; positiveCount: number };
      settings: { googleReviewUrl: string };
    };
    assert.equal(listJson.feedback.length, 4);
    assert.equal(listJson.metrics.privateCount, 1);
    assert.equal(listJson.metrics.positiveCount, 3);
    assert.ok(listJson.settings.googleReviewUrl.includes('g.page'));
  });

  it('preserves Module #6 TENANT_BILLING_SUSPENDED enforcement on POST /api/feedback', async () => {
    setLocalBillingState(TENANT_A, { billingStatus: 'suspended', suspendedReason: 'Test hold' });
    const res = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({
          restaurantId: TENANT_A,
          orderId: 'ORD-1104',
          rating: 2,
          comment: 'Late',
        }),
      })
    );
    assert.equal(res.status, 403);
    const json = (await res.json()) as { code?: string };
    assert.equal(json.code, 'TENANT_BILLING_SUSPENDED');
  });

  it('enforces server-side routing integrity (ignores spoofed routingAction) and threshold=5', async () => {
    // 1. Spoofed 2★ claiming google_review must still be routed privately with null URL
    const lowRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({
          restaurantId: TENANT_A,
          orderId: 'ORD-1105',
          customerName: 'Vikram',
          customerPhone: '9876543210',
          rating: 2,
          routingAction: 'google_review',
          tags: ['Cold Food', 'Invalid Tag'],
          comment: 'Arrived lukewarm.',
        }),
      })
    );
    assert.equal(lowRes.status, 201);
    const lowJson = (await lowRes.json()) as {
      feedbackId: string;
      routingAction: string;
      googleReviewUrl: string | null;
      feedback: { tags: string[] };
    };
    assert.equal(lowJson.routingAction, 'private_manager');
    assert.equal(lowJson.googleReviewUrl, null);
    assert.deepEqual(lowJson.feedback.tags, ['Cold Food']);

    // Tracking Google click on a private 2★ entry must fail
    const badClickRes = await googleClickPost(
      new NextRequest(
        `http://localhost:3000/api/feedback/${lowJson.feedbackId}/google-click`,
        {
          method: 'POST',
          headers: makeIpHeaders(),
          body: JSON.stringify({ restaurantId: TENANT_A }),
        }
      ),
      { params: Promise.resolve({ feedbackId: lowJson.feedbackId }) }
    );
    assert.equal(badClickRes.status, 400);

    // 2. Reject invalid Google Review URL in settings PATCH
    const badUrlRes = await ownerFeedbackSettingsPatch(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback-settings`,
        {
          method: 'PATCH',
          headers: makeIpHeaders(),
          body: JSON.stringify({ googleReviewUrl: 'https://evil.com/fake-review' }),
        }
      ),
      { params: Promise.resolve({ restaurantId: TENANT_A }) }
    );
    assert.equal(badUrlRes.status, 400);
    assert.equal(
      ((await badUrlRes.json()) as { code?: string }).code,
      'INVALID_GOOGLE_REVIEW_URL'
    );

    // 3. Update threshold to 5 and verify 4★ routes privately, 5★ routes to Google
    const threshRes = await ownerFeedbackSettingsPatch(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback-settings`,
        {
          method: 'PATCH',
          headers: makeIpHeaders(),
          body: JSON.stringify({
            googleReviewUrl: 'https://search.google.com/local/writereview?placeid=demo_sr',
            feedbackPositiveThreshold: 5,
          }),
        }
      ),
      { params: Promise.resolve({ restaurantId: TENANT_A }) }
    );
    assert.equal(threshRes.status, 200);

    const fourStarRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({
          restaurantId: TENANT_A,
          rating: 4,
          comment: 'Very good overall.',
        }),
      })
    );
    const fourJson = (await fourStarRes.json()) as {
      routingAction: string;
      googleReviewUrl: string | null;
    };
    assert.equal(fourJson.routingAction, 'private_manager');
    assert.equal(fourJson.googleReviewUrl, null);

    const fiveStarRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({
          restaurantId: TENANT_A,
          rating: 5,
          tags: ['Delicious Food'],
          comment: 'Absolutely amazing!',
        }),
      })
    );
    const fiveJson = (await fiveStarRes.json()) as {
      feedbackId: string;
      routingAction: string;
      googleReviewUrl: string | null;
    };
    assert.equal(fiveJson.routingAction, 'google_review');
    assert.equal(
      fiveJson.googleReviewUrl,
      'https://search.google.com/local/writereview?placeid=demo_sr'
    );

    // Track click on 5★ entry succeeds
    const goodClickRes = await googleClickPost(
      new NextRequest(
        `http://localhost:3000/api/feedback/${fiveJson.feedbackId}/google-click`,
        {
          method: 'POST',
          headers: makeIpHeaders(),
          body: JSON.stringify({ restaurantId: TENANT_A }),
        }
      ),
      { params: Promise.resolve({ feedbackId: fiveJson.feedbackId }) }
    );
    assert.equal(goodClickRes.status, 200);
    assert.equal(((await goodClickRes.json()) as { tracked?: boolean }).tracked, true);
  });

  it('prevents cross-tenant order spoofing and cross-tenant owner feedback edits', async () => {
    // ORD-2104 belongs to TENANT_B (rest_brew_crumb)
    const spoofOrderRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: makeIpHeaders(),
        body: JSON.stringify({
          restaurantId: TENANT_A,
          orderId: 'ORD-2104',
          rating: 1,
          comment: 'Spoof attempt',
        }),
      })
    );
    assert.equal(spoofOrderRes.status, 403);
    assert.equal(
      ((await spoofOrderRes.json()) as { code?: string }).code,
      'TENANT_SCOPE_VIOLATION'
    );

    // Owner of TENANT_A trying to resolve TENANT_B's fb_bc_3
    const crossPatchRes = await ownerFeedbackPatch(
      new NextRequest(
        `http://localhost:3000/api/owner/tenants/${TENANT_A}/feedback/fb_bc_3`,
        {
          method: 'PATCH',
          headers: makeIpHeaders(),
          body: JSON.stringify({ resolutionStatus: 'resolved' }),
        }
      ),
      { params: Promise.resolve({ restaurantId: TENANT_A, feedbackId: 'fb_bc_3' }) }
    );
    assert.equal(crossPatchRes.status, 403);
    assert.equal(
      ((await crossPatchRes.json()) as { code?: string }).code,
      'TENANT_SCOPE_VIOLATION'
    );

    // Check KPI computation
    const metrics = computeFeedbackMetrics([
      {
        id: '1',
        restaurantId: TENANT_A,
        orderId: 'ORD-1',
        customerName: 'A',
        customerPhone: '',
        rating: 2,
        comment: '',
        routingAction: 'private_manager',
        resolutionStatus: 'resolved',
        createdAt: new Date().toISOString(),
      },
      {
        id: '2',
        restaurantId: TENANT_A,
        orderId: 'ORD-2',
        customerName: 'B',
        customerPhone: '',
        rating: 5,
        comment: '',
        routingAction: 'google_review',
        googleClickTracked: true,
        createdAt: new Date().toISOString(),
      },
    ]);
    assert.equal(metrics.averageRating, 3.5);
    assert.equal(metrics.resolutionRatePercent, 100);
    assert.equal(metrics.googleClicksCount, 1);
  });
});
