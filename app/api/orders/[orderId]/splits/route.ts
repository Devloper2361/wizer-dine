import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import { assertTenantFeatureEnabled, readServerSupabaseConfig } from '@/src/lib/featureGuard';
import { constantTimeTokenEqual } from '@/src/lib/orderTracking';
import {
  buildOrderPaymentSplits,
  computeEqualSplits,
  computeItemizedSplits,
  getLocalOrderSplitsOverride,
  normalizeMaxBillSplits,
  setLocalOrderSplitsOverride,
  summarizeOrderSplits,
  validateMixedTenderSplits,
  type GuestItemAssignment,
} from '@/src/lib/paymentSplits';
import { sanitizeOrderId, sanitizeText } from '@/src/lib/security';
import {
  mapOrderFromRow,
  mapOrderPaymentSplitFromRow,
  mapOrderPaymentSplitToInsertRow,
  mapRestaurantFromRow,
  type OrderPaymentSplitRow,
  type OrderRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';
import { assertTenantScope, TenantScopeError } from '@/src/lib/tenantContext';
import type { Order, OrderPaymentSplit, Restaurant, SplitMode } from '@/src/types';

const MIN_TOKEN_LENGTH = 16;

function extractToken(req: NextRequest, bodyToken?: unknown): string {
  if (typeof bodyToken === 'string' && bodyToken.trim()) {
    return bodyToken.trim();
  }
  const queryToken = req.nextUrl.searchParams.get('token');
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  const headerToken = req.headers.get('x-bill-token');
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return '';
}

function extractBearerToken(req: NextRequest): string {
  const auth = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(\S+)$/i);
  return match?.[1]?.trim() || '';
}

function noStore(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

interface StaffAuthContext {
  userId: string;
  role: string;
  restaurantId: string | null;
}

async function resolveCloudStaff(
  supabaseUrl: string,
  anonKey: string,
  accessToken: string
): Promise<StaffAuthContext | null> {
  if (!accessToken) return null;
  const authed = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userRes, error: userErr } = await authed.auth.getUser(accessToken);
  if (userErr || !userRes?.user?.id) return null;
  const { data: staffRow, error: staffErr } = await authed
    .from('restaurant_staff')
    .select('role, restaurant_id')
    .eq('user_id', userRes.user.id)
    .maybeSingle();
  if (staffErr || !staffRow) return null;
  return {
    userId: userRes.user.id,
    role: String((staffRow as { role?: string }).role || ''),
    restaurantId: (staffRow as { restaurant_id?: string | null }).restaurant_id ?? null,
  };
}

