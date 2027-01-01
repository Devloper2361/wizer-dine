'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  UtensilsCrossed,
  Settings,
  ClipboardList,
  Smartphone,
  AlertTriangle,
  QrCode,
  BarChart3,
  Tag,
  Users,
  Menu,
  X,
  ArrowUpRight,
  ReceiptIndianRupee,
  Ban,
  Clock,
  Mail,
} from 'lucide-react';
import { hexToRgba } from '@/src/lib/billing';
import type { OrderTrackingPatch } from '@/src/lib/orderTracking';
import { RestaurantMonogram } from '@/src/components/shared/FoodIndicators';
import ImpersonationBanner from '@/src/components/shared/ImpersonationBanner';
import { MenuManager } from '@/src/components/owner/MenuManager';
import { StoreSettings } from '@/src/components/owner/StoreSettings';
import { LiveOrders } from '@/src/components/owner/LiveOrders';
import { QrPostersTab } from '@/src/components/owner/QrPostersTab';
import { AnalyticsTab } from '@/src/components/owner/AnalyticsTab';
import { CouponsTab } from '@/src/components/owner/CouponsTab';
import { CrmTab } from '@/src/components/owner/CrmTab';
import {
  CounterPosTab,
  type CreateDirectOrderPayload,
} from '@/src/components/owner/CounterPosTab';
import { getStoreAvailability } from '@/src/lib/growth';
import type {
  BulkMenuImportItem,
  Category,
  Coupon,
  CouponDiscountType,
  CustomerFavorite,
  CustomerFeedback,
  CustomerReferral,
  ImpersonationSession,
  LoyaltyTransaction,
  MenuItem,
  Order,
  OrderStatus,
  OwnerTab,
  PaymentStatus,
  Restaurant,
  RestaurantTable,
} from '@/src/types';

