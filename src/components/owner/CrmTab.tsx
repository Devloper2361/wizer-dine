'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Download,
  MessageCircle,
  Star,
  Gift,
  ShoppingBag,
  IndianRupee,
  Heart,
  ShieldCheck,
  ShieldOff,
  CheckCircle2,
  Clock,
  ExternalLink,
  AlertCircle,
  Save,
  Settings2,
  Send,
  Eye,
  Tag,
  Lock,
} from 'lucide-react';
import { formatINR, formatOrderDate, formatOrderTime } from '@/src/lib/billing';
import {
  aggregateTenantCrmCustomers,
  buildCrmCustomersCsv,
  RFM_SEGMENT_META,
  RFM_SEGMENTS,
} from '@/src/lib/crmEngine';
import { countFavoritesByPhoneForRestaurant } from '@/src/lib/customerQuickReorder';
import {
  buildWhatsAppApologyUrl,
  computeFeedbackMetrics,
  normalizeFeedbackResolutionStatus,
  normalizeFeedbackRoutingAction,
  normalizeFeedbackThreshold,
  validateGoogleReviewUrl,
} from '@/src/lib/feedbackShield';
import { buildWhatsAppOfferUrl, formatCouponLabel } from '@/src/lib/growth';
import { Customer360Drawer } from '@/src/components/owner/Customer360Drawer';
import { WinbackCampaignDrawer } from '@/src/components/owner/WinbackCampaignDrawer';
import { dataService } from '@/src/services/dataService';
import type {
  Coupon,
  CrmCustomerListItem,
  CrmSummary,
  CrmWinbackCampaign,
  CustomerFavorite,
  CustomerFeedback,
  FeedbackPositiveThreshold,
  FeedbackResolutionStatus,
  Order,
  Restaurant,
  RfmSegment,
} from '@/src/types';

interface CrmTabProps {
  restaurant: Restaurant;
  orders: Order[];
  coupons: Coupon[];
  feedback: CustomerFeedback[];
  customerQuickReorderEnabled?: boolean;
  customerFavorites?: CustomerFavorite[];
  feedbackShieldEnabled?: boolean;
  crmCustomerDbEnabled?: boolean;
  loyaltyWalletEnabled?: boolean;
  couponsAutoDiscountsEnabled?: boolean;
  onUpdateRestaurant?: (
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ) => Promise<void> | void;
}

