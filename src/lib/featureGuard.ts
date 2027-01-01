import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  findMissingParentDependencies,
  findSoftDisabledChildren,
  getFeatureDefinition,
  getRequiredAncestors,
  isValidFeatureKey,
  isValidPlanTier,
  normalizePlanTier,
  overridesArrayToMap,
  resolveAllFeatures,
  resolveEffectiveFeature,
  type FeatureKey,
} from '@/src/lib/featureFlags';
import { sanitizeText } from '@/src/lib/security';
import {
  mapTenantFeatureOverrideFromRow,
  type TenantFeatureOverrideRow,
} from '@/src/lib/supabaseMappers';
import { createSeedData } from '@/src/data/seed';
import { readServerSupabaseConfig } from '@/src/lib/supabase';
import type { PlanTier, ResolvedFeature } from '@/src/types';

export { readServerSupabaseConfig };

export const FEATURE_DISABLED_MESSAGE =
  'This feature is not enabled for this restaurant.';

export const FEATURE_DEPENDENCY_DISABLED_MESSAGE =
  'This feature is unavailable because a required parent feature is disabled.';

const SAFE_TENANT_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function isValidTenantId(value: string): boolean {
  return SAFE_TENANT_ID_RE.test(value);
}

interface LocalFeatureStateEntry {
  planTier: PlanTier;
  overrides: Record<string, boolean>;
}

const LOCAL_FEATURE_STORE_KEY = '__thalideskLocalFeatureState';

function getLocalFeatureStore(): Map<string, LocalFeatureStateEntry> {
  const host = globalThis as unknown as Record<string, Map<string, LocalFeatureStateEntry> | undefined>;
  if (!host[LOCAL_FEATURE_STORE_KEY]) {
    host[LOCAL_FEATURE_STORE_KEY] = new Map<string, LocalFeatureStateEntry>();
  }
  return host[LOCAL_FEATURE_STORE_KEY]!;
}

export function getLocalTenantFeatureState(tenantId: string): LocalFeatureStateEntry {
  const store = getLocalFeatureStore();
  const existing = store.get(tenantId);
  if (existing) {
    return {
      planTier: existing.planTier,
      overrides: { ...existing.overrides },
    };
  }
  const seed = createSeedData();
  const rest = seed.restaurants.find((r) => r.id === tenantId);
  return {
    planTier: normalizePlanTier(rest?.planTier, 'growth'),
    overrides: overridesArrayToMap(seed.tenantFeatureOverrides, tenantId),
  };
}

export function updateLocalTenantFeatures(
  tenantId: string,
  nextPlanTier: PlanTier,
  overridesPatch: Record<string, boolean | null | undefined>
): LocalFeatureStateEntry {
  const current = getLocalTenantFeatureState(tenantId);
  const nextOverrides: Record<string, boolean> = { ...current.overrides };
  for (const [key, value] of Object.entries(overridesPatch)) {
    if (value === null) {
      delete nextOverrides[key];
    } else if (typeof value === 'boolean') {
      nextOverrides[key] = value;
    }
  }
  const updated: LocalFeatureStateEntry = {
    planTier: normalizePlanTier(nextPlanTier, current.planTier),
    overrides: nextOverrides,
  };
  getLocalFeatureStore().set(tenantId, updated);
  return {
    planTier: updated.planTier,
    overrides: { ...updated.overrides },
  };
}

export function resetLocalTenantFeatures(tenantId?: string): void {
  const store = getLocalFeatureStore();
  if (tenantId) {
    store.delete(tenantId);
  } else {
    store.clear();
  }
}

export interface TenantFeatureSnapshot {
  tenantId: string;
  restaurantId: string;
  planTier: PlanTier;
  overrides: Record<string, boolean>;
  resolved: Record<FeatureKey, ResolvedFeature>;
  mode: 'supabase' | 'local';
}

export interface FeatureCheckOptions {
  /** Optional pre-loaded snapshot for pure unit tests or hot paths. */
  snapshot?: {
    planTier?: PlanTier | string | null;
    overrides?: Record<string, boolean | null | undefined>;
  };
}

export function createFeatureDisabledResponse(
  featureKey: string,
  resolved?: ResolvedFeature
): NextResponse {
  if (
    resolved?.source === 'dependency_blocked' &&
    resolved.blockedBy &&
    resolved.blockedBy.length > 0
  ) {
    return NextResponse.json(
      {
        error: FEATURE_DEPENDENCY_DISABLED_MESSAGE,
        code: 'FEATURE_DEPENDENCY_DISABLED',
        featureKey,
        blockedBy: resolved.blockedBy,
      },
      { status: 403 }
    );
  }
  return NextResponse.json(
    {
      error: FEATURE_DISABLED_MESSAGE,
      code: 'FEATURE_DISABLED',
      featureKey,
    },
    { status: 403 }
  );
}

