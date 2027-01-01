import { createSeedData } from '@/src/data/seed';
import { normalizeCustomerPhone } from '@/src/lib/customerQuickReorder';
import type {
  CustomerReferral,
  LoyaltyTransaction,
  Restaurant,
} from '@/src/types';

export interface LoyaltySettings {
  loyaltyEnabled: boolean;
  loyaltyPercent: number;
  loyaltyMaxRedemptionPercent: number;
  referralEnabled: boolean;
  referralReferrerCredit: number;
  referralRefereeCredit: number;
  referralMinOrder: number;
}

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  loyaltyEnabled: true,
  loyaltyPercent: 5,
  loyaltyMaxRedemptionPercent: 30,
  referralEnabled: true,
  referralReferrerCredit: 50,
  referralRefereeCredit: 50,
  referralMinOrder: 249,
};

export function toPaise(amount: number): number {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

/**
 * Generates a clean, shareable tenant-scoped referral code (e.g. SPICE-0001).
 * Always validated strictly inside a single restaurantId on the server.
 */
export function generateDeterministicReferralCode(
  restaurantSlug: string,
  customerPhone: string
): string {
  const cleanPhone = normalizeCustomerPhone(customerPhone) || customerPhone.replace(/\D/g, '').slice(-10);
  const last4 = cleanPhone.slice(-4).padStart(4, '0');
  const slugAlpha = (restaurantSlug || 'THALI')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const prefix = (slugAlpha.slice(0, 5) || 'THALI');
  return `${prefix}-${last4}`;
}

export function normalizeLoyaltySettings(
  restaurant?: Partial<
    Pick<
      Restaurant,
      | 'loyaltyEnabled'
      | 'loyaltyPercent'
      | 'loyaltyMaxRedemptionPercent'
      | 'referralEnabled'
      | 'referralReferrerCredit'
      | 'referralRefereeCredit'
      | 'referralMinOrder'
    >
  >
): LoyaltySettings {
  const pct = Number(restaurant?.loyaltyPercent ?? DEFAULT_LOYALTY_SETTINGS.loyaltyPercent);
  const maxRedeemPct = Number(
    restaurant?.loyaltyMaxRedemptionPercent ??
      DEFAULT_LOYALTY_SETTINGS.loyaltyMaxRedemptionPercent
  );
  const referrerCredit = Number(
    restaurant?.referralReferrerCredit ?? DEFAULT_LOYALTY_SETTINGS.referralReferrerCredit
  );
  const refereeCredit = Number(
    restaurant?.referralRefereeCredit ?? DEFAULT_LOYALTY_SETTINGS.referralRefereeCredit
  );
  const minOrder = Number(
    restaurant?.referralMinOrder ?? DEFAULT_LOYALTY_SETTINGS.referralMinOrder
  );

  return {
    loyaltyEnabled: restaurant?.loyaltyEnabled !== false,
    loyaltyPercent: Number.isFinite(pct) ? Math.max(0, Math.min(50, fromPaise(toPaise(pct)))) : 5,
    loyaltyMaxRedemptionPercent: Number.isFinite(maxRedeemPct)
      ? Math.max(5, Math.min(100, fromPaise(toPaise(maxRedeemPct))))
      : 30,
    referralEnabled: restaurant?.referralEnabled !== false,
    referralReferrerCredit: Number.isFinite(referrerCredit)
      ? Math.max(0, Math.min(1000, fromPaise(toPaise(referrerCredit))))
      : 50,
    referralRefereeCredit: Number.isFinite(refereeCredit)
      ? Math.max(0, Math.min(1000, fromPaise(toPaise(refereeCredit))))
      : 50,
    referralMinOrder: Number.isFinite(minOrder)
      ? Math.max(0, Math.min(100000, fromPaise(toPaise(minOrder))))
      : 249,
  };
}

export function validateLoyaltySettingsPatch(
  raw: Record<string, unknown>
):
  | { ok: true; patch: Partial<LoyaltySettings> }
  | { ok: false; error: string; code: string } {
  const patch: Partial<LoyaltySettings> = {};

  if (raw.loyaltyEnabled !== undefined) {
    if (typeof raw.loyaltyEnabled !== 'boolean') {
      return { ok: false, error: 'loyaltyEnabled must be a boolean.', code: 'INVALID_SETTING' };
    }
    patch.loyaltyEnabled = raw.loyaltyEnabled;
  }

  if (raw.loyaltyPercent !== undefined) {
    const val = Number(raw.loyaltyPercent);
    if (!Number.isFinite(val) || val < 0 || val > 50) {
      return {
        ok: false,
        error: 'Loyalty cashback percent must be between 0% and 50%.',
        code: 'INVALID_LOYALTY_PERCENT',
      };
    }
    patch.loyaltyPercent = fromPaise(toPaise(val));
  }

  if (raw.loyaltyMaxRedemptionPercent !== undefined) {
    const val = Number(raw.loyaltyMaxRedemptionPercent);
    if (!Number.isFinite(val) || val < 5 || val > 100) {
      return {
        ok: false,
        error: 'Max redemption percent must be between 5% and 100%.',
        code: 'INVALID_MAX_REDEMPTION',
      };
    }
    patch.loyaltyMaxRedemptionPercent = fromPaise(toPaise(val));
  }

  if (raw.referralEnabled !== undefined) {
    if (typeof raw.referralEnabled !== 'boolean') {
      return { ok: false, error: 'referralEnabled must be a boolean.', code: 'INVALID_SETTING' };
    }
    patch.referralEnabled = raw.referralEnabled;
  }

  if (raw.referralReferrerCredit !== undefined) {
    const val = Number(raw.referralReferrerCredit);
    if (!Number.isFinite(val) || val < 0 || val > 1000) {
      return {
        ok: false,
        error: 'Referrer bonus credit must be between ₹0 and ₹1,000.',
        code: 'INVALID_REFERRER_CREDIT',
      };
    }
    patch.referralReferrerCredit = fromPaise(toPaise(val));
  }

  if (raw.referralRefereeCredit !== undefined) {
    const val = Number(raw.referralRefereeCredit);
    if (!Number.isFinite(val) || val < 0 || val > 1000) {
      return {
        ok: false,
        error: 'Referee welcome discount must be between ₹0 and ₹1,000.',
        code: 'INVALID_REFEREE_CREDIT',
      };
    }
    patch.referralRefereeCredit = fromPaise(toPaise(val));
  }

  if (raw.referralMinOrder !== undefined) {
    const val = Number(raw.referralMinOrder);
    if (!Number.isFinite(val) || val < 0 || val > 100000) {
      return {
        ok: false,
        error: 'Referral minimum order must be ₹0 or higher.',
        code: 'INVALID_REFERRAL_MIN_ORDER',
      };
    }
    patch.referralMinOrder = fromPaise(toPaise(val));
  }

  if (Object.keys(patch).length === 0) {
    return {
      ok: false,
      error: 'Provide at least one loyalty or referral setting to update.',
      code: 'EMPTY_PATCH',
    };
  }

  return { ok: true, patch };
}

/**
 * Derives exact non-negative wallet balance in integer paise from ledger transactions.
 */
export function computeWalletBalance(transactions: LoyaltyTransaction[]): number {
  let totalPaise = 0;
  for (const tx of transactions) {
    totalPaise += toPaise(tx.amount);
  }
  return fromPaise(Math.max(0, totalPaise));
}

/**
 * Strict server-enforced ceiling in integer paise:
 * min(availableBalance, floor(postCouponSubtotal * maxRedemptionPercent / 100))
 */
export function computeMaxRedeemableAmount(params: {
  availableBalance: number;
  postCouponSubtotal: number;
  maxRedemptionPercent: number;
}): number {
  const balancePaise = Math.max(0, toPaise(params.availableBalance));
  const subtotalPaise = Math.max(0, toPaise(params.postCouponSubtotal));
  const pct = Math.max(0, Math.min(100, Number(params.maxRedemptionPercent) || 0));
  const pctCapPaise = Math.floor((subtotalPaise * pct) / 100);
  return fromPaise(Math.min(balancePaise, pctCapPaise));
}

/**
 * Computes exact cashback earned on the paid subtotal (excluding taxes/delivery/redeemed wallet).
 */
export function computeCashbackEarned(params: {
  eligibleSubtotal: number;
  loyaltyPercent: number;
}): number {
  const eligiblePaise = Math.max(0, toPaise(params.eligibleSubtotal));
  const pct = Math.max(0, Math.min(50, Number(params.loyaltyPercent) || 0));
  if (eligiblePaise <= 0 || pct <= 0) return 0;
  return fromPaise(Math.round((eligiblePaise * pct) / 100));
}

export type ReferralValidationCode =
  | 'REFERRALS_DISABLED'
  | 'INVALID_REFERRAL_CODE'
  | 'SELF_REFERRAL_NOT_ALLOWED'
  | 'REFERRAL_FIRST_ORDER_ONLY'
  | 'REFERRAL_MIN_ORDER_NOT_MET';

export type ReferralValidationResult =
  | {
      valid: true;
      referralCode: string;
      referrerPhone: string;
      refereeDiscount: number;
      referrerCredit: number;
    }
  | {
      valid: false;
      code: ReferralValidationCode;
      error: string;
    };

export function validateReferralApplication(params: {
  restaurant: Pick<
    Restaurant,
    | 'referralEnabled'
    | 'referralReferrerCredit'
    | 'referralRefereeCredit'
    | 'referralMinOrder'
  >;
  referralCode: string;
  referrerPhone: string | null | undefined;
  refereePhone: string;
  subtotal: number;
  refereePriorOrderCount: number;
  existingReferralForReferee: boolean;
}): ReferralValidationResult {
  const settings = normalizeLoyaltySettings(params.restaurant);
  if (!settings.referralEnabled) {
    return {
      valid: false,
      code: 'REFERRALS_DISABLED',
      error: 'Referral rewards are currently paused for this restaurant.',
    };
  }

  const cleanCode = normalizeReferralCode(params.referralCode);
  const normalizedReferrer = params.referrerPhone
    ? normalizeCustomerPhone(params.referrerPhone)
    : null;
  const normalizedReferee = normalizeCustomerPhone(params.refereePhone);

  if (!cleanCode || !normalizedReferrer) {
    return {
      valid: false,
      code: 'INVALID_REFERRAL_CODE',
      error: 'Referral code not found for this restaurant.',
    };
  }

  if (!normalizedReferee) {
    return {
      valid: false,
      code: 'INVALID_REFERRAL_CODE',
      error: 'Enter a valid 10-digit Indian mobile number to apply a referral code.',
    };
  }

  if (normalizedReferrer === normalizedReferee) {
    return {
      valid: false,
      code: 'SELF_REFERRAL_NOT_ALLOWED',
      error: 'You cannot use your own referral code.',
    };
  }

  if (params.refereePriorOrderCount > 0 || params.existingReferralForReferee) {
    return {
      valid: false,
      code: 'REFERRAL_FIRST_ORDER_ONLY',
      error: 'Referral codes can only be used on your very first order at this restaurant.',
    };
  }

  const subtotalPaise = Math.max(0, toPaise(params.subtotal));
  const minOrderPaise = Math.max(0, toPaise(settings.referralMinOrder));
  if (subtotalPaise < minOrderPaise) {
    return {
      valid: false,
      code: 'REFERRAL_MIN_ORDER_NOT_MET',
      error: `Minimum order of ₹${settings.referralMinOrder} required to apply this referral code.`,
    };
  }

  const cappedRefereeDiscountPaise = Math.min(
    subtotalPaise,
    toPaise(settings.referralRefereeCredit)
  );

  return {
    valid: true,
    referralCode: cleanCode,
    referrerPhone: normalizedReferrer,
    refereeDiscount: fromPaise(cappedRefereeDiscountPaise),
    referrerCredit: settings.referralReferrerCredit,
  };
}

export function buildWhatsAppReferralShareUrl(params: {
  restaurantName: string;
  referralCode: string;
  refereeCredit: number;
  storefrontUrl?: string;
}): string {
  const linkLine = params.storefrontUrl ? `\nOrder now: ${params.storefrontUrl}` : '';
  const text = `Get ₹${params.refereeCredit} off your 1st order at ${params.restaurantName} with code ${params.referralCode}!${linkLine}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// -----------------------------------------------------------------------------
// Local Prototype Mode server-side in-memory store (seeded from src/data/seed.ts)
// -----------------------------------------------------------------------------
interface LocalLoyaltyState {
  initialized: boolean;
  transactions: LoyaltyTransaction[];
  referrals: CustomerReferral[];
  settingsByRestaurant: Map<string, LoyaltySettings>;
  extraOrderCountByKey: Map<string, number>; // `${restaurantId}|${phone}`
}

const globalForLoyalty = globalThis as typeof globalThis & {
  __thalideskLocalLoyaltyState?: LocalLoyaltyState;
};

function ensureLocalLoyaltyState(): LocalLoyaltyState {
  if (!globalForLoyalty.__thalideskLocalLoyaltyState) {
    const seed = createSeedData();
    const settingsByRestaurant = new Map<string, LoyaltySettings>();
    for (const r of seed.restaurants) {
      settingsByRestaurant.set(r.id, normalizeLoyaltySettings(r));
    }
    globalForLoyalty.__thalideskLocalLoyaltyState = {
      initialized: true,
      transactions: [...(seed.loyaltyTransactions ?? [])],
      referrals: [...(seed.customerReferrals ?? [])],
      settingsByRestaurant,
      extraOrderCountByKey: new Map(),
    };
  }
  return globalForLoyalty.__thalideskLocalLoyaltyState;
}

export function resetLocalLoyaltyStore(): void {
  globalForLoyalty.__thalideskLocalLoyaltyState = undefined;
}

export function getLocalLoyaltySettings(restaurantId: string): LoyaltySettings {
  const state = ensureLocalLoyaltyState();
  const existing = state.settingsByRestaurant.get(restaurantId);
  if (existing) return { ...existing };
  const seed = createSeedData();
  const r = seed.restaurants.find((rest) => rest.id === restaurantId);
  const normalized = normalizeLoyaltySettings(r);
  state.settingsByRestaurant.set(restaurantId, normalized);
  return { ...normalized };
}

export function updateLocalLoyaltySettings(
  restaurantId: string,
  patch: Partial<LoyaltySettings>
): LoyaltySettings {
  const state = ensureLocalLoyaltyState();
  const current = getLocalLoyaltySettings(restaurantId);
  const next = normalizeLoyaltySettings({ ...current, ...patch });
  state.settingsByRestaurant.set(restaurantId, next);
  return { ...next };
}

export function getLocalWalletTransactions(
  restaurantId: string,
  phone: string
): LoyaltyTransaction[] {
  const cleanPhone = normalizeCustomerPhone(phone);
  if (!cleanPhone) return [];
  const state = ensureLocalLoyaltyState();
  return state.transactions
    .filter((tx) => tx.restaurantId === restaurantId && tx.customerPhone === cleanPhone)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getLocalAllWalletTransactions(
  restaurantId: string
): LoyaltyTransaction[] {
  const state = ensureLocalLoyaltyState();
  return state.transactions
    .filter((tx) => tx.restaurantId === restaurantId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getLocalWalletBalance(restaurantId: string, phone: string): number {
  return computeWalletBalance(getLocalWalletTransactions(restaurantId, phone));
}

export function getLocalReferralsByReferrer(
  restaurantId: string,
  phone: string
): CustomerReferral[] {
  const cleanPhone = normalizeCustomerPhone(phone);
  if (!cleanPhone) return [];
  const state = ensureLocalLoyaltyState();
  return state.referrals
    .filter((ref) => ref.restaurantId === restaurantId && ref.referrerPhone === cleanPhone)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getLocalAllReferrals(restaurantId: string): CustomerReferral[] {
  const state = ensureLocalLoyaltyState();
  return state.referrals
    .filter((ref) => ref.restaurantId === restaurantId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function hasLocalReferralForReferee(
  restaurantId: string,
  refereePhone: string
): boolean {
  const cleanPhone = normalizeCustomerPhone(refereePhone);
  if (!cleanPhone) return false;
  const state = ensureLocalLoyaltyState();
  return state.referrals.some(
    (ref) => ref.restaurantId === restaurantId && ref.refereePhone === cleanPhone
  );
}

export function getLocalPriorOrderCount(
  restaurantId: string,
  phone: string
): number {
  const cleanPhone = normalizeCustomerPhone(phone);
  if (!cleanPhone) return 0;
  const seed = createSeedData();
  const seedCount = seed.orders.filter(
    (o) =>
      o.restaurantId === restaurantId &&
      o.status !== 'cancelled' &&
      normalizeCustomerPhone(o.customerPhone) === cleanPhone
  ).length;
  const state = ensureLocalLoyaltyState();
  const extra = state.extraOrderCountByKey.get(`${restaurantId}|${cleanPhone}`) ?? 0;
  return seedCount + extra;
}

/**
 * Resolves a referral code STRICTLY inside `restaurantId`.
 * Returns null if the code belongs to another restaurant or has no known owner.
 */
export function findLocalReferrerByCode(
  restaurantId: string,
  referralCode: string
): string | null {
  const cleanCode = normalizeReferralCode(referralCode);
  if (!cleanCode) return null;

  const seed = createSeedData();
  const restaurant = seed.restaurants.find((r) => r.id === restaurantId);
  if (!restaurant) return null;

  const state = ensureLocalLoyaltyState();

  // Check recorded referrals first
  const existingRef = state.referrals.find(
    (r) =>
      r.restaurantId === restaurantId &&
      normalizeReferralCode(r.referralCode) === cleanCode
  );
  if (existingRef) return existingRef.referrerPhone;

  // Check known phones scoped strictly to this restaurant
  const candidatePhones = new Set<string>();
  for (const o of seed.orders) {
    if (o.restaurantId === restaurantId) {
      const p = normalizeCustomerPhone(o.customerPhone);
      if (p) candidatePhones.add(p);
    }
  }
  for (const tx of state.transactions) {
    if (tx.restaurantId === restaurantId) {
      const p = normalizeCustomerPhone(tx.customerPhone);
      if (p) candidatePhones.add(p);
    }
  }
  for (const addr of seed.customerSavedAddresses ?? []) {
    if (addr.restaurantId === restaurantId) {
      const p = normalizeCustomerPhone(addr.customerPhone);
      if (p) candidatePhones.add(p);
    }
  }

  for (const phone of candidatePhones) {
    if (generateDeterministicReferralCode(restaurant.slug, phone) === cleanCode) {
      return phone;
    }
  }

  return null;
}

export function recordLocalLoyaltyOrderLedger(params: {
  restaurantId: string;
  customerPhone: string;
  orderId: string;
  walletRedeemed: number;
  cashbackEarned: number;
  referralCodeUsed?: string;
  referrerPhone?: string;
  refereeCredit?: number;
  referrerCredit?: number;
  createdAt?: string;
}): {
  transactions: LoyaltyTransaction[];
  referral: CustomerReferral | null;
  balanceAfter: number;
} {
  const state = ensureLocalLoyaltyState();
  const cleanReferee = normalizeCustomerPhone(params.customerPhone) || params.customerPhone;
  const nowIso = params.createdAt || new Date().toISOString();
  const createdTxs: LoyaltyTransaction[] = [];

  const nextKey = `${params.restaurantId}|${cleanReferee}`;
  state.extraOrderCountByKey.set(nextKey, (state.extraOrderCountByKey.get(nextKey) ?? 0) + 1);

  let currentPaise = toPaise(getLocalWalletBalance(params.restaurantId, cleanReferee));

  const redeemPaise = Math.max(0, toPaise(params.walletRedeemed));
  if (redeemPaise > 0) {
    const clampedRedeemPaise = Math.min(currentPaise, redeemPaise);
    if (clampedRedeemPaise > 0) {
      currentPaise -= clampedRedeemPaise;
      const tx: LoyaltyTransaction = {
        id: `ltx_${Date.now().toString(36)}_r_${Math.random().toString(36).slice(2, 6)}`,
        restaurantId: params.restaurantId,
        customerPhone: cleanReferee,
        orderId: params.orderId,
        txType: 'wallet_redeem',
        amount: -fromPaise(clampedRedeemPaise),
        balanceAfter: fromPaise(currentPaise),
        note: `Redeemed on order ${params.orderId}`,
        createdAt: nowIso,
      };
      state.transactions.unshift(tx);
      createdTxs.push(tx);
    }
  }

  const earnPaise = Math.max(0, toPaise(params.cashbackEarned));
  if (earnPaise > 0) {
    currentPaise += earnPaise;
    const tx: LoyaltyTransaction = {
      id: `ltx_${Date.now().toString(36)}_e_${Math.random().toString(36).slice(2, 6)}`,
      restaurantId: params.restaurantId,
      customerPhone: cleanReferee,
      orderId: params.orderId,
      txType: 'cashback_earn',
      amount: fromPaise(earnPaise),
      balanceAfter: fromPaise(currentPaise),
      note: `Cashback earned on order ${params.orderId}`,
      createdAt: nowIso,
    };
    state.transactions.unshift(tx);
    createdTxs.push(tx);
  }

  let createdReferral: CustomerReferral | null = null;
  const cleanCode = normalizeReferralCode(params.referralCodeUsed);
  const cleanReferrer = params.referrerPhone ? normalizeCustomerPhone(params.referrerPhone) : null;
  if (cleanCode && cleanReferrer && cleanReferrer !== cleanReferee) {
    const alreadyExists = state.referrals.some(
      (r) => r.restaurantId === params.restaurantId && r.refereePhone === cleanReferee
    );
    if (!alreadyExists) {
      const refDiscount = Math.max(0, fromPaise(toPaise(params.refereeCredit ?? 0)));
      const refBonus = Math.max(0, fromPaise(toPaise(params.referrerCredit ?? 0)));
      createdReferral = {
        id: `ref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        restaurantId: params.restaurantId,
        referralCode: cleanCode,
        referrerPhone: cleanReferrer,
        refereePhone: cleanReferee,
        orderId: params.orderId,
        referrerCredit: refBonus,
        refereeCredit: refDiscount,
        createdAt: nowIso,
      };
      state.referrals.unshift(createdReferral);

      if (refBonus > 0) {
        const referrerBalPaise = toPaise(getLocalWalletBalance(params.restaurantId, cleanReferrer));
        const nextReferrerPaise = referrerBalPaise + toPaise(refBonus);
        const bonusTx: LoyaltyTransaction = {
          id: `ltx_${Date.now().toString(36)}_rb_${Math.random().toString(36).slice(2, 6)}`,
          restaurantId: params.restaurantId,
          customerPhone: cleanReferrer,
          orderId: params.orderId,
          txType: 'referral_referrer_bonus',
          amount: refBonus,
          balanceAfter: fromPaise(nextReferrerPaise),
          note: `Referral bonus (${cleanCode})`,
          createdAt: nowIso,
        };
        state.transactions.unshift(bonusTx);
        createdTxs.push(bonusTx);
      }

      if (refDiscount > 0) {
        const refereeRecordTx: LoyaltyTransaction = {
          id: `ltx_${Date.now().toString(36)}_rf_${Math.random().toString(36).slice(2, 6)}`,
          restaurantId: params.restaurantId,
          customerPhone: cleanReferee,
          orderId: params.orderId,
          txType: 'referral_referee_credit',
          amount: 0,
          balanceAfter: fromPaise(currentPaise),
          note: `Instant ₹${refDiscount} referral discount (${cleanCode}) applied on ${params.orderId}`,
          createdAt: nowIso,
        };
        state.transactions.unshift(refereeRecordTx);
        createdTxs.push(refereeRecordTx);
      }
    }
  }

  return {
    transactions: createdTxs,
    referral: createdReferral,
    balanceAfter: fromPaise(currentPaise),
  };
}

