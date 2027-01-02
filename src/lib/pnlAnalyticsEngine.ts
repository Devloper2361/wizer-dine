import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  getLocalInventoryItems,
  getLocalInventoryTransactions,
  getLocalRecipes,
  INVENTORY_FLAG_KEY,
} from '@/src/lib/inventoryEngine';
import {
  ANALYTICS_EXPORT_FLAG_KEY,
  ANALYTICS_PNL_FLAG_KEY,
  computePnlStatement,
  deltaPercent,
  fromPaise,
  toPaise,
  type PnlChannelFilter,
  type ResolvedDateRange,
  type ValidatedExpenseInput,
} from '@/src/lib/pnlAnalyticsShared';
import {
  assertStaffShiftPermission,
  resolveCloudOrLocalStaffActor,
} from '@/src/lib/staffRbac';
import type { ExpenseCategory, RestaurantExpense, StaffPermission } from '@/src/types';

export * from '@/src/lib/pnlAnalyticsShared';

const LOCAL_EXPENSES_STORE_KEY = '__thalideskLocalExpenses';

function getExpensesMap(): Map<string, RestaurantExpense[]> {
  const g = globalThis as unknown as Record<string, Map<string, RestaurantExpense[]> | undefined>;
  if (!g[LOCAL_EXPENSES_STORE_KEY]) {
    const map = new Map<string, RestaurantExpense[]>();
    const seed = createSeedData();
    for (const exp of seed.restaurantExpenses ?? []) {
      const list = map.get(exp.restaurantId) ?? [];
      list.push({ ...exp });
      map.set(exp.restaurantId, list);
    }
    g[LOCAL_EXPENSES_STORE_KEY] = map;
  }
  return g[LOCAL_EXPENSES_STORE_KEY]!;
}

export function resetLocalExpensesState(restaurantId?: string): void {
  const g = globalThis as unknown as Record<string, Map<string, RestaurantExpense[]> | undefined>;
  if (!restaurantId) {
    delete g[LOCAL_EXPENSES_STORE_KEY];
    return;
  }
  const seed = createSeedData();
  getExpensesMap().set(
    restaurantId,
    (seed.restaurantExpenses ?? [])
      .filter((e) => e.restaurantId === restaurantId)
      .map((e) => ({ ...e }))
  );
}

export function getLocalExpenses(
  restaurantId: string,
  filters?: { from?: string; to?: string; category?: string }
): RestaurantExpense[] {
  const list = getExpensesMap().get(restaurantId) ?? [];
  return [...list]
    .filter((exp) => {
      if (filters?.category && filters.category !== 'all' && exp.category !== filters.category) {
        return false;
      }
      if (!exp.isRecurringMonthly) {
        if (filters?.from && exp.expenseDate < filters.from) return false;
        if (filters?.to && exp.expenseDate > filters.to) return false;
      }
      return true;
    })
    .sort((a, b) =>
      b.expenseDate !== a.expenseDate
        ? b.expenseDate.localeCompare(a.expenseDate)
        : b.createdAt.localeCompare(a.createdAt)
    )
    .map((exp) => ({ ...exp }));
}

export function findLocalExpenseAcrossTenants(expenseId: string): RestaurantExpense | null {
  for (const list of getExpensesMap().values()) {
    const found = list.find((e) => e.id === expenseId);
    if (found) return { ...found };
  }
  return null;
}