function resolveLocalOrderAndRestaurant(orderId: string): {
  order: Order | null;
  restaurant: Restaurant | null;
  splits: OrderPaymentSplit[];
} {
  const seed = createSeedData();
  const order = seed.orders.find((o) => o.id === orderId) ?? null;
  if (!order) {
    return { order: null, restaurant: null, splits: [] };
  }
  const restaurant = seed.restaurants.find((r) => r.id === order.restaurantId) ?? null;
  const overrideSplits = getLocalOrderSplitsOverride(orderId);
  const seedSplits = (seed.orderPaymentSplits ?? []).filter((s) => s.orderId === orderId);
  return {
    order,
    restaurant,
    splits: overrideSplits ?? seedSplits,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId: rawOrderId } = await context.params;
  const orderId = sanitizeOrderId(rawOrderId);
  if (!orderId) {
    return noStore({ error: 'Invalid order identifier.', code: 'INVALID_ORDER_ID' }, 400);
  }

  const token = extractToken(req);
  const bearerToken = extractBearerToken(req);
  const requestedTenantId = sanitizeText(req.headers.get('x-restaurant-id'), 80);
  const supabaseConfig = readServerSupabaseConfig();

  // Live Cloud Mode
  if (supabaseConfig) {
    try {
      const anon = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      // Staff JWT path
      if (bearerToken) {
        const staff = await resolveCloudStaff(
          supabaseConfig.url,
          supabaseConfig.anonKey,
          bearerToken
        );
        if (!staff) {
          return noStore({ error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' }, 401);
        }
        const authed = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${bearerToken}` } },
        });
        const { data: orderRow, error: orderErr } = await authed
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle();
        if (orderErr || !orderRow) {
          return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
        }
        const order = mapOrderFromRow(orderRow as OrderRow);
        if (staff.role !== 'super_admin') {
          try {
            assertTenantScope(order.restaurantId, staff.restaurantId);
          } catch (err) {
            if (err instanceof TenantScopeError) {
              return noStore({ error: err.message, code: err.code }, 403);
            }
            throw err;
          }
        }
        const featureGate = await assertTenantFeatureEnabled(order.restaurantId, 'payments_split');
        if (!featureGate.allowed) {
          return featureGate.response;
        }
        const { data: splitRows } = await authed
          .from('order_payment_splits')
          .select('*')
          .eq('order_id', order.id)
          .order('created_at', { ascending: true });
        const splits = ((splitRows ?? []) as OrderPaymentSplitRow[]).map(
          mapOrderPaymentSplitFromRow
        );
        return noStore({
          summary: summarizeOrderSplits(order.id, order.grandTotal, splits),
          mode: 'supabase',
        });
      }

      // Public guest token path via SECURITY DEFINER RPC
      if (!token || token.length < MIN_TOKEN_LENGTH) {
        return noStore(
          { error: 'A valid bill token is required to view payment splits.', code: 'MISSING_BILL_TOKEN' },
          403
        );
      }

      const { data: rpcData, error: rpcErr } = await anon.rpc('get_public_order_splits', {
        p_order_id: orderId,
        p_token: token,
      });
      if (rpcErr || !rpcData) {
        return noStore({ error: 'Split details not found.', code: 'SPLITS_NOT_FOUND' }, 404);
      }
      const raw = rpcData as Record<string, unknown>;
      const restId = typeof raw.restaurantId === 'string' ? raw.restaurantId : '';
      if (restId) {
        const featureGate = await assertTenantFeatureEnabled(restId, 'payments_split');
        if (!featureGate.allowed) {
          return featureGate.response;
        }
      }
      return noStore({
        summary: {
          orderId: String(raw.orderId ?? orderId),
          grandTotal: Number(raw.grandTotal ?? 0),
          totalPaid: Number(raw.totalPaid ?? 0),
          remainingAmount: Number(raw.remainingAmount ?? 0),
          paidCount: Number(raw.paidCount ?? 0),
          totalCount: Number(raw.totalCount ?? 0),
          allPaid: Boolean(raw.allPaid),
          splits: Array.isArray(raw.splits) ? raw.splits : [],
        },
        mode: 'supabase',
      });
    } catch {
      return noStore({ error: 'Unable to load payment splits.', code: 'SERVER_ERROR' }, 500);
    }
  }

  // Local Prototype Mode
  if (!token || token.length < MIN_TOKEN_LENGTH) {
    return noStore(
      { error: 'A valid bill token is required to view payment splits.', code: 'MISSING_BILL_TOKEN' },
      403
    );
  }

  const { order, splits } = resolveLocalOrderAndRestaurant(orderId);
  if (!order || !order.publicBillToken) {
    return noStore({ error: 'Split details not found.', code: 'SPLITS_NOT_FOUND' }, 404);
  }

  if (!constantTimeTokenEqual(order.publicBillToken, token)) {
    return noStore({ error: 'Split details not found.', code: 'SPLITS_NOT_FOUND' }, 404);
  }

  if (requestedTenantId) {
    try {
      assertTenantScope(order.restaurantId, requestedTenantId);
    } catch (err) {
      if (err instanceof TenantScopeError) {
        return noStore({ error: err.message, code: err.code }, 403);
      }
      throw err;
    }
  }

  const featureGate = await assertTenantFeatureEnabled(order.restaurantId, 'payments_split');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  return noStore({
    summary: summarizeOrderSplits(order.id, order.grandTotal, splits),
    mode: 'local',
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId: rawOrderId } = await context.params;
  const orderId = sanitizeOrderId(rawOrderId);
  if (!orderId) {
    return noStore({ error: 'Invalid order identifier.', code: 'INVALID_ORDER_ID' }, 400);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return noStore({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return noStore({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' }, 400);
  }

  const splitMode = body.splitMode;
  if (splitMode !== 'equal' && splitMode !== 'by_item' && splitMode !== 'mixed_tender') {
    return noStore(
      { error: 'splitMode must be equal, by_item, or mixed_tender.', code: 'INVALID_SPLIT_MODE' },
      400
    );
  }

  const token = extractToken(req, body.token);
  const bearerToken = extractBearerToken(req);
  const requestedTenantId = sanitizeText(
    body.restaurantId ?? req.headers.get('x-restaurant-id'),
    80
  );
  const supabaseConfig = readServerSupabaseConfig();

  // Resolve order, restaurant, existing splits, and auth flag
  let order: Order | null = null;
  let restaurant: Restaurant | null = null;
  let existingSplits: OrderPaymentSplit[] = [];
  let isStaff = false;
  let authedClient: ReturnType<typeof createClient> | null = null;

  if (supabaseConfig) {
    try {
      if (bearerToken) {
        const staff = await resolveCloudStaff(
          supabaseConfig.url,
          supabaseConfig.anonKey,
          bearerToken
        );
        if (!staff) {
          return noStore({ error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' }, 401);
        }
        isStaff = true;
        authedClient = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${bearerToken}` } },
        });
        const { data: orderRow } = await authedClient
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle();
        if (!orderRow) {
          return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
        }
        order = mapOrderFromRow(orderRow as OrderRow);
        if (staff.role !== 'super_admin') {
          try {
            assertTenantScope(order.restaurantId, staff.restaurantId);
          } catch (err) {
            if (err instanceof TenantScopeError) {
              return noStore({ error: err.message, code: err.code }, 403);
            }
            throw err;
          }
        }
        const [restRes, splitsRes] = await Promise.all([
          authedClient
            .from('restaurants')
            .select('*')
            .eq('id', order.restaurantId)
            .maybeSingle(),
          authedClient
            .from('order_payment_splits')
            .select('*')
            .eq('order_id', order.id),
        ]);
        restaurant = restRes.data ? mapRestaurantFromRow(restRes.data as RestaurantRow) : null;
        existingSplits = ((splitsRes.data ?? []) as OrderPaymentSplitRow[]).map(
          mapOrderPaymentSplitFromRow
        );
      } else {
        if (!token || token.length < MIN_TOKEN_LENGTH) {
          return noStore(
            { error: 'A valid bill token is required to split this bill.', code: 'MISSING_BILL_TOKEN' },
            403
          );
        }
        const anon = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: rpcData, error: rpcErr } = await anon.rpc('get_public_order_splits', {
          p_order_id: orderId,
          p_token: token,
        });
        if (rpcErr || !rpcData) {
          return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
        }
        const raw = rpcData as Record<string, unknown>;
        const restId = typeof raw.restaurantId === 'string' ? raw.restaurantId : '';
        if (!restId) {
          return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
        }
        const featureGate = await assertTenantFeatureEnabled(restId, 'payments_split');
        if (!featureGate.allowed) {
          return featureGate.response;
        }
        return noStore(
          {
            error:
              'Direct public split creation requires an authenticated staff session in Cloud Mode. Use the owner console or contact your server.',
            code: 'STAFF_AUTH_REQUIRED',
          },
          403
        );
      }
    } catch {
      return noStore({ error: 'Unable to create payment splits.', code: 'SERVER_ERROR' }, 500);
    }
  } else {
    const resolved = resolveLocalOrderAndRestaurant(orderId);
    order = resolved.order;
    restaurant = resolved.restaurant;
    existingSplits = resolved.splits;

    if (!order) {
      return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
    }

    if (requestedTenantId) {
      try {
        assertTenantScope(order.restaurantId, requestedTenantId);
      } catch (err) {
        if (err instanceof TenantScopeError) {
          return noStore({ error: err.message, code: err.code }, 403);
        }
        throw err;
      }
    }

    if (!token || token.length < MIN_TOKEN_LENGTH) {
      return noStore(
        { error: 'A valid bill token is required to split this bill.', code: 'MISSING_BILL_TOKEN' },
        403
      );
    }
    if (!order.publicBillToken || !constantTimeTokenEqual(order.publicBillToken, token)) {
      return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
    }
    isStaff = body.actor === 'staff';
  }

  if (!order || !restaurant) {
    return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
  }

  // Strictly enforce payments_split feature flag FIRST
  const featureGate = await assertTenantFeatureEnabled(order.restaurantId, 'payments_split');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  if (order.status === 'cancelled') {
    return noStore(
      { error: 'Cannot split a cancelled order.', code: 'ORDER_CANCELLED' },
      409
    );
  }

  if (existingSplits.some((s) => s.status === 'paid')) {
    return noStore(
      {
        error: 'Cannot re-split this bill because one or more shares are already paid.',
        code: 'SPLIT_ALREADY_PAID',
      },
      409
    );
  }

  if (!isStaff && restaurant.allowBillSplit === false) {
    return noStore(
      {
        error: 'Table bill-splitting is currently disabled for this restaurant.',
        code: 'BILL_SPLIT_DISABLED',
      },
      403
    );
  }

  const maxSplits = normalizeMaxBillSplits(restaurant.maxBillSplits, 8);
  let nextSplits: OrderPaymentSplit[] = [];

  try {
    if (splitMode === 'equal') {
      const splitCount = Number(body.splitCount);
      if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > maxSplits) {
        return noStore(
          {
            error: `Split count must be between 2 and ${maxSplits}.`,
            code: 'INVALID_SPLIT_COUNT',
          },
          400
        );
      }
      const computed = computeEqualSplits(order.grandTotal, splitCount);
      nextSplits = buildOrderPaymentSplits({
        orderId: order.id,
        restaurantId: order.restaurantId,
        splitMode: 'equal',
        shares: computed.map((s) => ({
          label: s.label,
          paymentMethod: 'upi_qr',
          amount: s.amount,
          status: 'pending',
        })),
      });
    } else if (splitMode === 'by_item') {
      const rawAssignments = body.guestAssignments;
      if (
        !Array.isArray(rawAssignments) ||
        rawAssignments.length < 2 ||
        rawAssignments.length > maxSplits
      ) {
        return noStore(
          {
            error: `Itemized split requires between 2 and ${maxSplits} guests.`,
            code: 'INVALID_SPLIT_COUNT',
          },
          400
        );
      }
      const computed = computeItemizedSplits(
        order,
        rawAssignments as GuestItemAssignment[]
      );
      nextSplits = buildOrderPaymentSplits({
        orderId: order.id,
        restaurantId: order.restaurantId,
        splitMode: 'by_item',
        shares: computed.map((s) => ({
          label: s.label,
          paymentMethod: s.paymentMethod,
          amount: s.amount,
          assignedItems: s.assignedItems,
          status: 'pending',
        })),
      });
    } else {
      // mixed_tender
      const check = validateMixedTenderSplits(order.grandTotal, body.legs);
      if (!check.ok) {
        return noStore({ error: check.error, code: check.code }, 400);
      }
      nextSplits = buildOrderPaymentSplits({
        orderId: order.id,
        restaurantId: order.restaurantId,
        splitMode: 'mixed_tender' as SplitMode,
        shares: check.legs.map((leg) => ({
          label: leg.label,
          paymentMethod: leg.paymentMethod,
          amount: leg.amount,
          transactionRef: leg.transactionRef,
          status: isStaff ? leg.status : 'pending',
        })),
      });
    }
  } catch (err) {
    return noStore(
      {
        error: err instanceof Error ? err.message : 'Unable to compute bill split.',
        code: 'INVALID_SPLIT',
      },
      400
    );
  }

  if (supabaseConfig && authedClient) {
    const { error: delErr } = await authedClient
      .from('order_payment_splits')
      .delete()
      .eq('order_id', order.id);
    if (delErr) {
      return noStore({ error: delErr.message, code: 'DB_ERROR' }, 500);
    }
    const insertRows = nextSplits.map(mapOrderPaymentSplitToInsertRow);
    const { error: insErr } = await authedClient
      .from('order_payment_splits')
      .insert(insertRows as never);
    if (insErr) {
      return noStore({ error: insErr.message, code: 'DB_ERROR' }, 500);
    }
    return noStore(
      {
        summary: summarizeOrderSplits(order.id, order.grandTotal, nextSplits),
        mode: 'supabase',
      },
      201
    );
  }

  const saved = setLocalOrderSplitsOverride(order.id, nextSplits);
  return noStore(
    {
      summary: summarizeOrderSplits(order.id, order.grandTotal, saved),
      mode: 'local',
    },
    201
  );
}
