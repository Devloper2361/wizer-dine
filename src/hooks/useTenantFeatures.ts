'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getFeatureDefinition,
  normalizePlanTier,
  resolveAllFeatures,
  resolveEffectiveFeature,
  type FeatureDefinition,
  type FeatureKey,
} from '@/src/lib/featureFlags';
import type { PlanTier, ResolvedFeature } from '@/src/types';

export interface UseTenantFeaturesOptions {
  planTier?: PlanTier;
  overrides?: Record<string, boolean>;
  /** Set false when caller already holds authoritative planTier + overrides in state. */
  fetchRemote?: boolean;
}

export interface UseTenantFeaturesResult {
  tenantId: string;
  planTier: PlanTier;
  overrides: Record<string, boolean>;
  resolved: Record<FeatureKey, ResolvedFeature>;
  isLoading: boolean;
  error: string | null;
  isEnabled: (featureKey: FeatureKey | string) => boolean;
  getBlockedBy: (featureKey: FeatureKey | string) => FeatureKey[];
  getFeatureState: (featureKey: FeatureKey | string) => ResolvedFeature;
  getFeatureMeta: (featureKey: FeatureKey | string) => FeatureDefinition | undefined;
  refresh: () => Promise<void>;
}

/**
 * React hook consumed by Owner Panel and Customer Storefront to gate UI
 * cleanly against per-tenant plan defaults, Super Admin feature overrides,
 * and transitive parent-child feature dependencies.
 */
export function useTenantFeatures(
  tenantId: string,
  options?: UseTenantFeaturesOptions
): UseTenantFeaturesResult {
  const initialPlan = normalizePlanTier(options?.planTier, 'growth');
  const shouldFetch = options?.fetchRemote ?? options?.overrides === undefined;

  const [remotePlanTier, setRemotePlanTier] = useState<PlanTier>(initialPlan);
  const [remoteOverrides, setRemoteOverrides] = useState<Record<string, boolean>>(
    options?.overrides ?? {}
  );
  const [loadedKey, setLoadedKey] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const requestKey = `${tenantId}:${refreshTick}`;
  const isLoading = Boolean(tenantId && shouldFetch && loadedKey !== requestKey);

  const overridesSignature = useMemo(
    () => JSON.stringify(options?.overrides ?? null),
    [options?.overrides]
  );

  useEffect(() => {
    if (!tenantId || !shouldFetch) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    fetch(`/api/tenants/${encodeURIComponent(tenantId)}/features`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json() as Promise<{
          planTier?: string;
          overrides?: Record<string, boolean>;
        }>;
      })
      .then((payload) => {
        if (cancelled) return;
        setError(null);
        setRemotePlanTier(normalizePlanTier(payload.planTier, initialPlan));
        setRemoteOverrides(
          payload.overrides && typeof payload.overrides === 'object'
            ? payload.overrides
            : {}
        );
      })
      .catch((err) => {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        setError('Unable to sync feature flags; using plan defaults.');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tenantId, shouldFetch, initialPlan, requestKey]);

  const effectivePlan = shouldFetch ? remotePlanTier : initialPlan;
  const effectiveOverrides = useMemo<Record<string, boolean>>(() => {
    if (shouldFetch) return remoteOverrides;
    try {
      const parsed = JSON.parse(overridesSignature);
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, boolean>)
        : {};
    } catch {
      return {};
    }
  }, [shouldFetch, remoteOverrides, overridesSignature]);

  const resolved = useMemo(
    () => resolveAllFeatures(effectivePlan, effectiveOverrides),
    [effectivePlan, effectiveOverrides]
  );

  const getFeatureState = useCallback(
    (featureKey: FeatureKey | string): ResolvedFeature =>
      resolveEffectiveFeature(featureKey, effectivePlan, effectiveOverrides),
    [effectivePlan, effectiveOverrides]
  );

  const isEnabled = useCallback(
    (featureKey: FeatureKey | string): boolean =>
      resolveEffectiveFeature(featureKey, effectivePlan, effectiveOverrides).effective,
    [effectivePlan, effectiveOverrides]
  );

  const getBlockedBy = useCallback(
    (featureKey: FeatureKey | string): FeatureKey[] => {
      const state = resolveEffectiveFeature(featureKey, effectivePlan, effectiveOverrides);
      return (state.blockedBy ?? []) as FeatureKey[];
    },
    [effectivePlan, effectiveOverrides]
  );

  const getFeatureMeta = useCallback(
    (featureKey: FeatureKey | string): FeatureDefinition | undefined =>
      getFeatureDefinition(featureKey),
    []
  );

  const refresh = useCallback(async () => {
    setRefreshTick((n) => n + 1);
  }, []);

  return {
    tenantId,
    planTier: effectivePlan,
    overrides: effectiveOverrides,
    resolved,
    isLoading,
    error,
    isEnabled,
    getBlockedBy,
    getFeatureState,
    getFeatureMeta,
    refresh,
  };
}
