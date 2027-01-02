import { NextRequest, NextResponse } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import {
  getConfiguredBaseDomains,
  resolveTenantHost,
  shouldSkipTenantRewrite,
} from '@/src/lib/tenantRouting';

interface CacheEntry {
  slug: string | null;
  expiresAt: number;
}

const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 500;
const tenantHostCache = new Map<string, CacheEntry>();

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Storefront Not Found</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
      .card { max-width: 420px; width: 100%; border: 1px solid #27272a; background: #18181b; border-radius: 16px; padding: 28px; text-align: center; }
      h1 { font-size: 20px; margin: 0 0 8px; }
      p { font-size: 14px; color: #a1a1aa; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Restaurant storefront not found</h1>
      <p>This domain is not currently connected to an active storefront. Check the URL or contact the restaurant.</p>
    </main>
  </body>
</html>`;

function readCache(key: string): { hit: boolean; slug: string | null } {
  const entry = tenantHostCache.get(key);
  if (!entry) return { hit: false, slug: null };
  if (Date.now() > entry.expiresAt) {
    tenantHostCache.delete(key);
    return { hit: false, slug: null };
  }
  return { hit: true, slug: entry.slug };
}

function writeCache(key: string, slug: string | null): void {
  if (tenantHostCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = tenantHostCache.keys().next().value;
    if (oldestKey) tenantHostCache.delete(oldestKey);
  }
  tenantHostCache.set(key, { slug, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function lookupSlugForHost(
  mode: 'subdomain' | 'custom_domain',
  value: string
): Promise<string | null> {
  const cacheKey = `${mode}:${value}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return cached.slug;

  const useSupabase = process.env.NEXT_PUBLIC_USE_SUPABASE === 'true';
  const supabaseUrl = useSupabase
    ? process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
    : '';
  const supabaseAnonKey = useSupabase
    ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
    : '';

  if (supabaseUrl && supabaseAnonKey) {
    try {
      const column = mode === 'subdomain' ? 'subdomain' : 'custom_domain';
      const queryUrl = new URL('/rest/v1/restaurants', supabaseUrl);
      queryUrl.searchParams.set('select', 'slug');
      queryUrl.searchParams.set(column, `ilike.${value}`);
      queryUrl.searchParams.set('is_active', 'eq.true');
      queryUrl.searchParams.set('limit', '1');

      const res = await fetch(queryUrl.toString(), {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
      });
      if (!res.ok) {
        return null;
      }
      const rows = (await res.json()) as Array<{ slug?: string }>;
      const slug =
        Array.isArray(rows) && typeof rows[0]?.slug === 'string' && rows[0].slug.trim()
          ? rows[0].slug.trim()
          : null;
      writeCache(cacheKey, slug);
      return slug;
    } catch {
      return null;
    }
  }

  // Demo Mode fallback using deterministic seed records
  const seed = createSeedData();
  const match = seed.restaurants.find((r) => {
    if (!r.isActive) return false;
    if (mode === 'subdomain') {
      return (r.subdomain ?? '').trim().toLowerCase() === value;
    }
    return (r.customDomain ?? '').trim().toLowerCase() === value;
  });

  const slug = match?.slug ?? null;
  writeCache(cacheKey, slug);
  return slug;
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;
  if (shouldSkipTenantRewrite(pathname)) {
    return NextResponse.next();
  }

  // Prefer the direct Host header; when falling back to x-forwarded-host
  // behind reverse proxies, take only the first hop entry.
  const forwardedHost = (req.headers.get('x-forwarded-host') || '')
    .split(',')[0]
    .trim();
  const rawHost =
    req.headers.get('host') ||
    forwardedHost ||
    req.nextUrl.host ||
    '';

  const resolution = resolveTenantHost(rawHost, getConfiguredBaseDomains());

  if (resolution.type === 'invalid') {
    return new NextResponse('Invalid Host header', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  if (resolution.type === 'platform') {
    return NextResponse.next();
  }

  const slug = await lookupSlugForHost(resolution.type, resolution.value);
  if (!slug) {
    return new NextResponse(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  // Avoid double-rewriting if the caller already hit `/r/{slug}` on the tenant host
  if (pathname === `/r/${slug}` || pathname.startsWith(`/r/${slug}/`)) {
    const res = NextResponse.next();
    res.headers.set('x-thalidesk-tenant-slug', slug);
    res.headers.set('x-thalidesk-host-mode', resolution.type);
    return res;
  }

  const rewriteUrl = req.nextUrl.clone();
  rewriteUrl.pathname =
    pathname === '/' ? `/r/${encodeURIComponent(slug)}` : `/r/${encodeURIComponent(slug)}${pathname}`;

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-thalidesk-tenant-slug', slug);
  requestHeaders.set('x-thalidesk-host-mode', resolution.type);

  const response = NextResponse.rewrite(rewriteUrl, {
    request: { headers: requestHeaders },
  });
  response.headers.set('x-thalidesk-tenant-slug', slug);
  response.headers.set('x-thalidesk-host-mode', resolution.type);
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/|admin(?:/|$)|owner(?:/|$)|bill(?:/|$)|robots.txt|sitemap.xml|manifest.webmanifest|sw.js).*)',
  ],
};
