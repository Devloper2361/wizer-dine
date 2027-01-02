import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  computeFloorSummary,
  createReservationsAuthedSupabase,
  getIstTodayIso,
  getLocalActiveOrderSummaryByTable,
  getLocalFloorTables,
  getLocalReservationRestaurant,
  getLocalReservations,
  getLocalWaitlist,
  getReservationSettings,
  getTableSections,
  isValidDateIso,
  sanitizeReservationForClient,
} from '@/src/lib/reservationsEngine';
import {
  mapRestaurantFromRow,
  mapRestaurantTableFromRow,
  mapTableReservationFromRow,
  mapWalkinWaitlistFromRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type TableReservationRow,
  type WalkinWaitlistRow,
} from '@/src/lib/supabaseMappers';
import type { RestaurantTable, TableReservation, WalkinWaitlistEntry } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeReservationsRequest(req, restaurantId, 'reservations:view');
  if (!auth.ok) return auth.response;

  const rawDate = (req.nextUrl.searchParams.get('date') || getIstTodayIso()).trim();
  const dateIso = isValidDateIso(rawDate) ? rawDate : getIstTodayIso();

  let tables: RestaurantTable[] = [];
  let reservations: TableReservation[] = [];
  let waitlist: WalkinWaitlistEntry[] = [];
  let settings = getReservationSettings(null);
  let activeOrdersByTable: Record<string, { orderId: string; total: number; status: string; itemsCount: number }> = {};

  if (auth.mode === 'local') {
    const rest = getLocalReservationRestaurant(restaurantId);
    settings = getReservationSettings(rest);
    tables = getLocalFloorTables(restaurantId);
    reservations = getLocalReservations(restaurantId, { date: dateIso });
    waitlist = getLocalWaitlist(restaurantId, false);
    activeOrdersByTable = Object.fromEntries(getLocalActiveOrderSummaryByTable(restaurantId).entries());
  } else {
    const supabase = createReservationsAuthedSupabase(req)!;
    const [restRes, tablesRes, resQuery, waitQuery, ordersRes] = await Promise.all([
      supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
      supabase.from('restaurant_tables').select('*').eq('restaurant_id', restaurantId),
      supabase
        .from('table_reservations')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('reservation_date', dateIso)
        .order('slot_time', { ascending: true }),
      supabase
        .from('walkin_waitlist')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .in('status', ['waiting', 'notified'])
        .order('position_number', { ascending: true }),
      supabase
        .from('orders')
        .select('id,table_number,grand_total,status,items')
        .eq('restaurant_id', restaurantId)
        .eq('order_type', 'dine_in')
        .not('status', 'in', '(delivered,cancelled)'),
    ]);
    if (restRes.data) settings = getReservationSettings(mapRestaurantFromRow(restRes.data as RestaurantRow));
    tables = ((tablesRes.data ?? []) as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
    reservations = ((resQuery.data ?? []) as TableReservationRow[]).map(mapTableReservationFromRow);
    waitlist = ((waitQuery.data ?? []) as WalkinWaitlistRow[]).map(mapWalkinWaitlistFromRow);
    const tblByNumber = new Map(tables.map((t) => [String(t.tableNumber).trim(), t.id]));
    for (const o of (ordersRes.data ?? []) as Array<{ id: string; table_number: string | null; grand_total: number; status: string; items: unknown[] }>) {
      const tid = tblByNumber.get(String(o.table_number || '').trim());
      if (!tid) continue;
      const itemsCount = Array.isArray(o.items)
        ? o.items.reduce<number>((sum, item) => sum + Number((item as { quantity?: number })?.quantity ?? 1), 0)
        : 0;
      activeOrdersByTable[tid] = {
        orderId: o.id,
        total: Number(o.grand_total ?? 0),
        status: o.status,
        itemsCount,
      };
    }
  }

  const tableById = new Map(tables.map((t) => [t.id, t]));
  const summary = computeFloorSummary({ tables, reservations, waitlist, dateIso });

  const enrichedTables = tables.map((tbl) => {
    const upcoming = reservations
      .filter((r) => r.tableId === tbl.id && (r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated'))
      .sort((a, b) => a.slotTime.localeCompare(b.slotTime));
    return {
      ...tbl,
      nextReservation: upcoming[0] ? sanitizeReservationForClient(upcoming[0], tableById) : null,
      activeOrder: activeOrdersByTable[tbl.id] ?? null,
    };
  });

  return NextResponse.json(
    {
      mode: auth.mode,
      date: dateIso,
      settings,
      sections: getTableSections(tables),
      summary,
      tables: enrichedTables,
    },
    { status: 200 }
  );
}
