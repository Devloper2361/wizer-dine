import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeAnalyticsRequest,
  createCloudAuthedSupabase,
  deleteLocalExpense,
  updateLocalExpense,
  validateExpenseInput,
} from '@/src/lib/pnlAnalyticsEngine';
import {
  mapRestaurantExpenseFromRow,
  mapRestaurantExpensePatchToRow,
  type RestaurantExpenseRow,
} from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; expenseId: string }> }
) {
  const { restaurantId, expenseId } = await context.params;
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

  const validation = validateExpenseInput(body, { partial: true });
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error, code: validation.code },
      { status: 400 }
    );
  }

  if (auth.mode === 'local') {
    const result = updateLocalExpense(restaurantId, expenseId, validation.value);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json({ mode: 'local', expense: result.expense });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json(
      { error: 'Database unavailable.', code: 'DB_ERROR' },
      { status: 500 }
    );
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('restaurant_expenses')
    .select('id, restaurant_id')
    .eq('id', expenseId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: 'Failed to verify expense.', code: 'EXPENSE_FETCH_FAILED' },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json(
      { error: 'Expense not found.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }
  if ((existing as { restaurant_id: string }).restaurant_id !== restaurantId) {
    return NextResponse.json(
      { error: 'Expense belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  const { data, error } = await supabase
    .from('restaurant_expenses')
    .update(mapRestaurantExpensePatchToRow(validation.value))
    .eq('id', expenseId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Failed to update expense.', code: 'EXPENSE_UPDATE_FAILED' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    mode: 'supabase',
    expense: mapRestaurantExpenseFromRow(data as RestaurantExpenseRow),
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; expenseId: string }> }
) {
  const { restaurantId, expenseId } = await context.params;
  const auth = await authorizeAnalyticsRequest(req, restaurantId, 'expenses:manage');
  if (!auth.ok) return auth.response;

  if (auth.mode === 'local') {
    const result = deleteLocalExpense(restaurantId, expenseId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json({ mode: 'local', deletedId: result.deletedId });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json(
      { error: 'Database unavailable.', code: 'DB_ERROR' },
      { status: 500 }
    );
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('restaurant_expenses')
    .select('id, restaurant_id')
    .eq('id', expenseId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: 'Failed to verify expense.', code: 'EXPENSE_FETCH_FAILED' },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json(
      { error: 'Expense not found.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }
  if ((existing as { restaurant_id: string }).restaurant_id !== restaurantId) {
    return NextResponse.json(
      { error: 'Expense belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  const { error } = await supabase
    .from('restaurant_expenses')
    .delete()
    .eq('id', expenseId)
    .eq('restaurant_id', restaurantId);

  if (error) {
    return NextResponse.json(
      { error: 'Failed to delete expense.', code: 'EXPENSE_DELETE_FAILED' },
      { status: 500 }
    );
  }

  return NextResponse.json({ mode: 'supabase', deletedId: expenseId });
}
