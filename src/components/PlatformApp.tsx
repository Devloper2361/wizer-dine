'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import { motion, AnimatePresence } from 'motion/react';
import { dataService } from '@/src/services/dataService';
import { playOrderNotificationChime } from '@/src/lib/supabase';
import { filterByRestaurant, getCartForRestaurant } from '@/src/lib/billing';
import { overridesArrayToMap, resolveEffectiveFeature } from '@/src/lib/featureFlags';
import type { OrderTrackingPatch } from '@/src/lib/orderTracking';
import { DeveloperSwitcherBar } from '@/src/components/DeveloperSwitcherBar';
import { SuperAdminPanel } from '@/src/components/admin/SuperAdminPanel';
import { OwnerPanel } from '@/src/components/owner/OwnerPanel';
import type { CreateDirectOrderPayload } from '@/src/components/owner/CounterPosTab';
import { CustomerStorefront } from '@/src/components/storefront/CustomerStorefront';
import { AuthModal } from '@/src/components/auth/AuthModal';
import type {
  BillingStatus,
  BulkMenuImportItem,
  CartByRestaurant,
  Coupon,
  CouponDiscountType,
  CreateRestaurantInput,
  DataMode,
  ImpersonationSession,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  OwnerTab,
  PaymentMethod,
  PaymentStatus,
  PlanTier,
  PlatformData,
  PortalView,
  ReconciledReorderItem,
  Restaurant,
  StaffMembership,
  SuperAdminAuditLog,
} from '@/src/types';

interface PlatformAppProps {
  initialPortal?: PortalView;
  initialSlug?: string;
  initialTableToken?: string;
  hasLegacyTableParam?: boolean;
  hideSwitcher?: boolean;
}

