'use client';

import React, { useMemo, useState } from 'react';
import {
  Info,
  Lock,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Store,
  Loader2,
  AlertCircle,
  AlertTriangle,
  GitBranch,
  X,
} from 'lucide-react';
import {
  FEATURE_MODULES,
  FEATURE_REGISTRY,
  PLAN_TIERS,
  PLAN_TIER_META,
  countEnabledFeatures,
  getDependentDescendants,
  getDirectParents,
  getFeatureDefinition,
  getRequiredAncestors,
  normalizePlanTier,
  overridesArrayToMap,
  resolveAllFeatures,
  type FeatureKey,
} from '@/src/lib/featureFlags';
import type {
  DataMode,
  FeatureModule,
  PlanTier,
  PlatformData,
} from '@/src/types';

export interface TenantFeatureUpdatePatch {
  planTier?: PlanTier;
  overrides?: Record<string, boolean | null>;
  cascadeEnableParents?: boolean;
}

export interface TenantFeatureUpdateResult {
  autoEnabledParents?: FeatureKey[];
  softDisabledChildren?: FeatureKey[];
}

interface FeatureFlagsTabProps {
  data: PlatformData;
  dataMode: DataMode;
  onUpdateTenantFeatures: (
    restaurantId: string,
    patch: TenantFeatureUpdatePatch
  ) => Promise<TenantFeatureUpdateResult | void> | TenantFeatureUpdateResult | void;
}

interface CascadeConfirmState {
  featureKey: FeatureKey;
  missingParents: FeatureKey[];
}

