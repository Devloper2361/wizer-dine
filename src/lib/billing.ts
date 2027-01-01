import type {
  BillBreakdown,
  CartByRestaurant,
  CartItem,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentModes,
  PaymentStatus,
  ReceiptPaperSize,
} from '@/src/types';
import { formatScheduledSlotLabel } from '@/src/lib/pickupSlots';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number): string {
  const rounded = roundCurrency(amount);
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function calculateBill(params: {
  subtotal: number;
  deliveryFee: number;
  packagingFee: number;
  serviceChargePercent?: number;
  gstPercent: number;
  orderType: OrderType;
  discountAmount?: number;
  referralDiscount?: number;
  loyaltyRedeemed?: number;
  loyaltyPercent?: number;
  freeDeliveryAbove?: number;
}): BillBreakdown {
  const safeSubtotal = Math.max(0, roundCurrency(params.subtotal));
  const rawServiceChargePct =
    params.orderType === 'dine_in'
      ? Math.max(0, Math.min(15, roundCurrency(params.serviceChargePercent ?? 0)))
      : 0;
  if (safeSubtotal === 0) {
    return {
      subtotal: 0,
      discountAmount: 0,
      packagingFee: 0,
      deliveryFee: 0,
      serviceChargePercent: rawServiceChargePct,
      serviceChargeAmount: 0,
      gstPercent: Math.max(0, roundCurrency(params.gstPercent)),
      gstAmount: 0,
      loyaltyRedeemed: 0,
      loyaltyEarned: 0,
      grandTotal: 0,
    };
  }

  const discountAmount = Math.min(
    safeSubtotal,
    Math.max(0, roundCurrency(params.discountAmount ?? 0))
  );
  const referralDiscount = Math.min(
    roundCurrency(Math.max(0, safeSubtotal - discountAmount)),
    Math.max(0, roundCurrency(params.referralDiscount ?? 0))
  );
  const discountedSubtotal = roundCurrency(
    Math.max(0, safeSubtotal - discountAmount - referralDiscount)
  );
  // Dine-in orders NEVER incur packaging or delivery charges.
  const packagingFee =
    params.orderType === 'dine_in'
      ? 0
      : Math.max(0, roundCurrency(params.packagingFee));
  const freeDeliveryThreshold = Math.max(0, roundCurrency(params.freeDeliveryAbove ?? 0));
  const qualifiesForFreeDelivery =
    params.orderType === 'delivery' &&
    freeDeliveryThreshold > 0 &&
    discountedSubtotal >= freeDeliveryThreshold;
  const deliveryFee =
    params.orderType === 'delivery'
      ? qualifiesForFreeDelivery
        ? 0
        : Math.max(0, roundCurrency(params.deliveryFee))
      : 0;
  const serviceChargePercent = rawServiceChargePct;
  const serviceChargeAmount =
    serviceChargePercent > 0
      ? roundCurrency((discountedSubtotal * serviceChargePercent) / 100)
      : 0;
  const gstPercent = Math.max(0, roundCurrency(params.gstPercent));
  const taxableBase = roundCurrency(
    discountedSubtotal + packagingFee + deliveryFee + serviceChargeAmount
  );
  const gstAmount = roundCurrency((taxableBase * gstPercent) / 100);
  const preLoyaltyTotal = roundCurrency(taxableBase + gstAmount);
  const loyaltyRedeemed = Math.min(
    preLoyaltyTotal,
    Math.max(0, roundCurrency(params.loyaltyRedeemed ?? 0))
  );
  const grandTotal = roundCurrency(Math.max(0, preLoyaltyTotal - loyaltyRedeemed));
  const loyaltyPercent = Math.max(0, Math.min(50, roundCurrency(params.loyaltyPercent ?? 0)));
  const loyaltyEarned =
    loyaltyPercent > 0
      ? roundCurrency((discountedSubtotal * loyaltyPercent) / 100)
      : 0;

  return {
    subtotal: safeSubtotal,
    discountAmount,
    referralDiscount,
    packagingFee,
    deliveryFee,
    serviceChargePercent,
    serviceChargeAmount,
    gstPercent,
    gstAmount,
    loyaltyRedeemed,
    loyaltyEarned,
    grandTotal,
  };
}

export function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

export function normalizeHexColor(hex: string, fallback = '#C2410C'): string {
  const trimmed = hex.trim();
  return isValidHexColor(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function getContrastTextColor(hex: string): '#FFFFFF' | '#0F172A' {
  const clean = normalizeHexColor(hex).replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Relative luminance (WCAG)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex).replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const clamped = Math.min(1, Math.max(0, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

export function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function filterByRestaurant<T extends { restaurantId: string }>(
  items: T[],
  restaurantId: string
): T[] {
  if (!restaurantId) return [];
  return items.filter((item) => item.restaurantId === restaurantId);
}

export function getCartForRestaurant(
  carts: CartByRestaurant,
  restaurantId: string
): CartItem[] {
  const items = carts[restaurantId];
  if (!Array.isArray(items)) return [];
  // Double enforce strict tenant isolation
  return items.filter((item) => item.restaurantId === restaurantId && item.qty > 0);
}

export function setCartForRestaurant(
  carts: CartByRestaurant,
  restaurantId: string,
  items: CartItem[]
): CartByRestaurant {
  const isolated = items.filter(
    (item) => item.restaurantId === restaurantId && item.qty > 0
  );
  return {
    ...carts,
    [restaurantId]: isolated,
  };
}

export const ORDER_STATUS_SEQUENCE: Exclude<OrderStatus, 'cancelled'>[] = [
  'pending',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const ORDER_NEXT_ACTION: Partial<
  Record<OrderStatus, { next: OrderStatus; label: string }>
> = {
  pending: { next: 'accepted', label: 'Accept Order' },
  accepted: { next: 'preparing', label: 'Start Preparing' },
  preparing: { next: 'ready', label: 'Mark Ready' },
  ready: { next: 'delivered', label: 'Mark Delivered' },
  out_for_delivery: { next: 'delivered', label: 'Mark Delivered' },
};

export function getNextOrderStatus(status: OrderStatus): OrderStatus | null {
  return ORDER_NEXT_ACTION[status]?.next ?? null;
}

export function formatOrderType(type: OrderType): string {
  switch (type) {
    case 'delivery':
      return 'Delivery';
    case 'pickup':
      return 'Pickup';
    case 'dine_in':
      return 'Dine-In';
  }
}

export function formatOrderTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatOrderDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export const DEFAULT_PAYMENT_MODES: PaymentModes = {
  upi_qr: true,
  pay_at_counter: true,
  card: true,
  cod: true,
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  upi_qr: 'UPI QR (0% Fee)',
  counter_cash: 'Pay at Counter / Cash',
  card: 'Card / Netbanking',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Unpaid',
  pending_verification: 'Verify Payment',
  paid: 'Paid',
};

export function isValidUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  if (!trimmed || trimmed.length > 100) return false;
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(trimmed);
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  restaurantName: string;
  amount: number;
  orderId: string;
}): string {
  const pa = encodeURIComponent(params.upiId.trim());
  const pn = encodeURIComponent(params.restaurantName.trim().slice(0, 50) || 'Restaurant');
  const am = Math.max(0, roundCurrency(params.amount)).toFixed(2);
  const cleanOrderId = params.orderId.trim().replace(/^Order-/i, '').replace(/[^a-zA-Z0-9-]/g, '') || 'NEW';
  const tn = encodeURIComponent(`Order-${cleanOrderId}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export function getInitialPaymentStatus(method: PaymentMethod): PaymentStatus {
  if (method === 'upi_qr' || method === 'card') {
    return 'pending_verification';
  }
  return 'unpaid';
}

export function normalizePaymentModes(modes?: Partial<PaymentModes>): PaymentModes {
  if (!modes || typeof modes !== 'object') {
    return { ...DEFAULT_PAYMENT_MODES };
  }
  const upi_qr = typeof modes.upi_qr === 'boolean' ? modes.upi_qr : true;
  const pay_at_counter =
    typeof modes.pay_at_counter === 'boolean' ? modes.pay_at_counter : true;
  const hasCard = typeof modes.card === 'boolean';
  const hasCod = typeof modes.cod === 'boolean';

  // Preserve exact backward-compatible shape for legacy records without card/cod
  if (!hasCard && !hasCod) {
    if (!upi_qr && !pay_at_counter) {
      return { upi_qr: false, pay_at_counter: true };
    }
    return { upi_qr, pay_at_counter };
  }

  const card = hasCard ? Boolean(modes.card) : true;
  const cod = hasCod ? Boolean(modes.cod) : pay_at_counter;
  // Guarantee at least one payment mode remains enabled
  if (!upi_qr && !pay_at_counter && !card && !cod) {
    return { upi_qr: false, pay_at_counter: true, card: false, cod: true };
  }
  return { upi_qr, pay_at_counter, card, cod };
}

export function generateDraftOrderId(): string {
  const num = Math.floor(3000 + Math.random() * 6999);
  return `ORD-${num}`;
}

// -----------------------------------------------------------------------------
// Phase 3: WhatsApp Integration, Table QR Parsing & Live Tracking Helpers
// -----------------------------------------------------------------------------

export function sanitizeWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function sanitizeTableParam(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9-]/g, '')
    .slice(0, 12);
}

export function parseTableNumbers(params: {
  fromTable?: number;
  toTable?: number;
  customList?: string;
  maxCount?: number;
}): string[] {
  const maxCount = Math.max(1, Math.min(50, params.maxCount ?? 30));

  if (params.customList && params.customList.trim()) {
    const tokens = params.customList
      .split(/[,\n]+/)
      .map((t) => sanitizeTableParam(t))
      .filter(Boolean);
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const token of tokens) {
      if (!seen.has(token)) {
        seen.add(token);
        unique.push(token);
      }
      if (unique.length >= maxCount) break;
    }
    return unique;
  }

  const from = Number.isFinite(params.fromTable) ? Math.max(1, Math.floor(params.fromTable!)) : 1;
  const to = Number.isFinite(params.toTable) ? Math.max(1, Math.floor(params.toTable!)) : from;
  const start = Math.min(from, to);
  const end = Math.min(Math.max(from, to), start + maxCount - 1);

  const tables: string[] = [];
  for (let i = start; i <= end; i += 1) {
    tables.push(String(i));
  }
  return tables;
}

export function buildTableOrderingUrl(
  origin: string,
  slug: string,
  tableNumber?: string
): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const cleanSlug = sanitizeSlug(slug);
  const base = `${cleanOrigin}/r/${cleanSlug}`;
  const cleanTable = sanitizeTableParam(tableNumber);
  return cleanTable ? `${base}?table=${encodeURIComponent(cleanTable)}` : base;
}

export interface WhatsAppOrderItemSummary {
  name: string;
  qty: number;
  price: number;
  selectedVariant?: { name: string; price: number };
  selectedAddons?: { name: string; price: number }[];
  cookingNote?: string;
}

export function buildWhatsAppOrderSummaryMessage(params: {
  orderId: string;
  restaurantName: string;
  customerName: string;
  orderType: OrderType;
  tableNumber?: string;
  deliveryAddress?: string;
  pickupCode?: string;
  isScheduled?: boolean;
  scheduledFor?: string;
  items: WhatsAppOrderItemSummary[];
  grandTotal: number;
  couponCode?: string;
  discountAmount?: number;
  loyaltyRedeemed?: number;
  paymentMethod: PaymentMethod;
  upiRef?: string;
}): string {
  const scheduledLabel =
    params.orderType === 'pickup' && params.isScheduled && params.scheduledFor
      ? formatScheduledSlotLabel(params.scheduledFor)
      : '';
  const typeLabel =
    params.orderType === 'dine_in' && params.tableNumber
      ? `Dine-In (Table ${params.tableNumber})`
      : scheduledLabel
        ? `PRE-ORDER • Pickup (${scheduledLabel})`
        : formatOrderType(params.orderType);

  const lines: string[] = [
    `Hello ${params.restaurantName}!`,
    `New Order #${params.orderId}`,
    `Customer: ${params.customerName}`,
    `Order Type: ${typeLabel}`,
  ];

  if (params.orderType === 'pickup' && params.pickupCode?.trim()) {
    lines.push(`Pickup Code: ${params.pickupCode.trim()}`);
  }
  if (params.orderType === 'delivery' && params.deliveryAddress) {
    lines.push(`Address: ${params.deliveryAddress}`);
  }

  lines.push('', 'Items:');
  for (const item of params.items) {
    const variantSuffix = item.selectedVariant ? ` [${item.selectedVariant.name}]` : '';
    lines.push(`- ${item.qty}x ${item.name}${variantSuffix} (${formatINR(item.price * item.qty)})`);
    if (item.selectedAddons && item.selectedAddons.length > 0) {
      lines.push(`  Add-ons: ${item.selectedAddons.map((a) => a.name).join(', ')}`);
    }
    if (item.cookingNote && item.cookingNote.trim()) {
      lines.push(`  Note: ${item.cookingNote.trim()}`);
    }
  }

  lines.push('');
  if (params.discountAmount && params.discountAmount > 0) {
    lines.push(
      `Coupon${params.couponCode ? ` (${params.couponCode})` : ''}: -${formatINR(params.discountAmount)}`
    );
  }
  if (params.loyaltyRedeemed && params.loyaltyRedeemed > 0) {
    lines.push(`Loyalty Redeemed: -${formatINR(params.loyaltyRedeemed)}`);
  }
  lines.push(`Total: ${formatINR(params.grandTotal)}`);
  lines.push(
    `Payment: ${PAYMENT_METHOD_LABELS[params.paymentMethod]}${
      params.upiRef ? ` | UPI Ref: ${params.upiRef}` : ''
    }`
  );

  return lines.join('\n');
}

export function buildWhatsAppOrderUrl(params: {
  restaurantPhone: string;
  orderId: string;
  restaurantName: string;
  customerName: string;
  orderType: OrderType;
  tableNumber?: string;
  deliveryAddress?: string;
  pickupCode?: string;
  isScheduled?: boolean;
  scheduledFor?: string;
  items: WhatsAppOrderItemSummary[];
  grandTotal: number;
  couponCode?: string;
  discountAmount?: number;
  loyaltyRedeemed?: number;
  paymentMethod: PaymentMethod;
  upiRef?: string;
}): string {
  const sanitizedPhone = sanitizeWhatsAppPhone(params.restaurantPhone);
  const message = buildWhatsAppOrderSummaryMessage(params);
  const encoded = encodeURIComponent(message);
  return sanitizedPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsAppCustomerUpdateUrl(params: {
  customerPhone: string;
  customerName: string;
  orderId: string;
  restaurantName: string;
  status: OrderStatus;
  tableNumber?: string;
}): string {
  const sanitizedPhone = sanitizeWhatsAppPhone(params.customerPhone);
  const statusLabel = ORDER_STATUS_LABELS[params.status];
  const tableNote = params.tableNumber ? ` (Table ${params.tableNumber})` : '';
  const text = `Hi ${params.customerName}, your order #${params.orderId}${tableNote} from ${params.restaurantName} is now ${statusLabel}!`;
  const encoded = encodeURIComponent(text);
  return sanitizedPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function getTrackerPaymentLabel(
  paymentMethod: PaymentMethod,
  paymentStatus: PaymentStatus
): string {
  if (paymentStatus === 'paid') return 'Payment Verified';
  if (paymentMethod === 'upi_qr' && paymentStatus === 'pending_verification') {
    return 'Awaiting Owner UPI Verification';
  }
  return 'Pay at Counter / Cash';
}

// -----------------------------------------------------------------------------
// Phase 9: Tax Invoice, GSTIN/FSSAI Validation & Thermal Printer Helpers
// -----------------------------------------------------------------------------

export const DEFAULT_RECEIPT_FOOTER_NOTE = 'Thank you for dining with us! Visit again.';

export function normalizeReceiptPaperSize(value?: string | null): ReceiptPaperSize {
  return value === '58mm' ? '58mm' : '80mm';
}

export function normalizeGstin(value?: string | null): string {
  return (value ?? '').trim().toUpperCase();
}

export function isValidGstin(value: string): boolean {
  const clean = normalizeGstin(value);
  if (!clean) return true; // optional field
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(clean);
}

export function isValidFssaiNumber(value: string): boolean {
  const clean = value.trim();
  if (!clean) return true; // optional field
  return /^\d{14}$/.test(clean);
}

export interface GstSplit {
  cgstPercent: number;
  sgstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
}

/**
 * Splits a GST total cleanly into CGST + SGST with exact 2-decimal reconciliation
 * so cgstAmount + sgstAmount === roundCurrency(gstAmount) even on odd paisa totals.
 */
export function computeGstSplit(gstAmount: number, gstPercent: number): GstSplit {
  const safeGst = Math.max(0, roundCurrency(gstAmount));
  const safePct = Math.max(0, roundCurrency(gstPercent));
  const cgstAmount = roundCurrency(safeGst / 2);
  const sgstAmount = roundCurrency(safeGst - cgstAmount);
  const cgstPercent = roundCurrency(safePct / 2);
  const sgstPercent = roundCurrency(safePct - cgstPercent);
  return {
    cgstPercent,
    sgstPercent,
    cgstAmount,
    sgstAmount,
  };
}

// -----------------------------------------------------------------------------
// Phase 10: Paperless WhatsApp e-Bill & Public Digital Invoice Helpers
// -----------------------------------------------------------------------------

export function isValidIndianMobile(phone: string): boolean {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return false;
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
  if (digits.length === 12 && digits.startsWith('91')) {
    return /^[6-9]\d{9}$/.test(digits.slice(2));
  }
  return false;
}

export function buildPublicBillUrl(origin: string, orderId: string): string {
  const base = (origin || 'https://thalidesk.in').replace(/\/+$/, '');
  return `${base}/bill/${encodeURIComponent(orderId.trim())}`;
}

export interface WhatsAppEBillParams {
  customerPhone?: string;
  orderId: string;
  restaurantName: string;
  orderType: OrderType;
  tableNumber?: string;
  pickupCode?: string;
  isScheduled?: boolean;
  scheduledFor?: string;
  customerName: string;
  items: OrderItem[];
  grandTotal: number;
  paymentStatus: PaymentStatus;
  billUrl: string;
  loyaltyEarned?: number;
  loyaltyEnabled?: boolean;
  receiptFooterNote?: string;
}

export function buildWhatsAppEBillMessage(params: WhatsAppEBillParams): string {
  const lines: string[] = [];
  lines.push(`🧾 *${params.restaurantName}*`);
  lines.push(`Invoice: *#${params.orderId}*`);

  const typeLabel = formatOrderType(params.orderType);
  const scheduledLabel =
    params.orderType === 'pickup' && params.isScheduled && params.scheduledFor
      ? formatScheduledSlotLabel(params.scheduledFor)
      : '';
  const tablePart =
    params.orderType === 'dine_in' && params.tableNumber
      ? ` • Table ${params.tableNumber}`
      : scheduledLabel
        ? ` • PRE-ORDER (${scheduledLabel})`
        : '';
  lines.push(`Order: ${typeLabel}${tablePart}`);
  if (params.orderType === 'pickup' && params.pickupCode?.trim()) {
    lines.push(`Pickup Code: *${params.pickupCode.trim()}*`);
  }
  if (params.customerName?.trim()) {
    lines.push(`Guest: ${params.customerName.trim()}`);
  }
  lines.push('');
  lines.push('*Items:*');
  for (const item of params.items) {
    const qty = Number(item.qty) || 0;
    const lineTotal = roundCurrency((Number(item.price) || 0) * qty);
    const variantSuffix = item.selectedVariant?.name
      ? ` (${item.selectedVariant.name})`
      : '';
    lines.push(`• ${qty}× ${item.name}${variantSuffix} — ${formatINR(lineTotal)}`);
  }
  lines.push('');
  lines.push(`*Grand Total: ${formatINR(roundCurrency(params.grandTotal))}*`);
  lines.push(
    params.paymentStatus === 'paid'
      ? 'Payment Status: ✅ Paid'
      : 'Payment Status: ⏳ Payment Pending'
  );

  if (params.loyaltyEnabled !== false && (params.loyaltyEarned ?? 0) > 0) {
    lines.push(
      `🎁 Loyalty Earned: *${formatINR(roundCurrency(params.loyaltyEarned ?? 0))}* points on your next order!`
    );
  }

  lines.push('');
  lines.push('📄 View / Download PDF GST Bill:');
  lines.push(params.billUrl);
  lines.push('');
  const footer = (params.receiptFooterNote ?? '').trim() || DEFAULT_RECEIPT_FOOTER_NOTE;
  lines.push(`_${footer}_`);
  return lines.join('\n');
}

export function buildWhatsAppEBillUrl(params: WhatsAppEBillParams): string {
  const sanitizedPhone = sanitizeWhatsAppPhone(params.customerPhone ?? '');
  const message = buildWhatsAppEBillMessage(params);
  const encoded = encodeURIComponent(message);
  return sanitizedPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