export function createLocalExpense(
  restaurantId: string,
  input: ValidatedExpenseInput,
  actorName: string
): RestaurantExpense {
  const now = new Date().toISOString();
  const expense: RestaurantExpense = {
    id: `exp_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    title: input.title,
    category: input.category,
    amount: fromPaise(toPaise(input.amount)),
    expenseDate: input.expenseDate,
    paymentMethod: input.paymentMethod,
    isRecurringMonthly: Boolean(input.isRecurringMonthly),
    vendorName: input.vendorName ?? '',
    note: input.note ?? '',
    createdBy: actorName || 'Owner',
    createdAt: now,
    updatedAt: now,
  };
  const map = getExpensesMap();
  const list = map.get(restaurantId) ?? [];
  list.unshift(expense);
  map.set(restaurantId, list);
  return { ...expense };
}

export function updateLocalExpense(
  restaurantId: string,
  expenseId: string,
  patch: Partial<ValidatedExpenseInput>
):
  | { ok: true; expense: RestaurantExpense }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION'; error: string } {
  const map = getExpensesMap();
  const list = map.get(restaurantId) ?? [];
  const idx = list.findIndex((e) => e.id === expenseId);
  if (idx === -1) {
    const cross = findLocalExpenseAcrossTenants(expenseId);
    if (cross) {
      return {
        ok: false,
        code: 'TENANT_SCOPE_VIOLATION',
        error: 'Expense belongs to another restaurant.',
      };
    }
    return { ok: false, code: 'NOT_FOUND', error: 'Expense not found.' };
  }

  const prev = list[idx];
  const updated: RestaurantExpense = {
    ...prev,
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.amount !== undefined ? { amount: fromPaise(toPaise(patch.amount)) } : {}),
    ...(patch.expenseDate !== undefined ? { expenseDate: patch.expenseDate } : {}),
    ...(patch.paymentMethod !== undefined ? { paymentMethod: patch.paymentMethod } : {}),
    ...(patch.isRecurringMonthly !== undefined
      ? { isRecurringMonthly: Boolean(patch.isRecurringMonthly) }
      : {}),
    ...(patch.vendorName !== undefined ? { vendorName: patch.vendorName } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
    updatedAt: new Date().toISOString(),
  };
  list[idx] = updated;
  map.set(restaurantId, list);
  return { ok: true, expense: { ...updated } };
}

export function deleteLocalExpense(
  restaurantId: string,
  expenseId: string
):
  | { ok: true; deletedId: string }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION'; error: string } {
  const map = getExpensesMap();
  const list = map.get(restaurantId) ?? [];
  const idx = list.findIndex((e) => e.id === expenseId);
  if (idx === -1) {
    const cross = findLocalExpenseAcrossTenants(expenseId);
    if (cross) {
      return {
        ok: false,
        code: 'TENANT_SCOPE_VIOLATION',
        error: 'Expense belongs to another restaurant.',
      };
    }
    return { ok: false, code: 'NOT_FOUND', error: 'Expense not found.' };
  }
  list.splice(idx, 1);
  map.set(restaurantId, list);
  return { ok: true, deletedId: expenseId };
}

export function summarizeExpensesByCategory(
  expenses: ReadonlyArray<RestaurantExpense>
): Record<ExpenseCategory, number> {
  const totalsPaise: Record<ExpenseCategory, number> = {
    rent: 0,
    salaries: 0,
    utilities: 0,
    ingredients_direct: 0,
    packaging: 0,
    marketing: 0,
    maintenance: 0,
    software: 0,
    delivery_payout: 0,
    misc: 0,
  };
  for (const e of expenses) {
    totalsPaise[e.category] += Math.max(0, toPaise(e.amount));
  }
  const out = {} as Record<ExpenseCategory, number>;
  for (const k of Object.keys(totalsPaise) as ExpenseCategory[]) {
    out[k] = fromPaise(totalsPaise[k]);
  }
  return out;
}

export async function buildLocalPnlResponsePayload(params: {
  restaurantId: string;
  range: ResolvedDateRange;
  channelFilter: PnlChannelFilter;
  commissionRatePercent: number;
}) {
  const seed = createSeedData();
  const orders = seed.orders.filter((o) => o.restaurantId === params.restaurantId);
  const menuItems = seed.menuItems.filter((m) => m.restaurantId === params.restaurantId);
  const expenses = getLocalExpenses(params.restaurantId);
  const recipes = getLocalRecipes(params.restaurantId);
  const invItems = getLocalInventoryItems(params.restaurantId);
  const inventoryById = new Map(invItems.map((i) => [i.id, i]));
  const invTxs = getLocalInventoryTransactions(params.restaurantId);
  const invEnabled = await isTenantFeatureEnabled(params.restaurantId, INVENTORY_FLAG_KEY);

  const current = computePnlStatement({
    orders,
    expenses,
    menuItems,
    recipes,
    inventoryById,
    inventoryTransactions: invTxs,
    range: params.range,
    channelFilter: params.channelFilter,
    inventoryFeatureEnabled: invEnabled,
    commissionRatePercent: params.commissionRatePercent,
  });

  const previous = computePnlStatement({
    orders,
    expenses,
    menuItems,
    recipes,
    inventoryById,
    inventoryTransactions: invTxs,
    range: {
      from: params.range.previousFrom,
      to: params.range.previousTo,
      days: params.range.days,
    },
    channelFilter: params.channelFilter,
    inventoryFeatureEnabled: invEnabled,
    commissionRatePercent: params.commissionRatePercent,
  });

  return {
    range: params.range,
    previousPeriod: previous.statement,
    deltas: {
      operatingRevenuePct: deltaPercent(
        current.statement.operatingRevenue,
        previous.statement.operatingRevenue
      ),
      grossProfitPct: deltaPercent(
        current.statement.grossProfit,
        previous.statement.grossProfit
      ),
      operatingExpensesPct: deltaPercent(
        current.statement.operatingExpenses,
        previous.statement.operatingExpenses
      ),
      netProfitPct: deltaPercent(
        current.statement.netProfit,
        previous.statement.netProfit
      ),
      ordersPct: deltaPercent(
        current.statement.completedOrdersCount,
        previous.statement.completedOrdersCount
      ),
    },
    ...current,
    expenses,
    restaurantSlug:
      seed.restaurants.find((r) => r.id === params.restaurantId)?.slug || params.restaurantId,
    restaurantName:
      seed.restaurants.find((r) => r.id === params.restaurantId)?.name || params.restaurantId,
  };
}

export async function authorizeAnalyticsRequest(
  req: Request,
  restaurantId: string,
  requiredPermission: StaffPermission,
  options?: { requireExportFlag?: boolean }
): Promise<
  | {
      ok: true;
      mode: 'local' | 'supabase';
      actorName: string;
      actorRole: string;
    }
  | { ok: false; response: NextResponse }
> {
  if (!isValidTenantId(restaurantId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid restaurant ID.', code: 'INVALID_TENANT_ID' },
        { status: 400 }
      ),
    };
  }

  const targetFlag = options?.requireExportFlag
    ? ANALYTICS_EXPORT_FLAG_KEY
    : ANALYTICS_PNL_FLAG_KEY;
  const flagCheck = await assertTenantFeatureEnabled(restaurantId, targetFlag);
  if (!flagCheck.allowed) {
    return { ok: false, response: flagCheck.response };
  }

  const actor = await resolveCloudOrLocalStaffActor(req, restaurantId);
  if (!actor.ok) {
    return { ok: false, response: actor.response };
  }

  const shiftCheck = await assertStaffShiftPermission(req, restaurantId, requiredPermission, {
    resource: requiredPermission === 'expenses:manage' ? 'expenses' : 'analytics',
  });
  if (!shiftCheck.allowed) {
    return { ok: false, response: shiftCheck.response };
  }

  return {
    ok: true,
    mode: actor.mode,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
  };
}

export function createCloudAuthedSupabase(req: Request): SupabaseClient | null {
  const cfg = readServerSupabaseConfig();
  if (!cfg) return null;
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(bearer ? { global: { headers: { Authorization: `Bearer ${bearer}` } } } : {}),
  });
}
