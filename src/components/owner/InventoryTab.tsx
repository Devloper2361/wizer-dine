'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  ChefHat,
  History,
  IndianRupee,
  Lock,
  MinusCircle,
  PackageCheck,
  Pencil,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import {
  computeEffectiveServingQtyMilli,
  computeFoodCostMetrics,
  computeLineCostPaise,
  formatStockQuantity,
  INVENTORY_CATEGORIES,
  INVENTORY_CATEGORY_LABELS,
  INVENTORY_TX_TYPE_LABELS,
  INVENTORY_TX_TYPES,
  INVENTORY_UNITS,
} from '@/src/lib/inventoryShared';
import type {
  FoodCostBand,
  InventoryCategory,
  InventoryItemWithMeta,
  InventoryLedgerEntry,
  InventoryStockStatus,
  InventorySummary,
  InventoryTxType,
  InventoryUnit,
  RecipeDishSummary,
  Restaurant,
  StaffShiftInfo,
} from '@/src/types';

type InventorySubTab = 'stock' | 'recipes' | 'ledger';

interface InventoryTabProps {
  restaurant: Restaurant;
  inventoryEnabled: boolean;
  activeShift: StaffShiftInfo | null;
  summary: InventorySummary;
  items: InventoryItemWithMeta[];
  dishes: RecipeDishSummary[];
  ledger: InventoryLedgerEntry[];
  loading: boolean;
  error: string | null;
  authToken?: string | null;
  onRefresh: () => Promise<void> | void;
}

interface IngredientFormState {
  id: string | null;
  name: string;
  sku: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  currentStock: string;
  parLevel: string;
  unitCost: string;
  supplierName: string;
  auto86MenuItems: boolean;
}

interface AdjustFormState {
  ingredient: InventoryItemWithMeta;
  txType: 'purchase_restock' | 'wastage' | 'manual_adjustment';
  quantity: string;
  unitCost: string;
  note: string;
}

interface RecipeDraftLine {
  inventoryItemId: string;
  quantityPerServing: string;
  wasteFactorPercent: string;
}