export function PlatformApp({
  initialPortal = 'admin',
  initialSlug,
  initialTableToken,
  hasLegacyTableParam = false,
  hideSwitcher = false,
}: PlatformAppProps) {
  const [dataMode] = useState<DataMode>(() => dataService.getDataMode());
  const isCloud = dataMode === 'supabase';

  const [data, setData] = useState<PlatformData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [carts, setCarts] = useState<CartByRestaurant>({});
  const [activePortal, setActivePortal] = useState<PortalView>(initialPortal);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string>('');
  const [ownerInitialTab, setOwnerInitialTab] = useState<OwnerTab>('menu');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const soundEnabledRef = useRef<boolean>(true);
  const seenOrderIdsByTenantRef = useRef<Map<string, Set<string>>>(new Map());
  const [trackedOrderIdByRestaurant, setTrackedOrderIdByRestaurant] = useState<
    Record<string, string>
  >({});

  // Supabase Auth state (used only when dataMode === 'supabase')
  const [session, setSession] = useState<Session | null>(null);
  const [memberships, setMemberships] = useState<StaffMembership[]>([]);
  const [authReady, setAuthReady] = useState<boolean>(!isCloud);

  // Module #6: Super Admin Impersonation & Audit Logs
  const [impersonationSession, setImpersonationSession] =
    useState<ImpersonationSession | null>(null);
  const [exitingImpersonation, setExitingImpersonation] = useState(false);
  const [remoteAuditLogs, setRemoteAuditLogs] = useState<SuperAdminAuditLog[] | null>(null);
  const [auditLogsLoading, setAuditLogsLoading] = useState(false);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const showToast = (message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 3000);
  };

  // Initial dual-mode hydration (localStorage in Demo Mode, Supabase in Live Cloud)
  useEffect(() => {
    let active = true;

    if (!isCloud) {
      queueMicrotask(() => {
        if (!active) return;
        const loadedData = dataService.loadPlatformData();
        const loadedCarts = dataService.loadCarts();
        setData(loadedData);
        setCarts(loadedCarts);
        if (initialSlug) {
          const matched = loadedData.restaurants.find((r) => r.slug === initialSlug);
          if (matched) {
            setSelectedRestaurantId(matched.id);
            return;
          }
        }
        setSelectedRestaurantId(loadedData.restaurants[0]?.id || '');
      });
      return () => {
        active = false;
      };
    }

    (async () => {
      try {
        const [loadedData, currentSession] = await Promise.all([
          dataService.fetchPlatformData(),
          dataService.getSession(),
        ]);
        if (!active) return;
        const loadedCarts = dataService.loadCarts();
        setData(loadedData);
        setCarts(loadedCarts);
        setSession(currentSession);
        if (currentSession?.user?.id) {
          const staff = await dataService.fetchStaffMemberships(currentSession.user.id);
          if (active) setMemberships(staff);
        }
        if (initialSlug) {
          const matched = loadedData.restaurants.find((r) => r.slug === initialSlug);
          setSelectedRestaurantId(matched?.id || loadedData.restaurants[0]?.id || '');
        } else {
          setSelectedRestaurantId(loadedData.restaurants[0]?.id || '');
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load platform data from Supabase.'
        );
      } finally {
        if (active) setAuthReady(true);
      }
    })();

    const unsubscribeAuth = dataService.onAuthStateChange((nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user?.id) {
        Promise.all([
          dataService.fetchStaffMemberships(nextSession.user.id),
          dataService.fetchPlatformData(),
        ])
          .then(([staff, refreshed]) => {
            if (!active) return;
            setMemberships(staff);
            setData(refreshed);
          })
          .catch(() => {
            // Keep existing view state if background refresh fails
          });
      } else {
        setMemberships([]);
        setData((prev) => (prev ? { ...prev, orders: [] } : prev));
      }
    });

    return () => {
      active = false;
      unsubscribeAuth();
    };
  }, [initialSlug, isCloud]);

  // Hydrate any active impersonation session from server cookie/store (async, zero sync setState)
  useEffect(() => {
    let active = true;
    fetch('/api/admin/impersonation', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const json = (await res.json()) as { session?: ImpersonationSession | null };
        if (!active) return;
        if (json.session) {
          setImpersonationSession(json.session);
          if (!hideSwitcher) {
            setSelectedRestaurantId(json.session.tenantId);
          }
        }
      })
      .catch(() => {
        // Ignore offline/network issues cleanly
      });
    return () => {
      active = false;
    };
  }, [hideSwitcher]);

  const handleRefreshAuditLogs = async () => {
    setAuditLogsLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (isCloud && session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
      const res = await fetch('/api/admin/audit-logs', {
        headers,
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json()) as { logs?: SuperAdminAuditLog[] };
      if (Array.isArray(json.logs)) {
        setRemoteAuditLogs(json.logs);
      }
    } finally {
      setAuditLogsLoading(false);
    }
  };

  const handleStartImpersonation = async (restaurant: Restaurant) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (isCloud && session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch(
      `/api/admin/tenants/${encodeURIComponent(restaurant.id)}/impersonate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          restaurantName: restaurant.name,
          slug: restaurant.slug,
        }),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      session?: ImpersonationSession;
      auditLog?: SuperAdminAuditLog;
      error?: string;
    };
    if (!res.ok || !json.session) {
      showToast(json.error || 'Unable to start impersonation session.');
      return;
    }
    setImpersonationSession(json.session);
    if (json.auditLog && data) {
      setData(dataService.appendAuditLogLocal(data, json.auditLog));
    }
    setSelectedRestaurantId(restaurant.id);
    setOwnerInitialTab('menu');
    setActivePortal('owner');
    showToast(`Impersonating ${restaurant.name}`);
  };

  const handleExitImpersonation = async () => {
    if (!impersonationSession) return;
    setExitingImpersonation(true);
    try {
      const headers: Record<string, string> = {};
      if (isCloud && session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
      const res = await fetch(
        `/api/admin/tenants/${encodeURIComponent(impersonationSession.tenantId)}/impersonate`,
        { method: 'DELETE', headers }
      );
      const json = (await res.json().catch(() => ({}))) as {
        auditLog?: SuperAdminAuditLog | null;
      };
      if (json.auditLog && data) {
        setData(dataService.appendAuditLogLocal(data, json.auditLog));
      }
    } finally {
      setImpersonationSession(null);
      setExitingImpersonation(false);
      setActivePortal('admin');
      showToast('Exited impersonation mode.');
    }
  };

  const handleUpdateBillingStatus = async (
    restaurant: Restaurant,
    payload: { billingStatus: BillingStatus; reason: string }
  ) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (isCloud && session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch(
      `/api/admin/tenants/${encodeURIComponent(restaurant.id)}/billing-status`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      auditLog?: SuperAdminAuditLog;
    };
    if (!res.ok) {
      throw new Error(json.error || `Failed to update billing status (HTTP ${res.status}).`);
    }
    if (data) {
      setData(
        dataService.updateBillingStatusLocal(data, restaurant.id, {
          billingStatus: payload.billingStatus,
          reason: payload.reason,
          actorId: session?.user?.id || 'local_super_admin',
          auditLog: json.auditLog,
        })
      );
    }
    if (remoteAuditLogs && json.auditLog) {
      setRemoteAuditLogs([json.auditLog, ...remoteAuditLogs]);
    }
    const label =
      payload.billingStatus === 'suspended'
        ? 'Suspended'
        : payload.billingStatus === 'past_due'
          ? 'Marked Past Due'
          : 'Reactivated';
    showToast(`${label} ${restaurant.name}`);
  };

  const activeRestaurant = useMemo(() => {
    if (!data) return null;
    if (initialSlug && hideSwitcher) {
      return data.restaurants.find((r) => r.slug === initialSlug) || null;
    }
    return (
      data.restaurants.find((r) => r.id === selectedRestaurantId) ||
      data.restaurants[0] ||
      null
    );
  }, [data, selectedRestaurantId, initialSlug, hideSwitcher]);

  const isSuperAdmin = useMemo(
    () => memberships.some((m) => m.role === 'super_admin'),
    [memberships]
  );

  const canManageActiveRestaurant = useMemo(() => {
    if (!isCloud) return true;
    if (!session) return false;
    if (isSuperAdmin) return true;
    if (!activeRestaurant) return false;
    return memberships.some(
      (m) => m.role === 'owner' && m.restaurantId === activeRestaurant.id
    );
  }, [isCloud, session, isSuperAdmin, activeRestaurant, memberships]);

  const canAccessAdmin = !isCloud || (Boolean(session) && isSuperAdmin);

  // Supabase Realtime subscription strictly filtered to the active restaurant_id
  const activeRestaurantId = activeRestaurant?.id || '';
  useEffect(() => {
    if (!isCloud || !activeRestaurantId || !canManageActiveRestaurant) return;
    if (activePortal !== 'owner') return;

    const unsubscribe = dataService.subscribeToRestaurantOrders(
      activeRestaurantId,
      (event) => {
        if (event.eventType === 'INSERT' && event.order) {
          const incoming = event.order;
          setData((prev) => {
            if (!prev) return prev;
            const exists = prev.orders.some((o) => o.id === incoming.id);
            if (exists) {
              return {
                ...prev,
                orders: prev.orders.map((o) => (o.id === incoming.id ? incoming : o)),
              };
            }
            return {
              ...prev,
              orders: [incoming, ...prev.orders],
            };
          });
          showToast(`New order received: ${incoming.id}`);
        } else if (event.eventType === 'UPDATE' && event.order) {
          const updated = event.order;
          setData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
            };
          });
        } else if (event.eventType === 'DELETE' && event.orderId) {
          const deletedId = event.orderId;
          setData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              orders: prev.orders.filter((o) => o.id !== deletedId),
            };
          });
        }
      }
    );

    return unsubscribe;
  }, [isCloud, activeRestaurantId, canManageActiveRestaurant, activePortal]);

  // Cross-tab live sync in Demo Mode so Customer Storefront <-> Owner Panel update live
  useEffect(() => {
    if (isCloud) return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'thalidesk_v1_data') {
        const refreshed = dataService.loadPlatformData();
        setData(refreshed);
      } else if (event.key === 'thalidesk_v1_carts') {
        setCarts(dataService.loadCarts());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isCloud]);

  // Universal new-order chime for active restaurant (works in both Demo & Live Cloud)
  useEffect(() => {
    if (!data || !activeRestaurantId) return;
    const tenantOrders = filterByRestaurant(data.orders, activeRestaurantId);
    const seenMap = seenOrderIdsByTenantRef.current;
    const previous = seenMap.get(activeRestaurantId);

    if (!previous) {
      seenMap.set(activeRestaurantId, new Set(tenantOrders.map((o) => o.id)));
      return;
    }

    const newlyAdded = tenantOrders.filter((o) => !previous.has(o.id));
    if (newlyAdded.length > 0) {
      for (const order of newlyAdded) {
        previous.add(order.id);
      }
      if (soundEnabledRef.current) {
        playOrderNotificationChime();
      }
    }
  }, [data, activeRestaurantId]);

  const scopedCategories = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.categories, activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedMenuItems = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.menuItems, activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedOrders = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.orders, activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedCoupons = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.coupons ?? [], activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedFeedback = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.customerFeedback ?? [], activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedCustomerFavorites = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.customerFavorites ?? [], activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedLoyaltyTransactions = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.loyaltyTransactions ?? [], activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedCustomerReferrals = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.customerReferrals ?? [], activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedTables = useMemo(
    () =>
      data && activeRestaurant
        ? filterByRestaurant(data.tables ?? [], activeRestaurant.id)
        : [],
    [data, activeRestaurant]
  );

  const scopedCartItems = useMemo(
    () =>
      activeRestaurant ? getCartForRestaurant(carts, activeRestaurant.id) : [],
    [carts, activeRestaurant]
  );

  const activeTrackedOrder = useMemo(() => {
    if (!data || !activeRestaurant) return null;
    const id = trackedOrderIdByRestaurant[activeRestaurant.id];
    if (!id) return null;
    return (
      data.orders.find(
        (o) => o.id === id && o.restaurantId === activeRestaurant.id
      ) || null
    );
  }, [data, activeRestaurant, trackedOrderIdByRestaurant]);

  const activeDeliveryEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'channel_delivery',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeTakeawayEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'channel_takeaway',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeDineInEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'channel_qr_dinein',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeMenuDynamicEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'menu_dynamic',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeOrderLiveTrackingEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'order_live_tracking',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activePaymentsSplitEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'payments_split',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeQuickReorderEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'customer_quick_reorder',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const loyaltyFeatureState = useMemo(() => {
    if (!data || !activeRestaurant) {
      return { effective: true, blockedByCrm: false };
    }
    const resolved = resolveEffectiveFeature(
      'loyalty_wallet',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    );
    return {
      effective: resolved.effective,
      blockedByCrm: Boolean(resolved.blockedBy?.includes('crm_customer_db')),
    };
  }, [data, activeRestaurant]);
  const activeLoyaltyWalletEnabled = loyaltyFeatureState.effective;
  const activeLoyaltyBlockedByCrm = loyaltyFeatureState.blockedByCrm;

  const activeCouponsAutoDiscountsEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'coupons_auto_discounts',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeFeedbackShieldEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'feedback_shield',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeCrmCustomerDbEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'crm_customer_db',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const kdsFeatureState = useMemo(() => {
    if (!data || !activeRestaurant) {
      return { effective: true, blockedByPos: false };
    }
    const resolved = resolveEffectiveFeature(
      'pos_kds_display',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    );
    return {
      effective: resolved.effective,
      blockedByPos: Boolean(resolved.blockedBy?.includes('pos_cloud_billing')),
    };
  }, [data, activeRestaurant]);
  const activeKdsEnabled = kdsFeatureState.effective;
  const activeKdsBlockedByPos = kdsFeatureState.blockedByPos;

  const activeStaffRbacEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'core_role_access',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeInventoryEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'inventory_recipes',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeAnalyticsEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'inv_analytics_dashboard',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeAnalyticsExportEnabled = useMemo(() => {
    if (!data || !activeRestaurant) return true;
    return resolveEffectiveFeature(
      'inv_gst_csv_export',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    ).effective;
  }, [data, activeRestaurant]);

  const activeReservationsResolution = useMemo(() => {
    if (!data || !activeRestaurant) {
      return { effective: true, blockedByDineIn: false };
    }
    const resolved = resolveEffectiveFeature(
      'table_reservations',
      activeRestaurant.planTier,
      overridesArrayToMap(data.tenantFeatureOverrides, activeRestaurant.id)
    );
    return {
      effective: resolved.effective,
      blockedByDineIn: Boolean(resolved.blockedBy?.includes('channel_qr_dinein')),
    };
  }, [data, activeRestaurant]);

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="bg-white border border-rose-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl p-7 max-w-md w-full text-center space-y-3">
          <h1 className="text-lg font-bold text-zinc-900">
            Could not connect to Supabase
          </h1>
          <p className="text-xs text-zinc-600 leading-relaxed">{loadError}</p>
          <p className="text-[11px] text-zinc-500">
            Verify your <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>, anon key,
            and that <code className="font-mono">supabase/schema.sql</code> has been executed.
          </p>
        </div>
      </div>
    );
  }

  // Loading skeleton (clean layout-matched shell)
  if (!data || !authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FA]">
        {!hideSwitcher && <div className="h-12 bg-zinc-950" />}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="h-8 w-56 bg-zinc-200/80 rounded-xl animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl animate-pulse"
              />
            ))}
          </div>
          <div className="h-72 bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (hideSwitcher && initialSlug && !activeRestaurant) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl p-8 max-w-md w-full text-center space-y-3">
          <h1 className="text-xl font-bold text-zinc-900">Storefront not found</h1>
          <p className="text-sm text-zinc-600">
            No restaurant matches <code className="font-mono">/r/{initialSlug}</code>.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
          >
            Back to ThaliDesk
          </Link>
        </div>
      </div>
    );
  }

  const runMutation = async (fn: () => Promise<void>, fallbackMessage: string) => {
    try {
      await fn();
    } catch (err) {
      showToast(err instanceof Error ? err.message : fallbackMessage);
    }
  };

  const handleUploadAsset = async (
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ): Promise<string | null> => {
    if (!isCloud) return null;
    return dataService.uploadAsset(file, restaurantId, folder);
  };

  const handleSignIn = async (email: string, password: string) => {
    const nextSession = await dataService.signInWithPassword(email, password);
    setSession(nextSession);
    const [staff, refreshed] = await Promise.all([
      dataService.fetchStaffMemberships(nextSession.user.id),
      dataService.fetchPlatformData(),
    ]);
    setMemberships(staff);
    setData(refreshed);
    showToast(`Signed in as ${nextSession.user.email || email}`);
  };

  const handleSignOut = async () => {
    await dataService.signOut();
    setSession(null);
    setMemberships([]);
    setData((prev) => (prev ? { ...prev, orders: [] } : prev));
    showToast('Signed out.');
  };

  const handleCreateRestaurant = (input: CreateRestaurantInput) => {
    void runMutation(async () => {
      const result = await dataService.createRestaurantAsync(data, input);
      setData(result.data);
      if (!selectedRestaurantId) setSelectedRestaurantId(result.restaurant.id);
      showToast(`Created ${result.restaurant.name} (/r/${result.restaurant.slug})`);
    }, 'Failed to create restaurant.');
  };

  const handleUpdateRestaurant = (
    restaurantId: string,
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ) => {
    void runMutation(async () => {
      const next = await dataService.updateRestaurantAsync(data, restaurantId, patch);
      setData(next);
      if (patch.isActive === false) {
        showToast('Restaurant suspended — ordering disabled.');
      } else if (patch.isActive === true) {
        showToast('Restaurant reactivated.');
      } else {
        showToast('Restaurant settings saved.');
      }
    }, 'Failed to update restaurant.');
  };

  const handleResetDemoData = () => {
    const reset = dataService.resetDemoData();
    setData(reset.data);
    setCarts(reset.carts);
    setSelectedRestaurantId(reset.data.restaurants[0]?.id || '');
    showToast('Demo data restored.');
  };

  const handleCreateCategory = (name: string) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.createCategoryAsync(data, activeRestaurant.id, name);
      setData(next);
      showToast(`Category "${name}" added.`);
    }, 'Failed to add category.');
  };

  const handleUpdateCategory = (categoryId: string, name: string) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.updateCategoryAsync(
        data,
        activeRestaurant.id,
        categoryId,
        name
      );
      setData(next);
      showToast('Category renamed.');
    }, 'Failed to rename category.');
  };

  const handleDeleteCategory = (categoryId: string) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.deleteCategoryAsync(
        data,
        activeRestaurant.id,
        categoryId
      );
      setData(next);
      showToast('Category removed.');
    }, 'Failed to remove category.');
  };

  const handleCreateMenuItem = (input: Omit<MenuItem, 'id' | 'restaurantId'>) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.createMenuItemAsync(
        data,
        activeRestaurant.id,
        input
      );
      setData(next);
      showToast(`"${input.name}" added to menu.`);
    }, 'Failed to add dish.');
  };

  const handleUpdateMenuItem = (
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.updateMenuItemAsync(
        data,
        activeRestaurant.id,
        menuItemId,
        patch
      );
      setData(next);
      if (patch.inStock === false) {
        showToast('Marked Out of Stock on storefront.');
      } else if (patch.inStock === true) {
        showToast('Marked In Stock on storefront.');
      } else {
        showToast('Dish updated.');
      }
    }, 'Failed to update dish.');
  };

  const handleDeleteMenuItem = (menuItemId: string) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.deleteMenuItemAsync(
        data,
        activeRestaurant.id,
        menuItemId
      );
      setData(next);
      showToast('Dish removed from menu.');
    }, 'Failed to remove dish.');
  };

  const handleBulkImportMenu = async (items: BulkMenuImportItem[]) => {
    if (!activeRestaurant) return;
    const result = await dataService.bulkImportMenuAsync(
      data,
      activeRestaurant.id,
      items
    );
    setData(result.data);
    showToast(
      `Imported ${result.createdItems} ${result.createdItems === 1 ? 'dish' : 'dishes'}${
        result.createdCategories > 0
          ? ` and created ${result.createdCategories} new ${
              result.createdCategories === 1 ? 'category' : 'categories'
            }`
          : ''
      }.`
    );
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.updateOrderStatusAsync(
        data,
        activeRestaurant.id,
        orderId,
        status
      );
      setData(next);
      showToast(`Order ${orderId} updated to ${status}.`);
    }, 'Failed to update order status.');
  };

  const handleUpdateOrderTracking = async (
    orderId: string,
    patch: OrderTrackingPatch
  ) => {
    if (!activeRestaurant) return;
    try {
      const next = await dataService.updateOrderTrackingAsync(
        data,
        activeRestaurant.id,
        orderId,
        patch
      );
      setData(next);
      showToast(
        patch.status === 'out_for_delivery'
          ? `Rider dispatched for ${orderId}.`
          : `Live GPS updated for ${orderId}.`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to update rider tracking.';
      showToast(message);
    }
  };

  const handleUpdateOrderPaymentStatus = (
    orderId: string,
    paymentStatus: PaymentStatus
  ) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.updateOrderPaymentStatusAsync(
        data,
        activeRestaurant.id,
        orderId,
        paymentStatus
      );
      setData(next);
      showToast(
        paymentStatus === 'paid'
          ? `Payment confirmed for ${orderId}.`
          : `Payment status updated for ${orderId}.`
      );
    }, 'Failed to update payment status.');
  };

  const handleKdsAction = async (
    orderId: string,
    payload: import('@/src/lib/kdsEngine').KdsActionPayload
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!activeRestaurant) return { ok: false, error: 'No active restaurant.' };
    if (!activeKdsEnabled) {
      return { ok: false, error: 'Kitchen Display System is currently disabled.' };
    }
    if (isCloud) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }
        const res = await fetch(
          `/api/owner/tenants/${encodeURIComponent(activeRestaurant.id)}/kds/tickets/${encodeURIComponent(orderId)}`,
          {
            method: 'PATCH',
            headers,
            body: JSON.stringify(payload),
          }
        );
        const body = (await res.json().catch(() => ({}))) as {
          order?: Order;
          error?: string;
        };
        if (!res.ok || !body.order) {
          return { ok: false, error: body.error || 'Could not update kitchen ticket.' };
        }
        setData((prev) =>
          prev
            ? {
                ...prev,
                orders: prev.orders.map((o) =>
                  o.id === orderId && o.restaurantId === activeRestaurant.id
                    ? body.order!
                    : o
                ),
              }
            : prev
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error updating ticket.',
        };
      }
    }

    const result = dataService.updateOrderKds(
      data,
      activeRestaurant.id,
      orderId,
      payload,
      { trackingEnabled: activeOrderLiveTrackingEnabled }
    );
    if (result.error) {
      return { ok: false, error: result.error };
    }
    setData(result.data);
    return { ok: true };
  };

  const handleSaveKdsSettings = async (next: {
    stations: string[];
    warnMinutes: number;
    overdueMinutes: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!activeRestaurant) return { ok: false, error: 'No active restaurant.' };
    if (!activeKdsEnabled) {
      return { ok: false, error: 'Kitchen Display System is currently disabled.' };
    }
    if (isCloud) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }
        const res = await fetch(
          `/api/owner/tenants/${encodeURIComponent(activeRestaurant.id)}/kds-settings`,
          {
            method: 'PATCH',
            headers,
            body: JSON.stringify(next),
          }
        );
        const body = (await res.json().catch(() => ({}))) as {
          stations?: string[];
          warnMinutes?: number;
          overdueMinutes?: number;
          error?: string;
        };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not save KDS settings.' };
        }
        setData((prev) =>
          prev
            ? {
                ...prev,
                restaurants: prev.restaurants.map((r) =>
                  r.id === activeRestaurant.id
                    ? {
                        ...r,
                        kdsStations: body.stations ?? next.stations,
                        kdsWarnMinutes: body.warnMinutes ?? next.warnMinutes,
                        kdsOverdueMinutes: body.overdueMinutes ?? next.overdueMinutes,
                      }
                    : r
                ),
              }
            : prev
        );
        showToast('KDS stations & SLA timers saved.');
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error saving KDS settings.',
        };
      }
    }

    handleUpdateRestaurant(activeRestaurant.id, {
      kdsStations: next.stations,
      kdsWarnMinutes: next.warnMinutes,
      kdsOverdueMinutes: next.overdueMinutes,
    });
    return { ok: true };
  };

  const handlePayOrderSplit = async (
    order: Order,
    splitId: string,
    paymentMethod: 'upi_qr' | 'card' | 'cash' | 'cod'
  ) => {
    if (!activeRestaurant) return;
    try {
      const result = await dataService.payOrderSplitAsync(data, {
        order,
        splitId,
        paymentMethod,
        actor: 'staff',
        authToken: session?.access_token,
      });
      setData(result.data);
      showToast(
        result.orderSettled
          ? `All shares settled! Order ${order.id} marked Paid.`
          : `Share marked paid for ${order.id}.`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to mark split share paid.'
      );
    }
  };

  const handleMarkEBillSent = (orderId: string, customerPhone?: string) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.markOrderEBillSentAsync(
        data,
        activeRestaurant.id,
        orderId,
        customerPhone
      );
      setData(next);
      showToast(`e-Bill marked as sent for ${orderId}.`);
    }, 'Failed to record WhatsApp e-Bill status.');
  };

  const handleCreateCoupon = (input: {
    code: string;
    title?: string;
    description?: string;
    discountType: CouponDiscountType;
    value: number;
    maxDiscount?: number;
    minOrderAmount: number;
    isAutoApply?: boolean;
    isHappyHour?: boolean;
    happyHourStart?: string;
    happyHourEnd?: string;
    activeDays?: number[];
    applicableOrderTypes?: OrderType[];
    usageLimit?: number;
    startsAt?: string | null;
    expiresAt?: string | null;
    priority?: number;
    isActive: boolean;
  }) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      if (activeCouponsAutoDiscountsEnabled) {
        try {
          const serverCoupon = await dataService.createOwnerCoupon(
            activeRestaurant.id,
            input
          );
          const nextData: PlatformData = {
            ...data,
            coupons: [
              serverCoupon,
              ...(data.coupons ?? []).filter((c) => c.id !== serverCoupon.id),
            ],
          };
          dataService.savePlatformData(nextData);
          setData(nextData);
          showToast(`Offer "${serverCoupon.code}" created.`);
          return;
        } catch (apiErr) {
          if (isCloud) throw apiErr;
        }
      }
      const next = await dataService.createCouponAsync(data, activeRestaurant.id, input);
      setData(next);
      showToast(`Coupon "${input.code}" created.`);
    }, 'Failed to create coupon.');
  };

  const handleUpdateCoupon = (
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.updateCouponAsync(
        data,
        activeRestaurant.id,
        couponId,
        patch
      );
      setData(next);
      showToast(
        patch.isActive === false
          ? 'Coupon paused.'
          : patch.isActive === true
            ? 'Coupon activated.'
            : 'Coupon updated.'
      );
    }, 'Failed to update coupon.');
  };

  const handleDeleteCoupon = (couponId: string) => {
    if (!activeRestaurant) return;
    void runMutation(async () => {
      const next = await dataService.deleteCouponAsync(
        data,
        activeRestaurant.id,
        couponId
      );
      setData(next);
      showToast('Coupon deleted.');
    }, 'Failed to delete coupon.');
  };

  const handleSubmitOrderRatingFeedback = async (params: {
    orderId: string;
    customerName: string;
    customerPhone: string;
    rating: number;
    comment: string;
  }) => {
    if (!activeRestaurant) return;
    const next = await dataService.submitOrderRatingFeedbackAsync(
      data,
      activeRestaurant.id,
      params
    );
    setData(next);
    showToast(
      params.rating >= 4
        ? 'Thanks for rating us!'
        : 'Private feedback sent to the owner.'
    );
  };

  const handleCreateTable = async (tableNumber: string) => {
    if (!activeRestaurant) return;
    const result = await dataService.createRestaurantTableAsync(
      data,
      activeRestaurant.id,
      tableNumber
    );
    setData(result.data);
    showToast(`Table ${result.table.tableNumber} created with a unique QR token.`);
  };

  const handleRegenerateTableToken = async (tableId: string) => {
    if (!activeRestaurant) return;
    await runMutation(async () => {
      const result = await dataService.regenerateTableTokenAsync(
        data,
        activeRestaurant.id,
        tableId
      );
      setData(result.data);
      if (result.table) {
        showToast(
          `Rotated QR token for Table ${result.table.tableNumber}. Old QR codes are now invalid.`
        );
      }
    }, 'Failed to regenerate QR token.');
  };

  const handleToggleTableActive = async (tableId: string, isActive: boolean) => {
    if (!activeRestaurant) return;
    await runMutation(async () => {
      const next = await dataService.toggleTableActiveAsync(
        data,
        activeRestaurant.id,
        tableId,
        isActive
      );
      setData(next);
      showToast(isActive ? 'Table QR enabled.' : 'Table QR disabled.');
    }, 'Failed to update table status.');
  };

  const handleDeleteTable = async (tableId: string) => {
    if (!activeRestaurant) return;
    await runMutation(async () => {
      const next = await dataService.deleteRestaurantTableAsync(
        data,
        activeRestaurant.id,
        tableId
      );
      setData(next);
      showToast('Table removed.');
    }, 'Failed to delete table.');
  };

  const handleUpdateCartQty = (item: MenuItem, delta: number) => {
    if (!activeRestaurant) return;
    setCarts(dataService.updateCartItemQty(carts, activeRestaurant.id, item, delta));
  };

  const handleUpdateCartQtyById = (menuItemId: string, delta: number) => {
    if (!activeRestaurant) return;
    const item = scopedMenuItems.find((m) => m.id === menuItemId);
    if (!item) return;
    setCarts(dataService.updateCartItemQty(carts, activeRestaurant.id, item, delta));
  };

  const handleAddCustomizedCartItem = (
    item: MenuItem,
    options: {
      unitPrice: number;
      qty?: number;
      selectedVariant?: MenuItemVariant;
      selectedAddons?: MenuItemAddon[];
      cookingNote?: string;
    }
  ) => {
    if (!activeRestaurant) return;
    setCarts(
      dataService.addCustomizedCartItem(carts, activeRestaurant.id, item, options)
    );
    showToast(`Added ${item.name} to cart.`);
  };

  const handleUpdateCartLineQty = (cartKey: string, delta: number) => {
    if (!activeRestaurant) return;
    setCarts(
      dataService.updateCartLineQty(carts, activeRestaurant.id, cartKey, delta)
    );
  };

  const handleReorderItems = (orderItems: OrderItem[]) => {
    if (!activeRestaurant) return;
    setCarts(
      dataService.reorderItemsToCart(
        carts,
        activeRestaurant.id,
        orderItems,
        scopedMenuItems
      )
    );
    showToast('Previous meal added to cart!');
  };

  const handleApplyReconciledReorder = (reconciledItems: ReconciledReorderItem[]) => {
    if (!activeRestaurant || reconciledItems.length === 0) return;
    setCarts(
      dataService.applyReconciledReorderToCart(
        carts,
        activeRestaurant.id,
        reconciledItems,
        scopedMenuItems
      )
    );
    showToast(
      `Added ${reconciledItems.length} ${reconciledItems.length === 1 ? 'dish' : 'dishes'} at today's menu prices.`
    );
  };

  const handleClearCart = () => {
    if (!activeRestaurant) return;
    setCarts(dataService.clearRestaurantCart(carts, activeRestaurant.id));
  };

  const handlePlaceOrder = async (params: {
    orderId: string;
    customerName: string;
    customerPhone: string;
    deliveryAddress?: string;
    deliveryLandmark?: string;
    deliveryPincode?: string;
    deliveryInstructions?: string;
    orderType: OrderType;
    tableNumber?: string;
    tableToken?: string;
    dineInPin?: string;
    paymentMethod: PaymentMethod;
    upiRef?: string;
    couponCode?: string;
    referralCode?: string;
    referralDiscount?: number;
    loyaltyRedeemed?: number;
    isScheduled?: boolean;
    scheduledFor?: string;
    whatsappOptIn?: boolean;
  }): Promise<Order> => {
    if (!activeRestaurant) {
      throw new Error('No active restaurant selected');
    }
    const result = await dataService.placeOrderAsync(data, carts, {
      restaurant: activeRestaurant,
      loyaltyWalletEnabled: activeLoyaltyWalletEnabled,
      couponsAutoDiscountsEnabled: activeCouponsAutoDiscountsEnabled,
      ...params,
    });
    setData(result.data);
    setCarts(result.carts);
    setTrackedOrderIdByRestaurant((prev) => ({
      ...prev,
      [activeRestaurant.id]: result.order.id,
    }));
    showToast(`Order ${result.order.id} placed for ${activeRestaurant.name}.`);
    return result.order;
  };

  const handleCreateDirectOrder = async (
    payload: CreateDirectOrderPayload
  ): Promise<Order> => {
    if (!activeRestaurant) {
      throw new Error('No active restaurant selected');
    }
    const result = await dataService.createDirectOrderAsync(data, {
      restaurant: activeRestaurant,
      couponsAutoDiscountsEnabled: activeCouponsAutoDiscountsEnabled,
      ...payload,
    });
    setData(result.data);
    showToast(`POS bill ${result.order.id} saved for ${activeRestaurant.name}.`);
    return result.order;
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
      {!hideSwitcher && (
        <DeveloperSwitcherBar
          activePortal={activePortal}
          onChangePortal={(portal) => setActivePortal(portal)}
          restaurants={data.restaurants}
          selectedRestaurantId={
            impersonationSession ? impersonationSession.tenantId : activeRestaurant?.id || ''
          }
          impersonationLocked={Boolean(impersonationSession)}
          onSelectRestaurant={(id) => {
            if (impersonationSession && id !== impersonationSession.tenantId) {
              showToast('Exit impersonation mode before switching restaurants.');
              return;
            }
            setSelectedRestaurantId(id);
            const target = data.restaurants.find((r) => r.id === id);
            if (target && activePortal !== 'admin') {
              showToast(`Switched workspace to ${target.name}`);
            }
          }}
          dataMode={dataMode}
          userEmail={session?.user?.email || null}
          onSignOut={isCloud && session ? () => void handleSignOut() : undefined}
        />
      )}

      <div className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activePortal}-${activeRestaurant?.id || 'none'}-${canAccessAdmin}-${canManageActiveRestaurant}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {activePortal === 'admin' && !hideSwitcher && (
              canAccessAdmin ? (
                <SuperAdminPanel
                  data={data}
                  dataMode={dataMode}
                  onCreateRestaurant={handleCreateRestaurant}
                  onUpdateRestaurant={handleUpdateRestaurant}
                  onOpenOwnerPanel={(id) => {
                    setSelectedRestaurantId(id);
                    setOwnerInitialTab('menu');
                    setActivePortal('owner');
                  }}
                  onOpenStorefront={(id) => {
                    setSelectedRestaurantId(id);
                    setActivePortal('storefront');
                  }}
                  onResetDemoData={handleResetDemoData}
                  onUploadAsset={isCloud ? handleUploadAsset : undefined}
                  onUpdateTenantFeatures={async (restaurantId, patch) => {
                    const result = await dataService.updateTenantFeaturesAsync(
                      data,
                      restaurantId,
                      patch
                    );
                    setData(result.data);
                    if (result.autoEnabledParents.length > 0) {
                      showToast(
                        `Enabled with required parent(s): ${result.autoEnabledParents.join(', ')}`
                      );
                    } else if (result.softDisabledChildren.length > 0) {
                      showToast(
                        `Soft-disabled ${result.softDisabledChildren.length} dependent sub-feature(s)`
                      );
                    } else {
                      showToast(
                        patch.planTier
                          ? `Updated plan tier to ${patch.planTier.toUpperCase()}`
                          : 'Saved feature flag override'
                      );
                    }
                    return {
                      autoEnabledParents: result.autoEnabledParents,
                      softDisabledChildren: result.softDisabledChildren,
                    };
                  }}
                  auditLogs={
                    isCloud
                      ? remoteAuditLogs ?? data.superadminAuditLogs ?? []
                      : data.superadminAuditLogs ?? remoteAuditLogs ?? []
                  }
                  auditLogsLoading={auditLogsLoading}
                  onRefreshAuditLogs={() => void handleRefreshAuditLogs()}
                  onStartImpersonation={handleStartImpersonation}
                  onUpdateBillingStatus={handleUpdateBillingStatus}
                />
              ) : (
                <AuthModal
                  portal="admin"
                  userEmail={session?.user?.email || null}
                  accessDeniedReason={
                    session
                      ? 'This account does not have the super_admin role in public.restaurant_staff.'
                      : null
                  }
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onBackToStorefront={() => setActivePortal('storefront')}
                />
              )
            )}

            {activePortal === 'owner' && !hideSwitcher && (
              !canManageActiveRestaurant ? (
                <AuthModal
                  portal="owner"
                  restaurantName={activeRestaurant?.name}
                  userEmail={session?.user?.email || null}
                  accessDeniedReason={
                    session
                      ? `This account is not assigned as an owner for ${activeRestaurant?.name || 'this restaurant'} in public.restaurant_staff.`
                      : null
                  }
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onBackToStorefront={() => setActivePortal('storefront')}
                />
              ) : activeRestaurant ? (
                <OwnerPanel
                  key={`${activeRestaurant.id}-${ownerInitialTab}`}
                  restaurant={activeRestaurant}
                  categories={scopedCategories}
                  menuItems={scopedMenuItems}
                  orders={scopedOrders}
                  coupons={scopedCoupons}
                  feedback={scopedFeedback}
                  tables={scopedTables}
                  initialTab={ownerInitialTab}
                  cloudMode={isCloud}
                  deliveryEnabled={activeDeliveryEnabled}
                  takeawayEnabled={activeTakeawayEnabled}
                  dineInEnabled={activeDineInEnabled}
                  menuDynamicEnabled={activeMenuDynamicEnabled}
                  orderLiveTrackingEnabled={activeOrderLiveTrackingEnabled}
                  paymentsSplitEnabled={activePaymentsSplitEnabled}
                  customerQuickReorderEnabled={activeQuickReorderEnabled}
                  customerFavorites={scopedCustomerFavorites}
                  loyaltyWalletEnabled={activeLoyaltyWalletEnabled}
                  loyaltyBlockedByCrm={activeLoyaltyBlockedByCrm}
                  loyaltyTransactions={scopedLoyaltyTransactions}
                  customerReferrals={scopedCustomerReferrals}
                  couponsAutoDiscountsEnabled={activeCouponsAutoDiscountsEnabled}
                  feedbackShieldEnabled={activeFeedbackShieldEnabled}
                  crmCustomerDbEnabled={activeCrmCustomerDbEnabled}
                  kdsEnabled={activeKdsEnabled}
                  kdsBlockedByPos={activeKdsBlockedByPos}
                  staffRbacEnabled={activeStaffRbacEnabled}
                  inventoryEnabled={activeInventoryEnabled}
                  analyticsEnabled={activeAnalyticsEnabled}
                  analyticsExportEnabled={activeAnalyticsExportEnabled}
                  reservationsEnabled={activeReservationsResolution.effective}
                  reservationsBlockedByDineIn={activeReservationsResolution.blockedByDineIn}
                  authToken={session?.access_token ?? null}
                  onKdsAction={handleKdsAction}
                  onSaveKdsSettings={handleSaveKdsSettings}
                  soundEnabled={soundEnabled}
                  onToggleSound={() => setSoundEnabled((prev) => !prev)}
                  onUploadAsset={isCloud ? handleUploadAsset : undefined}
                  onUpdateRestaurant={(patch) =>
                    handleUpdateRestaurant(activeRestaurant.id, patch)
                  }
                  onCreateCategory={handleCreateCategory}
                  onUpdateCategory={handleUpdateCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onCreateMenuItem={handleCreateMenuItem}
                  onUpdateMenuItem={handleUpdateMenuItem}
                  onDeleteMenuItem={handleDeleteMenuItem}
                  onBulkImportMenu={handleBulkImportMenu}
                  onUpdateOrderStatus={handleUpdateOrderStatus}
                  onUpdateOrderTracking={handleUpdateOrderTracking}
                  onUpdateOrderPaymentStatus={handleUpdateOrderPaymentStatus}
                  onPayOrderSplit={handlePayOrderSplit}
                  onCreateCoupon={handleCreateCoupon}
                  onUpdateCoupon={handleUpdateCoupon}
                  onDeleteCoupon={handleDeleteCoupon}
                  onCreateDirectOrder={handleCreateDirectOrder}
                  onMarkEBillSent={handleMarkEBillSent}
                  onCreateTable={handleCreateTable}
                  onRegenerateTableToken={handleRegenerateTableToken}
                  onToggleTableActive={handleToggleTableActive}
                  onDeleteTable={handleDeleteTable}
                  onOpenStorefront={() => setActivePortal('storefront')}
                  impersonationSession={impersonationSession}
                  exitingImpersonation={exitingImpersonation}
                  onExitImpersonation={() => void handleExitImpersonation()}
                />
              ) : (
                <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-3">
                  <h1 className="text-xl font-bold text-slate-900">No restaurants yet</h1>
                  <p className="text-xs text-slate-600">
                    Create your first restaurant from the Super Admin Panel to configure its menu
                    and start accepting orders.
                  </p>
                </div>
              )
            )}

            {activePortal === 'storefront' && activeRestaurant && (
              <CustomerStorefront
                restaurant={activeRestaurant}
                categories={scopedCategories}
                menuItems={scopedMenuItems}
                cartItems={scopedCartItems}
                orders={scopedOrders}
                coupons={scopedCoupons}
                tables={scopedTables}
                cloudMode={isCloud}
                deliveryEnabled={activeDeliveryEnabled}
                takeawayEnabled={activeTakeawayEnabled}
                dineInEnabled={activeDineInEnabled}
                menuDynamicEnabled={activeMenuDynamicEnabled}
                orderLiveTrackingEnabled={activeOrderLiveTrackingEnabled}
                paymentsSplitEnabled={activePaymentsSplitEnabled}
                customerQuickReorderEnabled={activeQuickReorderEnabled}
                loyaltyWalletEnabled={activeLoyaltyWalletEnabled}
                couponsAutoDiscountsEnabled={activeCouponsAutoDiscountsEnabled}
                feedbackShieldEnabled={activeFeedbackShieldEnabled}
                crmCustomerDbEnabled={activeCrmCustomerDbEnabled}
                reservationsEnabled={activeReservationsResolution.effective}
                initialTableToken={
                  initialSlug && activeRestaurant.slug === initialSlug
                    ? initialTableToken
                    : undefined
                }
                hasLegacyTableParam={
                  Boolean(
                    initialSlug &&
                      activeRestaurant.slug === initialSlug &&
                      hasLegacyTableParam
                  )
                }
                hasTopSwitcher={!hideSwitcher}
                trackedOrder={activeTrackedOrder}
                onUpdateCartQty={handleUpdateCartQty}
                onUpdateCartQtyById={handleUpdateCartQtyById}
                onAddCustomizedCartItem={handleAddCustomizedCartItem}
                onUpdateCartLineQty={handleUpdateCartLineQty}
                onReorderItems={handleReorderItems}
                onApplyReconciledReorder={handleApplyReconciledReorder}
                onClearCart={handleClearCart}
                onPlaceOrder={handlePlaceOrder}
                onSubmitOrderRating={handleSubmitOrderRatingFeedback}
                onViewOrdersInOwnerPanel={
                  hideSwitcher
                    ? undefined
                    : () => {
                        setOwnerInitialTab('orders');
                        setActivePortal('owner');
                      }
                }
                impersonationSession={impersonationSession}
                exitingImpersonation={exitingImpersonation}
                onExitImpersonation={() => void handleExitImpersonation()}
              />
            )}

            {activePortal === 'storefront' && !activeRestaurant && (
              <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-3">
                <h1 className="text-xl font-bold text-slate-900">No active storefronts</h1>
                <p className="text-xs text-slate-600">
                  Add a restaurant tenant in the Super Admin Panel to preview its storefront.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Subtle Transient Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-zinc-900/95 backdrop-blur-md text-white text-xs font-medium shadow-[0_10px_30px_rgba(0,0,0,0.18)] border border-white/10 whitespace-nowrap pointer-events-none"
            role="status"
            aria-live="polite"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