export function computeLoyaltyKpis(
  transactions: LoyaltyTransaction[],
  referrals: CustomerReferral[],
  restaurantId: string
): {
  totalIssued: number;
  totalRedeemed: number;
  totalLiability: number;
  referralOrdersDriven: number;
  totalReferralCredits: number;
} {
  let issuedPaise = 0;
  let redeemedPaise = 0;
  const balanceByPhonePaise = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.restaurantId !== restaurantId) continue;
    const amtPaise = toPaise(tx.amount);
    if (amtPaise > 0) issuedPaise += amtPaise;
    if (amtPaise < 0) redeemedPaise += Math.abs(amtPaise);
    balanceByPhonePaise.set(
      tx.customerPhone,
      (balanceByPhonePaise.get(tx.customerPhone) ?? 0) + amtPaise
    );
  }

  let liabilityPaise = 0;
  for (const bal of balanceByPhonePaise.values()) {
    if (bal > 0) liabilityPaise += bal;
  }

  const scopedReferrals = referrals.filter((r) => r.restaurantId === restaurantId);
  let refCreditsPaise = 0;
  for (const r of scopedReferrals) {
    refCreditsPaise += toPaise(r.referrerCredit) + toPaise(r.refereeCredit);
  }

  return {
    totalIssued: fromPaise(issuedPaise),
    totalRedeemed: fromPaise(redeemedPaise),
    totalLiability: fromPaise(liabilityPaise),
    referralOrdersDriven: scopedReferrals.length,
    totalReferralCredits: fromPaise(refCreditsPaise),
  };
}
