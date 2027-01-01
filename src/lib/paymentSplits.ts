import type {
  AssignedSplitItem,
  Order,
  OrderPaymentSplit,
  OrderSplitSummary,
  PaymentGatewayProvider,
  PublicOrderSplit,
  SplitMode,
  SplitPaymentMethod,
  SplitPaymentStatus,
} from '@/src/types';

export const ALLOWED_SPLIT_METHODS: readonly SplitPaymentMethod[] = [
  'upi_qr',
  'card',
  'cash',
  'cod',
] as const;

export const ALLOWED_GATEWAY_PROVIDERS: readonly PaymentGatewayProvider[] = [
  'none',
  'demo_card',
  'razorpay',
  'cashfree',
] as const;

export const SPLIT_PAYMENT_METHOD_LABELS: Record<SplitPaymentMethod, string> = {
  upi_qr: 'UPI QR',
  card: 'Card',
  cash: 'Cash',
  cod: 'COD',
};

export const GATEWAY_PROVIDER_LABELS: Record<PaymentGatewayProvider, string> = {
  none: 'Disabled (UPI / Cash Only)',
  demo_card: 'Demo Card Gateway (Simulated)',
  razorpay: 'Razorpay (Ready)',
  cashfree: 'Cashfree (Ready)',
};

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function sanitizeSplitLabel(value: unknown, fallback = 'Guest'): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 48);
  return cleaned || fallback;
}

export function sanitizeTransactionRef(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^a-zA-Z0-9._:/-]/g, '').trim().slice(0, 64);
}

export function normalizeMaxBillSplits(value: unknown, fallback = 8): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(12, Math.max(2, Math.round(num)));
}

export function normalizeGatewayProvider(
  value: unknown,
  fallback: PaymentGatewayProvider = 'demo_card'
): PaymentGatewayProvider {
  if (
    typeof value === 'string' &&
    (ALLOWED_GATEWAY_PROVIDERS as readonly string[]).includes(value)
  ) {
    return value as PaymentGatewayProvider;
  }
  return fallback;
}

export function isValidSplitPaymentMethod(value: unknown): value is SplitPaymentMethod {
  return (
    typeof value === 'string' &&
    (ALLOWED_SPLIT_METHODS as readonly string[]).includes(value)
  );
}

export interface EqualSplitShare {
  label: string;
  amount: number;
  amountPaise: number;
}

/**
 * Splits `grandTotal` equally across `splitCount` (2..12) using exact integer paise.
 * Any remainder paise are deterministically assigned to Share #1 so
 * sum(shares) === grandTotal to the exact paisa.
 */
export function computeEqualSplits(
  grandTotal: number,
  splitCount: number
): EqualSplitShare[] {
  const totalPaise = toPaise(grandTotal);
  if (totalPaise <= 0) {
    throw new Error('Order total must be greater than zero to split.');
  }
  if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > 12) {
    throw new Error('Split count must be an integer between 2 and 12.');
  }
  if (totalPaise < splitCount) {
    throw new Error('Order total is too small to split across that many guests.');
  }

  const baseShare = Math.floor(totalPaise / splitCount);
  const remainder = totalPaise - baseShare * splitCount;

  const shares: EqualSplitShare[] = [];
  for (let i = 0; i < splitCount; i += 1) {
    const amountPaise = i === 0 ? baseShare + remainder : baseShare;
    shares.push({
      label: `Guest ${i + 1}`,
      amount: fromPaise(amountPaise),
      amountPaise,
    });
  }
  return shares;
}

export interface GuestItemAssignment {
  label: string;
  itemIndices: number[];
  paymentMethod?: SplitPaymentMethod;
}

export interface ItemizedSplitShare {
  label: string;
  paymentMethod: SplitPaymentMethod;
  amount: number;
  amountPaise: number;
  assignedItems: AssignedSplitItem[];
}

/**
 * Distributes ordered items across 2..12 guests, allocating GST, service charge,
 * packaging fee, delivery fee, discounts, and loyalty redemption proportionally
 * to each guest's item subtotal, with exact integer-paise reconciliation.
 */
