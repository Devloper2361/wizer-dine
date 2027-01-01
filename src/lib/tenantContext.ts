import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import { normalizePlanTier } from '@/src/lib/featureFlags';
import { readServerSupabaseConfig } from '@/src/lib/supabase';
import {
  getConfiguredBaseDomains,
  resolveTenantHost,
} from '@/src/lib/tenantRouting';
import type { PlanTier } from '@/src/types';

export interface TenantIdentity {
  tenantId: string;
  restaurantId: string;
  slug: string;
  subdomain?: string;
  customDomain?: string;
  name: string;
  isActive: boolean;
  planTier: PlanTier;
  primaryColor: string;
}

export interface PublicTenantSummary {
  tenantId: string;
  slug: string;
  name: string;
  isActive: boolean;
}

export class TenantScopeError extends Error {
  readonly code = 'TENANT_SCOPE_VIOLATION';
  readonly status = 403;

  constructor(message = 'Cross-tenant access denied.') {
    super(message);
    this.name = 'TenantScopeError';
  }
}

export function checkTenantScope(
  expectedTenantId: string | null | undefined,
  actualTenantId: string | null | undefined
):
  | { ok: true; tenantId: string }
  | { ok: false; status: 403; code: 'TENANT_SCOPE_VIOLATION'; error: string } {
  const expected = typeof expectedTenantId === 'string' ? expectedTenantId.trim() : '';
  const actual = typeof actualTenantId === 'string' ? actualTenantId.trim() : '';
  if (!expected || !actual || expected !== actual) {
    return {
      ok: false,
      status: 403,
      code: 'TENANT_SCOPE_VIOLATION',
      error: 'Cross-tenant access denied.',
    };
  }
  return { ok: true, tenantId: actual };
}

export function assertTenantScope(
  expectedTenantId: string | null | undefined,
  actualTenantId: string | null | undefined
): string {
  const result = checkTenantScope(expectedTenantId, actualTenantId);
  if (!result.ok) {
    throw new TenantScopeError(result.error);
  }
  return result.tenantId;
}

export function createTenantScopeViolationResponse(
  message = 'Cross-tenant access denied.'
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      code: 'TENANT_SCOPE_VIOLATION',
    },
    { status: 403 }
  );
}

function getServerSupabaseClient() {
  const config = readServerSupabaseConfig();
  if (!config) return null;
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normalizeOptionalString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().toLowerCase();
  return trimmed ? trimmed : undefined;
}

interface RawTenantRecord {
  id: string;
  slug: string;
  subdomain?: string | null;
  custom_domain?: string | null;
  name: string;
  is_active: boolean;
  plan_tier?: string | null;
  primary_color?: string | null;
}

function mapRawTenantRecord(row: RawTenantRecord): TenantIdentity {
  return {
    tenantId: row.id,
    restaurantId: row.id,
    slug: row.slug,
    subdomain: normalizeOptionalString(row.subdomain),
    customDomain: normalizeOptionalString(row.custom_domain),
    name: row.name,
    isActive: Boolean(row.is_active),
    planTier: normalizePlanTier(row.plan_tier, 'growth'),
    primaryColor:
      typeof row.primary_color === 'string' && row.primary_color.trim()
        ? row.primary_color
        : '#C2410C',
  };
}

/**
 * Resolves a tenant identity by restaurant ID or URL slug.
 * Uses Supabase when configured, falling back to Demo Mode seed records.
 */
export async function resolveTenantByIdOrSlug(
  idOrSlug: string
): Promise<TenantIdentity | null> {
  const clean = typeof idOrSlug === 'string' ? idOrSlug.trim() : '';
  if (!clean) return null;

  const client = getServerSupabaseClient();
  if (client) {
    const selectCols =
      'id, slug, subdomain, custom_domain, name, is_active, plan_tier, primary_color';
    const byId = await client
      .from('restaurants')
      .select(selectCols)
      .eq('id', clean)
      .eq('is_active', true)
      .maybeSingle();

    if (!byId.error && byId.data) {
      return mapRawTenantRecord(byId.data as RawTenantRecord);
    }

    const bySlug = await client
      .from('restaurants')
      .select(selectCols)
      .eq('slug', clean.toLowerCase())
      .eq('is_active', true)
      .maybeSingle();

    if (!bySlug.error && bySlug.data) {
      return mapRawTenantRecord(bySlug.data as RawTenantRecord);
    }

    return null;
  }

  const seed = createSeedData();
  const match = seed.restaurants.find(
    (r) =>
      r.isActive &&
      (r.id === clean || r.slug.toLowerCase() === clean.toLowerCase())
  );
  if (!match) return null;

  return {
    tenantId: match.id,
    restaurantId: match.id,
    slug: match.slug,
    subdomain: normalizeOptionalString(match.subdomain),
    customDomain: normalizeOptionalString(match.customDomain),
    name: match.name,
    isActive: match.isActive,
    planTier: normalizePlanTier(match.planTier, 'growth'),
    primaryColor: match.primaryColor || '#C2410C',
  };
}

/**
 * Resolves a public non-sensitive tenant summary from an incoming Host header.
 * Returns status classification so callers can emit 400 (invalid) or 404 (unmatched).
 */
export async function resolvePublicTenantByHost(
  rawHost: string,
  baseDomains?: readonly string[]
): Promise<
  | { status: 'ok'; mode: 'subdomain' | 'custom_domain'; tenant: PublicTenantSummary }
  | { status: 'invalid'; reason: string }
  | { status: 'platform' }
  | { status: 'not_found' }
> {
  const effectiveBaseDomains = baseDomains ?? getConfiguredBaseDomains();
  const hostInfo = resolveTenantHost(rawHost, effectiveBaseDomains);

  if (hostInfo.type === 'invalid') {
    return { status: 'invalid', reason: hostInfo.reason };
  }
  if (hostInfo.type === 'platform') {
    return { status: 'platform' };
  }

  const client = getServerSupabaseClient();
  if (client) {
    const field = hostInfo.type === 'subdomain' ? 'subdomain' : 'custom_domain';
    const { data, error } = await client
      .from('restaurants')
      .select('id, slug, name, is_active')
      .ilike(field, hostInfo.value)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) {
      return { status: 'not_found' };
    }

    return {
      status: 'ok',
      mode: hostInfo.type,
      tenant: {
        tenantId: data.id,
        slug: data.slug,
        name: data.name,
        isActive: Boolean(data.is_active),
      },
    };
  }

  const seed = createSeedData();
  const match = seed.restaurants.find((r) => {
    if (!r.isActive) return false;
    if (hostInfo.type === 'subdomain') {
      return (r.subdomain ?? '').trim().toLowerCase() === hostInfo.value;
    }
    return (r.customDomain ?? '').trim().toLowerCase() === hostInfo.value;
  });

  if (!match) {
    return { status: 'not_found' };
  }

  return {
    status: 'ok',
    mode: hostInfo.type,
    tenant: {
      tenantId: match.id,
      slug: match.slug,
      name: match.name,
      isActive: match.isActive,
    },
  };
}