export function FeatureFlagsTab({
  data,
  dataMode,
  onUpdateTenantFeatures,
}: FeatureFlagsTabProps) {
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    () => data.restaurants[0]?.id ?? ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'all' | FeatureModule>('all');
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [softDisableNotice, setSoftDisableNotice] = useState<{
    parentLabel: string;
    children: FeatureKey[];
  } | null>(null);
  const [cascadeConfirm, setCascadeConfirm] = useState<CascadeConfirmState | null>(null);

  const selectedRestaurant = useMemo(
    () =>
      data.restaurants.find((r) => r.id === selectedTenantId) ??
      data.restaurants[0] ??
      null,
    [data.restaurants, selectedTenantId]
  );

  const effectiveTenantId = selectedRestaurant?.id ?? '';
  const currentPlan = normalizePlanTier(selectedRestaurant?.planTier, 'growth');

  const overrideMap = useMemo(
    () => overridesArrayToMap(data.tenantFeatureOverrides, effectiveTenantId),
    [data.tenantFeatureOverrides, effectiveTenantId]
  );

  const resolvedMap = useMemo(
    () => resolveAllFeatures(currentPlan, overrideMap),
    [currentPlan, overrideMap]
  );

  const totalFeatures = FEATURE_REGISTRY.length;
  const activeCount = useMemo(
    () => countEnabledFeatures(resolvedMap),
    [resolvedMap]
  );
  const overrideCount = Object.keys(overrideMap).length;
  const blockedCount = useMemo(
    () =>
      FEATURE_REGISTRY.filter((d) => resolvedMap[d.key]?.source === 'dependency_blocked')
        .length,
    [resolvedMap]
  );

  const descendantCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const def of FEATURE_REGISTRY) {
      map[def.key] = getDependentDescendants(def.key).length;
    }
    return map;
  }, []);

  const filteredFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FEATURE_REGISTRY.filter((def) => {
      if (moduleFilter !== 'all' && def.module !== moduleFilter) return false;
      if (!q) return true;
      return (
        def.label.toLowerCase().includes(q) ||
        def.key.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.module.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, moduleFilter]);

  const moduleCounts = useMemo(() => {
    const counts: Record<string, number> = { all: FEATURE_REGISTRY.length };
    for (const def of FEATURE_REGISTRY) {
      counts[def.module] = (counts[def.module] || 0) + 1;
    }
    return counts;
  }, []);

  const planPreviewCounts = useMemo(() => {
    const out = {} as Record<PlanTier, number>;
    for (const tier of PLAN_TIERS) {
      out[tier] = countEnabledFeatures(resolveAllFeatures(tier, overrideMap));
    }
    return out;
  }, [overrideMap]);

  const getLabel = (key: string): string => getFeatureDefinition(key)?.label ?? key;

  const runUpdate = async (
    keyLabel: string,
    patch: TenantFeatureUpdatePatch,
    parentLabelForNotice?: string
  ) => {
    if (!effectiveTenantId) return;
    setErrorMessage(null);
    setPendingKey(keyLabel);
    try {
      const result = await onUpdateTenantFeatures(effectiveTenantId, patch);
      if (result?.softDisabledChildren && result.softDisabledChildren.length > 0) {
        setSoftDisableNotice({
          parentLabel: parentLabelForNotice ?? getLabel(keyLabel),
          children: result.softDisabledChildren,
        });
      } else if (patch.overrides && Object.values(patch.overrides).every((v) => v === true)) {
        setSoftDisableNotice(null);
      }
      setCascadeConfirm(null);
    } catch (err) {
      const typed = err as Error & {
        code?: string;
        featureKey?: FeatureKey;
        missingParents?: FeatureKey[];
      };
      if (
        typed.code === 'MISSING_PARENT_DEPENDENCIES' &&
        typed.featureKey &&
        Array.isArray(typed.missingParents) &&
        typed.missingParents.length > 0
      ) {
        setCascadeConfirm({
          featureKey: typed.featureKey,
          missingParents: typed.missingParents,
        });
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to update feature flags. Please try again.'
      );
    } finally {
      setPendingKey(null);
    }
  };

  const handleForceOnClick = (featureKey: FeatureKey) => {
    // Check direct & transitive missing parents immediately for smooth 1-click confirmation
    const missingParents = getRequiredAncestors(featureKey).filter(
      (ancestor) => !resolvedMap[ancestor]?.rawEffective
    );
    if (missingParents.length > 0) {
      setCascadeConfirm({ featureKey, missingParents });
      return;
    }
    void runUpdate(featureKey, { overrides: { [featureKey]: true } });
  };

  const handleResetAllOverrides = () => {
    if (overrideCount === 0) return;
    const resetPatch: Record<string, null> = {};
    for (const key of Object.keys(overrideMap)) {
      resetPatch[key] = null;
    }
    void runUpdate('__reset_all__', { overrides: resetPatch });
  };

  if (!selectedRestaurant) {
    return (
      <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-12 text-center">
        <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
          <Store className="w-5 h-5 text-zinc-400" />
        </div>
        <h2 className="text-sm font-bold text-zinc-900">No restaurants provisioned yet</h2>
        <p className="text-xs text-zinc-500 mt-1">
          Add a restaurant tenant first to configure plan tiers and per-tenant feature overrides.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="feature-flags-tab">
      {/* Soft-Disable Info Banner */}
      <div className="rounded-2xl border border-sky-200/80 bg-sky-50/80 px-5 py-3.5 flex items-start gap-3">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <p className="text-xs text-sky-900 leading-relaxed">
          <span className="font-semibold">Soft-Disable Active:</span> Turning any parent or
          child feature OFF hides its UI and blocks API writes without deleting any restaurant
          data or saved child overrides.
          {dataMode === 'local' && (
            <span className="text-sky-700">
              {' '}
              (Demo Mode persists changes locally in your browser.)
            </span>
          )}
        </p>
      </div>

      {/* Non-blocking Soft-Disabled Children Banner */}
      {softDisableNotice && (
        <div
          role="status"
          data-testid="soft-disable-banner"
          className="rounded-2xl border border-amber-200/90 bg-amber-50 px-5 py-4 flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-xs font-semibold text-amber-900">
              {softDisableNotice.parentLabel} disabled — {softDisableNotice.children.length}{' '}
              dependent sub-feature{softDisableNotice.children.length === 1 ? '' : 's'}{' '}
              soft-disabled (zero restaurant data deleted)
            </p>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Paused: {softDisableNotice.children.map((k) => getLabel(k)).join(', ')}. Re-enable{' '}
              <span className="font-semibold">{softDisableNotice.parentLabel}</span> at any time
              to restore their saved settings automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSoftDisableNotice(null)}
            aria-label="Dismiss soft-disable notice"
            className="text-amber-700 hover:text-amber-900 p-1 rounded-lg hover:bg-amber-100/70"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Cascade Enable Confirmation Dialog */}
      {cascadeConfirm && (
        <div
          role="alertdialog"
          aria-labelledby="cascade-confirm-title"
          data-testid="cascade-confirm-dialog"
          className="rounded-2xl border border-amber-300 bg-white shadow-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center shrink-0">
              <GitBranch className="w-4 h-4" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 id="cascade-confirm-title" className="text-sm font-bold text-zinc-900">
                Enabling {getLabel(cascadeConfirm.featureKey)} also requires enabling:{' '}
                <span className="text-amber-800">
                  {cascadeConfirm.missingParents.map((k) => getLabel(k)).join(', ')}
                </span>
              </h3>
              <p className="text-xs text-zinc-600">
                Enable together? All required parent feature(s) will be forced ON in the same
                update so {getLabel(cascadeConfirm.featureKey)} activates immediately.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={pendingKey !== null}
              onClick={() => setCascadeConfirm(null)}
              className="h-9 px-3.5 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="cascade-confirm-button"
              disabled={pendingKey !== null}
              onClick={() =>
                void runUpdate(cascadeConfirm.featureKey, {
                  overrides: { [cascadeConfirm.featureKey]: true },
                  cascadeEnableParents: true,
                })
              }
              className="h-9 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {pendingKey === cascadeConfirm.featureKey && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              Enable Parent + Feature
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 flex items-center gap-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span className="flex-1">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tenant & Plan Tier Control Card */}
      <section className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 max-w-md">
            <label
              htmlFor="feature-tenant-select"
              className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500"
            >
              Target Restaurant Tenant
            </label>
            <div className="relative">
              <Store className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="feature-tenant-select"
                data-testid="feature-tenant-select"
                value={effectiveTenantId}
                onChange={(e) => {
                  setSelectedTenantId(e.target.value);
                  setErrorMessage(null);
                  setSoftDisableNotice(null);
                  setCascadeConfirm(null);
                }}
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-zinc-200/90 bg-zinc-50/70 text-sm font-semibold text-zinc-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 transition-all"
              >
                {data.restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} (/r/{r.slug})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Active Features
              </p>
              <p
                data-testid="feature-active-count"
                className="text-lg font-bold text-zinc-900 tabular-nums leading-tight mt-0.5"
              >
                {activeCount} / {totalFeatures}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Overrides
              </p>
              <p
                data-testid="feature-override-count"
                className="text-lg font-bold text-amber-700 tabular-nums leading-tight mt-0.5"
              >
                {overrideCount}
              </p>
            </div>
            {blockedCount > 0 && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                  Dep. Blocked
                </p>
                <p
                  data-testid="feature-blocked-count"
                  className="text-lg font-bold text-amber-800 tabular-nums leading-tight mt-0.5"
                >
                  {blockedCount}
                </p>
              </div>
            )}
            {overrideCount > 0 && (
              <button
                type="button"
                disabled={pendingKey !== null}
                onClick={handleResetAllOverrides}
                className="h-10 px-3.5 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors"
              >
                {pendingKey === '__reset_all__' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                Reset All Overrides
              </button>
            )}
          </div>
        </div>

        {/* Plan Tier Selector */}
        <div className="space-y-2 pt-1 border-t border-zinc-100">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Subscription Plan Tier (Base Defaults)
            </span>
            <code className="text-[11px] font-mono text-zinc-500">
              tenantId: {effectiveTenantId}
            </code>
          </div>
          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
            role="radiogroup"
            aria-label="Restaurant plan tier"
          >
            {PLAN_TIERS.map((tier) => {
              const meta = PLAN_TIER_META[tier];
              const active = currentPlan === tier;
              const isSavingPlan = pendingKey === `plan:${tier}`;
              return (
                <button
                  key={tier}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`plan-tier-${tier}`}
                  disabled={pendingKey !== null}
                  onClick={() => {
                    if (!active) void runUpdate(`plan:${tier}`, { planTier: tier });
                  }}
                  className={`text-left rounded-xl p-3.5 border transition-all duration-150 ${
                    active
                      ? 'bg-zinc-900 border-zinc-900 text-white shadow-sm'
                      : 'bg-white border-zinc-200/80 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50/70'
                  } disabled:opacity-60`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold">{meta.label}</span>
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        active ? 'text-orange-300' : 'text-zinc-500'
                      }`}
                    >
                      {isSavingPlan ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
                      ) : (
                        meta.priceLabel
                      )}
                    </span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 tabular-nums font-medium ${
                      active ? 'text-emerald-300' : 'text-emerald-700'
                    }`}
                  >
                    {planPreviewCounts[tier]} / {totalFeatures} active
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feature Matrix Card */}
      <section className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-zinc-500" />
              <h2 className="text-sm font-bold text-zinc-900">
                Feature Flag Matrix
              </h2>
              <span className="text-xs text-zinc-500 tabular-nums">
                ({filteredFeatures.length} shown)
              </span>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search label, feature_key, or description..."
                aria-label="Search feature flags"
                className="w-full h-9 pl-10 pr-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 transition-all"
              />
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter features by module"
          >
            {FEATURE_MODULES.map((mod) => {
              const active = moduleFilter === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setModuleFilter(mod.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                      : 'bg-zinc-50 text-zinc-600 border-zinc-200/70 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  {mod.label}
                  <span
                    className={`ml-1.5 tabular-nums text-[10px] ${
                      active ? 'text-zinc-300' : 'text-zinc-400'
                    }`}
                  >
                    {moduleCounts[mod.id] || 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-zinc-100">
          {filteredFeatures.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <p className="text-sm font-semibold text-zinc-900">
                No matching feature flags
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Try clearing your search query or selecting All modules.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setModuleFilter('all');
                }}
                className="mt-4 px-4 py-2 rounded-xl border border-zinc-200/80 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            filteredFeatures.map((def) => {
              const resolved = resolvedMap[def.key];
              const hasOverride = Object.prototype.hasOwnProperty.call(
                overrideMap,
                def.key
              );
              const overrideVal = hasOverride ? overrideMap[def.key] : null;
              const planDefault = Boolean(def.defaultPlans[currentPlan]);
              const isLockedCore = Boolean(def.isCoreAlwaysOn);
              const isBlocked = resolved.source === 'dependency_blocked';
              const blockedByLabels = (resolved.blockedBy ?? []).map((k) => getLabel(k));
              const directParents = getDirectParents(def.key);
              const subFeatureCount = descendantCountMap[def.key] || 0;
              const isRowBusy = pendingKey === def.key;

              const savedSettingText =
                overrideVal === true
                  ? 'Override ON'
                  : overrideVal === false
                    ? 'Override OFF'
                    : `Plan Default (${planDefault ? 'ON' : 'OFF'})`;

              const statusLabel =
                resolved.source === 'core'
                  ? 'Core Always ON'
                  : isBlocked
                    ? `Blocked by ${blockedByLabels.join(', ')}`
                    : resolved.source === 'override_on'
                      ? 'Override ON'
                      : resolved.source === 'override_off'
                        ? 'Override OFF'
                        : `Plan Default (${planDefault ? 'ON' : 'OFF'})`;

              const statusTone =
                resolved.source === 'core'
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : isBlocked
                    ? 'bg-amber-50 text-amber-800 border-amber-200/90'
                    : resolved.source === 'override_on'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : resolved.source === 'override_off'
                        ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                        : planDefault
                          ? 'bg-emerald-50/60 text-emerald-800 border-emerald-200/60'
                          : 'bg-zinc-100 text-zinc-600 border-zinc-200/80';

              return (
                <div
                  key={def.key}
                  data-testid={`feature-row-${def.key}`}
                  className={`px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    isBlocked ? 'bg-amber-50/20 opacity-85 hover:opacity-100' : 'hover:bg-zinc-50/60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900">
                        {def.label}
                      </span>
                      <code className="px-1.5 py-0.5 rounded-md bg-zinc-100 border border-zinc-200/70 text-[11px] font-mono text-zinc-700">
                        {def.key}
                      </code>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${statusTone}`}
                      >
                        {isBlocked && <Lock className="w-2.5 h-2.5" />}
                        {statusLabel}
                      </span>
                    </div>

                    <p className="text-xs text-zinc-500 leading-relaxed">
                      {def.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {directParents.map((parentKey) => (
                        <span
                          key={parentKey}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200/70 text-[10px] font-medium text-zinc-600"
                        >
                          <GitBranch className="w-2.5 h-2.5 text-zinc-400" />
                          Requires: {getLabel(parentKey)}
                        </span>
                      ))}
                      {subFeatureCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200/70 text-[10px] font-semibold text-indigo-700 tabular-nums">
                          Controls {subFeatureCount} sub-feature
                          {subFeatureCount === 1 ? '' : 's'}
                        </span>
                      )}
                      {isBlocked && (
                        <span className="text-[10px] font-medium text-amber-800">
                          Saved setting: <span className="font-semibold">{savedSettingText}</span>{' '}
                          (restores automatically when parent turns ON)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 3-State Control or Locked Core Badge */}
                  <div className="shrink-0">
                    {isLockedCore ? (
                      <div
                        data-testid={`feature-locked-${def.key}`}
                        className="h-9 px-3.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 border border-zinc-800"
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-300" />
                        Core (Always ON)
                      </div>
                    ) : (
                      <div
                        className="inline-flex items-center p-1 rounded-xl bg-zinc-100 border border-zinc-200/80 gap-0.5"
                        role="group"
                        aria-label={`Override setting for ${def.label}`}
                      >
                        <button
                          type="button"
                          disabled={pendingKey !== null}
                          onClick={() => {
                            if (overrideVal !== null) {
                              void runUpdate(
                                def.key,
                                { overrides: { [def.key]: null } },
                                def.label
                              );
                            }
                          }}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
                            overrideVal === null
                              ? 'bg-white text-zinc-900 shadow-xs'
                              : 'text-zinc-600 hover:text-zinc-900'
                          }`}
                        >
                          Inherit Plan
                        </button>
                        <button
                          type="button"
                          disabled={pendingKey !== null}
                          onClick={() => {
                            if (overrideVal !== true || isBlocked) {
                              handleForceOnClick(def.key);
                            }
                          }}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
                            overrideVal === true
                              ? isBlocked
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-emerald-600 text-white shadow-xs'
                              : 'text-zinc-600 hover:text-emerald-700'
                          }`}
                        >
                          Force ON
                        </button>
                        <button
                          type="button"
                          disabled={pendingKey !== null}
                          onClick={() => {
                            if (overrideVal !== false) {
                              void runUpdate(
                                def.key,
                                { overrides: { [def.key]: false } },
                                def.label
                              );
                            }
                          }}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
                            overrideVal === false
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-zinc-600 hover:text-rose-700'
                          }`}
                        >
                          Force OFF
                        </button>
                        {isRowBusy && (
                          <Loader2 className="w-3.5 h-3.5 text-zinc-500 animate-spin mx-1" />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