function getFoodCostBadgeClass(band: FoodCostBand): string {
  if (band === 'ideal') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (band === 'watch') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function getFoodCostLabel(band: FoodCostBand): string {
  if (band === 'ideal') return 'Ideal';
  if (band === 'watch') return 'Watch';
  return 'High';
}

function getStatusPillClass(status: InventoryStockStatus): string {
  if (status === 'out_of_stock') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (status === 'low_stock') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-emerald-50 text-emerald-700 border-emerald-200';
}

function getStatusLabel(status: InventoryStockStatus): string {
  if (status === 'out_of_stock') return 'Out of Stock';
  if (status === 'low_stock') return 'Low Stock';
  return 'Healthy';
}

function formatDateTimeShort(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function InventoryTab({
  restaurant,
  inventoryEnabled,
  activeShift,
  summary,
  items,
  dishes,
  ledger,
  loading,
  error,
  authToken,
  onRefresh,
}: InventoryTabProps) {
  const [subTab, setSubTab] = useState<InventorySubTab>('stock');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [ledgerIngredientFilter, setLedgerIngredientFilter] = useState<string>('all');
  const [ledgerTxFilter, setLedgerTxFilter] = useState<string>('all');

  const [ingredientForm, setIngredientForm] = useState<IngredientFormState | null>(null);
  const [adjustForm, setAdjustForm] = useState<AdjustFormState | null>(null);
  const [editingDish, setEditingDish] = useState<RecipeDishSummary | null>(null);
  const [recipeDraftLines, setRecipeDraftLines] = useState<RecipeDraftLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canManage = !activeShift || activeShift.permissions.includes('inventory:manage');
  const accent = restaurant.primaryColor || '#C2410C';

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.stockStatus !== statusFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.sku} ${item.supplierName} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, categoryFilter, statusFilter]);

  const filteredDishes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    if (!q) return dishes;
    return dishes.filter((d) => d.name.toLowerCase().includes(q));
  }, [dishes, recipeSearch]);

  const filteredLedger = useMemo(() => {
    return ledger.filter((entry) => {
      if (ledgerIngredientFilter !== 'all' && entry.inventoryItemId !== ledgerIngredientFilter) {
        return false;
      }
      if (ledgerTxFilter !== 'all' && entry.txType !== ledgerTxFilter) return false;
      return true;
    });
  }, [ledger, ledgerIngredientFilter, ledgerTxFilter]);

  const itemById = useMemo(() => {
    const map = new Map<string, InventoryItemWithMeta>();
    for (const i of items) map.set(i.id, i);
    return map;
  }, [items]);

  const liveRecipePreview = useMemo(() => {
    if (!editingDish) return null;
    let totalPaise = 0;
    const rowCosts = recipeDraftLines.map((line) => {
      const ing = itemById.get(line.inventoryItemId);
      const qty = Number(line.quantityPerServing);
      const waste = Number(line.wasteFactorPercent || 0);
      if (!ing || !Number.isFinite(qty) || qty <= 0) return 0;
      const effMilli = computeEffectiveServingQtyMilli(qty, Number.isFinite(waste) ? waste : 0);
      const paise = computeLineCostPaise(effMilli, ing.unitCost);
      totalPaise += paise;
      return paise / 100;
    });
    const metrics = computeFoodCostMetrics(editingDish.price, totalPaise);
    return { metrics, rowCosts };
  }, [editingDish, recipeDraftLines, itemById]);

  const openAddIngredient = () => {
    setBanner(null);
    setIngredientForm({
      id: null,
      name: '',
      sku: '',
      category: 'produce',
      unit: 'kg',
      currentStock: '0',
      parLevel: '5',
      unitCost: '0',
      supplierName: '',
      auto86MenuItems: false,
    });
  };

  const openEditIngredient = (item: InventoryItemWithMeta) => {
    setBanner(null);
    setIngredientForm({
      id: item.id,
      name: item.name,
      sku: item.sku,
      category: item.category,
      unit: item.unit,
      currentStock: String(item.currentStock),
      parLevel: String(item.parLevel),
      unitCost: String(item.unitCost),
      supplierName: item.supplierName,
      auto86MenuItems: item.auto86MenuItems,
    });
  };

  const openAdjust = (
    item: InventoryItemWithMeta,
    txType: 'purchase_restock' | 'wastage' | 'manual_adjustment'
  ) => {
    setBanner(null);
    setAdjustForm({
      ingredient: item,
      txType,
      quantity: '',
      unitCost: String(item.unitCost),
      note: '',
    });
  };

  const openEditRecipe = (dish: RecipeDishSummary) => {
    setBanner(null);
    setEditingDish(dish);
    setRecipeDraftLines(
      dish.lines.map((l) => ({
        inventoryItemId: l.inventoryItemId,
        quantityPerServing: String(l.quantityPerServing),
        wasteFactorPercent: String(l.wasteFactorPercent),
      }))
    );
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingredientForm || saving) return;
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        name: ingredientForm.name.trim(),
        sku: ingredientForm.sku.trim(),
        category: ingredientForm.category,
        unit: ingredientForm.unit,
        ...(ingredientForm.id ? {} : { currentStock: Number(ingredientForm.currentStock || 0) }),
        parLevel: Number(ingredientForm.parLevel || 0),
        unitCost: Number(ingredientForm.unitCost || 0),
        supplierName: ingredientForm.supplierName.trim(),
        auto86MenuItems: ingredientForm.auto86MenuItems,
      };
      const url = ingredientForm.id
        ? `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/inventory/${encodeURIComponent(ingredientForm.id)}`
        : `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/inventory`;
      const res = await fetch(url, {
        method: ingredientForm.id ? 'PATCH' : 'POST',
        credentials: 'same-origin',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setBanner({ type: 'err', text: json.error || 'Could not save ingredient.' });
        return;
      }
      setIngredientForm(null);
      setBanner({
        type: 'ok',
        text: ingredientForm.id ? 'Ingredient updated.' : 'Ingredient added to raw stock.',
      });
      await onRefresh();
    } catch {
      setBanner({ type: 'err', text: 'Network error while saving ingredient.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustForm || saving) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/inventory/${encodeURIComponent(adjustForm.ingredient.id)}/adjust`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify({
            txType: adjustForm.txType,
            quantity: Number(adjustForm.quantity),
            ...(adjustForm.txType === 'purchase_restock' && adjustForm.unitCost !== ''
              ? { unitCost: Number(adjustForm.unitCost) }
              : {}),
            note: adjustForm.note.trim(),
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string; clamped?: boolean };
      if (!res.ok) {
        setBanner({ type: 'err', text: json.error || 'Stock adjustment failed.' });
        return;
      }
      setAdjustForm(null);
      setBanner({
        type: 'ok',
        text: json.clamped
          ? 'Stock updated and clamped safely at 0.'
          : `${INVENTORY_TX_TYPE_LABELS[adjustForm.txType]} recorded in ledger.`,
      });
      await onRefresh();
    } catch {
      setBanner({ type: 'err', text: 'Network error while adjusting stock.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRecipe = async () => {
    if (!editingDish || saving) return;
    setSaving(true);
    setBanner(null);
    try {
      const lines = recipeDraftLines
        .filter((l) => l.inventoryItemId && Number(l.quantityPerServing) > 0)
        .map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantityPerServing: Number(l.quantityPerServing),
          wasteFactorPercent: Number(l.wasteFactorPercent || 0),
        }));
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/inventory/recipes/${encodeURIComponent(editingDish.menuItemId)}`,
        {
          method: 'PUT',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify({ lines }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setBanner({ type: 'err', text: json.error || 'Could not update recipe BOM.' });
        return;
      }
      setEditingDish(null);
      setBanner({ type: 'ok', text: `Recipe saved for ${editingDish.name}.` });
      await onRefresh();
    } catch {
      setBanner({ type: 'err', text: 'Network error while saving recipe.' });
    } finally {
      setSaving(false);
    }
  };

  if (!inventoryEnabled) {
    return (
      <div className="bg-white border border-zinc-200/80 rounded-2xl p-8 text-center shadow-[0_2px_12px_rgba(0,0,0,0.03)] max-w-2xl mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-4">
          <Boxes className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-zinc-900">
          Inventory & Recipe Costing is currently paused
        </h3>
        <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
          All saved raw ingredients, supplier records, unit costs, recipe BOM lines, and stock
          ledger history for <strong>{restaurant.name}</strong> remain safely preserved. Guest
          ordering, Counter POS, KDS, and cancellations continue running normally without stock
          deductions until this feature is turned back on.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Total SKUs</span>
            <Boxes className="w-4 h-4 text-zinc-400" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1.5 tabular-nums">
            {summary.totalSkus}
          </p>
        </div>
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Stock Value</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1.5 tabular-nums">
            {formatINR(summary.totalStockValue)}
          </p>
        </div>
        <div className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
          <div className="flex items-center justify-between text-xs font-medium text-amber-800">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {summary.lowStockCount}
          </p>
        </div>
        <div className="bg-white border border-rose-200/80 rounded-2xl p-4 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
          <div className="flex items-center justify-between text-xs font-medium text-rose-800">
            <span>Out of Stock</span>
            <MinusCircle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-700 mt-1.5 tabular-nums">
            {summary.outOfStockCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-[0_1px_4px_rgba(0,0,0,0.02)] col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Recent Wastage</span>
            <ArrowDownRight className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1.5 tabular-nums">
            {formatINR(summary.recentWastageCost)}
          </p>
        </div>
      </div>

      {/* Banners */}
      {!canManage && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900">
          <Lock className="w-4 h-4 shrink-0" />
          Read-only access for your current shift role. Owners and Managers can restock, log
          wastage, and edit recipes.
        </div>
      )}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-semibold ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Sub-tab header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex bg-zinc-100 p-1 rounded-xl border border-zinc-200/70">
          {(
            [
              { id: 'stock', label: 'Raw Stock', icon: Boxes },
              { id: 'recipes', label: 'Recipe Costing (BOM)', icon: ChefHat },
              { id: 'ledger', label: 'Stock Ledger', icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {subTab === 'stock' && canManage && (
            <button
              type="button"
              onClick={openAddIngredient}
              style={{ backgroundColor: accent }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold shadow-sm hover:opacity-95"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Ingredient
            </button>
          )}
        </div>
      </div>

      {/* Sub-tab 1: Raw Stock */}
      {subTab === 'stock' && (
        <div className="space-y-4">
          <div className="bg-white border border-zinc-200/80 rounded-2xl p-3.5 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ingredient, SKU, or supplier..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 bg-white"
              >
                <option value="all">All Categories</option>
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {INVENTORY_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'low_stock', label: 'Low Stock' },
                  { id: 'out_of_stock', label: 'Out of Stock' },
                  { id: 'healthy', label: 'Healthy' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setStatusFilter(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    statusFilter === p.id
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center text-sm text-zinc-500">
              No ingredients match the current filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredItems.map((item) => {
                const pct =
                  item.parLevel > 0
                    ? Math.min(100, Math.round((item.currentStock / (item.parLevel * 1.5)) * 100))
                    : item.currentStock > 0
                      ? 100
                      : 0;
                const barClass =
                  item.stockStatus === 'out_of_stock'
                    ? 'bg-rose-500'
                    : item.stockStatus === 'low_stock'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                return (
                  <div
                    key={item.id}
                    className={`bg-white border rounded-2xl p-4 flex flex-col gap-3 shadow-[0_1px_4px_rgba(0,0,0,0.02)] ${
                      item.isActive ? 'border-zinc-200/80' : 'border-zinc-200 opacity-60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm font-bold text-zinc-900 truncate">{item.name}</h4>
                          {item.auto86MenuItems && (
                            <span className="px-1.5 py-0.5 rounded bg-zinc-900 text-white text-[10px] font-bold">
                              Auto-86
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                          {item.sku || 'No SKU'} · {INVENTORY_CATEGORY_LABELS[item.category]}
                          {item.supplierName ? ` · ${item.supplierName}` : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusPillClass(item.stockStatus)}`}
                      >
                        {getStatusLabel(item.stockStatus)}
                      </span>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between text-xs mb-1">
                        <span className="font-bold text-zinc-900 tabular-nums">
                          {formatStockQuantity(item.currentStock, item.unit)}
                        </span>
                        <span className="text-zinc-500 tabular-nums">
                          Par: {formatStockQuantity(item.parLevel, item.unit)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-zinc-600 pt-1 border-t border-zinc-100">
                      <span className="tabular-nums">
                        {formatINR(item.unitCost)}/{item.unit}
                      </span>
                      <span className="tabular-nums">
                        {item.linkedDishCount} {item.linkedDishCount === 1 ? 'dish' : 'dishes'}
                      </span>
                      <span className="font-semibold text-zinc-900 tabular-nums">
                        {formatINR(item.stockValue)}
                      </span>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => openAdjust(item, 'purchase_restock')}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          Restock
                        </button>
                        <button
                          type="button"
                          onClick={() => openAdjust(item, 'wastage')}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold"
                        >
                          <MinusCircle className="w-3.5 h-3.5" />
                          Wastage
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditIngredient(item)}
                          className="inline-flex items-center justify-center p-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-zinc-600"
                          title="Edit Ingredient"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Recipe Costing (BOM) */}
      {subTab === 'recipes' && (
        <div className="space-y-4">
          <div className="bg-white border border-zinc-200/80 rounded-2xl p-3.5 flex items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Search menu dishes..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
            </div>
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-zinc-500">
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                ≤30% Ideal
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                31–40% Watch
              </span>
              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                &gt;40% High
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredDishes.map((dish) => {
              const hasRecipe = dish.lines.length > 0;
              return (
                <div
                  key={dish.menuItemId}
                  className="bg-white border border-zinc-200/80 rounded-2xl p-4 flex flex-col gap-3 shadow-[0_1px_4px_rgba(0,0,0,0.02)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-zinc-900 truncate">{dish.name}</h4>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {dish.lines.length} mapped {dish.lines.length === 1 ? 'ingredient' : 'ingredients'}
                        {dish.servingsAvailable !== null
                          ? ` · ~${dish.servingsAvailable} servings left`
                          : ''}
                      </p>
                    </div>
                    {hasRecipe ? (
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums ${getFoodCostBadgeClass(dish.band)}`}
                      >
                        {dish.foodCostPercent.toFixed(1)}% · {getFoodCostLabel(dish.band)}
                      </span>
                    ) : (
                      <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-zinc-200 bg-zinc-50 text-zinc-500">
                        Unmapped
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-100 text-xs">
                    <div>
                      <p className="text-[10px] text-zinc-500">Selling Price</p>
                      <p className="font-bold text-zinc-900 tabular-nums">
                        {formatINR(dish.price)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">Plate Cost</p>
                      <p className="font-bold text-zinc-900 tabular-nums">
                        {hasRecipe ? formatINR(dish.plateCost) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">Gross Margin</p>
                      <p className="font-bold text-emerald-700 tabular-nums">
                        {hasRecipe ? formatINR(dish.grossMarginAmount) : '—'}
                      </p>
                    </div>
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEditRecipe(dish)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-800"
                    >
                      <ChefHat className="w-3.5 h-3.5" />
                      {hasRecipe ? 'Edit Recipe BOM' : 'Map Recipe'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Stock Ledger */}
      {subTab === 'ledger' && (
        <div className="space-y-3">
          <div className="bg-white border border-zinc-200/80 rounded-2xl p-3.5 flex flex-wrap items-center gap-3">
            <select
              value={ledgerIngredientFilter}
              onChange={(e) => setLedgerIngredientFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 bg-white"
            >
              <option value="all">All Ingredients</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              value={ledgerTxFilter}
              onChange={(e) => setLedgerTxFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 bg-white"
            >
              <option value="all">All Events</option>
              {INVENTORY_TX_TYPES.map((t: InventoryTxType) => (
                <option key={t} value={t}>
                  {INVENTORY_TX_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-zinc-200/80 rounded-2xl overflow-hidden">
            {filteredLedger.length === 0 ? (
              <div className="p-10 text-center text-sm text-zinc-500">
                No stock ledger entries found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Ingredient</th>
                      <th className="px-4 py-3">Event</th>
                      <th className="px-4 py-3 text-right">Delta</th>
                      <th className="px-4 py-3 text-right">Stock After</th>
                      <th className="px-4 py-3">Ref / Note</th>
                      <th className="px-4 py-3">By</th>
                      <th className="px-4 py-3">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredLedger.map((entry) => {
                      const positive = entry.quantityDelta > 0;
                      return (
                        <tr key={entry.id} className="hover:bg-zinc-50/70">
                          <td className="px-4 py-3 font-semibold text-zinc-900">
                            {entry.ingredientName}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 font-semibold text-[10px]">
                              {positive ? (
                                <ArrowUpRight className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <ArrowDownRight className="w-3 h-3 text-rose-600" />
                              )}
                              {INVENTORY_TX_TYPE_LABELS[entry.txType]}
                            </span>
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-bold tabular-nums ${
                              positive ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {positive ? '+' : ''}
                            {formatStockQuantity(entry.quantityDelta, entry.ingredientUnit)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-zinc-700 tabular-nums">
                            {formatStockQuantity(entry.stockAfter, entry.ingredientUnit)}
                          </td>
                          <td className="px-4 py-3 text-zinc-600 max-w-[240px] truncate">
                            {entry.orderId ? `[${entry.orderId}] ` : ''}
                            {entry.note || '—'}
                          </td>
                          <td className="px-4 py-3 text-zinc-600">{entry.actorName || 'System'}</td>
                          <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">
                            {formatDateTimeShort(entry.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Ingredient Modal */}
      {ingredientForm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveIngredient}
            className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-zinc-900">
                {ingredientForm.id ? 'Edit Ingredient' : 'Add Ingredient SKU'}
              </h3>
              <button type="button" onClick={() => setIngredientForm(null)} className="p-1 text-zinc-400 hover:text-zinc-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-zinc-700">Name *</span>
                  <input
                    required
                    value={ingredientForm.name}
                    onChange={(e) => setIngredientForm({ ...ingredientForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                    placeholder="e.g. Malai Paneer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-zinc-700">SKU Code</span>
                  <input
                    value={ingredientForm.sku}
                    onChange={(e) => setIngredientForm({ ...ingredientForm, sku: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 uppercase"
                    placeholder="e.g. SR-DRY-001"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-zinc-700">Category</span>
                  <select
                    value={ingredientForm.category}
                    onChange={(e) =>
                      setIngredientForm({
                        ...ingredientForm,
                        category: e.target.value as InventoryCategory,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {INVENTORY_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-zinc-700">Unit</span>
                  <select
                    value={ingredientForm.unit}
                    onChange={(e) =>
                      setIngredientForm({
                        ...ingredientForm,
                        unit: e.target.value as InventoryUnit,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>
                {!ingredientForm.id && (
                  <label className="space-y-1">
                    <span className="font-semibold text-zinc-700">Opening Stock</span>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={ingredientForm.currentStock}
                      onChange={(e) =>
                        setIngredientForm({ ...ingredientForm, currentStock: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                    />
                  </label>
                )}
                <label className="space-y-1">
                  <span className="font-semibold text-zinc-700">Par / Reorder Level</span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={ingredientForm.parLevel}
                    onChange={(e) =>
                      setIngredientForm({ ...ingredientForm, parLevel: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-zinc-700">Unit Cost (₹/{ingredientForm.unit})</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={ingredientForm.unitCost}
                    onChange={(e) =>
                      setIngredientForm({ ...ingredientForm, unitCost: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-zinc-700">Supplier Name</span>
                  <input
                    value={ingredientForm.supplierName}
                    onChange={(e) =>
                      setIngredientForm({ ...ingredientForm, supplierName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                    placeholder="e.g. Nandini Dairy Co."
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 pt-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ingredientForm.auto86MenuItems}
                  onChange={(e) =>
                    setIngredientForm({ ...ingredientForm, auto86MenuItems: e.target.checked })
                  }
                  className="rounded border-zinc-300"
                />
                <span className="text-zinc-700 font-medium">
                  Auto-mark linked dishes Out of Stock (86) when depleted below 1 serving
                </span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-zinc-200 bg-zinc-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIngredientForm(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: accent }}
                className="px-4 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Ingredient'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Stock Modal */}
      {adjustForm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitAdjust}
            className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-md flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  {INVENTORY_TX_TYPE_LABELS[adjustForm.txType]}
                </h3>
                <p className="text-xs text-zinc-500">
                  {adjustForm.ingredient.name} · Current:{' '}
                  {formatStockQuantity(adjustForm.ingredient.currentStock, adjustForm.ingredient.unit)}
                </p>
              </div>
              <button type="button" onClick={() => setAdjustForm(null)} className="p-1 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <label className="space-y-1 block">
                <span className="font-semibold text-zinc-700">
                  Quantity ({adjustForm.ingredient.unit}) *
                </span>
                <input
                  required
                  type="number"
                  step="0.001"
                  min={adjustForm.txType === 'manual_adjustment' ? undefined : '0.001'}
                  value={adjustForm.quantity}
                  onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                  placeholder="Enter quantity"
                />
              </label>
              {adjustForm.txType === 'purchase_restock' && (
                <label className="space-y-1 block">
                  <span className="font-semibold text-zinc-700">
                    Purchase Unit Cost (₹/{adjustForm.ingredient.unit})
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={adjustForm.unitCost}
                    onChange={(e) => setAdjustForm({ ...adjustForm, unitCost: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                  />
                </label>
              )}
              <label className="space-y-1 block">
                <span className="font-semibold text-zinc-700">Note / Invoice Ref</span>
                <input
                  value={adjustForm.note}
                  onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200"
                  placeholder="e.g. Morning delivery invoice #204"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-zinc-200 bg-zinc-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustForm(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: accent }}
                className="px-4 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Recording...' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Recipe BOM Modal */}
      {editingDish && liveRecipePreview && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Fixed header */}
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Recipe BOM — {editingDish.name}
                </h3>
                <p className="text-xs text-zinc-500">
                  Selling Price: {formatINR(editingDish.price)}
                </p>
              </div>
              <button type="button" onClick={() => setEditingDish(null)} className="p-1 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-3 text-xs">
              {recipeDraftLines.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-dashed border-zinc-200 text-zinc-500">
                  No ingredients mapped yet. Add raw stock lines to compute exact plate cost.
                </div>
              ) : (
                recipeDraftLines.map((line, idx) => {
                  const ing = itemById.get(line.inventoryItemId);
                  return (
                    <div
                      key={`${line.inventoryItemId}-${idx}`}
                      className="grid grid-cols-12 gap-2 items-center bg-zinc-50/80 border border-zinc-200/70 rounded-xl p-2.5"
                    >
                      <select
                        value={line.inventoryItemId}
                        onChange={(e) => {
                          const next = [...recipeDraftLines];
                          next[idx] = { ...next[idx], inventoryItemId: e.target.value };
                          setRecipeDraftLines(next);
                        }}
                        className="col-span-5 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white font-medium"
                      >
                        <option value="">Select ingredient</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.unit})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        placeholder="Qty"
                        value={line.quantityPerServing}
                        onChange={(e) => {
                          const next = [...recipeDraftLines];
                          next[idx] = { ...next[idx], quantityPerServing: e.target.value };
                          setRecipeDraftLines(next);
                        }}
                        className="col-span-2 px-2 py-1.5 rounded-lg border border-zinc-200 bg-white"
                      />
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        placeholder="Waste %"
                        value={line.wasteFactorPercent}
                        onChange={(e) => {
                          const next = [...recipeDraftLines];
                          next[idx] = { ...next[idx], wasteFactorPercent: e.target.value };
                          setRecipeDraftLines(next);
                        }}
                        className="col-span-2 px-2 py-1.5 rounded-lg border border-zinc-200 bg-white"
                      />
                      <div className="col-span-2 text-right font-semibold text-zinc-800 tabular-nums">
                        {ing ? formatINR(liveRecipePreview.rowCosts[idx] ?? 0) : '—'}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRecipeDraftLines(recipeDraftLines.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 flex justify-center text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}

              <button
                type="button"
                onClick={() =>
                  setRecipeDraftLines([
                    ...recipeDraftLines,
                    {
                      inventoryItemId: items[0]?.id ?? '',
                      quantityPerServing: '1',
                      wasteFactorPercent: '0',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 font-semibold text-zinc-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Ingredient Line
              </button>
            </div>

            {/* Sticky footer with live Food Cost % preview */}
            <div className="px-5 py-4 border-t border-zinc-200 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>
                  Plate Cost:{' '}
                  <strong className="tabular-nums">
                    {formatINR(liveRecipePreview.metrics.plateCost)}
                  </strong>
                </span>
                <span>
                  Margin:{' '}
                  <strong className="text-emerald-700 tabular-nums">
                    {formatINR(liveRecipePreview.metrics.grossMarginAmount)}
                  </strong>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${getFoodCostBadgeClass(liveRecipePreview.metrics.band)}`}
                >
                  Food Cost: {liveRecipePreview.metrics.foodCostPercent.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingDish(null)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveRecipe()}
                  style={{ backgroundColor: accent }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-50"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Recipe'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
