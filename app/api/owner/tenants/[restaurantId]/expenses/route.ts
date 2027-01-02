import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeAnalyticsRequest,
  createCloudAuthedSupabase,
  createLocalExpense,
  getLocalExpenses,
  summarizeExpensesByCategory,
  validateExpenseInput,
  type ValidatedExpenseInput,
} from '@/src/lib/pnlAnalyticsEngine';
import {
  mapRestaurantExpenseFromRow,
  mapRestaurantExpenseToInsertRow,
  type RestaurantExpenseRow,
} from '@/src/lib/supabaseMappers';
import type { RestaurantExpense } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeAnalyticsRequest(req, restaurantId, 'analytics:view');
  if (!auth.ok) return auth.response;

  const from = req.nextUrl.searchParams.get('from') ?? undefined;
  const to = req.nextUrl.searchParams.get('to') ?? undefined;
  const category = req.nextUrl.searchParams.get('category') ?? undefined;

  if (auth.mode === 'local') {
    const expenses = getLocalExpenses(restaurantId, { from, to, category });
    return NextResponse.json({
      mode: 'local',
      expenses,
      totalsByCategory: summarizeExpensesByCategory(expenses),
    });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json(
      { error: 'Database unavailable.', code: 'DB_ERROR' },
      { status: 500 }
    );
  }

  let query = supabase
    .from('restaurant_expenses')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (category && category !== 'all') {
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: 'Failed to load expenses.', code: 'EXPENSES_FETCH_FAILED' },
      { status: 500 }
    );
  }

  const expenses = ((data ?? []) as RestaurantExpenseRow[])
    .map(mapRestaurantExpenseFromRow)
    .filter((exp) => {
      if (!exp.isRecurringMonthly) {
        if (from && exp.expenseDate < from) return false;
        if (to && exp.expenseDate > to) return false;
      }
      return true;
    });

  return NextResponse.json({
    mode: 'supabase',
    expenses,
    totalsByCategory: summarizeExpensesByCategory(expenses),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeAnalyticsRequest(req, restaurantId, 'expenses:manage');
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const validation = validateExpenseInput(body, { partial: false });
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error, code: validation.code },
      { status: 400 }
    );
  }

  const input = validation.value as ValidatedExpenseInput;

  if (auth.mode === 'local') {
    const expense = createLocalExpense(restaurantId, input, auth.actorName);
    return NextResponse.json({ mode: 'local', expense }, { status: 201 });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json(
      { error: 'Database unavailable.', code: 'DB_ERROR' },
      { status: 500 }
    );
  }

  const now = new Date().toISOString();
  const expense: RestaurantExpense = {
    id: `exp_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    title: input.title,
    category: input.category,
    amount: input.amount,
    expenseDate: input.expenseDate,
    paymentMethod: input.paymentMethod,
    isRecurringMonthly: Boolean(input.isRecurringMonthly),
    vendorName: input.vendorName ?? '',
    note: input.note ?? '',
    createdBy: auth.actorName || 'Owner',
    createdAt: now,
    updatedAt: now,
  };

  const { data, error } = await supabase
    .from('restaurant_expenses')
    .insert(mapRestaurantExpenseToInsertRow(expense))
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Failed to save expense.', code: 'EXPENSE_CREATE_FAILED' },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', expense: mapRestaurantExpenseFromRow(data as RestaurantExpenseRow) },
    { status: 201 }
  );
}