interface OwnerPanelProps {
  restaurant: Restaurant;
  categories: Category[];
  menuItems: MenuItem[];
  orders: Order[];
  coupons?: Coupon[];
  feedback?: CustomerFeedback[];
  tables?: RestaurantTable[];
  initialTab?: OwnerTab;
  cloudMode?: boolean;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onUploadAsset?: (
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ) => Promise<string | null>;
  onUpdateRestaurant: (patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>) => void;
  onCreateCategory: (name: string) => void;
  onUpdateCategory: (categoryId: string, name: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onCreateMenuItem: (input: Omit<MenuItem, 'id' | 'restaurantId'>) => void;
  onUpdateMenuItem: (
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ) => void;
  onDeleteMenuItem: (menuItemId: string) => void;
  onBulkImportMenu: (items: BulkMenuImportItem[]) => Promise<void> | void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onUpdateOrderTracking?: (orderId: string, patch: OrderTrackingPatch) => Promise<void> | void;
  onUpdateOrderPaymentStatus: (orderId: string, paymentStatus: PaymentStatus) => void;
  onCreateCoupon?: (input: {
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
    applicableOrderTypes?: Array<'delivery' | 'pickup' | 'dine_in'>;
    usageLimit?: number;
    startsAt?: string | null;
    expiresAt?: string | null;
    priority?: number;
    isActive: boolean;
  }) => void;
  onUpdateCoupon?: (
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ) => void;
  onDeleteCoupon?: (couponId: string) => void;
  onCreateDirectOrder?: (payload: CreateDirectOrderPayload) => Promise<Order>;
  onMarkEBillSent?: (orderId: string, customerPhone?: string) => void;
  onCreateTable?: (tableNumber: string) => Promise<void> | void;
  onRegenerateTableToken?: (tableId: string) => Promise<void> | void;
  onToggleTableActive?: (tableId: string, isActive: boolean) => Promise<void> | void;
  onDeleteTable?: (tableId: string) => Promise<void> | void;
  onOpenStorefront: () => void;
  impersonationSession?: ImpersonationSession | null;
  exitingImpersonation?: boolean;
  onExitImpersonation?: () => void;
  deliveryEnabled?: boolean;
  takeawayEnabled?: boolean;
  dineInEnabled?: boolean;
  menuDynamicEnabled?: boolean;
  orderLiveTrackingEnabled?: boolean;
  paymentsSplitEnabled?: boolean;
  customerQuickReorderEnabled?: boolean;
  customerFavorites?: CustomerFavorite[];
  loyaltyWalletEnabled?: boolean;
  loyaltyBlockedByCrm?: boolean;
  loyaltyTransactions?: LoyaltyTransaction[];
  customerReferrals?: CustomerReferral[];
  couponsAutoDiscountsEnabled?: boolean;
  feedbackShieldEnabled?: boolean;
  onPayOrderSplit?: (
    order: Order,
    splitId: string,
    paymentMethod: 'upi_qr' | 'card' | 'cash' | 'cod'
  ) => Promise<void> | void;
}

export function OwnerPanel({
  restaurant,
  categories,
  menuItems,
  orders,
  coupons = [],
  feedback = [],
  tables = [],
  initialTab = 'menu',
  cloudMode = false,
  deliveryEnabled = true,
  takeawayEnabled = true,
  dineInEnabled = true,
  menuDynamicEnabled = true,
  orderLiveTrackingEnabled = true,
  paymentsSplitEnabled = true,
  customerQuickReorderEnabled = true,
  customerFavorites = [],
  loyaltyWalletEnabled = true,
  loyaltyBlockedByCrm = false,
  loyaltyTransactions = [],
  customerReferrals = [],
  couponsAutoDiscountsEnabled = true,
  feedbackShieldEnabled = true,
  onPayOrderSplit,
  soundEnabled = true,
  onToggleSound,
  onUploadAsset,
  onUpdateRestaurant,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onCreateMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
  onBulkImportMenu,
  onUpdateOrderStatus,
  onUpdateOrderTracking,
  onUpdateOrderPaymentStatus,
  onCreateCoupon,
  onUpdateCoupon,
  onDeleteCoupon,
  onCreateDirectOrder,
  onMarkEBillSent,
  onCreateTable,
  onRegenerateTableToken,
  onToggleTableActive,
  onDeleteTable,
  onOpenStorefront,
  impersonationSession = null,
  exitingImpersonation = false,
  onExitImpersonation,
}: OwnerPanelProps) {
  const [activeTab, setActiveTab] = useState<OwnerTab>(initialTab);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const availability = getStoreAvailability(restaurant);
  const accent = restaurant.primaryColor || '#C2410C';
  const billingStatus = restaurant.billingStatus ?? 'active';
  const isBillingSuspended = billingStatus === 'suspended';
  const isBillingPastDue = billingStatus === 'past_due';
  const isImpersonatingThisTenant = Boolean(
    impersonationSession && impersonationSession.tenantId === restaurant.id
  );

  const tabs: {
    id: OwnerTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    {
      id: 'pos',
      label: 'Counter POS',
      subtitle: 'Fast walk-in, takeaway & phone order billing',
      icon: ReceiptIndianRupee,
    },
    {
      id: 'orders',
      label: 'Live Orders',
      subtitle: 'Kitchen tickets, UPI verification & live status updates',
      icon: ClipboardList,
      count: pendingOrdersCount > 0 ? pendingOrdersCount : orders.length,
    },
    {
      id: 'menu',
      label: 'Menu Manager',
      subtitle: 'Dishes, categories, variants & bulk CSV import',
      icon: UtensilsCrossed,
      count: menuItems.length,
    },
    {
      id: 'analytics',
      label: 'Analytics',
      subtitle: 'Revenue trend, payment split & top selling dishes',
      icon: BarChart3,
    },
    {
      id: 'coupons',
      label: 'Coupons & Offers',
      subtitle: 'Tenant-scoped promo codes & checkout discounts',
      icon: Tag,
      count: coupons.filter((c) => c.isActive).length,
    },
    {
      id: 'crm',
      label: 'Customers (CRM)',
      subtitle: 'Repeat diners, loyalty balances & private feedback',
      icon: Users,
    },
    {
      id: 'qr_posters',
      label: 'QR Posters',
      subtitle: 'Print-ready table tent stands & takeaway QR cards',
      icon: QrCode,
    },
    {
      id: 'settings',
      label: 'Store Settings',
      subtitle: 'Branding, fees, GST, UPI QR, hours & review links',
      icon: Settings,
    },
  ];

  const activeTabMeta = tabs.find((t) => t.id === activeTab) || tabs[0];

  const statusLabel = !restaurant.isActive
    ? 'Suspended'
    : availability.isOpenNow
      ? 'Open'
      : availability.opensAtLabel
        ? `Opens ${availability.opensAtLabel}`
        : 'Closed';

  const selectTab = (tabId: OwnerTab) => {
    setActiveTab(tabId);
    setMobileNavOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-inner"
            style={{ backgroundColor: accent }}
          >
            TD
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white tracking-tight truncate">
              ThaliDesk
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              Owner Workspace
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close sidebar navigation"
          className="lg:hidden w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Active Restaurant Card */}
      <div className="px-4 pb-4 shrink-0">
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 flex items-center gap-3">
          <div className="rounded-lg overflow-hidden ring-1 ring-white/15 shrink-0">
            <RestaurantMonogram
              name={restaurant.name}
              logoUrl={restaurant.logoUrl}
              primaryColor={accent}
              size="sm"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {restaurant.name}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  !restaurant.isActive
                    ? 'bg-rose-400'
                    : availability.isOpenNow
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span
                className={`text-[11px] font-medium truncate ${
                  !restaurant.isActive
                    ? 'text-rose-300'
                    : availability.isOpenNow
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                }`}
              >
                {statusLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation List */}
      <div
        className="flex-1 overflow-y-auto px-3 py-1 space-y-1"
        role="tablist"
        aria-label="Owner dashboard sections"
      >
        <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Operations
        </div>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const isUrgentOrders = tab.id === 'orders' && pendingOrdersCount > 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => selectTab(tab.id)}
              className={`w-full px-3 py-2.5 rounded-xl text-left text-sm font-medium flex items-center justify-between gap-2 transition-all duration-150 whitespace-nowrap ${
                isActive
                  ? 'bg-white/10 text-white font-semibold shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-white' : 'text-zinc-400'
                  }`}
                />
                <span className="truncate">{tab.label}</span>
              </span>
              {tab.count !== undefined && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums shrink-0 ${
                    isUrgentOrders
                      ? 'bg-amber-500 text-zinc-950'
                      : isActive
                        ? 'bg-white/15 text-white'
                        : 'bg-white/[0.07] text-zinc-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom Glowing Preview Storefront CTA */}
      <div className="p-4 border-t border-white/[0.07] shrink-0 space-y-2.5">
        <button
          type="button"
          onClick={onOpenStorefront}
          className="w-full h-11 px-4 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all hover:opacity-95 active:scale-[0.99]"
          style={{
            background: `linear-gradient(135deg, ${accent} 0%, ${hexToRgba(accent, 0.85)} 100%)`,
            boxShadow: `0 8px 24px ${hexToRgba(accent, 0.35)}`,
          }}
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          Preview Live Storefront
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-85" />
        </button>
        <p className="text-[10px] text-center font-mono text-zinc-500 truncate">
          /r/{restaurant.slug}
        </p>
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
            aria-label="Open owner sidebar navigation"
            className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/10 text-zinc-200 inline-flex items-center justify-center shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{restaurant.name}</p>
            <p className="text-[11px] text-zinc-400 truncate">{activeTabMeta.label}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenStorefront}
          className="h-9 px-3 rounded-xl text-[11px] font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          style={{ backgroundColor: accent }}
        >
          <Smartphone className="w-3.5 h-3.5" />
          Storefront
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
      <main className="flex-1 min-w-0 flex flex-col">
        {isImpersonatingThisTenant && impersonationSession && onExitImpersonation ? (
          <ImpersonationBanner
            session={impersonationSession}
            onExit={onExitImpersonation}
            exiting={exitingImpersonation}
            isSuspendedOverride={isBillingSuspended}
          />
        ) : null}

        {/* Contextual Workspace Header */}
        <div className="bg-white border-b border-zinc-200/80 px-5 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-zinc-500 flex items-center gap-1.5">
              <span>{restaurant.name}</span>
              <span aria-hidden="true" className="text-zinc-300">/</span>
              <span className="text-zinc-700 font-semibold">{activeTabMeta.label}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 mt-0.5 truncate">
              {activeTabMeta.label}
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">{activeTabMeta.subtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-xs text-zinc-500">
            <code className="px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200/70 font-mono text-[11px] text-zinc-700">
              {restaurant.id}
            </code>
          </div>
        </div>

        <div className="p-4 sm:p-6 lg:p-8 max-w-[1320px] space-y-6">
          {/* Grace Period Banner for past_due */}
          {isBillingPastDue && (
            <div
              data-testid="billing-past-due-banner"
              className="px-4 py-3.5 rounded-2xl border border-amber-300 bg-amber-50 flex items-start gap-3"
            >
              <Clock className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-950 leading-relaxed">
                <span className="font-bold">Payment Past Due — Grace Period.</span>{' '}
                Your POS and online storefront are still live, but please settle your
                pending invoice soon to avoid temporary service pause.
                {restaurant.suspendedReason ? (
                  <span className="block mt-1 text-amber-900/90">
                    Note: {restaurant.suspendedReason}
                  </span>
                ) : null}
              </div>
            </div>
          )}

          {/* Billing Suspended Override Notice for Super Admin Impersonation */}
          {isBillingSuspended && isImpersonatingThisTenant && (
            <div className="px-4 py-3.5 rounded-2xl border border-rose-300 bg-rose-50 flex items-start gap-3">
              <Ban className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
              <div className="text-xs text-rose-950 leading-relaxed">
                <span className="font-bold">
                  Super Admin Override — Account Currently Suspended.
                </span>{' '}
                Owners see a lockout screen and public ordering is paused.
                {restaurant.suspendedReason ? (
                  <span className="block mt-1 font-medium">
                    Suspension reason: {restaurant.suspendedReason}
                  </span>
                ) : null}
              </div>
            </div>
          )}

          {/* Suspension Warning if isActive=false */}
          {!restaurant.isActive && !isBillingSuspended && (
            <div className="px-4 py-3.5 rounded-2xl border border-rose-200/80 bg-rose-50/90 flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
              <div className="text-xs text-rose-900 leading-relaxed">
                <span className="font-semibold">
                  This restaurant is currently suspended by Super Admin.
                </span>{' '}
                Customers can view the menu, but ordering is disabled until reactivated from the
                Super Admin Panel.
              </div>
            </div>
          )}

          {/* Owner Lockout Screen when Billing is Suspended (unless Super Admin is impersonating) */}
          {isBillingSuspended && !isImpersonatingThisTenant ? (
            <section
              data-testid="owner-suspended-lockout"
              className="rounded-3xl border border-rose-200 bg-white shadow-sm p-8 sm:p-12 text-center max-w-2xl mx-auto"
            >
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                <Ban className="w-7 h-7" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                Account Suspended — Action Required
              </h2>
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                Online ordering and Owner Panel operations for{' '}
                <strong className="text-slate-900">{restaurant.name}</strong> are
                temporarily paused. All of your menus, orders, customers, and settings
                are safely preserved.
              </p>
              {restaurant.suspendedReason ? (
                <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-xs text-rose-900">
                  <div className="font-bold uppercase tracking-wide text-[10px] text-rose-700 mb-1">
                    Reason
                  </div>
                  <p>{restaurant.suspendedReason}</p>
                </div>
              ) : null}
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <a
                  href="mailto:billing@thalidesk.in?subject=Account%20Reactivation%20Request"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Mail className="w-4 h-4" />
                  Contact Support to Reactivate
                </a>
                <button
                  type="button"
                  onClick={onOpenStorefront}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  Preview Storefront Notice
                </button>
              </div>
            </section>
          ) : (
          /* Tab Panel Content */
          <div role="tabpanel">
            {activeTab === 'pos' && onCreateDirectOrder && (
              <CounterPosTab
                key={restaurant.id}
                restaurant={restaurant}
                categories={categories}
                menuItems={menuItems}
                deliveryEnabled={deliveryEnabled}
                takeawayEnabled={takeawayEnabled}
                dineInEnabled={dineInEnabled}
                paymentsSplitEnabled={paymentsSplitEnabled}
                coupons={coupons}
                couponsAutoDiscountsEnabled={couponsAutoDiscountsEnabled}
                onCreateDirectOrder={onCreateDirectOrder}
                onMarkEBillSent={onMarkEBillSent}
              />
            )}

            {activeTab === 'menu' && (
              <MenuManager
                restaurant={restaurant}
                categories={categories}
                menuItems={menuItems}
                cloudMode={cloudMode}
                menuDynamicEnabled={menuDynamicEnabled}
                onUploadAsset={onUploadAsset}
                onCreateCategory={onCreateCategory}
                onUpdateCategory={onUpdateCategory}
                onDeleteCategory={onDeleteCategory}
                onCreateMenuItem={onCreateMenuItem}
                onUpdateMenuItem={onUpdateMenuItem}
                onDeleteMenuItem={onDeleteMenuItem}
                onBulkImportMenu={onBulkImportMenu}
              />
            )}

            {activeTab === 'settings' && (
              <StoreSettings
                key={restaurant.id}
                restaurant={restaurant}
                cloudMode={cloudMode}
                deliveryEnabled={deliveryEnabled}
                takeawayEnabled={takeawayEnabled}
                paymentsSplitEnabled={paymentsSplitEnabled}
                loyaltyWalletEnabled={loyaltyWalletEnabled}
                loyaltyBlockedByCrm={loyaltyBlockedByCrm}
                loyaltyTransactions={loyaltyTransactions}
                customerReferrals={customerReferrals}
                onUploadAsset={onUploadAsset}
                onUpdateRestaurant={onUpdateRestaurant}
              />
            )}

            {activeTab === 'orders' && (
              <LiveOrders
                restaurant={restaurant}
                orders={orders}
                cloudMode={cloudMode}
                soundEnabled={soundEnabled}
                onToggleSound={onToggleSound}
                orderLiveTrackingEnabled={orderLiveTrackingEnabled}
                paymentsSplitEnabled={paymentsSplitEnabled}
                onUpdateOrderStatus={onUpdateOrderStatus}
                onUpdateOrderTracking={onUpdateOrderTracking}
                onUpdateOrderPaymentStatus={onUpdateOrderPaymentStatus}
                onPayOrderSplit={onPayOrderSplit}
                onMarkEBillSent={onMarkEBillSent}
              />
            )}

            {activeTab === 'coupons' && (
              <CouponsTab
                key={restaurant.id}
                restaurant={restaurant}
                coupons={coupons}
                couponsAutoDiscountsEnabled={couponsAutoDiscountsEnabled}
                onCreateCoupon={(input) => onCreateCoupon?.(input)}
                onUpdateCoupon={(couponId, patch) => onUpdateCoupon?.(couponId, patch)}
                onDeleteCoupon={(couponId) => onDeleteCoupon?.(couponId)}
              />
            )}

            {activeTab === 'crm' && (
              <CrmTab
                key={restaurant.id}
                restaurant={restaurant}
                orders={orders}
                coupons={coupons}
                feedback={feedback}
                customerQuickReorderEnabled={customerQuickReorderEnabled}
                customerFavorites={customerFavorites}
                feedbackShieldEnabled={feedbackShieldEnabled}
                onUpdateRestaurant={onUpdateRestaurant}
              />
            )}

            {activeTab === 'qr_posters' && (
              <QrPostersTab
                key={restaurant.id}
                restaurant={restaurant}
                tables={tables}
                dineInEnabled={dineInEnabled}
                onCreateTable={onCreateTable}
                onRegenerateTableToken={onRegenerateTableToken}
                onToggleTableActive={onToggleTableActive}
                onDeleteTable={onDeleteTable}
                onUpdateRestaurant={onUpdateRestaurant}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsTab
                key={restaurant.id}
                restaurant={restaurant}
                orders={orders}
              />
            )}
          </div>
          )}
        </div>
      </main>
    </div>
  );
}
