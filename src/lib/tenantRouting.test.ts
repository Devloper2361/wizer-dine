import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import { resolveEffectiveFeature } from '@/src/lib/featureFlags';
import {
  mapRestaurantFromRow,
  mapRestaurantPatchToRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';
import {
  TenantScopeError,
  assertTenantScope,
  checkTenantScope,
  resolveTenantByIdOrSlug,
} from '@/src/lib/tenantContext';
import {
  RESERVED_SUBDOMAINS,
  buildStorefrontUrls,
  normalizeHostname,
  resolveTenantHost,
  shouldSkipTenantRewrite,
  validateCustomDomain,
  validateSubdomain,
} from '@/src/lib/tenantRouting';
import { GET as resolveTenantGet } from '@/app/api/tenants/resolve/route';
import { middleware } from '@/middleware';

describe('Module #1: normalizeHostname & Host-Header Injection Protection', () => {
  it('normalizes valid hostnames, strips valid ports, and lowercases cleanly', () => {
    assert.equal(normalizeHostname('Spice-Route.ThaliDesk.IN'), 'spice-route.thalidesk.in');
    assert.equal(normalizeHostname('localhost:3000'), 'localhost');
    assert.equal(normalizeHostname('[::1]:3000'), '::1');
    assert.equal(normalizeHostname('order.spiceroute.in:443'), 'order.spiceroute.in');
  });

  it('rejects host-header injection, traversal, whitespace, commas, and malformed hosts', () => {
    const badInputs = [
      '',
      '   ',
      'evil.com/../../admin',
      'spice-route.thalidesk.in, evil.com',
      'spice-route.thalidesk.in@evil.com',
      'spice-route.thalidesk.in\r\nX-Injected: 1',
      'https://order.spiceroute.in',
      'order.spiceroute.in:99999',
      'order.spiceroute.in:abc',
      'a..b.com',
      '-bad.thalidesk.in',
      'bad-.thalidesk.in',
      'singlelabel',
      'order.spiceroute.in?x=1',
      'order.spiceroute.in#frag',
    ];
    for (const input of badInputs) {
      assert.equal(normalizeHostname(input), null, `Expected null for ${JSON.stringify(input)}`);
    }
  });
});

describe('Module #1: resolveTenantHost routing classification', () => {
  it('identifies valid tenant subdomains and custom domains', () => {
    assert.deepEqual(resolveTenantHost('spice-route.thalidesk.in'), {
      type: 'subdomain',
      hostname: 'spice-route.thalidesk.in',
      value: 'spice-route',
      baseDomain: 'thalidesk.in',
    });
    assert.deepEqual(resolveTenantHost('ORDER.SpiceRoute.IN'), {
      type: 'custom_domain',
      hostname: 'order.spiceroute.in',
      value: 'order.spiceroute.in',
    });
  });

  it('skips all reserved subdomains cleanly', () => {
    for (const reserved of RESERVED_SUBDOMAINS) {
      const res = resolveTenantHost(`${reserved}.thalidesk.in`);
      assert.equal(res.type, 'platform', `Expected reserved subdomain ${reserved} to be platform`);
    }
    assert.equal(resolveTenantHost('a.b.thalidesk.in').type, 'platform');
  });

  it('skips preview, local, hosting provider, and bare root domains', () => {
    const platformHosts = [
      'localhost',
      'localhost:3000',
      '127.0.0.1:3000',
      'thalidesk.in',
      'my-app.vercel.app',
      'ai.studio',
      'wizer-thalidesk.ai.studio',
      'preview.aistudio.google.com',
      'foo.googleusercontent.com',
      'demo.web.app',
      'demo.firebaseapp.com',
      'ais-dev-abc123.asia-southeast1.run.app',
    ];
    for (const host of platformHosts) {
      assert.equal(resolveTenantHost(host).type, 'platform', `Expected ${host} to be platform`);
    }
  });

  it('keeps spice-route.thalidesk.in as subdomain and order.spiceroute.in as custom_domain alongside wizer-thalidesk.ai.studio', () => {
    assert.equal(resolveTenantHost('wizer-thalidesk.ai.studio').type, 'platform');
    assert.equal(resolveTenantHost('wizer-thalidesk.ai.studio:443').type, 'platform');
    assert.equal(resolveTenantHost('wizer-thalidesk.ai.studio.').type, 'platform');
    assert.equal(resolveTenantHost('wizer-thalidesk.ai.studio.:443').type, 'platform');
    assert.equal(resolveTenantHost('ai.studio.').type, 'platform');
    assert.equal(resolveTenantHost('ai.studio:443').type, 'platform');
    assert.equal(resolveTenantHost('wizer-thalidesk.ai.studio..').type, 'invalid');
    assert.equal(resolveTenantHost('spice-route.thalidesk.in').type, 'subdomain');
    assert.equal(resolveTenantHost('order.spiceroute.in').type, 'custom_domain');
  });

  it('marks injected/malformed hosts as invalid', () => {
    assert.equal(resolveTenantHost('evil.com/../../admin').type, 'invalid');
    assert.equal(resolveTenantHost('a.com, b.com').type, 'invalid');
  });

  it('skips platform routes and static assets in shouldSkipTenantRewrite', () => {
    for (const p of ['/admin', '/admin/features', '/owner', '/api/health', '/bill/tok', '/_next/static/a.js', '/favicon.ico', '/logo.png']) {
      assert.equal(shouldSkipTenantRewrite(p), true, `Expected skip for ${p}`);
    }
    assert.equal(shouldSkipTenantRewrite('/'), false);
    assert.equal(shouldSkipTenantRewrite('/menu'), false);
  });

  it('bypasses tenant rewriting in middleware for comma-separated x-forwarded-host and trailing-dot ai.studio', async () => {
    const reqForwarded = new NextRequest('http://localhost:3000/', {
      headers: {
        host: '',
        'x-forwarded-host': 'wizer-thalidesk.ai.studio, internal.run.app',
      },
    });
    // NextRequest always populates host from URL unless deleted; verify via headers.delete if supported
    const resForwarded = await middleware(reqForwarded);
    assert.equal(resForwarded.status, 200);
    assert.equal(resForwarded.headers.get('x-thalidesk-tenant-slug'), null);

    const reqTrailingDot = new NextRequest('http://wizer-thalidesk.ai.studio/', {
      headers: {
        host: 'wizer-thalidesk.ai.studio.:443',
      },
    });
    const resTrailingDot = await middleware(reqTrailingDot);
    assert.equal(resTrailingDot.status, 200);
    assert.equal(resTrailingDot.headers.get('x-thalidesk-tenant-slug'), null);
  });
});

describe('Module #1: validateSubdomain & validateCustomDomain', () => {
  it('validates subdomains and blocks reserved names and dots/spaces', () => {
    assert.equal(validateSubdomain('').valid, true);
    assert.deepEqual(validateSubdomain('  Spice-Route  '), {
      valid: true,
      normalized: 'spice-route',
    });
    assert.equal(validateSubdomain('admin').valid, false);
    assert.equal(validateSubdomain('www').valid, false);
    assert.equal(validateSubdomain('api').valid, false);
    assert.equal(validateSubdomain('a.b').valid, false);
    assert.equal(validateSubdomain('a').valid, false);
    assert.equal(validateSubdomain('-start').valid, false);
  });

  it('validates custom domains and blocks protocols, ports, and platform hijacking', () => {
    assert.equal(validateCustomDomain('').valid, true);
    assert.deepEqual(validateCustomDomain('Order.SpiceRoute.IN'), {
      valid: true,
      normalized: 'order.spiceroute.in',
    });
    assert.equal(validateCustomDomain('https://order.spiceroute.in').valid, false);
    assert.equal(validateCustomDomain('order.spiceroute.in:3000').valid, false);
    assert.equal(validateCustomDomain('foo.thalidesk.in').valid, false);
    assert.equal(validateCustomDomain('foo.vercel.app').valid, false);
    assert.equal(validateCustomDomain('wizer-thalidesk.ai.studio').valid, false);
    assert.equal(validateCustomDomain('127.0.0.1').valid, false);
  });

  it('builds safe storefront routing URLs for Super Admin badges', () => {
    const urls = buildStorefrontUrls({
      slug: 'spice-route',
      subdomain: 'spice-route',
      customDomain: 'order.spiceroute.in',
    });
    assert.deepEqual(urls, {
      pathUrl: '/r/spice-route',
      subdomainUrl: 'https://spice-route.thalidesk.in',
      customDomainUrl: 'https://order.spiceroute.in',
    });
  });
});

describe('Module #1: assertTenantScope & core_multi_tenant lock', () => {
  it('allows matching tenantId and blocks cross-tenant access with 403 TENANT_SCOPE_VIOLATION', () => {
    assert.equal(assertTenantScope('rest_a', 'rest_a'), 'rest_a');
    assert.deepEqual(checkTenantScope('rest_a', 'rest_a'), {
      ok: true,
      tenantId: 'rest_a',
    });

    const violation = checkTenantScope('rest_a', 'rest_b');
    assert.equal(violation.ok, false);
    if (!violation.ok) {
      assert.equal(violation.status, 403);
      assert.equal(violation.code, 'TENANT_SCOPE_VIOLATION');
    }

    assert.throws(
      () => assertTenantScope('rest_a', 'rest_b'),
      (err: unknown) =>
        err instanceof TenantScopeError &&
        err.status === 403 &&
        err.code === 'TENANT_SCOPE_VIOLATION'
    );
  });

  it('keeps core_multi_tenant permanently locked ON regardless of plan or override attempts', () => {
    const starter = resolveEffectiveFeature('core_multi_tenant', 'starter', {
      core_multi_tenant: false,
    });
    const growth = resolveEffectiveFeature('core_multi_tenant', 'growth', {
      core_multi_tenant: false,
    });
    assert.equal(starter.effective, true);
    assert.equal(starter.source, 'core');
    assert.equal(growth.effective, true);
    assert.equal(growth.source, 'core');
  });
});

describe('Module #1: Tenant Context, Seed Data, Mappers & Resolve API', () => {
  it('pre-populates matching subdomain on all 3 demo seeded restaurants', () => {
    const seed = createSeedData();
    assert.equal(seed.restaurants.length, 3);
    for (const r of seed.restaurants) {
      assert.equal(r.subdomain, r.slug);
    }
  });

  it('maps subdomain and custom_domain cleanly in supabaseMappers', () => {
    const row: RestaurantRow = {
      id: 'rest_1',
      slug: 'spice-route',
      subdomain: '  Spice-Route ',
      custom_domain: 'ORDER.SpiceRoute.IN',
      name: 'Spice Route',
      tagline: '',
      logo_url: '',
      banner_url: '',
      primary_color: '#C2410C',
      phone: '',
      address: '',
      is_open: true,
      is_active: true,
      delivery_fee: 40,
      packaging_fee: 20,
      gst_percent: 5,
      min_order_amount: 199,
      upi_id: '',
      upi_qr_image_url: '',
      payment_modes: { upi_qr: true, pay_at_counter: true },
      created_at: new Date().toISOString(),
    };
    const mapped = mapRestaurantFromRow(row);
    assert.equal(mapped.subdomain, 'spice-route');
    assert.equal(mapped.customDomain, 'order.spiceroute.in');

    const clearedPatch = mapRestaurantPatchToRow({ subdomain: '', customDomain: '  ' });
    assert.equal(clearedPatch.subdomain, null);
    assert.equal(clearedPatch.custom_domain, null);
  });

  it('resolveTenantByIdOrSlug returns unified tenant context for id or slug', async () => {
    const byId = await resolveTenantByIdOrSlug('rest_spice_route');
    const bySlug = await resolveTenantByIdOrSlug('spice-route');
    assert.ok(byId);
    assert.ok(bySlug);
    assert.equal(byId.tenantId, 'rest_spice_route');
    assert.equal(byId.restaurantId, 'rest_spice_route');
    assert.equal(bySlug.tenantId, 'rest_spice_route');
    assert.equal(await resolveTenantByIdOrSlug('does-not-exist'), null);
  });

  it('GET /api/tenants/resolve validates host, returns only public fields, and returns 404 for unknown hosts', async () => {
    const okReq = new NextRequest(
      'http://localhost:3000/api/tenants/resolve?host=spice-route.thalidesk.in'
    );
    const okRes = await resolveTenantGet(okReq);
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(okJson).sort(), ['isActive', 'name', 'slug', 'tenantId']);
    assert.equal(okJson.tenantId, 'rest_spice_route');
    assert.equal(okJson.slug, 'spice-route');
    assert.equal(okJson.isActive, true);

    const badReq = new NextRequest(
      'http://localhost:3000/api/tenants/resolve?host=evil.com/../../admin'
    );
    const badRes = await resolveTenantGet(badReq);
    assert.equal(badRes.status, 400);

    const missReq = new NextRequest(
      'http://localhost:3000/api/tenants/resolve?host=ghost.thalidesk.in'
    );
    const missRes = await resolveTenantGet(missReq);
    assert.equal(missRes.status, 404);
  });
});
