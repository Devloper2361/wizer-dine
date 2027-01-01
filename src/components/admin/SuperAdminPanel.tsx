'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  RotateCcw,
  Search,
  ExternalLink,
  Store,
  Settings2,
  Smartphone,
  Power,
  AlertTriangle,
  Cloud,
  ShieldCheck,
  Menu,
  X,
  SlidersHorizontal,
  Eye,
  CreditCard,
  ScrollText,
  CheckCircle2,
  Clock,
  Ban,
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import {
  FEATURE_REGISTRY,
  PLAN_TIER_META,
  normalizePlanTier,
  overridesArrayToMap,
  resolveEffectiveFeature,
} from '@/src/lib/featureFlags';
import {
  DEFAULT_PRIMARY_BASE_DOMAIN,
  buildStorefrontUrls,
} from '@/src/lib/tenantRouting';
import { RestaurantMonogram } from '@/src/components/shared/FoodIndicators';
import { RestaurantFormModal } from '@/src/components/admin/RestaurantFormModal';
import { CloudSetupTab } from '@/src/components/admin/CloudSetupTab';
import BillingStatusModal from '@/src/components/admin/BillingStatusModal';
import AuditLogDrawer from '@/src/components/admin/AuditLogDrawer';
import {
  FeatureFlagsTab,
  type TenantFeatureUpdatePatch,
  type TenantFeatureUpdateResult,
} from '@/src/components/admin/FeatureFlagsTab';
import type {
  BillingStatus,
  CreateRestaurantInput,
  DataMode,
  PlatformData,
  Restaurant,
  SuperAdminAuditLog,
} from '@/src/types';

type AdminTab = 'restaurants' | 'features' | 'audit' | 'cloud';

interface SuperAdminPanelProps {
  data: PlatformData;
  dataMode: DataMode;
  onCreateRestaurant: (input: CreateRestaurantInput) => void;
  onUpdateRestaurant: (
    restaurantId: string,
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ) => void;
  onOpenStorefront: (restaurantId: string) => void;
  onOpenOwnerPanel: (restaurantId: string) => void;
  onResetDemoData: () => void;
  onUploadAsset?: (
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ) => Promise<string | null>;
  onUpdateTenantFeatures?: (
    restaurantId: string,
    patch: TenantFeatureUpdatePatch
  ) => Promise<TenantFeatureUpdateResult | void> | TenantFeatureUpdateResult | void;
  auditLogs?: SuperAdminAuditLog[];
  auditLogsLoading?: boolean;
  onRefreshAuditLogs?: () => void;
  onStartImpersonation?: (restaurant: Restaurant) => Promise<void> | void;
  onUpdateBillingStatus?: (
    restaurant: Restaurant,
    payload: { billingStatus: BillingStatus; reason: string }
  ) => Promise<void> | void;
}