export function computeItemizedSplits(
  order: Pick<Order, 'items' | 'grandTotal'>,
  guestAssignments: GuestItemAssignment[]
): ItemizedSplitShare[] {
  if (!Array.isArray(order.items) || order.items.length === 0) {
    throw new Error('Cannot split an order with no items.');
  }
  if (
    !Array.isArray(guestAssignments) ||
    guestAssignments.length < 2 ||
    guestAssignments.length > 12
  ) {
    throw new Error('Itemized splits require between 2 and 12 guests.');
  }

  const totalOrderPaise = toPaise(order.grandTotal);
  if (totalOrderPaise <= 0) {
    throw new Error('Order total must be greater than zero to split.');
  }

  const itemLinePaise = order.items.map((item) => toPaise(item.price * item.qty));
  const totalItemSubtotalPaise = itemLinePaise.reduce((sum, p) => sum + p, 0);
  if (totalItemSubtotalPaise <= 0) {
    throw new Error('Order item subtotal must be greater than zero.');
  }

  const assignedSet = new Set<number>();
  const guestRawSubtotals: number[] = [];
  const guestItems: AssignedSplitItem[][] = [];

  for (let g = 0; g < guestAssignments.length; g += 1) {
    const guest = guestAssignments[g];
    if (!guest || !Array.isArray(guest.itemIndices) || guest.itemIndices.length === 0) {
      throw new Error(`Guest ${g + 1} has no assigned items.`);
    }

    let guestSubPaise = 0;
    const assigned: AssignedSplitItem[] = [];

    for (const idx of guest.itemIndices) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= order.items.length) {
        throw new Error(`Invalid item index ${String(idx)} in guest assignment.`);
      }
      if (assignedSet.has(idx)) {
        throw new Error(`Item #${idx + 1} is assigned to more than one guest.`);
      }
      assignedSet.add(idx);
      const item = order.items[idx];
      const linePaise = itemLinePaise[idx];
      guestSubPaise += linePaise;
      assigned.push({
        name: item.name,
        quantity: item.qty,
        lineTotal: fromPaise(linePaise),
      });
    }

    if (guestSubPaise <= 0) {
      throw new Error(`Guest ${g + 1} assigned subtotal must be positive.`);
    }

    guestRawSubtotals.push(guestSubPaise);
    guestItems.push(assigned);
  }

  if (assignedSet.size !== order.items.length) {
    throw new Error('Every item on the order must be assigned to a guest.');
  }

  // Largest-remainder proportional allocation in exact integer paise
  const exactShares = guestRawSubtotals.map(
    (sub) => (sub * totalOrderPaise) / totalItemSubtotalPaise
  );
  const floorShares = exactShares.map((val) => Math.floor(val));
  let remainderPaise =
    totalOrderPaise - floorShares.reduce((sum, val) => sum + val, 0);

  const rankedIndices = exactShares
    .map((val, idx) => ({ idx, frac: val - floorShares[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  let cursor = 0;
  while (remainderPaise > 0 && rankedIndices.length > 0) {
    floorShares[rankedIndices[cursor % rankedIndices.length].idx] += 1;
    remainderPaise -= 1;
    cursor += 1;
  }

  return guestAssignments.map((guest, idx) => {
    const amountPaise = floorShares[idx];
    if (amountPaise <= 0) {
      throw new Error('Each guest share must be greater than ₹0.00.');
    }
    return {
      label: sanitizeSplitLabel(guest.label, `Guest ${idx + 1}`),
      paymentMethod: isValidSplitPaymentMethod(guest.paymentMethod)
        ? guest.paymentMethod
        : 'upi_qr',
      amount: fromPaise(amountPaise),
      amountPaise,
      assignedItems: guestItems[idx],
    };
  });
}

export interface MixedTenderLegInput {
  label?: string;
  paymentMethod: SplitPaymentMethod;
  amount: number;
  transactionRef?: string;
  status?: SplitPaymentStatus;
}

export interface ValidatedMixedTenderLeg {
  label: string;
  paymentMethod: SplitPaymentMethod;
  amount: number;
  amountPaise: number;
  transactionRef: string;
  status: SplitPaymentStatus;
}

export function validateMixedTenderSplits(
  grandTotal: number,
  legs: unknown
):
  | { ok: true; legs: ValidatedMixedTenderLeg[]; totalPaise: number }
  | { ok: false; error: string; code: string } {
  const expectedPaise = toPaise(grandTotal);
  if (expectedPaise <= 0) {
    return {
      ok: false,
      error: 'Order grand total must be greater than zero.',
      code: 'INVALID_ORDER_TOTAL',
    };
  }
  if (!Array.isArray(legs) || legs.length < 2 || legs.length > 4) {
    return {
      ok: false,
      error: 'Mixed tender requires between 2 and 4 payment legs.',
      code: 'INVALID_SPLIT_COUNT',
    };
  }

  const validated: ValidatedMixedTenderLeg[] = [];
  let sumPaise = 0;

  for (let i = 0; i < legs.length; i += 1) {
    const raw = legs[i];
    if (!raw || typeof raw !== 'object') {
      return {
        ok: false,
        error: `Payment leg #${i + 1} is invalid.`,
        code: 'INVALID_SPLIT_LEG',
      };
    }
    const leg = raw as Record<string, unknown>;
    if (!isValidSplitPaymentMethod(leg.paymentMethod)) {
      return {
        ok: false,
        error: `Payment leg #${i + 1} has an unsupported payment method.`,
        code: 'INVALID_PAYMENT_METHOD',
      };
    }
    const numericAmount = typeof leg.amount === 'number' ? leg.amount : Number(leg.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return {
        ok: false,
        error: `Payment leg #${i + 1} amount must be greater than ₹0.00.`,
        code: 'INVALID_SPLIT_AMOUNT',
      };
    }
    const amountPaise = toPaise(numericAmount);
    if (amountPaise <= 0) {
      return {
        ok: false,
        error: `Payment leg #${i + 1} amount must be at least ₹0.01.`,
        code: 'INVALID_SPLIT_AMOUNT',
      };
    }
    sumPaise += amountPaise;

    const status: SplitPaymentStatus =
      leg.status === 'paid' || leg.status === 'pending' || leg.status === 'failed'
        ? leg.status
        : 'pending';

    validated.push({
      label: sanitizeSplitLabel(
        leg.label,
        `${SPLIT_PAYMENT_METHOD_LABELS[leg.paymentMethod]} Share`
      ),
      paymentMethod: leg.paymentMethod,
      amount: fromPaise(amountPaise),
      amountPaise,
      transactionRef: sanitizeTransactionRef(leg.transactionRef),
      status,
    });
  }

  if (sumPaise !== expectedPaise) {
    const diff = fromPaise(expectedPaise - sumPaise);
    return {
      ok: false,
      error:
        diff > 0
          ? `Split payments are short by ₹${Math.abs(diff).toFixed(2)}.`
          : `Split payments exceed order total by ₹${Math.abs(diff).toFixed(2)}.`,
      code: 'SPLIT_TOTAL_MISMATCH',
    };
  }

  return { ok: true, legs: validated, totalPaise: sumPaise };
}

export function sanitizePublicSplits(splits: OrderPaymentSplit[]): PublicOrderSplit[] {
  return splits.map((split) => ({
    id: split.id,
    splitMode: split.splitMode,
    label: sanitizeSplitLabel(split.label, 'Share'),
    paymentMethod: isValidSplitPaymentMethod(split.paymentMethod)
      ? split.paymentMethod
      : 'upi_qr',
    amount: fromPaise(toPaise(split.amount)),
    assignedItems: Array.isArray(split.assignedItems)
      ? split.assignedItems.map((item) => ({
          name: String(item.name || '').slice(0, 100),
          quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
          lineTotal: fromPaise(toPaise(Number(item.lineTotal) || 0)),
        }))
      : [],
    status:
      split.status === 'paid' || split.status === 'failed' ? split.status : 'pending',
    transactionRef: sanitizeTransactionRef(split.transactionRef),
    paidAt: split.paidAt ?? null,
  }));
}

export function summarizeOrderSplits(
  orderId: string,
  grandTotal: number,
  splits: OrderPaymentSplit[]
): OrderSplitSummary {
  const totalPaise = toPaise(grandTotal);
  const paidPaise = splits
    .filter((s) => s.status === 'paid')
    .reduce((sum, s) => sum + toPaise(s.amount), 0);
  const remainingPaise = Math.max(0, totalPaise - paidPaise);
  const paidCount = splits.filter((s) => s.status === 'paid').length;
  const totalCount = splits.length;
  const sanitized = sanitizePublicSplits(splits);

  return {
    orderId,
    grandTotal: fromPaise(totalPaise),
    totalPaid: fromPaise(paidPaise),
    remainingAmount: fromPaise(remainingPaise),
    paidCount,
    totalCount,
    allPaid: totalCount > 0 && paidCount === totalCount && remainingPaise === 0,
    splits: sanitized,
  };
}

export function formatSplitSummaryBadge(splits: OrderPaymentSplit[] | undefined): string | null {
  if (!splits || splits.length === 0) return null;
  const isMixed = splits.every((s) => s.splitMode === 'mixed_tender');
  const paidCount = splits.filter((s) => s.status === 'paid').length;
  const totalPaise = splits.reduce((sum, s) => sum + toPaise(s.amount), 0);
  const paidPaise = splits
    .filter((s) => s.status === 'paid')
    .reduce((sum, s) => sum + toPaise(s.amount), 0);
  const remaining = fromPaise(Math.max(0, totalPaise - paidPaise));

  if (isMixed) {
    const parts = splits.map(
      (s) => `${SPLIT_PAYMENT_METHOD_LABELS[s.paymentMethod]} ₹${fromPaise(toPaise(s.amount)).toFixed(0)}`
    );
    return `Mixed: ${parts.join(' + ')}`;
  }

  if (remaining === 0) {
    return `Split: ${paidCount}/${splits.length} Paid`;
  }
  return `Split: ${paidCount}/${splits.length} Paid · ₹${remaining.toFixed(remaining % 1 === 0 ? 0 : 2)} left`;
}

export function generateSplitId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `split_${Date.now().toString(36)}_${rand}`;
}

export function buildOrderPaymentSplits(params: {
  orderId: string;
  restaurantId: string;
  splitMode: SplitMode;
  shares: Array<{
    label: string;
    paymentMethod: SplitPaymentMethod;
    amount: number;
    assignedItems?: AssignedSplitItem[];
    status?: SplitPaymentStatus;
    transactionRef?: string;
    paidAt?: string | null;
  }>;
  nowIso?: string;
}): OrderPaymentSplit[] {
  const nowIso = params.nowIso ?? new Date().toISOString();
  return params.shares.map((share, idx) => ({
    id: `split_${params.orderId.replace(/[^a-zA-Z0-9]/g, '')}_${Date.now().toString(36)}_${idx + 1}`,
    orderId: params.orderId,
    restaurantId: params.restaurantId,
    splitMode: params.splitMode,
    label: sanitizeSplitLabel(share.label, `Guest ${idx + 1}`),
    paymentMethod: share.paymentMethod,
    amount: fromPaise(toPaise(share.amount)),
    assignedItems: share.assignedItems ?? [],
    status: share.status ?? 'pending',
    transactionRef: sanitizeTransactionRef(share.transactionRef),
    paidAt: share.status === 'paid' ? share.paidAt ?? nowIso : null,
    createdAt: nowIso,
  }));
}

interface LocalSplitStore {
  splitsByOrderId: Record<string, OrderPaymentSplit[]>;
  orderStatusById: Record<string, 'unpaid' | 'pending_verification' | 'paid'>;
}

function getLocalSplitStore(): LocalSplitStore {
  const host = globalThis as typeof globalThis & {
    __thalideskLocalOrderSplits?: LocalSplitStore;
  };
  if (!host.__thalideskLocalOrderSplits) {
    host.__thalideskLocalOrderSplits = {
      splitsByOrderId: {},
      orderStatusById: {},
    };
  }
  return host.__thalideskLocalOrderSplits;
}

export function getLocalOrderSplitsOverride(orderId: string): OrderPaymentSplit[] | undefined {
  const rows = getLocalSplitStore().splitsByOrderId[orderId];
  return rows ? rows.map((r) => ({ ...r })) : undefined;
}

export function setLocalOrderSplitsOverride(
  orderId: string,
  splits: OrderPaymentSplit[]
): OrderPaymentSplit[] {
  const copy = splits.map((s) => ({ ...s }));
  getLocalSplitStore().splitsByOrderId[orderId] = copy;
  return copy.map((s) => ({ ...s }));
}

export function setLocalOrderPaymentStatusOverride(
  orderId: string,
  paymentStatus: 'unpaid' | 'pending_verification' | 'paid'
): void {
  getLocalSplitStore().orderStatusById[orderId] = paymentStatus;
}

export function getLocalOrderPaymentStatusOverride(
  orderId: string
): 'unpaid' | 'pending_verification' | 'paid' | undefined {
  return getLocalSplitStore().orderStatusById[orderId];
}

export function clearLocalOrderSplitsOverrides(): void {
  const store = getLocalSplitStore();
  store.splitsByOrderId = {};
  store.orderStatusById = {};
}