/**
 * Loads the active planTier + per-tenant feature overrides for a restaurant.
 * Uses only the anon key (zero service_role exposure). Returns null if the
 * restaurant does not exist in live Supabase mode.
 */
export async function loadTenantFeatureSnapshot(
  tenantId: string
): Promise<TenantFeatureSnapshot | null> {
  const cleanId = sanitizeText(tenantId, 80);
  if (!isValidTenantId(cleanId)) return null;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const localState = getLocalTenantFeatureState(cleanId);
    return {
      tenantId: cleanId,
      restaurantId: cleanId,
      planTier: localState.planTier,
      overrides: localState.overrides,
      resolved: resolveAllFeatures(localState.planTier, localState.overrides),
      mode: 'local',
    };
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [restRes, overridesRes] = await Promise.all([
    supabase
      .from('restaurants')
      .select('id, plan_tier')
      .eq('id', cleanId)
      .maybeSingle(),
    supabase
      .from('tenant_feature_overrides')
      .select('id, restaurant_id, feature_key, is_enabled, updated_by, updated_at')
      .eq('restaurant_id', cleanId),
  ]);

  if (restRes.error || !restRes.data) {
    const fallbackRest = await supabase
      .from('restaurants')
      .select('id')
      .eq('id', cleanId)
      .maybeSingle();
    if (fallbackRest.error || !fallbackRest.data) {
      return null;
    }
    const planTier: PlanTier = 'growth';
    const overrides: Record<string, boolean> = {};
    if (!overridesRes.error && overridesRes.data) {
      const mapped = (overridesRes.data as TenantFeatureOverrideRow[]).map(
        mapTenantFeatureOverrideFromRow
      );
      Object.assign(overrides, overridesArrayToMap(mapped, cleanId));
    }
    return {
      tenantId: cleanId,
      restaurantId: cleanId,
      planTier,
      overrides,
      resolved: resolveAllFeatures(planTier, overrides),
      mode: 'supabase',
    };
  }

  const planTier = normalizePlanTier(
    (restRes.data as { plan_tier?: string | null }).plan_tier,
    'growth'
  );
  const overrides: Record<string, boolean> = {};
  if (!overridesRes.error && overridesRes.data) {
    const mapped = (overridesRes.data as TenantFeatureOverrideRow[]).map(
      mapTenantFeatureOverrideFromRow
    );
    Object.assign(overrides, overridesArrayToMap(mapped, cleanId));
  }

  return {
    tenantId: cleanId,
    restaurantId: cleanId,
    planTier,
    overrides,
    resolved: resolveAllFeatures(planTier, overrides),
    mode: 'supabase',
  };
}

export async function isTenantFeatureEnabled(
  tenantId: string,
  featureKey: FeatureKey | string,
  options?: FeatureCheckOptions
): Promise<boolean> {
  if (options?.snapshot) {
    return resolveEffectiveFeature(
      featureKey,
      options.snapshot.planTier,
      options.snapshot.overrides ?? {}
    ).effective;
  }

  const def = getFeatureDefinition(featureKey);
  if (!def) return false;
  if (def.isCoreAlwaysOn) return true;

  const snapshot = await loadTenantFeatureSnapshot(tenantId);
  if (!snapshot) return false;
  return resolveEffectiveFeature(
    featureKey,
    snapshot.planTier,
    snapshot.overrides
  ).effective;
}

/**
 * Enforces a feature flag (including transitive parent dependencies) on any server/API route.
 * Strict soft-disable: returns HTTP 403 JSON without modifying or deleting any restaurant data.
 */
export async function assertTenantFeatureEnabled(
  tenantId: string,
  featureKey: FeatureKey | string,
  options?: FeatureCheckOptions
): Promise<
  | { allowed: true; resolved: ResolvedFeature }
  | { allowed: false; response: NextResponse }
> {
  let resolved: ResolvedFeature;
  if (options?.snapshot) {
    resolved = resolveEffectiveFeature(
      featureKey,
      options.snapshot.planTier,
      options.snapshot.overrides ?? {}
    );
  } else {
    const def = getFeatureDefinition(featureKey);
    if (!def) {
      return {
        allowed: false,
        response: createFeatureDisabledResponse(featureKey),
      };
    }
    if (def.isCoreAlwaysOn) {
      return {
        allowed: true,
        resolved: {
          effective: true,
          source: 'core',
          rawEffective: true,
          storedOverride: null,
          dependsOn: def.dependsOn ?? [],
          blockedBy: [],
        },
      };
    }
    const snapshot = await loadTenantFeatureSnapshot(tenantId);
    if (!snapshot) {
      return {
        allowed: false,
        response: createFeatureDisabledResponse(featureKey),
      };
    }
    resolved = resolveEffectiveFeature(
      featureKey,
      snapshot.planTier,
      snapshot.overrides
    );
  }

  if (!resolved.effective) {
    return {
      allowed: false,
      response: createFeatureDisabledResponse(featureKey, resolved),
    };
  }
  return { allowed: true, resolved };
}

