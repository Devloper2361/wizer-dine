import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  FIELD_LIMITS,
  MAX_ORDER_PAYLOAD_BYTES,
  OrderValidationError,
  createRateLimiter,
  sanitizeCookingNote,
  sanitizeCustomerName,
  sanitizeDeliveryAddress,
  sanitizeDineInPin,
  sanitizeIndianPhone,
  sanitizeOrderId,
  sanitizeTableToken,
  sanitizeText,
  sanitizeUpiRef,
  validateAndPriceOrder,
  validateOrderPayloadLimits,
  type IncomingOrderItemInput,
  type IncomingPublicOrderRequest,
} from '@/src/lib/security';
import { checkDistributedRateLimit, getClientIpKey } from '@/src/lib/rateLimit';
import { isValidIndianMobile } from '@/src/lib/billing';
import {
  mapCouponFromRow,
  mapMenuItemFromRow,
  mapOrderFromRow,
  mapRestaurantFromRow,
  type CouponRow,
  type MenuItemRow,
  type OrderRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';

// Sliding-window rate limiter: max 5 public orders per IP/session per 10 minutes
const ORDER_RATE_LIMIT_MAX = 5;
const ORDER_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const orderRateLimiter = createRateLimiter({
  maxRequests: ORDER_RATE_LIMIT_MAX,
  windowMs: ORDER_RATE_LIMIT_WINDOW_MS,
});

function readServerSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !anonKey || anonKey.length < 20) return null;
  try {
    new URL(url);
    return { url, anonKey };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const clientKey = getClientIpKey(req.headers);
  const limit = await checkDistributedRateLimit({
    key: clientKey,
    prefix: 'orders',
    maxRequests: ORDER_RATE_LIMIT_MAX,
    windowMs: ORDER_RATE_LIMIT_WINDOW_MS,
    fallbackLimiter: orderRateLimiter,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many order attempts. Please wait ${limit.retryAfterSeconds} seconds before placing another order.`,
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(limit.retryAfterSeconds),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  let rawBody: unknown;
  let payloadByteLength = 0;
  try {
    const declaredLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_ORDER_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Order payload exceeds the 50 KB maximum limit.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    const text = await req.text();
    payloadByteLength = Buffer.byteLength(text, 'utf8');
    if (payloadByteLength > MAX_ORDER_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Order payload exceeds the 50 KB maximum limit.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return NextResponse.json(
      { error: 'Invalid order payload.', code: 'INVALID_PAYLOAD' },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;

  // Hard reject any attempt to force paymentStatus = 'paid' from public checkout
  if (
    body.paymentStatus !== undefined &&
    body.paymentStatus !== null &&
    String(body.paymentStatus).trim().toLowerCase() === 'paid'
  ) {
    return NextResponse.json(
      {
        error: 'Public orders cannot be marked as paid from checkout.',
        code: 'PAYMENT_STATUS_TAMPERING',
      },
      { status: 400 }
    );
  }

  const restaurantId = sanitizeText(body.restaurantId, 80);
  if (!restaurantId) {
    return NextResponse.json(
      { error: 'Missing restaurantId.', code: 'MISSING_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const rawItems = body.items;
  const limitCheck = validateOrderPayloadLimits(payloadByteLength, rawItems);
  if (!limitCheck.ok) {
    return NextResponse.json(
      { error: limitCheck.error, code: limitCheck.code },
      { status: limitCheck.status }
    );
  }
  const validatedRawItems = rawItems as unknown[];
  const uniqueLineKeys = new Set(
    validatedRawItems.map((entry) => {
      const line = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const variant = typeof line.selectedVariantName === 'string' ? line.selectedVariantName.trim().toLowerCase() : '';
      const addons = Array.isArray(line.selectedAddonNames)
        ? line.selectedAddonNames.filter((n): n is string => typeof n === 'string').map((n) => n.trim().toLowerCase()).sort().join(',')
        : '';
      const note = typeof line.cookingNote === 'string' ? line.cookingNote.trim().toLowerCase() : '';
      return `${sanitizeText(line.menuItemId, 80)}|${variant}|${addons}|${note}`;
    })
  );
  if (uniqueLineKeys.size > FIELD_LIMITS.maxItemsPerOrder) {
    return NextResponse.json(
      {
        error: `Too many unique items in one order (max ${FIELD_LIMITS.maxItemsPerOrder}).`,
        code: 'TOO_MANY_ITEMS',
      },
      { status: 400 }
    );
  }

  const items: IncomingOrderItemInput[] = validatedRawItems.map((entry) => {
    const line = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const rawAddons = Array.isArray(line.selectedAddonNames)
      ? line.selectedAddonNames
          .filter((n): n is string => typeof n === 'string')
          .map((n) => sanitizeText(n, 80))
          .filter(Boolean)
      : undefined;

    return {
      menuItemId: sanitizeText(line.menuItemId, 80),
      qty: Number(line.qty),
      selectedVariantName:
        typeof line.selectedVariantName === 'string'
          ? sanitizeText(line.selectedVariantName, 80)
          : undefined,
      selectedAddonNames: rawAddons,
      cookingNote:
        typeof line.cookingNote === 'string'
          ? sanitizeCookingNote(line.cookingNote)
          : undefined,
      submittedPrice:
        line.submittedPrice !== undefined && line.submittedPrice !== null
          ? Number(line.submittedPrice)
          : undefined,
    };
  });

  // Structural validation on quantities before branching
  for (const item of items) {
    if (!item.menuItemId) {
      return NextResponse.json(
        { error: 'Each order item must specify a valid menuItemId.', code: 'INVALID_ITEM' },
        { status: 400 }
      );
    }
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > FIELD_LIMITS.maxQtyPerLine) {
      return NextResponse.json(
        {
          error: `Each item quantity must be a whole number between 1 and ${FIELD_LIMITS.maxQtyPerLine}.`,
          code: 'INVALID_QTY',
        },
        { status: 400 }
      );
    }
  }

  const orderType = body.orderType;
  if (orderType !== 'delivery' && orderType !== 'pickup' && orderType !== 'dine_in') {
    return NextResponse.json(
      { error: 'Invalid order type.', code: 'INVALID_ORDER_TYPE' },
      { status: 400 }
    );
  }

  const paymentMethod = body.paymentMethod;
  if (paymentMethod !== 'upi_qr' && paymentMethod !== 'counter_cash') {
    return NextResponse.json(
      { error: 'Invalid payment method.', code: 'INVALID_PAYMENT_METHOD' },
      { status: 400 }
    );
  }

  const customerName = sanitizeCustomerName(body.customerName);
  if (customerName.length < 2) {
    return NextResponse.json(
      {
        error: 'Please enter a valid customer name (at least 2 characters).',
        code: 'INVALID_CUSTOMER_NAME',
      },
      { status: 400 }
    );
  }

  const customerPhone = sanitizeIndianPhone(body.customerPhone);
  if (!isValidIndianMobile(customerPhone)) {
    return NextResponse.json(
      {
        error: 'Please enter a valid 10-digit Indian mobile number.',
        code: 'INVALID_CUSTOMER_PHONE',
      },
      { status: 400 }
    );
  }

  const deliveryAddress =
    orderType === 'delivery' ? sanitizeDeliveryAddress(body.deliveryAddress) : '';
  if (orderType === 'delivery' && deliveryAddress.length < 5) {
    return NextResponse.json(
      {
        error: 'Please enter a valid delivery address.',
        code: 'INVALID_DELIVERY_ADDRESS',
      },
      { status: 400 }
    );
  }

  const tableToken =
    orderType === 'dine_in' ? sanitizeTableToken(body.tableToken) : '';
  if (orderType === 'dine_in' && (!tableToken || tableToken.length < 12)) {
    return NextResponse.json(
      {
        error: 'Invalid or expired table QR. Please scan the QR code on your table.',
        code: 'MISSING_TABLE_TOKEN',
      },
      { status: 400 }
    );
  }

  const dineInPin =
    orderType === 'dine_in' ? sanitizeDineInPin(body.dineInPin) : '';

  const sanitizedRequest: IncomingPublicOrderRequest = {
    orderId: typeof body.orderId === 'string' ? sanitizeOrderId(body.orderId) : undefined,
    restaurantId,
    customerName,
    customerPhone,
    deliveryAddress: deliveryAddress || undefined,
    orderType,
    // Intentionally ignore client-supplied tableNumber for dine_in orders.
    tableToken: orderType === 'dine_in' ? tableToken : undefined,
    dineInPin: orderType === 'dine_in' && dineInPin ? dineInPin : undefined,
    paymentMethod,
    paymentStatus: typeof body.paymentStatus === 'string' ? body.paymentStatus : undefined,
    upiRef:
      paymentMethod === 'upi_qr' && typeof body.upiRef === 'string'
        ? sanitizeUpiRef(body.upiRef)
        : undefined,
    couponCode:
      typeof body.couponCode === 'string' ? sanitizeText(body.couponCode, FIELD_LIMITS.couponCode) : undefined,
    loyaltyRedeemed:
      body.loyaltyRedeemed !== undefined && body.loyaltyRedeemed !== null
        ? Number(body.loyaltyRedeemed)
        : 0,
    submittedGrandTotal:
      body.submittedGrandTotal !== undefined && body.submittedGrandTotal !== null
        ? Number(body.submittedGrandTotal)
        : undefined,
    items,
  };

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    // Demo Mode: server still enforced rate limit, input sanitization, and structural anti-tampering.
    // Client finishes authoritative validation & pricing against local tenant state via validateAndPriceOrder.
    return NextResponse.json(
      {
        mode: 'local',
        sanitized: sanitizedRequest,
      },
      {
        status: 200,
        headers: {
          'X-RateLimit-Remaining': String(limit.remaining),
        },
      }
    );
  }

  // Live Cloud mode: use anon key only (zero service_role exposure).
  // Fetch authoritative restaurant/menu/coupon rows (public RLS allows active rows only)
  // and finalize via SECURITY DEFINER RPC place_public_order so DB enforces identical pricing/status rules.
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const [restRes, menuRes, couponRes] = await Promise.all([
      supabase
        .from('restaurants')
        .select('*')
        .eq('id', restaurantId)
        .eq('is_active', true)
        .maybeSingle(),
      supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
      supabase
        .from('coupons')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('is_active', true),
    ]);

    if (restRes.error || !restRes.data) {
      return NextResponse.json(
        { error: 'Restaurant not found or currently unavailable.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const restaurant = mapRestaurantFromRow(restRes.data as RestaurantRow);
    const menuItems = ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);
    const coupons = ((couponRes.data ?? []) as CouponRow[]).map(mapCouponFromRow);

    let verifiedTables = undefined;
    if (sanitizedRequest.orderType === 'dine_in') {
      const { data: resolvedTable, error: tableError } = await supabase.rpc(
        'resolve_public_table_qr',
        {
          p_restaurant_id: restaurant.id,
          p_qr_token: sanitizedRequest.tableToken ?? '',
        }
      );
      if (tableError || !resolvedTable) {
        return NextResponse.json(
          {
            error: 'Invalid or expired table QR. Please scan the QR code on your table.',
            code: 'INVALID_TABLE_TOKEN',
          },
          { status: 400 }
        );
      }
      const tbl = resolvedTable as {
        id: string;
        restaurant_id: string;
        table_number: string;
        is_active: boolean;
      };
      verifiedTables = [
        {
          id: tbl.id,
          restaurantId: tbl.restaurant_id,
          tableNumber: tbl.table_number,
          qrToken: sanitizedRequest.tableToken ?? '',
          isActive: Boolean(tbl.is_active),
          createdAt: '',
        },
      ];
    }

    const validated = validateAndPriceOrder({
      restaurant,
      menuItems,
      coupons,
      tables: verifiedTables,
      request: sanitizedRequest,
    });

    const { data: rpcOrder, error: rpcError } = await supabase.rpc('place_public_order', {
      p_order_id: validated.orderId ?? null,
      p_restaurant_id: validated.restaurantId,
      p_customer_name: validated.customerName,
      p_customer_phone: validated.customerPhone,
      p_delivery_address: validated.deliveryAddress ?? null,
      p_order_type: validated.orderType,
      p_table_number: null,
      p_payment_method: validated.paymentMethod,
      p_payment_status: sanitizedRequest.paymentStatus ?? null,
      p_upi_ref: validated.upiRef ?? null,
      p_coupon_code: validated.couponCode ?? null,
      p_loyalty_redeemed: validated.loyaltyRedeemed,
      p_submitted_grand_total: sanitizedRequest.submittedGrandTotal ?? null,
      p_table_token: sanitizedRequest.tableToken ?? null,
      p_dine_in_pin: sanitizedRequest.dineInPin ?? null,
      p_items: sanitizedRequest.items.map((item) => ({
        menuItemId: item.menuItemId,
        qty: item.qty,
        selectedVariantName: item.selectedVariantName ?? null,
        selectedAddonNames: item.selectedAddonNames ?? [],
        cookingNote: item.cookingNote ?? null,
        submittedPrice: item.submittedPrice ?? null,
      })),
    });

    if (rpcError || !rpcOrder) {
      return NextResponse.json(
        {
          error: rpcError?.message || 'Unable to place order at this time.',
          code: 'ORDER_REJECTED',
        },
        { status: 400 }
      );
    }

    const order = mapOrderFromRow(rpcOrder as OrderRow);
    return NextResponse.json(
      { mode: 'supabase', order },
      {
        status: 201,
        headers: {
          'X-RateLimit-Remaining': String(limit.remaining),
        },
      }
    );
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: 'Unexpected error while validating order.', code: 'SERVER_ERROR' },
      { status: 500 }
    );
  }
}
