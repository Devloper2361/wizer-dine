import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import { assertTenantFeatureEnabled, readServerSupabaseConfig } from '@/src/lib/featureGuard';
import { constantTimeTokenEqual } from '@/src/lib/orderTracking';
import {
  getLocalOrderSplitsOverride,
  isValidSplitPaymentMethod,
  sanitizeTransactionRef,
  setLocalOrderPaymentStatusOverride,
  setLocalOrderSplitsOverride,
  summarizeOrderSplits,
} from '@/src/lib/paymentSplits';
import { sanitizeOrderId, sanitizeText } from '@/src/lib/security';
import {
  mapOrderFromRow,
  mapOrderPaymentSplitFromRow,
  type OrderPaymentSplitRow,
  type OrderRow,
} from '@/src/lib/supabaseMappers';
import { assertTenantScope, TenantScopeError } from '@/src/lib/tenantContext';
import type { Order, OrderPaymentSplit } from '@/src/types';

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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ orderId: string; splitId: string }> }
) {
  const { orderId: rawOrderId, splitId: rawSplitId } = await context.params;
  const orderId = sanitizeOrderId(rawOrderId);
  const splitId = sanitizeText(rawSplitId, 120);
  if (!orderId || !splitId) {
    return noStore(
      { error: 'Invalid order or split identifier.', code: 'INVALID_IDENTIFIER' },
      400
    );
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

  const paymentMethod = body.paymentMethod;
  if (!isValidSplitPaymentMethod(paymentMethod)) {
    return noStore(
      { error: 'Invalid payment method for split share.', code: 'INVALID_PAYMENT_METHOD' },
      400
    );
  }

  const transactionRef = sanitizeTransactionRef(body.transactionRef);
  const token = extractToken(req, body.token);
  const bearerToken = extractBearerToken(req);
  const requestedTenantId = sanitizeText(
    body.restaurantId ?? req.headers.get('x-restaurant-id'),
    80
  );
  const supabaseConfig = readServerSupabaseConfig();

  // Live Cloud Mode
  if (supabaseConfig) {
    try {
      // Staff JWT settlement (allows cash, cod, upi_qr, card)
      if (bearerToken) {
        const authed = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${bearerToken}` } },
        });
        const { data: userRes, error: userErr } = await authed.auth.getUser(bearerToken);
        if (userErr || !userRes?.user?.id) {
          return noStore({ error: 'Invalid or expired session token.', code: 'UNAUTHORIZED' }, 401);
        }
        const { data: staffRow, error: staffErr } = await authed
          .from('restaurant_staff')
          .select('role, restaurant_id')
          .eq('user_id', userRes.user.id)
          .maybeSingle();
        if (staffErr || !staffRow) {
          return noStore({ error: 'Staff access required.', code: 'FORBIDDEN' }, 403);
        }
        const { data: orderRow } = await authed
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle();
        if (!orderRow) {
          return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
        }
        const order = mapOrderFromRow(orderRow as OrderRow);
        const staffRole = String((staffRow as { role?: string }).role || '');
        const staffRestId =
          (staffRow as { restaurant_id?: string | null }).restaurant_id ?? null;
        if (staffRole !== 'super_admin') {
          try {
            assertTenantScope(order.restaurantId, staffRestId);
          } catch (err) {
            if (err instanceof TenantScopeError) {
              return noStore({ error: err.message, code: err.code }, 403);
            }
            throw err;
          }
        }
        const featureGate = await assertTenantFeatureEnabled(
          order.restaurantId,
          'payments_split'
        );
        if (!featureGate.allowed) {
          return featureGate.response;
        }

        const nowIso = new Date().toISOString();
        const { data: updatedSplitRow, error: updErr } = await authed
          .from('order_payment_splits')
          .update({
            status: 'paid',
            payment_method: paymentMethod,
            transaction_ref: transactionRef,
            paid_at: nowIso,
          })
          .eq('id', splitId)
          .eq('order_id', order.id)
          .eq('restaurant_id', order.restaurantId)
          .select('*')
          .maybeSingle();
        if (updErr || !updatedSplitRow) {
          return noStore({ error: 'Split share not found.', code: 'SPLIT_NOT_FOUND' }, 404);
        }

        const { data: allSplitRows } = await authed
          .from('order_payment_splits')
          .select('*')
          .eq('order_id', order.id)
          .order('created_at', { ascending: true });
        const allSplits = ((allSplitRows ?? []) as OrderPaymentSplitRow[]).map(
          mapOrderPaymentSplitFromRow
        );
        const summary = summarizeOrderSplits(order.id, order.grandTotal, allSplits);
        if (summary.allPaid) {
          await authed
            .from('orders')
            .update({ payment_status: 'paid' })
            .eq('id', order.id)
            .eq('restaurant_id', order.restaurantId);
        }
        return noStore({ summary, orderSettled: summary.allPaid, mode: 'supabase' });
      }

      // Guest bill-token settlement via SECURITY DEFINER RPC (upi_qr / card only)
      if (!token || token.length < MIN_TOKEN_LENGTH) {
        return noStore(
          { error: 'A valid bill token is required to pay this share.', code: 'MISSING_BILL_TOKEN' },
          403
        );
      }
      if (paymentMethod !== 'upi_qr' && paymentMethod !== 'card') {
        return noStore(
          {
            error: 'Guests can settle online shares using UPI QR or Card.',
            code: 'PAYMENT_METHOD_NOT_ALLOWED',
          },
          400
        );
      }

      const anon = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: checkData, error: checkErr } = await anon.rpc(
        'get_public_order_splits',
        { p_order_id: orderId, p_token: token }
      );
      if (checkErr || !checkData) {
        return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
      }
      const restId = String((checkData as Record<string, unknown>).restaurantId ?? '');
      if (restId) {
        const featureGate = await assertTenantFeatureEnabled(restId, 'payments_split');
        if (!featureGate.allowed) {
          return featureGate.response;
        }
      }

      const { data: payData, error: payErr } = await anon.rpc('pay_public_order_split', {
        p_order_id: orderId,
        p_split_id: splitId,
        p_token: token,
        p_payment_method: paymentMethod,
        p_transaction_ref: transactionRef,
      });
      if (payErr || !payData) {
        return noStore(
          { error: payErr?.message || 'Unable to settle share.', code: 'PAY_REJECTED' },
          400
        );
      }
      const raw = payData as Record<string, unknown>;
      return noStore({
        summary: raw,
        orderSettled: Boolean(raw.allPaid),
        mode: 'supabase',
      });
    } catch {
      return noStore({ error: 'Unable to settle payment share.', code: 'SERVER_ERROR' }, 500);
    }
  }

  // Local Prototype Mode
  if (!token || token.length < MIN_TOKEN_LENGTH) {
    return noStore(
      { error: 'A valid bill token is required to pay this share.', code: 'MISSING_BILL_TOKEN' },
      403
    );
  }

  const seed = createSeedData();
  const order: Order | null = seed.orders.find((o) => o.id === orderId) ?? null;
  if (!order || !order.publicBillToken) {
    return noStore({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404);
  }

  if (!constantTimeTokenEqual(order.publicBillToken, token)) {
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

  // Strictly enforce payments_split feature flag FIRST
  const featureGate = await assertTenantFeatureEnabled(order.restaurantId, 'payments_split');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const isStaff = body.actor === 'staff';
  if (!isStaff && paymentMethod !== 'upi_qr' && paymentMethod !== 'card') {
    return noStore(
      {
        error: 'Guests can settle online shares using UPI QR or Card.',
        code: 'PAYMENT_METHOD_NOT_ALLOWED',
      },
      400
    );
  }

  const overrideSplits = getLocalOrderSplitsOverride(orderId);
  const seedSplits = (seed.orderPaymentSplits ?? []).filter((s) => s.orderId === orderId);
  const currentSplits: OrderPaymentSplit[] = overrideSplits ?? seedSplits;

  const targetIdx = currentSplits.findIndex(
    (s) => s.id === splitId && s.orderId === order.id && s.restaurantId === order.restaurantId
  );
  if (targetIdx === -1) {
    return noStore({ error: 'Split share not found.', code: 'SPLIT_NOT_FOUND' }, 404);
  }

  const nowIso = new Date().toISOString();
  const nextSplits = currentSplits.map((s, idx) =>
    idx === targetIdx
      ? {
          ...s,
          status: 'paid' as const,
          paymentMethod,
          transactionRef: transactionRef || s.transactionRef,
          paidAt: s.paidAt ?? nowIso,
        }
      : s
  );

  const saved = setLocalOrderSplitsOverride(order.id, nextSplits);
  const summary = summarizeOrderSplits(order.id, order.grandTotal, saved);

  if (summary.allPaid) {
    setLocalOrderPaymentStatusOverride(order.id, 'paid');
  }

  return noStore({
    summary,
    orderSettled: summary.allPaid,
    mode: 'local',
  });
}
