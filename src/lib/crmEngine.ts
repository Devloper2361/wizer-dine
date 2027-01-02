import { createSeedData } from '@/src/data/seed';
import type {
  CrmCustomerListItem,
  CrmSummary,
  CrmWinbackCampaign,
  CrmWinbackChannel,
  Customer360Profile,
  CustomerCrmProfile,
  CustomerFavorite,
  CustomerFeedback,
  CustomerSavedAddress,
  LoyaltyTransaction,
  MenuItem,
  Order,
  OrderType,
  RfmSegment,
} from '@/src/types';

export const RFM_SEGMENTS: RfmSegment[] = ['vip', 'regular', 'new', 'at_risk', 'churned'];

export const RFM_SEGMENT_META: Record<
  RfmSegment,
  { label: string; description: string; badgeClass: string }
> = {
  vip: {
    label: 'VIP',
    description: 'High-spend or frequent repeat diners',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  regular: {
    label: 'Regular',
    description: 'Consistent active diners',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  new: {
    label: 'New',
    description: 'First order within the last 14 days',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  at_risk: {
    label: 'At Risk',
    description: 'Inactive for 30–59 days',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
  },
  churned: {
    label: 'Churned',
    description: 'No order for 60+ days',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(-10);
}

export function isValidIndianPhone(raw: string): boolean {
  const normalized = normalizeIndianPhone(raw);
  return /^[6-9]\d{9}$/.test(normalized);
}

function roundPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

export function sanitizeCrmTags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const clean = String(raw ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export function sanitizeCrmNotes(raw: unknown): string {
  return String(raw ?? '').trim().slice(0, 1000);
}

export function classifyRfmSegment(params: {
  totalOrders: number;
  totalSpent: number;
  daysSinceLastOrder: number;
}): RfmSegment {
  const { totalOrders, totalSpent, daysSinceLastOrder } = params;
  if (totalOrders <= 0) return 'new';
  if (daysSinceLastOrder >= 60) return 'churned';
  if (daysSinceLastOrder >= 30) return 'at_risk';
  if ((totalOrders >= 4 && totalSpent >= 1500) || totalSpent >= 3000) return 'vip';
  if (totalOrders === 1 && daysSinceLastOrder <= 14) return 'new';
  return 'regular';
}

export function daysBetweenIso(fromIso: string, nowMs: number = Date.now()): number {
  const ts = Date.parse(fromIso);
  if (!Number.isFinite(ts)) return 999;
  const diff = Math.max(0, nowMs - ts);
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  str = str.replace(/"/g, '""');
  return `"${str}"`;
}

export function buildCrmCustomersCsv(customers: CrmCustomerListItem[]): string {
  const headers = [
    'Name',
    'Phone',
    'Segment',
    'Total Orders',
    'Total Spent (INR)',
    'Average Order Value (INR)',
    'Days Since Last Order',
    'Last Order Date',
    'Loyalty Balance (INR)',
    'WhatsApp Opt-In',
    'Tags',
    'Notes',
    'Favourites',
    'Saved Addresses',
    'Avg Rating',
  ];

  const rows = customers.map((c) => [
    c.name,
    c.phone,
    RFM_SEGMENT_META[c.segment].label,
    c.totalOrders,
    c.totalSpent.toFixed(2),
    c.averageOrderValue.toFixed(2),
    c.daysSinceLastOrder,
    c.lastOrderDate ? c.lastOrderDate.slice(0, 10) : '',
    c.loyaltyBalance.toFixed(2),
    c.whatsappOptIn ? 'Yes' : 'No',
    c.tags.join('; '),
    c.notes,
    c.favoriteCount,
    c.addressCount,
    c.avgRating !== null ? c.avgRating.toFixed(1) : '',
  ]);

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

export function renderWinbackMessage(params: {
  template: string;
  customerName: string;
  restaurantName: string;
  couponCode?: string | null;
}): string {
  const safeName = String(params.customerName || 'Guest').trim().slice(0, 80) || 'Guest';
  const safeRestaurant =
    String(params.restaurantName || 'our restaurant').trim().slice(0, 80) || 'our restaurant';
  const safeCoupon = String(params.couponCode || '').trim().toUpperCase().slice(0, 32);

  return String(params.template || '')
    .replace(/\{name\}/gi, safeName)
    .replace(/\{restaurant\}/gi, safeRestaurant)
    .replace(/\{coupon\}/gi, safeCoupon || 'DIRECT')
    .trim()
    .slice(0, 1000);
}

export function buildWhatsappCampaignUrl(params: {
  phone: string;
  message: string;
}): string {
  const normalized = normalizeIndianPhone(params.phone);
  if (!/^[6-9]\d{9}$/.test(normalized)) return '';
  return `https://wa.me/91${normalized}?text=${encodeURIComponent(params.message)}`;
}

export function aggregateTenantCrmCustomers(params: {
  restaurantId: string;
  orders: Order[];
  profiles: CustomerCrmProfile[];
  favorites?: CustomerFavorite[];
  addresses?: CustomerSavedAddress[];
  loyaltyTransactions?: LoyaltyTransaction[];
  feedback?: CustomerFeedback[];
  nowMs?: number;
}): { customers: CrmCustomerListItem[]; summary: CrmSummary } {
  const {
    restaurantId,
    orders,
    profiles,
    favorites = [],
    addresses = [],
    loyaltyTransactions = [],
    feedback = [],
    nowMs = Date.now(),
  } = params;

  const tenantOrders = orders.filter(
    (o) => o.restaurantId === restaurantId && o.status !== 'cancelled'
  );
  const tenantProfiles = profiles.filter((p) => p.restaurantId === restaurantId);
  const tenantFavorites = favorites.filter((f) => f.restaurantId === restaurantId);
  const tenantAddresses = addresses.filter((a) => a.restaurantId === restaurantId);
  const tenantLoyalty = loyaltyTransactions.filter((t) => t.restaurantId === restaurantId);
  const tenantFeedback = feedback.filter((f) => f.restaurantId === restaurantId);

  const profileMap = new Map<string, CustomerCrmProfile>();
  for (const profile of tenantProfiles) {
    const key = normalizeIndianPhone(profile.customerPhone);
    if (key) profileMap.set(key, profile);
  }

  const favCounts = new Map<string, number>();
  for (const fav of tenantFavorites) {
    const key = normalizeIndianPhone(fav.customerPhone);
    if (!key) continue;
    favCounts.set(key, (favCounts.get(key) ?? 0) + 1);
  }

  const addrCounts = new Map<string, number>();
  for (const addr of tenantAddresses) {
    const key = normalizeIndianPhone(addr.customerPhone);
    if (!key) continue;
    addrCounts.set(key, (addrCounts.get(key) ?? 0) + 1);
  }

  const fbAgg = new Map<string, { count: number; sum: number }>();
  for (const fb of tenantFeedback) {
    const key = normalizeIndianPhone(fb.customerPhone ?? '');
    if (!key) continue;
    const prev = fbAgg.get(key) ?? { count: 0, sum: 0 };
    fbAgg.set(key, { count: prev.count + 1, sum: prev.sum + Number(fb.rating || 0) });
  }

  const orderAgg = new Map<
    string,
    {
      name: string;
      phone: string;
      totalOrders: number;
      totalSpentPaise: number;
      loyaltyEarnedPaise: number;
      loyaltyRedeemedPaise: number;
      lastOrderDate: string;
      lastOrderId: string;
      lastOrderItems: Order['items'];
      orderTypeCounts: Record<OrderType, number>;
    }
  >();

  for (const order of tenantOrders) {
    const key = normalizeIndianPhone(order.customerPhone);
    if (!key) continue;
    const existing = orderAgg.get(key);
    const grandTotalPaise = Math.round(Number(order.grandTotal || 0) * 100);
    const earnedPaise = Math.round(Number(order.loyaltyEarned || 0) * 100);
    const redeemedPaise = Math.round(Number(order.loyaltyRedeemed || 0) * 100);
    const orderType: OrderType =
      order.orderType === 'pickup' || order.orderType === 'dine_in'
        ? order.orderType
        : 'delivery';

    if (!existing) {
      orderAgg.set(key, {
        name: order.customerName || 'Guest Diner',
        phone: key,
        totalOrders: 1,
        totalSpentPaise: grandTotalPaise,
        loyaltyEarnedPaise: earnedPaise,
        loyaltyRedeemedPaise: redeemedPaise,
        lastOrderDate: order.createdAt,
        lastOrderId: order.id,
        lastOrderItems: Array.isArray(order.items) ? order.items : [],
        orderTypeCounts: {
          delivery: orderType === 'delivery' ? 1 : 0,
          pickup: orderType === 'pickup' ? 1 : 0,
          dine_in: orderType === 'dine_in' ? 1 : 0,
        },
      });
    } else {
      existing.totalOrders += 1;
      existing.totalSpentPaise += grandTotalPaise;
      existing.loyaltyEarnedPaise += earnedPaise;
      existing.loyaltyRedeemedPaise += redeemedPaise;
      existing.orderTypeCounts[orderType] += 1;
      if (Date.parse(order.createdAt) >= Date.parse(existing.lastOrderDate)) {
        existing.lastOrderDate = order.createdAt;
        existing.lastOrderId = order.id;
        existing.lastOrderItems = Array.isArray(order.items) ? order.items : [];
        if (order.customerName) existing.name = order.customerName;
      }
    }
  }

  const ledgerBalances = new Map<string, number>();
  for (const tx of tenantLoyalty) {
    const key = normalizeIndianPhone(tx.customerPhone);
    if (!key) continue;
    const prev = ledgerBalances.get(key) ?? 0;
    ledgerBalances.set(key, prev + Math.round(Number(tx.amount || 0) * 100));
  }

  const allKeys = new Set<string>([...orderAgg.keys(), ...profileMap.keys()]);
  const customers: CrmCustomerListItem[] = [];

  for (const key of allKeys) {
    if (!isValidIndianPhone(key)) continue;
    const agg = orderAgg.get(key);
    const profile = profileMap.get(key);
    const totalOrders = agg?.totalOrders ?? 0;
    const totalSpent = roundPaise((agg?.totalSpentPaise ?? 0) / 100);
    const averageOrderValue = totalOrders > 0 ? roundPaise(totalSpent / totalOrders) : 0;
    const lastOrderDate = agg?.lastOrderDate ?? '';
    const daysSinceLastOrder = lastOrderDate ? daysBetweenIso(lastOrderDate, nowMs) : 999;

    const orderBalancePaise = Math.max(
      0,
      (agg?.loyaltyEarnedPaise ?? 0) - (agg?.loyaltyRedeemedPaise ?? 0)
    );
    const ledgerPaise = ledgerBalances.has(key)
      ? Math.max(0, ledgerBalances.get(key) ?? 0)
      : orderBalancePaise;

    let preferredOrderType: OrderType | null = profile?.preferredOrderType ?? null;
    if (!preferredOrderType && agg) {
      const sorted = (Object.entries(agg.orderTypeCounts) as Array<[OrderType, number]>).sort(
        (a, b) => b[1] - a[1]
      );
      if (sorted[0] && sorted[0][1] > 0) {
        preferredOrderType = sorted[0][0];
      }
    }

    const fbInfo = fbAgg.get(key);
    const segment =
      totalOrders > 0
        ? classifyRfmSegment({ totalOrders, totalSpent, daysSinceLastOrder })
        : 'new';

    customers.push({
      phoneKey: key,
      phone: key,
      name: profile?.displayName?.trim() || agg?.name || 'Guest Diner',
      restaurantId,
      totalOrders,
      totalSpent,
      loyaltyEarned: roundPaise((agg?.loyaltyEarnedPaise ?? 0) / 100),
      loyaltyRedeemed: roundPaise((agg?.loyaltyRedeemedPaise ?? 0) / 100),
      loyaltyBalance: roundPaise(ledgerPaise / 100),
      lastOrderDate,
      lastOrderId: agg?.lastOrderId ?? '',
      lastOrderItems: agg?.lastOrderItems ?? [],
      segment,
      daysSinceLastOrder,
      averageOrderValue,
      tags: profile?.tags ?? [],
      notes: profile?.notes ?? '',
      whatsappOptIn: Boolean(profile?.whatsappOptIn),
      whatsappOptInAt: profile?.whatsappOptInAt ?? null,
      whatsappOptOutAt: profile?.whatsappOptOutAt ?? null,
      favoriteCount: favCounts.get(key) ?? 0,
      addressCount: addrCounts.get(key) ?? 0,
      feedbackCount: fbInfo?.count ?? 0,
      avgRating:
        fbInfo && fbInfo.count > 0 ? roundPaise(fbInfo.sum / fbInfo.count) : null,
      lastCampaignSentAt: profile?.lastCampaignSentAt ?? null,
      preferredOrderType,
    });
  }

  customers.sort((a, b) => {
    if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
    return b.totalOrders - a.totalOrders;
  });

  const segmentCounts: Record<RfmSegment, number> = {
    vip: 0,
    regular: 0,
    new: 0,
    at_risk: 0,
    churned: 0,
  };
  let repeatCount = 0;
  let totalRevenuePaise = 0;
  let optedInCount = 0;
  let optedOutCount = 0;

  for (const c of customers) {
    segmentCounts[c.segment] += 1;
    if (c.totalOrders >= 2) repeatCount += 1;
    totalRevenuePaise += Math.round(c.totalSpent * 100);
    if (c.whatsappOptIn) optedInCount += 1;
    else optedOutCount += 1;
  }

  const totalCustomers = customers.length;
  const totalRevenue = roundPaise(totalRevenuePaise / 100);

  return {
    customers,
    summary: {
      totalCustomers,
      repeatCustomerRate:
        totalCustomers > 0 ? roundPaise((repeatCount / totalCustomers) * 100) : 0,
      totalRevenue,
      avgCustomerLtv: totalCustomers > 0 ? roundPaise(totalRevenue / totalCustomers) : 0,
      optedInCount,
      optedOutCount,
      segmentCounts,
    },
  };
}

export function buildCustomer360(params: {
  restaurantId: string;
  customerPhone: string;
  orders: Order[];
  profiles: CustomerCrmProfile[];
  favorites: CustomerFavorite[];
  addresses: CustomerSavedAddress[];
  loyaltyTransactions: LoyaltyTransaction[];
  feedback: CustomerFeedback[];
  campaigns: CrmWinbackCampaign[];
  menuItems: MenuItem[];
  nowMs?: number;
}): Customer360Profile | null {
  const normalized = normalizeIndianPhone(params.customerPhone);
  if (!isValidIndianPhone(normalized)) return null;

  const { customers } = aggregateTenantCrmCustomers({
    restaurantId: params.restaurantId,
    orders: params.orders,
    profiles: params.profiles,
    favorites: params.favorites,
    addresses: params.addresses,
    loyaltyTransactions: params.loyaltyTransactions,
    feedback: params.feedback,
    nowMs: params.nowMs,
  });

  const customer = customers.find((c) => c.phoneKey === normalized);
  if (!customer) return null;

  const profile =
    params.profiles.find(
      (p) =>
        p.restaurantId === params.restaurantId &&
        normalizeIndianPhone(p.customerPhone) === normalized
    ) ?? null;

  const menuMap = new Map(
    params.menuItems
      .filter((m) => m.restaurantId === params.restaurantId)
      .map((m) => [m.id, m])
  );

  const orders = params.orders
    .filter(
      (o) =>
        o.restaurantId === params.restaurantId &&
        normalizeIndianPhone(o.customerPhone) === normalized
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const favoriteItems = params.favorites
    .filter(
      (f) =>
        f.restaurantId === params.restaurantId &&
        normalizeIndianPhone(f.customerPhone) === normalized
    )
    .map((f) => {
      const item = menuMap.get(f.menuItemId);
      return {
        menuItemId: f.menuItemId,
        name: item?.name ?? 'Menu Item',
        price: item?.price ?? 0,
        isVeg: item?.isVeg ?? true,
        createdAt: f.createdAt,
      };
    });

  const savedAddresses = params.addresses.filter(
    (a) =>
      a.restaurantId === params.restaurantId &&
      normalizeIndianPhone(a.customerPhone) === normalized
  );

  const loyaltyTransactions = params.loyaltyTransactions
    .filter(
      (t) =>
        t.restaurantId === params.restaurantId &&
        normalizeIndianPhone(t.customerPhone) === normalized
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const feedback = params.feedback
    .filter(
      (fb) =>
        fb.restaurantId === params.restaurantId &&
        normalizeIndianPhone(fb.customerPhone ?? '') === normalized
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const campaigns = params.campaigns
    .filter(
      (c) =>
        c.restaurantId === params.restaurantId &&
        (c.targetSegment === 'all' || c.targetSegment === customer.segment)
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    customer,
    profile,
    orders,
    favoriteItems,
    savedAddresses,
    loyaltyTransactions,
    feedback,
    campaigns,
  };
}

// ============================================================================
// In-Memory Local Prototype Store (shared across API route workers)
// ============================================================================

interface LocalCrmStore {
  profiles: CustomerCrmProfile[];
  campaigns: CrmWinbackCampaign[];
}

declare global {
  var __thalideskLocalCrmState: LocalCrmStore | undefined;
}

function getLocalCrmStore(): LocalCrmStore {
  if (!globalThis.__thalideskLocalCrmState) {
    const seed = createSeedData();
    globalThis.__thalideskLocalCrmState = {
      profiles: [...(seed.customerCrmProfiles ?? [])],
      campaigns: [...(seed.crmWinbackCampaigns ?? [])],
    };
  }
  return globalThis.__thalideskLocalCrmState;
}

export function resetLocalCrmStore(): void {
  const seed = createSeedData();
  globalThis.__thalideskLocalCrmState = {
    profiles: [...(seed.customerCrmProfiles ?? [])],
    campaigns: [...(seed.crmWinbackCampaigns ?? [])],
  };
}

export function getLocalCrmProfiles(restaurantId: string): CustomerCrmProfile[] {
  return getLocalCrmStore().profiles.filter((p) => p.restaurantId === restaurantId);
}

export function getLocalCrmCampaigns(restaurantId: string): CrmWinbackCampaign[] {
  return getLocalCrmStore()
    .campaigns.filter((c) => c.restaurantId === restaurantId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function upsertLocalCrmProfile(params: {
  restaurantId: string;
  customerPhone: string;
  displayName?: string;
  tags?: string[];
  notes?: string;
  whatsappOptIn?: boolean;
  preferredOrderType?: OrderType | null;
  lastCampaignSentAt?: string | null;
}): CustomerCrmProfile {
  const store = getLocalCrmStore();
  const normalized = normalizeIndianPhone(params.customerPhone);
  const now = new Date().toISOString();
  const idx = store.profiles.findIndex(
    (p) =>
      p.restaurantId === params.restaurantId &&
      normalizeIndianPhone(p.customerPhone) === normalized
  );

  if (idx >= 0) {
    const prev = store.profiles[idx];
    const nextOptIn =
      typeof params.whatsappOptIn === 'boolean'
        ? params.whatsappOptIn
        : prev.whatsappOptIn;
    const updated: CustomerCrmProfile = {
      ...prev,
      displayName:
        typeof params.displayName === 'string'
          ? params.displayName.trim().slice(0, 80)
          : prev.displayName,
      tags: Array.isArray(params.tags) ? sanitizeCrmTags(params.tags) : prev.tags,
      notes:
        typeof params.notes === 'string' ? sanitizeCrmNotes(params.notes) : prev.notes,
      whatsappOptIn: nextOptIn,
      whatsappOptInAt:
        typeof params.whatsappOptIn === 'boolean'
          ? nextOptIn
            ? now
            : prev.whatsappOptInAt
          : prev.whatsappOptInAt,
      whatsappOptOutAt:
        typeof params.whatsappOptIn === 'boolean'
          ? nextOptIn
            ? null
            : now
          : prev.whatsappOptOutAt,
      preferredOrderType:
        params.preferredOrderType !== undefined
          ? params.preferredOrderType
          : prev.preferredOrderType,
      lastCampaignSentAt:
        params.lastCampaignSentAt !== undefined
          ? params.lastCampaignSentAt
          : prev.lastCampaignSentAt,
      updatedAt: now,
    };
    store.profiles[idx] = updated;
    return updated;
  }

  const created: CustomerCrmProfile = {
    id: `crm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    restaurantId: params.restaurantId,
    customerPhone: normalized,
    displayName: typeof params.displayName === 'string' ? params.displayName.trim().slice(0, 80) : '',
    tags: Array.isArray(params.tags) ? sanitizeCrmTags(params.tags) : [],
    notes: typeof params.notes === 'string' ? sanitizeCrmNotes(params.notes) : '',
    whatsappOptIn: Boolean(params.whatsappOptIn),
    whatsappOptInAt: params.whatsappOptIn ? now : null,
    whatsappOptOutAt: params.whatsappOptIn === false ? now : null,
    preferredOrderType: params.preferredOrderType ?? null,
    lastCampaignSentAt: params.lastCampaignSentAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  store.profiles.push(created);
  return created;
}

export function setLocalWhatsappOptIn(params: {
  restaurantId: string;
  customerPhone: string;
  whatsappOptIn: boolean;
  displayName?: string;
}): CustomerCrmProfile | null {
  if (!isValidIndianPhone(params.customerPhone)) return null;
  return upsertLocalCrmProfile({
    restaurantId: params.restaurantId,
    customerPhone: params.customerPhone,
    whatsappOptIn: params.whatsappOptIn,
    displayName: params.displayName,
  });
}

export function createLocalWinbackCampaign(params: {
  restaurantId: string;
  name: string;
  targetSegment: RfmSegment | 'all';
  channel: CrmWinbackChannel;
  couponCode?: string | null;
  messageTemplate: string;
  recipientCount: number;
  excludedOptOutCount: number;
  recipientPhones: string[];
  createdBy: string;
}): CrmWinbackCampaign {
  const store = getLocalCrmStore();
  const now = new Date().toISOString();
  const campaign: CrmWinbackCampaign = {
    id: `camp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    restaurantId: params.restaurantId,
    name: params.name.trim().slice(0, 120),
    targetSegment: params.targetSegment,
    channel: params.channel,
    couponCode: params.couponCode ? params.couponCode.trim().toUpperCase().slice(0, 32) : null,
    messageTemplate: params.messageTemplate.trim().slice(0, 1000),
    recipientCount: Math.max(0, Math.round(params.recipientCount)),
    excludedOptOutCount: Math.max(0, Math.round(params.excludedOptOutCount)),
    createdBy: params.createdBy || 'owner',
    createdAt: now,
  };
  store.campaigns.unshift(campaign);

  for (const phone of params.recipientPhones) {
    if (isValidIndianPhone(phone)) {
      upsertLocalCrmProfile({
        restaurantId: params.restaurantId,
        customerPhone: phone,
        lastCampaignSentAt: now,
      });
    }
  }

  return campaign;
}
