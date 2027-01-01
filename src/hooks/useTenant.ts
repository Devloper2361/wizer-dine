'use client';

import React, { createContext, useContext, useMemo } from 'react';
import {
  useTenantFeatures,
  type UseTenantFeaturesResult,
} from '@/src/hooks/useTenantFeatures';
import { normalizePlanTier } from '@/src/lib/featureFlags';
import type { PlanTier } from '@/src/types';

export interface TenantContextState {
  tenantId: string;
  restaurantId: string;
  slug: string;
  name: string;
  planTier: PlanTier;
  features: UseTenantFeaturesResult;
}

const TenantContext = createContext<TenantContextState | null>(null);

export interface TenantProviderProps {
  tenantId: string;
  slug: string;
  name: string;
  planTier?: PlanTier;
  overrides?: Record<string, boolean>;
  fetchRemoteFeatures?: boolean;
  children: React.ReactNode;
}

/**
 * Provides unified tenant identity alongside resolved feature flags and
 * dependency enforcement to descendant Owner Panel / Storefront components.
 */
export function TenantProvider({
  tenantId,
  slug,
  name,
  planTier,
  overrides,
  fetchRemoteFeatures,
  children,
}: TenantProviderProps) {
  const normalizedPlan = normalizePlanTier(planTier, 'growth');
  const features = useTenantFeatures(tenantId, {
    planTier: normalizedPlan,
    overrides,
    fetchRemote: fetchRemoteFeatures,
  });

  const value = useMemo<TenantContextState>(
    () => ({
      tenantId,
      restaurantId: tenantId,
      slug,
      name,
      planTier: features.planTier,
      features,
    }),
    [tenantId, slug, name, features]
  );

  return React.createElement(TenantContext.Provider, { value }, children);
}

/**
 * Reads the active unified tenant context from TenantProvider.
 * Throws cleanly if consumed outside a TenantProvider so accidental unscoped
 * cross-tenant usage fails loudly during development.
 */
export function useTenant(): TenantContextState {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used inside a <TenantProvider>.');
  }
  return ctx;
}