export function CrmTab({
  restaurant,
  orders,
  coupons,
  feedback,
  customerQuickReorderEnabled = true,
  customerFavorites = [],
  feedbackShieldEnabled = true,
  crmCustomerDbEnabled = true,
  loyaltyWalletEnabled = true,
  couponsAutoDiscountsEnabled = true,
  onUpdateRestaurant,
}: CrmTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<RfmSegment | 'all'>('all');
  const [optInFilter, setOptInFilter] = useState<'all' | 'opted_in' | 'opted_out'>('all');
  const [serverCustomers, setServerCustomers] = useState<CrmCustomerListItem[] | null>(null);
  const [serverSummary, setServerSummary] = useState<CrmSummary | null>(null);
  const [campaigns, setCampaigns] = useState<CrmWinbackCampaign[]>([]);
  const [crmError, setCrmError] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [selected360Phone, setSelected360Phone] = useState<string | null>(null);
  const [winbackOpen, setWinbackOpen] = useState(false);

  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.isActive),
    [coupons]
  );
  const [selectedCouponId, setSelectedCouponId] = useState<string>(
    activeCoupons[0]?.id || ''
  );

  // Module #17: Private Feedback Shield local UI state
  const [feedbackFilter, setFeedbackFilter] = useState<
    'all' | 'open' | 'resolved' | 'positive'
  >('all');
  const [localFeedbackOverrides, setLocalFeedbackOverrides] = useState<
    Record<string, CustomerFeedback>
  >({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [showShieldSettings, setShowShieldSettings] = useState(false);
  const [reviewUrlDraft, setReviewUrlDraft] = useState(
    restaurant.googleReviewUrl ?? ''
  );
  const [thresholdDraft, setThresholdDraft] = useState<FeedbackPositiveThreshold>(
    normalizeFeedbackThreshold(restaurant.feedbackPositiveThreshold)
  );
  const [shieldActiveDraft, setShieldActiveDraft] = useState<boolean>(
    restaurant.feedbackShieldEnabled !== false
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsSaved, setSettingsSaved] = useState(false);

  const loyaltyPct =
    restaurant.loyaltyEnabled === false ? 0 : restaurant.loyaltyPercent ?? 5;

  const fallbackAggregation = useMemo(
    () =>
      aggregateTenantCrmCustomers({
        restaurantId: restaurant.id,
        orders,
        profiles: [],
        favorites: customerFavorites,
        feedback,
      }),
    [orders, restaurant.id, customerFavorites, feedback]
  );

  const loadCrmDirectory = useCallback(async () => {
    if (!crmCustomerDbEnabled) return;
    try {
      const res = await dataService.fetchCrmCustomers(restaurant.id);
      setServerCustomers(res.customers);
      setServerSummary(res.summary);
      setCampaigns(res.campaigns);
      setCrmError('');
    } catch (err) {
      setCrmError(err instanceof Error ? err.message : 'Could not load CRM directory.');
    }
  }, [restaurant.id, crmCustomerDbEnabled]);

  useEffect(() => {
    if (!crmCustomerDbEnabled) return;
    let active = true;
    dataService
      .fetchCrmCustomers(restaurant.id)
      .then((res) => {
        if (!active) return;
        setServerCustomers(res.customers);
        setServerSummary(res.summary);
        setCampaigns(res.campaigns);
        setCrmError('');
      })
      .catch((err) => {
        if (!active) return;
        setCrmError(err instanceof Error ? err.message : 'Could not load CRM directory.');
      });
    return () => {
      active = false;
    };
  }, [restaurant.id, crmCustomerDbEnabled]);

  const customers = serverCustomers ?? fallbackAggregation.customers;
  const summary = serverSummary ?? fallbackAggregation.summary;

  const favoriteCountsByPhone = useMemo(
    () =>
      customerQuickReorderEnabled
        ? countFavoritesByPhoneForRestaurant(customerFavorites, restaurant.id)
        : {},
    [customerFavorites, restaurant.id, customerQuickReorderEnabled]
  );

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (segmentFilter !== 'all' && c.segment !== segmentFilter) return false;
      if (optInFilter === 'opted_in' && !c.whatsappOptIn) return false;
      if (optInFilter === 'opted_out' && c.whatsappOptIn) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q)) ||
        c.lastOrderItems.some((item) => item.name.toLowerCase().includes(q))
      );
    });
  }, [customers, searchQuery, segmentFilter, optInFilter]);

  const selectedCoupon = useMemo(
    () => activeCoupons.find((c) => c.id === selectedCouponId) || activeCoupons[0] || null,
    [activeCoupons, selectedCouponId]
  );

  const mergedFeedback = useMemo(() => {
    const mapped = feedback.map((entry) => localFeedbackOverrides[entry.id] ?? entry);
    return mapped.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [feedback, localFeedbackOverrides]);

  const feedbackMetrics = useMemo(
    () => computeFeedbackMetrics(mergedFeedback),
    [mergedFeedback]
  );

  const filteredFeedback = useMemo(() => {
    const threshold = normalizeFeedbackThreshold(restaurant.feedbackPositiveThreshold);
    return mergedFeedback.filter((entry) => {
      const action = normalizeFeedbackRoutingAction(
        entry.routingAction,
        entry.rating,
        threshold
      );
      const status = normalizeFeedbackResolutionStatus(entry.resolutionStatus);
      switch (feedbackFilter) {
        case 'open':
          return action === 'private_manager' && status !== 'resolved';
        case 'resolved':
          return action === 'private_manager' && status === 'resolved';
        case 'positive':
          return action === 'google_review';
        default:
          return true;
      }
    });
  }, [mergedFeedback, feedbackFilter, restaurant.feedbackPositiveThreshold]);

  const handleFeedbackUpdate = async (
    entry: CustomerFeedback,
    patch: { resolutionStatus?: FeedbackResolutionStatus; managerNote?: string }
  ) => {
    setBusyFeedbackId(entry.id);
    setFeedbackBanner(null);
    try {
      const updated = await dataService.updateOwnerFeedbackItem(
        restaurant.id,
        entry.id,
        patch
      );
      setLocalFeedbackOverrides((prev) => ({ ...prev, [entry.id]: updated }));
      setFeedbackBanner({
        type: 'ok',
        text:
          patch.resolutionStatus === 'resolved'
            ? `Marked ${entry.orderId || 'feedback'} as resolved.`
            : patch.resolutionStatus === 'acknowledged'
              ? `Acknowledged feedback from ${entry.customerName}.`
              : 'Saved manager resolution note.',
      });
    } catch (err) {
      // Fallback safely in local state if the row only exists in browser localStorage
      const nextStatus =
        patch.resolutionStatus ??
        normalizeFeedbackResolutionStatus(entry.resolutionStatus);
      const fallback: CustomerFeedback = {
        ...entry,
        resolutionStatus: nextStatus,
        managerNote:
          patch.managerNote !== undefined ? patch.managerNote : entry.managerNote ?? '',
        updatedAt: new Date().toISOString(),
        resolvedAt: nextStatus === 'resolved' ? new Date().toISOString() : null,
      };
      setLocalFeedbackOverrides((prev) => ({ ...prev, [entry.id]: fallback }));
      setFeedbackBanner({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Saved locally — server sync failed.',
      });
    } finally {
      setBusyFeedbackId(null);
    }
  };

  const handleSaveShieldSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    setSettingsSaved(false);
    const urlCheck = validateGoogleReviewUrl(reviewUrlDraft);
    if (!urlCheck.valid) {
      setSettingsError(urlCheck.error);
      return;
    }
    setSavingSettings(true);
    try {
      const saved = await dataService.updateOwnerFeedbackSettings(restaurant.id, {
        googleReviewUrl: urlCheck.url,
        feedbackPositiveThreshold: thresholdDraft,
        feedbackShieldEnabled: shieldActiveDraft,
      });
      setReviewUrlDraft(saved.googleReviewUrl);
      await onUpdateRestaurant?.({
        googleReviewUrl: saved.googleReviewUrl,
        feedbackPositiveThreshold: saved.feedbackPositiveThreshold,
        feedbackShieldEnabled: saved.feedbackShieldEnabled,
      });
      setSettingsSaved(true);
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Could not save Feedback Shield settings.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setCrmError('');
    try {
      const csv = crmCustomerDbEnabled
        ? await dataService.exportCrmCustomersCsv(restaurant.id, {
            segment: segmentFilter,
            optIn: optInFilter,
          })
        : buildCrmCustomersCsv(filteredCustomers);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${restaurant.slug}-crm-customers.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setCrmError(err instanceof Error ? err.message : 'Could not export CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  const storefrontUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/r/${restaurant.slug}`
      : undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900">
            Owned Customer CRM · {restaurant.name}
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            RFM segments, Customer 360 profiles, DPDP WhatsApp consent &amp; win-back campaigns
            scoped to <code className="font-mono text-zinc-700">{restaurant.id}</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {crmCustomerDbEnabled && (
            <button
              type="button"
              onClick={() => setWinbackOpen(true)}
              data-testid="launch-winback-button"
              className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              Win-Back Campaign
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={!crmCustomerDbEnabled || exportingCsv || filteredCustomers.length === 0}
            data-testid="export-customers-csv-button"
            className="h-10 px-4 rounded-xl border border-zinc-200/80 bg-white text-zinc-800 text-xs font-semibold hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {!crmCustomerDbEnabled ? (
        <section
          data-testid="crm-module-paused-banner"
          className="bg-amber-50/80 border border-amber-200 rounded-2xl p-5 flex items-start gap-3 text-amber-900"
        >
          <Lock className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
          <div className="space-y-1 text-xs">
            <p className="font-bold">Owned Customer CRM is paused (Soft-Disabled)</p>
            <p className="text-amber-800/90 leading-relaxed">
              Saved customer profiles, diner tags, notes, WhatsApp consent records, win-back
              logs, and wallet balances are safely preserved. Guest checkout, Live Orders, and
              Module #17 Feedback Shield below continue working normally.
            </p>
          </div>
        </section>
      ) : (
        <>
          {crmError && (
            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{crmError}</span>
            </div>
          )}

          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                <Users className="w-3.5 h-3.5" />
                Total Diners
              </div>
              <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
                {summary.totalCustomers}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                {summary.optedInCount} opted in · {summary.optedOutCount} opted out
              </div>
            </div>
            <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                <ShoppingBag className="w-3.5 h-3.5" />
                Repeat Rate
              </div>
              <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
                {summary.repeatCustomerRate.toFixed(0)}%
              </div>
              <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                {summary.segmentCounts.vip} VIP diners
              </div>
            </div>
            <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                <IndianRupee className="w-3.5 h-3.5" />
                Total LTV Revenue
              </div>
              <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
                {formatINR(summary.totalRevenue)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                Avg {formatINR(summary.avgCustomerLtv)} / diner
              </div>
            </div>
            <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                <Gift className="w-3.5 h-3.5" />
                Win-Back Eligible
              </div>
              <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
                {summary.segmentCounts.at_risk + summary.segmentCounts.churned}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                {campaigns.length} campaign{campaigns.length === 1 ? '' : 's'} logged
              </div>
            </div>
          </div>

          {/* RFM Segment Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSegmentFilter('all')}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors tabular-nums ${
                segmentFilter === 'all'
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              All ({summary.totalCustomers})
            </button>
            {RFM_SEGMENTS.map((seg) => (
              <button
                key={seg}
                type="button"
                data-testid={`crm-segment-${seg}`}
                onClick={() => setSegmentFilter(seg)}
                className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors tabular-nums ${
                  segmentFilter === seg
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : `${RFM_SEGMENT_META[seg].badgeClass} hover:opacity-90`
                }`}
              >
                {RFM_SEGMENT_META[seg].label} ({summary.segmentCounts[seg]})
              </button>
            ))}
          </div>

          {/* Customer Directory Table */}
          <section className="bg-white border border-zinc-200/70 rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
                <div className="relative w-full sm:max-w-xs">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, phone, tag, or dish..."
                    aria-label="Search customers"
                    className="w-full h-9 pl-10 pr-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  />
                </div>
                <select
                  aria-label="Filter by WhatsApp consent"
                  value={optInFilter}
                  onChange={(e) =>
                    setOptInFilter(e.target.value as 'all' | 'opted_in' | 'opted_out')
                  }
                  className="h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs text-zinc-800"
                >
                  <option value="all">All Consent States</option>
                  <option value="opted_in">WhatsApp Opted In</option>
                  <option value="opted_out">Opted Out Only</option>
                </select>
              </div>

              {activeCoupons.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="crm-offer-coupon" className="text-zinc-500 whitespace-nowrap">
                    Quick Offer:
                  </label>
                  <select
                    id="crm-offer-coupon"
                    value={selectedCoupon?.id || ''}
                    onChange={(e) => setSelectedCouponId(e.target.value)}
                    className="h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  >
                    {activeCoupons.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} ({formatCouponLabel(c)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="py-14 px-6 text-center">
                <Users className="w-8 h-8 text-zinc-300 mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-zinc-900">
                  {customers.length === 0 ? 'No customers yet' : 'No matching customers'}
                </p>
                <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
                  {customers.length === 0
                    ? 'Customer profiles and loyalty balances are created automatically as orders come in.'
                    : 'Try clearing your search or switching segment filters.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-100 bg-zinc-50/60 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-3 py-3">Segment</th>
                      <th className="px-3 py-3 text-right">Orders</th>
                      <th className="px-3 py-3 text-right">Spent</th>
                      <th className="px-3 py-3 text-right">Wallet</th>
                      <th className="px-3 py-3">Consent</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 text-xs">
                    {filteredCustomers.map((customer) => {
                      const offerUrl = buildWhatsAppOfferUrl({
                        customerPhone: customer.phone,
                        customerName: customer.name,
                        restaurantName: restaurant.name,
                        coupon: selectedCoupon,
                        storefrontUrl,
                      });
                      const favCount =
                        customer.favoriteCount ||
                        favoriteCountsByPhone[customer.phoneKey] ||
                        0;
                      return (
                        <tr
                          key={customer.phoneKey}
                          data-testid={`crm-customer-${customer.phoneKey}`}
                          className="hover:bg-zinc-50/70 transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-zinc-900">{customer.name}</span>
                              {customerQuickReorderEnabled && favCount > 0 && (
                                <span
                                  data-testid={`crm-fav-count-${customer.phoneKey}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200/80 text-rose-700 text-[10px] font-semibold tabular-nums"
                                  title="Saved favourite dishes"
                                >
                                  <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                                  {favCount}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-500 tabular-nums mt-0.5">
                              {customer.phone}
                            </div>
                            {customer.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {customer.tags.slice(0, 3).map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 text-[10px] font-medium"
                                  >
                                    <Tag className="w-2.5 h-2.5" />
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${
                                RFM_SEGMENT_META[customer.segment].badgeClass
                              }`}
                            >
                              {RFM_SEGMENT_META[customer.segment].label}
                            </span>
                            {customer.lastOrderDate && (
                              <div className="text-[10px] text-zinc-400 mt-1 tabular-nums">
                                {customer.daysSinceLastOrder}d ago
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3.5 text-right font-semibold text-zinc-900 tabular-nums">
                            {customer.totalOrders}
                          </td>
                          <td className="px-3 py-3.5 text-right font-bold text-zinc-900 tabular-nums">
                            {formatINR(customer.totalSpent)}
                          </td>
                          <td className="px-3 py-3.5 text-right">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-800 font-semibold tabular-nums">
                              {loyaltyWalletEnabled
                                ? formatINR(customer.loyaltyBalance)
                                : `${loyaltyPct}%`}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            {customer.whatsappOptIn ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <ShieldCheck className="w-3.5 h-3.5" /> Opt-In
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500">
                                <ShieldOff className="w-3.5 h-3.5" /> Opt-Out
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelected360Phone(customer.phone)}
                                data-testid={`crm-open-360-${customer.phoneKey}`}
                                className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-white text-zinc-800 font-semibold inline-flex items-center gap-1 hover:bg-zinc-50 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                360
                              </button>
                              {customer.whatsappOptIn && (
                                <a
                                  href={offerUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid={`crm-whatsapp-${customer.phoneKey}`}
                                  className="h-8 px-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50 text-emerald-800 font-semibold inline-flex items-center gap-1 hover:bg-emerald-100 transition-colors"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  Offer
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Recent Win-Back Campaign Logs */}
          {campaigns.length > 0 && (
            <section className="bg-white border border-zinc-200/70 rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-700 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-emerald-600" />
                  Recent Win-Back Campaigns ({campaigns.length})
                </h3>
              </div>
              <div className="divide-y divide-zinc-100">
                {campaigns.slice(0, 5).map((camp) => (
                  <div
                    key={camp.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-zinc-900">{camp.name}</span>
                      <span className="text-zinc-400"> · </span>
                      <span className="text-zinc-600">
                        {camp.targetSegment === 'all'
                          ? 'All segments'
                          : RFM_SEGMENT_META[camp.targetSegment].label}
                      </span>
                      {camp.couponCode && (
                        <>
                          <span className="text-zinc-400"> · </span>
                          <span className="font-mono text-[11px] text-emerald-700 font-semibold">
                            {camp.couponCode}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-500 tabular-nums">
                      {camp.recipientCount} sent · {camp.excludedOptOutCount} opted-out skipped ·{' '}
                      {formatOrderDate(camp.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <Customer360Drawer
            open={Boolean(selected360Phone)}
            restaurantId={restaurant.id}
            restaurantName={restaurant.name}
            customerPhone={selected360Phone}
            loyaltyWalletEnabled={loyaltyWalletEnabled}
            onClose={() => setSelected360Phone(null)}
            onProfileUpdated={() => void loadCrmDirectory()}
          />

          <WinbackCampaignDrawer
            open={winbackOpen}
            restaurantId={restaurant.id}
            restaurantName={restaurant.name}
            customers={customers}
            coupons={coupons}
            couponsAutoDiscountsEnabled={couponsAutoDiscountsEnabled}
            onClose={() => setWinbackOpen(false)}
            onCampaignCreated={(camp) => {
              setCampaigns((prev) => [camp, ...prev]);
              void loadCrmDirectory();
            }}
          />
        </>
      )}

      {/* Module #17: Private Feedback Shield & Google Review Booster */}
      <section
        data-testid="feedback-shield-section"
        className="bg-white border border-zinc-200/70 rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {feedbackShieldEnabled ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <ShieldOff className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Private Feedback Shield &amp; Google Reviews
              </h3>
              <p className="text-[11px] text-zinc-500">
                {feedbackShieldEnabled
                  ? `Ratings below ${thresholdDraft}★ go privately to your manager inbox · ${thresholdDraft}–5★ redirect to Google Reviews.`
                  : 'Module is paused by Super Admin. All saved feedback, notes, and your Google Review link remain safely preserved.'}
              </p>
            </div>
          </div>

          {feedbackShieldEnabled && (
            <button
              type="button"
              onClick={() => {
                setShowShieldSettings((prev) => !prev);
                setSettingsSaved(false);
                setSettingsError('');
              }}
              data-testid="toggle-shield-settings-button"
              className="h-8 px-3 rounded-lg border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" />
              {showShieldSettings ? 'Hide Settings' : 'Shield Settings'}
            </button>
          )}
        </div>

        {/* Soft-disabled preservation notice */}
        {!feedbackShieldEnabled && (
          <div
            data-testid="feedback-shield-disabled-banner"
            className="mx-5 my-4 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950"
          >
            <ShieldOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Private Feedback Shield is currently turned OFF
              </p>
              <p className="text-[11px] text-amber-900/90">
                Customer rating widgets and feedback submission routes are paused. None of your{' '}
                {mergedFeedback.length} saved feedback entries, manager resolution notes, or
                Google Review URL ({restaurant.googleReviewUrl || 'not configured'}) have been
                deleted.
              </p>
            </div>
          </div>
        )}

        {/* Settings Panel (only when feature ON) */}
        {feedbackShieldEnabled && showShieldSettings && (
          <form
            onSubmit={(e) => void handleSaveShieldSettings(e)}
            data-testid="feedback-shield-settings-form"
            className="px-5 py-4 bg-zinc-50/80 border-b border-zinc-100 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-zinc-700">
                  Google Review Link (HTTPS only)
                </span>
                <input
                  type="url"
                  value={reviewUrlDraft}
                  onChange={(e) => {
                    setReviewUrlDraft(e.target.value);
                    setSettingsError('');
                    setSettingsSaved(false);
                  }}
                  placeholder="https://g.page/r/your-restaurant/review"
                  data-testid="shield-google-url-input"
                  className="w-full h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-zinc-700">
                    Google Redirect Threshold
                  </span>
                  <select
                    value={thresholdDraft}
                    onChange={(e) =>
                      setThresholdDraft(
                        normalizeFeedbackThreshold(Number(e.target.value))
                      )
                    }
                    data-testid="shield-threshold-select"
                    className="w-full h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  >
                    <option value={4}>4 &amp; 5 Stars</option>
                    <option value={5}>5 Stars Only</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-zinc-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shieldActiveDraft}
                    onChange={(e) => setShieldActiveDraft(e.target.checked)}
                    className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                  />
                  Show on Storefront
                </label>
              </div>
            </div>

            {settingsError && (
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{settingsError}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-500">
                Trusted hosts: <code className="font-mono">g.page</code>,{' '}
                <code className="font-mono">maps.app.goo.gl</code>,{' '}
                <code className="font-mono">search.google.com</code>
              </span>
              <div className="flex items-center gap-2">
                {settingsSaved && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Settings saved!
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingSettings}
                  data-testid="save-shield-settings-button"
                  className="h-8 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* 4-Card KPI Strip */}
        <div className="px-5 py-4 grid grid-cols-2 lg:grid-cols-4 gap-3 border-b border-zinc-100">
          <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/50 p-3.5">
            <p className="text-[11px] font-medium text-zinc-500">Average Rating</p>
            <p className="text-lg font-bold text-zinc-900 tabular-nums mt-1 inline-flex items-center gap-1">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              {feedbackMetrics.totalCount > 0
                ? feedbackMetrics.averageRating.toFixed(1)
                : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3.5">
            <p className="text-[11px] font-medium text-amber-800">
              Private Saves (Open)
            </p>
            <p className="text-lg font-bold text-amber-950 tabular-nums mt-1">
              {feedbackMetrics.openPrivateCount}
              <span className="text-xs font-normal text-amber-700 ml-1">
                / {feedbackMetrics.privateCount}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3.5">
            <p className="text-[11px] font-medium text-emerald-800">
              Google Prompts Sent
            </p>
            <p className="text-lg font-bold text-emerald-950 tabular-nums mt-1">
              {feedbackMetrics.positiveCount}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/50 p-3.5">
            <p className="text-[11px] font-medium text-zinc-500">
              Google Clicks · Resolved
            </p>
            <p className="text-lg font-bold text-zinc-900 tabular-nums mt-1">
              {feedbackMetrics.googleClicksCount}
              <span className="text-xs font-normal text-zinc-500 ml-1.5">
                · {feedbackMetrics.resolutionRatePercent}%
              </span>
            </p>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="px-5 py-3 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${mergedFeedback.length})` },
                { id: 'open', label: `Needs Action (${feedbackMetrics.openPrivateCount})` },
                { id: 'resolved', label: `Resolved (${feedbackMetrics.resolvedPrivateCount})` },
                { id: 'positive', label: `4–5★ Positive (${feedbackMetrics.positiveCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFeedbackFilter(tab.id)}
                data-testid={`feedback-filter-${tab.id}`}
                className={`h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors ${
                  feedbackFilter === tab.id
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {feedbackBanner && (
            <span
              className={`text-[11px] font-medium ${
                feedbackBanner.type === 'ok' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {feedbackBanner.text}
            </span>
          )}
        </div>

        {filteredFeedback.length === 0 ? (
          <div className="py-10 px-6 text-center text-xs text-zinc-500">
            No feedback entries match this filter yet.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {filteredFeedback.map((entry) => {
              const threshold = normalizeFeedbackThreshold(
                restaurant.feedbackPositiveThreshold
              );
              const routing = normalizeFeedbackRoutingAction(
                entry.routingAction,
                entry.rating,
                threshold
              );
              const status = normalizeFeedbackResolutionStatus(
                entry.resolutionStatus
              );
              const isPrivate = routing === 'private_manager';
              const noteDraft =
                noteDrafts[entry.id] !== undefined
                  ? noteDrafts[entry.id]
                  : entry.managerNote ?? '';
              const apologyUrl = buildWhatsAppApologyUrl(
                entry.customerPhone,
                restaurant.name,
                entry.orderId
              );
              const isBusy = busyFeedbackId === entry.id;

              return (
                <div
                  key={entry.id}
                  data-testid={`feedback-row-${entry.orderId || entry.id}`}
                  className="px-5 py-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-zinc-900">
                          {entry.customerName}
                        </span>
                        {entry.orderId && (
                          <span className="font-mono text-[11px] text-zinc-500">
                            {entry.orderId}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${
                            isPrivate
                              ? 'bg-amber-50 border-amber-200/80 text-amber-900'
                              : 'bg-emerald-50 border-emerald-200/80 text-emerald-900'
                          }`}
                        >
                          <Star
                            className={`w-3 h-3 ${
                              isPrivate
                                ? 'fill-amber-500 text-amber-500'
                                : 'fill-emerald-500 text-emerald-500'
                            }`}
                          />
                          {entry.rating}/5
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border ${
                            isPrivate
                              ? 'bg-rose-50 border-rose-200/80 text-rose-800'
                              : 'bg-emerald-50 border-emerald-200/80 text-emerald-800'
                          }`}
                        >
                          {isPrivate ? 'Private Manager Alert' : 'Google Review'}
                        </span>
                        {isPrivate && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              status === 'resolved'
                                ? 'bg-zinc-100 border-zinc-200 text-zinc-700'
                                : status === 'acknowledged'
                                  ? 'bg-sky-50 border-sky-200 text-sky-800'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {status === 'resolved' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            {status}
                          </span>
                        )}
                        {!isPrivate && entry.googleClickTracked && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-semibold">
                            <ExternalLink className="w-2.5 h-2.5" />
                            Google Clicked
                          </span>
                        )}
                      </div>

                      {Array.isArray(entry.tags) && entry.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {entry.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 text-[10px] font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-xs text-zinc-700 leading-relaxed">
                        {entry.comment || 'No written comment provided.'}
                      </p>

                      <div className="text-[11px] text-zinc-400 tabular-nums">
                        {formatOrderDate(entry.createdAt)} {formatOrderTime(entry.createdAt)}
                        {entry.customerPhone && (
                          <>
                            {' '}
                            · <span className="font-mono">{entry.customerPhone}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isPrivate && feedbackShieldEnabled && (
                        <>
                          {status === 'open' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleFeedbackUpdate(entry, {
                                  resolutionStatus: 'acknowledged',
                                })
                              }
                              className="h-8 px-2.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 text-[11px] font-semibold hover:bg-sky-100 disabled:opacity-50"
                            >
                              Acknowledge
                            </button>
                          )}
                          {status !== 'resolved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleFeedbackUpdate(entry, {
                                  resolutionStatus: 'resolved',
                                  managerNote: noteDraft,
                                })
                              }
                              className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold disabled:opacity-50"
                            >
                              Resolve
                            </button>
                          )}
                        </>
                      )}

                      {isPrivate && apologyUrl ? (
                        <a
                          href={apologyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-lg border border-emerald-200/80 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          Apologize on WhatsApp
                        </a>
                      ) : (
                        entry.customerPhone && (
                          <a
                            href={buildWhatsAppOfferUrl({
                              customerPhone: entry.customerPhone,
                              customerName: entry.customerName,
                              restaurantName: restaurant.name,
                              coupon: selectedCoupon,
                              storefrontUrl,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-8 px-3 rounded-lg border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                            Follow Up
                          </a>
                        )
                      )}
                    </div>
                  </div>

                  {/* Manager Resolution Note for Private Feedback */}
                  {isPrivate && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={400}
                        disabled={!feedbackShieldEnabled || isBusy}
                        value={noteDraft}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [entry.id]: e.target.value,
                          }))
                        }
                        placeholder="Add internal manager note (e.g., issued ₹75 credit, spoke to kitchen)..."
                        className="flex-1 h-8 px-3 rounded-lg border border-zinc-200/80 bg-zinc-50/70 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-60"
                      />
                      {feedbackShieldEnabled && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleFeedbackUpdate(entry, {
                              managerNote: noteDraft,
                            })
                          }
                          className="h-8 px-3 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-800 shrink-0 disabled:opacity-50"
                        >
                          Save Note
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