export function SuperAdminPanel({
  data,
  dataMode,
  onCreateRestaurant,
  onUpdateRestaurant,
  onOpenStorefront,
  onOpenOwnerPanel,
  onResetDemoData,
  onUploadAsset,
  onUpdateTenantFeatures,
  auditLogs,
  auditLogsLoading = false,
  onRefreshAuditLogs,
  onStartImpersonation,
  onUpdateBillingStatus,
}: SuperAdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('restaurants');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRestaurant, setEditingRestaurant] = useState<Restaurant | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [billingModalRestaurant, setBillingModalRestaurant] = useState<Restaurant | null>(null);
  const [billingSaving, setBillingSaving] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const isCloud = dataMode === 'supabase';
  const effectiveAuditLogs = auditLogs ?? data.superadminAuditLogs ?? [];

  const stats = useMemo(() => {
    const totalRestaurants = data.restaurants.length;
    const activeRestaurants = data.restaurants.filter((r) => r.isActive).length;
    const totalOrders = data.orders.length;
    const totalGmv = data.orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.grandTotal, 0);
    return { totalRestaurants, activeRestaurants, totalOrders, totalGmv };
  }, [data]);

  const orderCountByRestaurant = useMemo(() => {
    const map: Record<string, number> = {};
    for (const order of data.orders) {
      map[order.restaurantId] = (map[order.restaurantId] || 0) + 1;
    }
    return map;
  }, [data.orders]);

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.restaurants.filter((r) => {
      const isSuspended = !r.isActive || r.billingStatus === 'suspended';
      if (statusFilter === 'active' && isSuspended) return false;
      if (statusFilter === 'suspended' && !isSuspended) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.slug.toLowerCase().includes(q) ||
        (r.subdomain ?? '').toLowerCase().includes(q) ||
        (r.customDomain ?? '').toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q)
      );
    });
  }, [data.restaurants, searchQuery, statusFilter]);

  const existingSlugs = useMemo(() => data.restaurants.map((r) => r.slug), [data.restaurants]);
  const existingSubdomains = useMemo(
    () =>
      data.restaurants
        .map((r) => (r.subdomain ?? '').trim().toLowerCase())
        .filter(Boolean),
    [data.restaurants]
  );
  const existingCustomDomains = useMemo(
    () =>
      data.restaurants
        .map((r) => (r.customDomain ?? '').trim().toLowerCase())
        .filter(Boolean),
    [data.restaurants]
  );

  const handleFormSubmit = (values: CreateRestaurantInput, editingId?: string) => {
    if (editingId) {
      onUpdateRestaurant(editingId, values);
    } else {
      onCreateRestaurant(values);
    }
  };

  const selectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center font-bold text-xs text-white shrink-0">
            TD
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white tracking-tight truncate">
              ThaliDesk
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              Super Admin Console
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close admin sidebar"
          className="lg:hidden w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Platform Status Card */}
      <div className="px-4 pb-4 shrink-0">
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">Platform Owner</p>
            <p className="text-[11px] text-zinc-400 tabular-nums mt-0.5 truncate">
              {stats.activeRestaurants} active of {stats.totalRestaurants} stores
            </p>
          </div>
        </div>
      </div>

      {/* Nav Items */}
      <div
        className="flex-1 overflow-y-auto px-3 py-1 space-y-1"
        role="tablist"
        aria-label="Super Admin sections"
      >
        <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Platform
        </div>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'restaurants'}
          onClick={() => selectTab('restaurants')}
          className={`w-full px-3 py-2.5 rounded-xl text-left text-sm font-medium flex items-center justify-between gap-2 transition-all duration-150 whitespace-nowrap ${
            activeTab === 'restaurants'
              ? 'bg-white/10 text-white font-semibold shadow-xs'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <Store className="w-4 h-4 shrink-0" />
            Restaurants
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
              activeTab === 'restaurants'
                ? 'bg-white/15 text-white'
                : 'bg-white/[0.07] text-zinc-400'
            }`}
          >
            {stats.totalRestaurants}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'features'}
          onClick={() => selectTab('features')}
          data-testid="tab-feature-flags"
          className={`w-full px-3 py-2.5 rounded-xl text-left text-sm font-medium flex items-center justify-between gap-2 transition-all duration-150 whitespace-nowrap ${
            activeTab === 'features'
              ? 'bg-white/10 text-white font-semibold shadow-xs'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            Feature Flags
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
              activeTab === 'features'
                ? 'bg-white/15 text-white'
                : 'bg-white/[0.07] text-zinc-400'
            }`}
          >
            {FEATURE_REGISTRY.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          onClick={() => selectTab('audit')}
          data-testid="tab-audit-log"
          className={`w-full px-3 py-2.5 rounded-xl text-left text-sm font-medium flex items-center justify-between gap-2 transition-all duration-150 whitespace-nowrap ${
            activeTab === 'audit'
              ? 'bg-white/10 text-white font-semibold shadow-xs'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <ScrollText className="w-4 h-4 shrink-0" />
            Audit Log
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
              activeTab === 'audit'
                ? 'bg-white/15 text-white'
                : 'bg-white/[0.07] text-zinc-400'
            }`}
          >
            {effectiveAuditLogs.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cloud'}
          onClick={() => selectTab('cloud')}
          data-testid="tab-cloud-setup"
          className={`w-full px-3 py-2.5 rounded-xl text-left text-sm font-medium flex items-center justify-between gap-2 transition-all duration-150 whitespace-nowrap ${
            activeTab === 'cloud'
              ? 'bg-white/10 text-white font-semibold shadow-xs'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <Cloud className="w-4 h-4 shrink-0" />
            Cloud Setup
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
              isCloud
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/[0.08] text-zinc-400'
            }`}
          >
            {isCloud ? 'Connected' : 'Demo'}
          </span>
        </button>
      </div>

      {/* Bottom CTA */}
      <div className="p-4 border-t border-white/[0.07] shrink-0 space-y-2">
        <button
          type="button"
          onClick={() => {
            setEditingRestaurant(null);
            setModalOpen(true);
            setMobileNavOpen(false);
          }}
          className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_8px_24px_rgba(234,88,12,0.3)] hover:opacity-95 transition-all"
        >
          <Plus className="w-4 h-4 shrink-0" />
          Add New Restaurant
        </button>
        {!isCloud && (
          <button
            type="button"
            onClick={() => {
              setConfirmResetOpen(true);
              setMobileNavOpen(false);
            }}
            className="w-full h-9 px-3 rounded-xl border border-white/10 bg-white/[0.03] text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.08] inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Demo Data
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-3rem)] bg-[#F3F4F6] flex flex-col lg:flex-row">
      {/* Desktop Fixed Dark Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-[#0F1115] text-zinc-300 border-r border-white/[0.06] lg:sticky lg:top-12 lg:h-[calc(100vh-3rem)]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Compact Header + Slide-Over Drawer */}
      <div className="lg:hidden sticky top-12 z-30 bg-[#0F1115] text-white border-b border-white/[0.08] px-4 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open admin sidebar navigation"
            className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/10 text-zinc-200 inline-flex items-center justify-center shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">ThaliDesk Super Admin</p>
            <p className="text-[11px] text-zinc-400 truncate">
              {activeTab === 'restaurants'
                ? 'Restaurant Tenants'
                : activeTab === 'features'
                  ? 'Feature Flags'
                  : 'Cloud Setup'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingRestaurant(null);
            setModalOpen(true);
          }}
          className="h-9 px-3 rounded-xl bg-orange-600 text-[11px] font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          New Store
        </button>
      </div>

      <AnimatePresence>
        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-zinc-950/60 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 w-72 max-w-[85vw] h-full bg-[#0F1115] text-zinc-300 shadow-2xl"
            >
              {renderSidebarContent()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Elevated Workspace Canvas */}
      <main className="flex-1 min-w-0">
        {/* Top Contextual Header */}
        <div className="bg-white border-b border-zinc-200/80 px-5 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-zinc-500">Platform Overview · Super Admin</p>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 mt-0.5">
              {activeTab === 'restaurants'
                ? 'Restaurant Tenants'
                : activeTab === 'features'
                  ? 'Feature Flags'
                  : activeTab === 'audit'
                    ? 'Super Admin Audit Log'
                    : 'Cloud Setup'}
            </h1>
          </div>
          {activeTab === 'restaurants' && (
            <div className="flex items-center gap-2.5 shrink-0">
              {!isCloud && (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="h-10 px-4 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-all duration-200"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Demo Data
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingRestaurant(null);
                  setModalOpen(true);
                }}
                className="h-10 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 shadow-xs transition-all duration-200 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add New Restaurant
              </button>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6 lg:p-8 max-w-[1320px] space-y-6">
          {activeTab === 'cloud' ? (
            <CloudSetupTab />
          ) : activeTab === 'audit' ? (
            <AuditLogDrawer
              logs={effectiveAuditLogs}
              restaurants={data.restaurants}
              loading={auditLogsLoading}
              onRefresh={onRefreshAuditLogs}
            />
          ) : activeTab === 'features' ? (
            <FeatureFlagsTab
              data={data}
              dataMode={dataMode}
              onUpdateTenantFeatures={
                onUpdateTenantFeatures ??
                ((restaurantId, patch) => {
                  if (patch.planTier) {
                    onUpdateRestaurant(restaurantId, { planTier: patch.planTier });
                  }
                })
              }
            />
          ) : (
            <>
              {/* KPI Cards — Stripe/Linear Single-Elevation Grid */}
              <section
                aria-label="Platform statistics"
                className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
              >
                <div className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-5 sm:p-6">
                  <p className="text-xs font-medium text-zinc-500">Total Restaurants</p>
                  <p
                    data-testid="kpi-total-restaurants"
                    className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 tabular-nums mt-2"
                  >
                    {stats.totalRestaurants}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">Provisioned workspaces</p>
                </div>
                <div className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-5 sm:p-6">
                  <p className="text-xs font-medium text-zinc-500">Active Restaurants</p>
                  <p
                    data-testid="kpi-active-restaurants"
                    className="text-2xl sm:text-3xl font-bold tracking-tight text-emerald-700 tabular-nums mt-2"
                  >
                    {stats.activeRestaurants}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {stats.totalRestaurants - stats.activeRestaurants} suspended
                  </p>
                </div>
                <div className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-5 sm:p-6">
                  <p className="text-xs font-medium text-zinc-500">Total Orders</p>
                  <p
                    data-testid="kpi-total-orders"
                    className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 tabular-nums mt-2"
                  >
                    {stats.totalOrders}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">Across all tenants</p>
                </div>
                <div className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-5 sm:p-6">
                  <p className="text-xs font-medium text-zinc-500">Platform Order Value</p>
                  <p className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 tabular-nums mt-2">
                    {formatINR(stats.totalGmv)}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">Incl. packaging, delivery &amp; GST</p>
                </div>
              </section>

              {/* Toolbar: Search + Segmented Status Filter */}
              <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative w-full sm:max-w-xs">
                    <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name, slug, or tenant ID..."
                      aria-label="Search restaurants"
                      className="w-full h-10 pl-10 pr-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 transition-all"
                    />
                  </div>

                  <div
                    className="flex items-center gap-1 p-1 bg-zinc-100/90 border border-zinc-200/60 rounded-xl self-start sm:self-auto"
                    role="group"
                    aria-label="Filter restaurants by status"
                  >
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'active', label: 'Active' },
                        { id: 'suspended', label: 'Suspended' },
                      ] as const
                    ).map((status) => (
                      <button
                        key={status.id}
                        type="button"
                        onClick={() => setStatusFilter(status.id)}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all duration-150 whitespace-nowrap ${
                          statusFilter === status.id
                            ? 'bg-white text-zinc-900 font-semibold shadow-xs'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        {status.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* High-Density Restaurant Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-100 bg-zinc-50/70 text-[11px] font-semibold text-zinc-500">
                        <th className="py-3 pl-5 pr-2">Restaurant</th>
                        <th className="py-3 px-2">Routing &amp; Domains</th>
                        <th className="py-3 px-2 text-right">Fees &amp; GST</th>
                        <th className="py-3 px-2 text-right">Orders</th>
                        <th className="py-3 px-2">Status</th>
                        <th className="py-3 pl-2 pr-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 text-sm">
                      {filteredRestaurants.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-16 px-6 text-center">
                            <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
                              <Store className="w-5 h-5 text-zinc-400" />
                            </div>
                            <p className="text-sm font-semibold text-zinc-900">
                              No matching restaurants
                            </p>
                            <p className="text-xs text-zinc-500 mt-1">
                              Adjust your search filter or onboard a new restaurant tenant.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setStatusFilter('all');
                              }}
                              className="mt-4 px-4 py-2 rounded-xl border border-zinc-200/80 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors"
                            >
                              Clear Filters
                            </button>
                          </td>
                        </tr>
                      ) : (
                        filteredRestaurants.map((restaurant) => {
                          const ordersCount = orderCountByRestaurant[restaurant.id] || 0;
                          return (
                            <tr
                              key={restaurant.id}
                              className="hover:bg-zinc-50/70 transition-colors"
                            >
                              <td className="py-3.5 pl-5 pr-2">
                                <div className="flex items-center gap-2.5 min-w-[180px]">
                                  <div className="rounded-xl overflow-hidden border border-zinc-200/60 shrink-0">
                                    <RestaurantMonogram
                                      name={restaurant.name}
                                      logoUrl={restaurant.logoUrl}
                                      primaryColor={restaurant.primaryColor}
                                      size="sm"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-zinc-900 truncate flex items-center gap-1.5">
                                      <span className="truncate">{restaurant.name}</span>
                                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200/70 text-[10px] font-semibold text-zinc-600 shrink-0">
                                        {PLAN_TIER_META[normalizePlanTier(restaurant.planTier, 'growth')].label}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-zinc-500 flex items-center gap-1 mt-0.5 whitespace-nowrap">
                                      <span>
                                        {restaurant.isOpen ? 'Open' : 'Closed'}
                                      </span>
                                      <span aria-hidden="true" className="text-zinc-300">
                                        ·
                                      </span>
                                      <code className="font-mono text-[10px] text-zinc-500">
                                        {restaurant.id}
                                      </code>
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3.5 px-2 whitespace-nowrap">
                                {(() => {
                                  const urls = buildStorefrontUrls(
                                    restaurant,
                                    DEFAULT_PRIMARY_BASE_DOMAIN
                                  );
                                  return (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1">
                                        <code className="text-[11px] font-mono text-zinc-800 bg-zinc-100/80 px-1.5 py-0.5 rounded-md">
                                          {urls.pathUrl}
                                        </code>
                                        <Link
                                          href={urls.pathUrl}
                                          aria-label={`Open standalone storefront for ${restaurant.name}`}
                                          title="Open standalone URL"
                                          className="p-1 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </Link>
                                      </div>
                                      <div className="flex flex-col gap-0.5">
                                        {urls.subdomainUrl && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-800 bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 rounded w-fit">
                                            Sub: {restaurant.subdomain}.{DEFAULT_PRIMARY_BASE_DOMAIN}
                                          </span>
                                        )}
                                        {urls.customDomainUrl && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-blue-800 bg-blue-50 border border-blue-200/70 px-1.5 py-0.5 rounded w-fit">
                                            Domain: {restaurant.customDomain}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-3.5 px-2 text-right whitespace-nowrap tabular-nums">
                                <div className="text-[11px] font-semibold text-zinc-900">
                                  Del {formatINR(restaurant.deliveryFee)} · Pkg{' '}
                                  {formatINR(restaurant.packagingFee)}
                                </div>
                                <div className="text-[11px] text-zinc-500 mt-0.5">
                                  GST {restaurant.gstPercent}% · Min{' '}
                                  {formatINR(restaurant.minOrderAmount)}
                                </div>
                                <div className="text-[10px] text-zinc-500 mt-0.5 font-mono truncate max-w-[180px] ml-auto">
                                  {restaurant.paymentModes?.upi_qr && restaurant.upiId
                                    ? restaurant.upiId
                                    : restaurant.paymentModes?.upi_qr && restaurant.upiQrImageUrl
                                      ? 'Static QR'
                                      : 'Counter only'}
                                </div>
                              </td>

                              <td className="py-3.5 px-2 text-right text-xs font-bold text-zinc-900 tabular-nums whitespace-nowrap">
                                {ordersCount}
                              </td>

                              <td className="py-3.5 px-2 whitespace-nowrap">
                                {(() => {
                                  const billingStatus: BillingStatus =
                                    restaurant.billingStatus ??
                                    (restaurant.isActive ? 'active' : 'suspended');
                                  const billingMeta =
                                    billingStatus === 'suspended'
                                      ? {
                                          label: 'Suspended',
                                          className:
                                            'border-rose-200 bg-rose-50 text-rose-700',
                                          Icon: Ban,
                                        }
                                      : billingStatus === 'past_due'
                                        ? {
                                            label: 'Past Due',
                                            className:
                                              'border-amber-300 bg-amber-50 text-amber-800',
                                            Icon: Clock,
                                          }
                                        : {
                                            label: 'Active',
                                            className:
                                              'border-emerald-200 bg-emerald-50 text-emerald-700',
                                            Icon: CheckCircle2,
                                          };
                                  const BillingIcon = billingMeta.Icon;
                                  return (
                                    <div className="flex flex-col gap-1 items-start">
                                      <span
                                        data-testid={`billing-pill-${restaurant.id}`}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${billingMeta.className}`}
                                      >
                                        <BillingIcon className="w-3 h-3" />
                                        {billingMeta.label}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateRestaurant(restaurant.id, {
                                            isActive: !restaurant.isActive,
                                          })
                                        }
                                        aria-label={
                                          restaurant.isActive
                                            ? `Deactivate ${restaurant.name}`
                                            : `Activate ${restaurant.name}`
                                        }
                                        className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
                                      >
                                        <Power className="w-2.5 h-2.5" />
                                        {restaurant.isActive ? 'Storefront Live' : 'Storefront Off'}
                                      </button>
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-3.5 pl-2 pr-5 text-right whitespace-nowrap">
                                {(() => {
                                  const overridesMap = overridesArrayToMap(
                                    data.tenantFeatureOverrides,
                                    restaurant.id
                                  );
                                  const controlsEnabled = resolveEffectiveFeature(
                                    'superadmin_controls',
                                    restaurant.planTier ?? 'growth',
                                    overridesMap
                                  ).effective;
                                  return (
                                    <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                                      {controlsEnabled ? (
                                        <>
                                          <button
                                            type="button"
                                            disabled={impersonatingId === restaurant.id}
                                            onClick={async () => {
                                              if (onStartImpersonation) {
                                                setImpersonatingId(restaurant.id);
                                                try {
                                                  await onStartImpersonation(restaurant);
                                                } finally {
                                                  setImpersonatingId(null);
                                                }
                                              } else {
                                                onOpenOwnerPanel(restaurant.id);
                                              }
                                            }}
                                            data-testid={`impersonate-btn-${restaurant.id}`}
                                            aria-label={`View as tenant for ${restaurant.name}`}
                                            className="h-8 px-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1 transition-colors disabled:opacity-60 cursor-pointer"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                            <span>
                                              {impersonatingId === restaurant.id
                                                ? 'Opening…'
                                                : 'View As Tenant'}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setBillingError(null);
                                              setBillingModalRestaurant(restaurant);
                                            }}
                                            data-testid={`billing-btn-${restaurant.id}`}
                                            aria-label={`Manage billing status for ${restaurant.name}`}
                                            className="h-8 px-2.5 rounded-lg border border-zinc-200/80 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                          >
                                            <CreditCard className="w-3.5 h-3.5" />
                                            <span>Billing Status</span>
                                          </button>
                                        </>
                                      ) : (
                                        <span
                                          data-testid={`controls-disabled-${restaurant.id}`}
                                          className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-zinc-100 text-[11px] font-medium text-zinc-500 inline-flex items-center"
                                        >
                                          Controls Disabled (Flag OFF)
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingRestaurant(restaurant);
                                          setModalOpen(true);
                                        }}
                                        aria-label={`Edit fees and branding for ${restaurant.name}`}
                                        className="h-8 px-2.5 rounded-lg border border-zinc-200/80 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1 transition-colors"
                                      >
                                        <Settings2 className="w-3.5 h-3.5" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onOpenOwnerPanel(restaurant.id)}
                                        aria-label={`Open Owner Panel for ${restaurant.name}`}
                                        className="h-8 px-2.5 rounded-lg border border-zinc-200/80 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1 transition-colors"
                                      >
                                        <Store className="w-3.5 h-3.5" />
                                        Owner
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onOpenStorefront(restaurant.id)}
                                        aria-label={`Open Storefront for ${restaurant.name}`}
                                        className="h-8 px-2.5 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 inline-flex items-center gap-1 transition-colors"
                                      >
                                        <Smartphone className="w-3.5 h-3.5" />
                                        Storefront
                                      </button>
                                    </div>
                                  );
                                })()}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Add / Edit Modal */}
      <RestaurantFormModal
        open={modalOpen}
        editingRestaurant={editingRestaurant}
        existingSlugs={existingSlugs}
        existingSubdomains={existingSubdomains}
        existingCustomDomains={existingCustomDomains}
        onClose={() => {
          setModalOpen(false);
          setEditingRestaurant(null);
        }}
        onSubmit={handleFormSubmit}
        onUploadAsset={onUploadAsset}
        cloudMode={isCloud}
      />

      {billingModalRestaurant && (
        <BillingStatusModal
          restaurant={billingModalRestaurant}
          saving={billingSaving}
          error={billingError}
          onClose={() => {
            if (!billingSaving) {
              setBillingModalRestaurant(null);
              setBillingError(null);
            }
          }}
          onSubmit={async (payload) => {
            if (!onUpdateBillingStatus) {
              onUpdateRestaurant(billingModalRestaurant.id, {
                billingStatus: payload.billingStatus,
                suspendedReason:
                  payload.billingStatus === 'active' ? '' : payload.reason,
              });
              setBillingModalRestaurant(null);
              return;
            }
            setBillingSaving(true);
            setBillingError(null);
            try {
              await onUpdateBillingStatus(billingModalRestaurant, payload);
              setBillingModalRestaurant(null);
            } catch (err) {
              setBillingError(
                err instanceof Error
                  ? err.message
                  : 'Unable to update billing status.'
              );
            } finally {
              setBillingSaving(false);
            }
          }}
        />
      )}

      {/* Reset Demo Data Confirmation Dialog */}
      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
        >
          <div className="bg-white rounded-2xl border border-zinc-200/80 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h2 id="reset-dialog-title" className="text-base font-bold text-zinc-900">
                  Reset demo data?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                aria-label="Close reset dialog"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-xs text-zinc-600 leading-relaxed">
                This restores the 2 pre-seeded Indian restaurants (Spice Route Kitchen &amp; Brew
                &amp; Crumb Cafe), clears all custom restaurants/menus, and resets carts and orders
                in localStorage.
              </p>
            </div>
            <div className="border-t border-zinc-200/80 bg-zinc-50/90 px-6 py-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-9 px-4 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetDemoData();
                  setConfirmResetOpen(false);
                }}
                className="h-9 px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
              >
                Reset Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