export interface SuperAdminAuthResult {
  authorized: true;
  userId: string;
  accessToken: string;
  supabase: SupabaseClient;
}

export interface SuperAdminAuthFailure {
  authorized: false;
  response: NextResponse;
}

export interface AuthVerifierDeps {
  supabaseConfig?: { url: string; anonKey: string } | null;
  getUserByToken?: (token: string) => Promise<{ id: string } | null>;
  isSuperAdminUser?: (userId: string) => Promise<boolean>;
}

/**
 * Verifies that an incoming admin API request carries a valid Supabase JWT
 * belonging to a user with role = 'super_admin' in public.restaurant_staff.
 */
export async function verifySuperAdminRequest(
  headers: Headers,
  deps?: AuthVerifierDeps
): Promise<SuperAdminAuthResult | SuperAdminAuthFailure> {
  const authHeader = headers.get('authorization') || headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  const accessToken = match?.[1]?.trim() || '';

  if (!accessToken) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          error: 'Authentication required. Please sign in as a Super Admin.',
          code: 'UNAUTHORIZED',
        },
        { status: 401 }
      ),
    };
  }

  if (deps?.getUserByToken && deps?.isSuperAdminUser) {
    const user = await deps.getUserByToken(accessToken);
    if (!user?.id) {
      return {
        authorized: false,
        response: NextResponse.json(
          { error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' },
          { status: 401 }
        ),
      };
    }
    const isAdmin = await deps.isSuperAdminUser(user.id);
    if (!isAdmin) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            error: 'Super Admin access is required to modify tenant feature flags.',
            code: 'FORBIDDEN',
          },
          { status: 403 }
        ),
      };
    }
    return {
      authorized: true,
      userId: user.id,
      accessToken,
      supabase: null as unknown as SupabaseClient,
    };
  }

  const supabaseConfig =
    deps?.supabaseConfig !== undefined
      ? deps.supabaseConfig
      : readServerSupabaseConfig();
  if (!supabaseConfig) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          error: 'Cloud authentication is not configured for server feature updates.',
          code: 'FORBIDDEN',
        },
        { status: 403 }
      ),
    };
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData?.user?.id) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const { data: staffRow, error: staffError } = await supabase
    .from('restaurant_staff')
    .select('id, role')
    .eq('user_id', userData.user.id)
    .eq('role', 'super_admin')
    .maybeSingle();

  if (staffError || !staffRow) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          error: 'Super Admin access is required to modify tenant feature flags.',
          code: 'FORBIDDEN',
        },
        { status: 403 }
      ),
    };
  }

  return {
    authorized: true,
    userId: userData.user.id,
    accessToken,
    supabase,
  };
}

export interface ValidatedFeaturePatch {
  planTier?: PlanTier;
  overrides?: Record<string, boolean | null>;
  cascadeEnableParents?: boolean;
}

export function validateFeaturePatchBody(
  rawBody: unknown
):
  | { ok: true; value: ValidatedFeaturePatch }
  | { ok: false; error: string; code: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Invalid JSON payload.', code: 'INVALID_PAYLOAD' };
  }

  const body = rawBody as Record<string, unknown>;
  const result: ValidatedFeaturePatch = {};

  if (body.cascadeEnableParents !== undefined) {
    if (typeof body.cascadeEnableParents !== 'boolean') {
      return {
        ok: false,
        error: 'cascadeEnableParents must be a boolean.',
        code: 'INVALID_CASCADE_FLAG',
      };
    }
    result.cascadeEnableParents = body.cascadeEnableParents;
  }

  if (body.planTier !== undefined) {
    if (!isValidPlanTier(body.planTier)) {
      return {
        ok: false,
        error: 'Invalid planTier. Allowed: starter, growth, pro, enterprise.',
        code: 'INVALID_PLAN_TIER',
      };
    }
    result.planTier = normalizePlanTier(body.planTier);
  }

  if (body.overrides !== undefined) {
    if (
      !body.overrides ||
      typeof body.overrides !== 'object' ||
      Array.isArray(body.overrides)
    ) {
      return {
        ok: false,
        error: 'overrides must be a map of featureKey -> boolean | null.',
        code: 'INVALID_OVERRIDES',
      };
    }
    const entries = Object.entries(body.overrides as Record<string, unknown>);
    if (entries.length > 100) {
      return {
        ok: false,
        error: 'Too many feature overrides in a single request.',
        code: 'TOO_MANY_OVERRIDES',
      };
    }
    const sanitizedOverrides: Record<string, boolean | null> = {};
    for (const [key, val] of entries) {
      if (!isValidFeatureKey(key)) {
        return {
          ok: false,
          error: `Unknown feature key: ${sanitizeText(key, 64)}.`,
          code: 'UNKNOWN_FEATURE_KEY',
        };
      }
      const def = getFeatureDefinition(key);
      if (def?.isCoreAlwaysOn && val === false) {
        return {
          ok: false,
          error: `Core feature "${key}" is always locked ON and cannot be disabled.`,
          code: 'CORE_FEATURE_LOCKED',
        };
      }
      if (val !== null && typeof val !== 'boolean') {
        return {
          ok: false,
          error: `Override value for "${key}" must be boolean or null.`,
          code: 'INVALID_OVERRIDE_VALUE',
        };
      }
      sanitizedOverrides[key] = def?.isCoreAlwaysOn ? null : val;
    }
    result.overrides = sanitizedOverrides;
  }

  if (result.planTier === undefined && result.overrides === undefined) {
    return {
      ok: false,
      error: 'Provide planTier and/or overrides to update.',
      code: 'EMPTY_PATCH',
    };
  }

  return { ok: true, value: result };
}

/**
 * Pure cascade-dependency evaluator shared by PATCH /api/admin/tenants/[restaurantId]/features
 * and unit tests so dependency checks stay 100% deterministic across API and Demo Mode.
 */
export function evaluateCascadeFeaturePatch(params: {
  currentPlanTier: PlanTier;
  currentOverrides: Record<string, boolean>;
  patch: ValidatedFeaturePatch;
}):
  | {
      ok: true;
      nextPlanTier: PlanTier;
      finalOverridesPatch: Record<string, boolean | null>;
      autoEnabledParents: FeatureKey[];
      softDisabledChildren: FeatureKey[];
    }
  | {
      ok: false;
      status: 409;
      body: {
        error: string;
        code: 'MISSING_PARENT_DEPENDENCIES';
        featureKey: FeatureKey;
        missingParents: FeatureKey[];
      };
    } {
  const nextPlanTier = params.patch.planTier ?? params.currentPlanTier;
  const proposed = params.patch.overrides ?? {};
  const finalOverridesPatch: Record<string, boolean | null> = { ...proposed };
  const autoEnabledParentsSet = new Set<FeatureKey>();

  // Check every feature explicitly being forced ON
  for (const [key, value] of Object.entries(proposed)) {
    if (value !== true || !isValidFeatureKey(key)) continue;
    const missing = findMissingParentDependencies(
      nextPlanTier,
      params.currentOverrides,
      finalOverridesPatch
    );
    if (!missing) break;

    if (!params.patch.cascadeEnableParents) {
      return {
        ok: false,
        status: 409,
        body: {
          error: 'Required parent feature(s) are currently disabled.',
          code: 'MISSING_PARENT_DEPENDENCIES',
          featureKey: missing.featureKey,
          missingParents: missing.missingParents,
        },
      };
    }

    // Cascade ON all missing ancestors (topological parent-first order)
    for (const parent of getRequiredAncestors(missing.featureKey)) {
      if (missing.missingParents.includes(parent)) {
        const parentDef = getFeatureDefinition(parent);
        if (!parentDef?.isCoreAlwaysOn) {
          finalOverridesPatch[parent] = true;
          autoEnabledParentsSet.add(parent);
        }
      }
    }
  }

  // Final safety pass in case multiple children had distinct missing ancestors
  if (params.patch.cascadeEnableParents) {
    let guard = 0;
    while (guard < 20) {
      guard += 1;
      const missing = findMissingParentDependencies(
        nextPlanTier,
        params.currentOverrides,
        finalOverridesPatch
      );
      if (!missing) break;
      for (const parent of missing.missingParents) {
        const parentDef = getFeatureDefinition(parent);
        if (!parentDef?.isCoreAlwaysOn) {
          finalOverridesPatch[parent] = true;
          autoEnabledParentsSet.add(parent);
        }
      }
    }
  }

  const softDisabledChildren = findSoftDisabledChildren(
    nextPlanTier,
    params.currentOverrides,
    finalOverridesPatch
  );

  return {
    ok: true,
    nextPlanTier,
    finalOverridesPatch,
    autoEnabledParents: Array.from(autoEnabledParentsSet),
    softDisabledChildren,
  };
}
