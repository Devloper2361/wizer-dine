'use client';

import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Search,
  FolderPlus,
  UtensilsCrossed,
  Upload,
  Flame,
  Package,
  ShieldAlert,
  PauseCircle,
  Leaf,
  ChefHat,
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import {
  ALLERGENS,
  ALLERGEN_LABELS,
  DIETARY_TAGS,
  DIETARY_TAG_LABELS,
  SPICE_LEVELS,
  SPICE_LEVEL_LABELS,
  computeComboSavings,
} from '@/src/lib/dynamicMenu';
import {
  DEFAULT_ESTIMATED_PREP_MINUTES,
  getRestaurantKdsStations,
  normalizeEstimatedPrepMinutes,
} from '@/src/lib/kdsEngine';
import { getSupabaseClient } from '@/src/lib/supabase';
import {
  FoodTypeBadge,
  ImageUploadField,
  SafeFoodImage,
} from '@/src/components/shared/FoodIndicators';
import { CsvMenuImportModal } from '@/src/components/owner/CsvMenuImportModal';
import type {
  Allergen,
  BulkMenuImportItem,
  Category,
  ComboItem,
  DietaryTag,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Restaurant,
  SpiceLevel,
} from '@/src/types';

interface MenuManagerProps {
  restaurant: Restaurant;
  categories: Category[];
  menuItems: MenuItem[];
  cloudMode?: boolean;
  menuDynamicEnabled?: boolean;
  kdsEnabled?: boolean;
  inventoryEnabled?: boolean;
  foodCostByMenuItemId?: Record<
    string,
    { foodCostPercent: number; plateCost: number; band: 'ideal' | 'watch' | 'high' }
  >;
  onUploadAsset?: (
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ) => Promise<string | null>;
  onCreateCategory: (name: string) => void;
  onUpdateCategory: (categoryId: string, name: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onCreateMenuItem: (input: Omit<MenuItem, 'id' | 'restaurantId'>) => void;
  onUpdateMenuItem: (
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ) => void;
  onDeleteMenuItem: (menuItemId: string) => void;
  onBulkImportMenu: (items: BulkMenuImportItem[]) => Promise<void> | void;
}

export function MenuManager({
  restaurant,
  categories,
  menuItems,
  cloudMode = false,
  menuDynamicEnabled = true,
  kdsEnabled = true,
  inventoryEnabled = false,
  foodCostByMenuItemId = {},
  onUploadAsset,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onCreateMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
  onBulkImportMenu,
}: MenuManagerProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Category modal / inline state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  // Menu item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemIsVeg, setItemIsVeg] = useState(true);
  const [itemInStock, setItemInStock] = useState(true);
  const [itemVariants, setItemVariants] = useState<MenuItemVariant[]>([]);
  const [itemAddons, setItemAddons] = useState<MenuItemAddon[]>([]);
  const [itemDietaryTags, setItemDietaryTags] = useState<DietaryTag[]>([]);
  const [itemAllergens, setItemAllergens] = useState<Allergen[]>([]);
  const [itemSpiceLevel, setItemSpiceLevel] = useState<SpiceLevel>('none');
  const [itemIsCombo, setItemIsCombo] = useState(false);
  const [itemComboItems, setItemComboItems] = useState<ComboItem[]>([]);
  const [itemCompareAtPrice, setItemCompareAtPrice] = useState('');
  const [itemPrepStation, setItemPrepStation] = useState('');
  const [itemEstimatedPrepMinutes, setItemEstimatedPrepMinutes] = useState(
    String(DEFAULT_ESTIMATED_PREP_MINUTES)
  );
  const [stockFeedback, setStockFeedback] = useState<string>('');
  const [itemError, setItemError] = useState('');

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<
    { type: 'category'; id: string; name: string } | { type: 'item'; id: string; name: string } | null
  >(null);

  // Bulk CSV importer state
  const [csvModalOpen, setCsvModalOpen] = useState(false);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const kdsStations = useMemo(
    () => getRestaurantKdsStations(restaurant),
    [restaurant]
  );

  const categoryMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of sortedCategories) map[c.id] = c.name;
    return map;
  }, [sortedCategories]);

  const itemCountByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of menuItems) {
      map[item.categoryId] = (map[item.categoryId] || 0) + 1;
    }
    return map;
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [menuItems, selectedCategoryId, searchQuery]);

  const syncDynamicPatchToServer = async (
    itemId: string,
    patch: Record<string, unknown>
  ) => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cloudMode) {
        const supabase = getSupabaseClient();
        const sessionRes = supabase ? await supabase.auth.getSession() : null;
        const token = sessionRes?.data?.session?.access_token;
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/menu/${encodeURIComponent(itemId)}/dynamic`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(patch),
        }
      );
    } catch {
      // Non-fatal in Local Prototype Mode; optimistic UI state already updated
    }
  };

  const handleQuickToggleStock = (item: MenuItem) => {
    if (!menuDynamicEnabled) return;
    const nextInStock = !item.inStock;
    onUpdateMenuItem(item.id, { inStock: nextInStock });
    setStockFeedback(
      `${item.name} marked ${nextInStock ? 'In Stock' : 'Sold Out'}.`
    );
    window.setTimeout(() => setStockFeedback(''), 2500);
    void syncDynamicPatchToServer(item.id, { inStock: nextInStock });
  };

  const openAddDish = () => {
    setEditingItem(null);
    setItemName('');
    setItemDesc('');
    setItemPrice('');
    setItemCategoryId(
      selectedCategoryId !== 'all'
        ? selectedCategoryId
        : sortedCategories[0]?.id || ''
    );
    setItemImageUrl('');
    setItemIsVeg(true);
    setItemInStock(true);
    setItemVariants([]);
    setItemAddons([]);
    setItemDietaryTags(['veg']);
    setItemAllergens([]);
    setItemSpiceLevel('none');
    setItemIsCombo(false);
    setItemComboItems([]);
    setItemCompareAtPrice('');
    setItemPrepStation(kdsStations[0] || 'Hot Kitchen');
    setItemEstimatedPrepMinutes(String(DEFAULT_ESTIMATED_PREP_MINUTES));
    setItemError('');
    setItemModalOpen(true);
  };

  const openEditDish = (item: MenuItem) => {
    setEditingItem(item);
    setItemName(item.name);
    setItemDesc(item.description);
    setItemPrice(String(item.price));
    setItemCategoryId(item.categoryId);
    setItemImageUrl(item.imageUrl);
    setItemIsVeg(item.isVeg);
    setItemInStock(item.inStock);
    setItemVariants((item.variants ?? []).map((v) => ({ ...v })));
    setItemAddons((item.addons ?? []).map((a) => ({ ...a })));
    setItemDietaryTags(item.dietaryTags ? [...item.dietaryTags] : item.isVeg ? ['veg'] : ['non_veg']);
    setItemAllergens(item.allergens ? [...item.allergens] : []);
    setItemSpiceLevel(item.spiceLevel ?? 'none');
    setItemIsCombo(Boolean(item.isCombo));
    setItemComboItems((item.comboItems ?? []).map((ci) => ({ ...ci })));
    setItemCompareAtPrice(
      item.compareAtPrice && item.compareAtPrice > 0 ? String(item.compareAtPrice) : ''
    );
    setItemPrepStation(item.prepStation || kdsStations[0] || 'Hot Kitchen');
    setItemEstimatedPrepMinutes(
      String(normalizeEstimatedPrepMinutes(item.estimatedPrepMinutes))
    );
    setItemError('');
    setItemModalOpen(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    onCreateCategory(newCategoryName.trim());
    setNewCategoryName('');
    setShowAddCategory(false);
  };

  const handleSaveEditCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategoryId || !editingCategoryName.trim()) return;
    onUpdateCategory(editingCategoryId, editingCategoryName.trim());
    setEditingCategoryId(null);
    setEditingCategoryName('');
  };

  const toggleItemDietaryTag = (tag: DietaryTag) => {
    setItemDietaryTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const toggleItemAllergen = (allergen: Allergen) => {
    setItemAllergens((prev) =>
      prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen]
    );
  };

  const handleSaveDish = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = itemName.trim();
    const parsedPrice = Number(itemPrice);
    if (!trimmedName) {
      setItemError('Please enter a dish name.');
      return;
    }
    if (!itemCategoryId) {
      setItemError('Create and select a category first.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setItemError('Enter a valid price greater than ₹0.');
      return;
    }

    if (!menuDynamicEnabled && editingItem) {
      onUpdateMenuItem(editingItem.id, {
        name: trimmedName,
        description: itemDesc.trim(),
        price: parsedPrice,
        categoryId: itemCategoryId,
        imageUrl: itemImageUrl.trim(),
        isVeg: itemIsVeg,
        ...(kdsEnabled
          ? {
              prepStation: itemPrepStation || kdsStations[0] || 'Hot Kitchen',
              estimatedPrepMinutes: normalizeEstimatedPrepMinutes(itemEstimatedPrepMinutes),
            }
          : {}),
      });
      setItemModalOpen(false);
      return;
    }

    const cleanVariants = itemVariants
      .map((v) => ({ name: v.name.trim(), price: Number(v.price) }))
      .filter((v) => v.name && Number.isFinite(v.price) && v.price > 0);
    const cleanAddons = itemAddons
      .map((a) => ({ name: a.name.trim(), price: Number(a.price) }))
      .filter((a) => a.name && Number.isFinite(a.price) && a.price >= 0);
    const cleanComboItems = itemComboItems
      .map((ci) => ({
        ...(ci.menuItemId ? { menuItemId: ci.menuItemId } : {}),
        name: ci.name.trim(),
        quantity: Math.max(1, Math.floor(Number(ci.quantity) || 1)),
      }))
      .filter((ci) => ci.name);
    const parsedCompareAt = Number(itemCompareAtPrice);
    const safeCompareAt =
      itemIsCombo && Number.isFinite(parsedCompareAt) && parsedCompareAt > 0
        ? Math.round(parsedCompareAt * 100) / 100
        : 0;

    const payload = {
      name: trimmedName,
      description: itemDesc.trim(),
      price: parsedPrice,
      categoryId: itemCategoryId,
      imageUrl: itemImageUrl.trim(),
      isVeg: itemIsVeg,
      inStock: menuDynamicEnabled ? itemInStock : true,
      variants: cleanVariants.length > 0 ? cleanVariants : undefined,
      addons: cleanAddons.length > 0 ? cleanAddons : undefined,
      dietaryTags: menuDynamicEnabled ? itemDietaryTags : undefined,
      allergens: menuDynamicEnabled ? itemAllergens : undefined,
      spiceLevel: menuDynamicEnabled ? itemSpiceLevel : undefined,
      isCombo: menuDynamicEnabled ? itemIsCombo : false,
      comboItems: menuDynamicEnabled && itemIsCombo ? cleanComboItems : [],
      compareAtPrice: menuDynamicEnabled && itemIsCombo ? safeCompareAt : 0,
      ...(kdsEnabled
        ? {
            prepStation: itemPrepStation || kdsStations[0] || 'Hot Kitchen',
            estimatedPrepMinutes: normalizeEstimatedPrepMinutes(itemEstimatedPrepMinutes),
          }
        : {}),
    };

    if (editingItem) {
      onUpdateMenuItem(editingItem.id, payload);
      if (menuDynamicEnabled) {
        void syncDynamicPatchToServer(editingItem.id, {
          inStock: payload.inStock,
          dietaryTags: itemDietaryTags,
          allergens: itemAllergens,
          spiceLevel: itemSpiceLevel,
          variants: cleanVariants,
          addons: cleanAddons,
          isCombo: itemIsCombo,
          comboItems: itemIsCombo ? cleanComboItems : [],
          compareAtPrice: itemIsCombo ? safeCompareAt : 0,
        });
      }
    } else {
      onCreateMenuItem(payload);
    }
    setItemModalOpen(false);
  };

  const comboMenuCandidates = useMemo(
    () =>
      menuItems.filter(
        (m) => !m.isCombo && (!editingItem || m.id !== editingItem.id)
      ),
    [menuItems, editingItem]
  );

  const liveComboSavings = useMemo(
    () => computeComboSavings(Number(itemPrice) || 0, Number(itemCompareAtPrice) || 0),
    [itemPrice, itemCompareAtPrice]
  );

  return (
    <div className="space-y-4">
      {!menuDynamicEnabled && (
        <div
          data-testid="menu-dynamic-disabled-banner"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-2.5 text-xs font-medium text-amber-950"
        >
          <PauseCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
          <span>
            <strong>Smart Dynamic Menu is turned OFF by Platform Admin.</strong>{' '}
            Your menu runs as a standard static menu. All saved allergens, dietary tags,
            spice levels, combo bundles, variants, add-ons, and stock settings are safely
            preserved and will return automatically when re-enabled.
          </span>
        </div>
      )}

      {menuDynamicEnabled && stockFeedback && (
        <div
          data-testid="stock-toggle-toast"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900"
        >
          {stockFeedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Categories Rail */}
      <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-zinc-900">Categories</h2>
          <button
            type="button"
            onClick={() => setShowAddCategory((prev) => !prev)}
            className="h-8 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {showAddCategory && (
          <form
            onSubmit={handleSaveCategory}
            className="p-3.5 border-b border-zinc-100 bg-zinc-50/80 flex items-center gap-2"
          >
            <input
              type="text"
              autoFocus
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="e.g. Starters"
              aria-label="New category name"
              className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 whitespace-nowrap transition-colors"
            >
              Save
            </button>
          </form>
        )}

        <div className="p-2.5 space-y-0.5">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition-all duration-150 ${
              selectedCategoryId === 'all'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'text-zinc-700 hover:bg-zinc-100/80'
            }`}
          >
            <span>All Dishes</span>
            <span className="tabular-nums opacity-75">{menuItems.length}</span>
          </button>

          {sortedCategories.length === 0 ? (
            <p className="px-3 py-5 text-xs text-slate-500 text-center">
              No categories yet. Add your first category to start listing dishes.
            </p>
          ) : (
            sortedCategories.map((cat) => {
              const isEditing = editingCategoryId === cat.id;
              const isSelected = selectedCategoryId === cat.id;
              const count = itemCountByCategory[cat.id] || 0;

              if (isEditing) {
                return (
                  <form
                    key={cat.id}
                    onSubmit={handleSaveEditCategory}
                    className="flex items-center gap-1.5 px-1 py-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={editingCategoryName}
                      onChange={(e) => setEditingCategoryName(e.target.value)}
                      aria-label="Edit category name"
                      className="flex-1 min-w-0 h-8 px-2 rounded-md border border-slate-300 text-xs text-slate-900"
                    />
                    <button
                      type="submit"
                      className="h-8 px-2 rounded-md bg-slate-900 text-white text-xs"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCategoryId(null)}
                      aria-label="Cancel rename"
                      className="h-8 w-8 rounded-md text-slate-400 hover:bg-slate-100 inline-flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={cat.id}
                  className={`group flex items-center justify-between rounded-lg transition-colors ${
                    isSelected ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className="flex-1 min-w-0 px-3 py-2 text-left text-xs font-medium flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{cat.name}</span>
                    <span className="font-mono tabular-nums text-slate-500">{count}</span>
                  </button>
                  <div className="flex items-center gap-0.5 pr-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategoryId(cat.id);
                        setEditingCategoryName(cat.name);
                      }}
                      aria-label={`Rename category ${cat.name}`}
                      className="p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-white"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ type: 'category', id: cat.id, name: cat.name })
                      }
                      aria-label={`Delete category ${cat.name}`}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-white"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Menu Items List */}
      <section className="lg:col-span-8 xl:col-span-9 bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes..."
              aria-label="Search menu items"
              className="w-full h-10 pl-10 pr-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 transition-all"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              data-testid="open-csv-import-button"
              className="h-10 px-3.5 rounded-xl border border-zinc-200/80 bg-white text-zinc-700 text-xs font-semibold hover:bg-zinc-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Bulk Import CSV
            </button>
            <button
              type="button"
              onClick={openAddDish}
              disabled={sortedCategories.length === 0}
              className="h-10 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs transition-all duration-200"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Menu Item
            </button>
          </div>
        </div>

        {sortedCategories.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <FolderPlus className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">Start by creating a menu category</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Add categories like Signature Mains, Starters, or Beverages before adding dishes to{' '}
              {restaurant.name}.
            </p>
            <button
              type="button"
              onClick={() => setShowAddCategory(true)}
              className="mt-4 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
            >
              Add First Category
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <UtensilsCrossed className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">No dishes found</p>
            <p className="text-xs text-slate-500 mt-1">
              {searchQuery
                ? 'Try a different search term or switch categories.'
                : 'Add your first dish to display it live on the customer storefront.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={openAddDish}
                className="mt-4 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Add Menu Item
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-colors hover:bg-zinc-50/70 ${
                  !item.inStock ? 'bg-zinc-50/50' : ''
                }`}
              >
                <div className="flex items-start gap-4 flex-1 min-w-0">
                  <div
                    className={`w-16 h-16 rounded-xl overflow-hidden border border-zinc-200/70 shrink-0 ${
                      !item.inStock ? 'grayscale opacity-60' : ''
                    }`}
                  >
                    <SafeFoodImage
                      src={item.imageUrl}
                      alt={item.name}
                      accentColor={restaurant.primaryColor}
                      compact
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <FoodTypeBadge isVeg={item.isVeg} size="sm" />
                      <h3
                        className={`text-sm font-semibold truncate ${
                          !menuDynamicEnabled || item.inStock
                            ? 'text-zinc-900'
                            : 'text-zinc-500'
                        }`}
                      >
                        {item.name}
                      </h3>
                      {menuDynamicEnabled && item.isCombo && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300/70 text-[10px] font-bold">
                          <Package className="w-2.5 h-2.5" />
                          Combo
                        </span>
                      )}
                      {menuDynamicEnabled && item.spiceLevel && item.spiceLevel !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200/70 text-[10px] font-semibold capitalize">
                          <Flame className="w-2.5 h-2.5" />
                          {item.spiceLevel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 line-clamp-2 mt-0.5 leading-relaxed">
                      {item.description || 'No description added.'}
                    </p>
                    <div className="text-xs text-zinc-500 flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <span className="font-bold text-zinc-900 tabular-nums">
                        {formatINR(item.price)}
                      </span>
                      <span aria-hidden="true" className="text-zinc-300">·</span>
                      <span>{categoryMap[item.categoryId] || 'Uncategorized'}</span>
                      {menuDynamicEnabled && (item.variants?.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span className="text-zinc-600 font-medium tabular-nums">
                            {item.variants!.length} {item.variants!.length === 1 ? 'variant' : 'variants'}
                          </span>
                        </>
                      )}
                      {menuDynamicEnabled && (item.addons?.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span className="text-zinc-600 font-medium tabular-nums">
                            {item.addons!.length} {item.addons!.length === 1 ? 'add-on' : 'add-ons'}
                          </span>
                        </>
                      )}
                      {menuDynamicEnabled && (item.allergens?.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span className="text-rose-700 font-medium inline-flex items-center gap-0.5">
                            <ShieldAlert className="w-3 h-3" />
                            {item.allergens!.length}{' '}
                            {item.allergens!.length === 1 ? 'allergen' : 'allergens'}
                          </span>
                        </>
                      )}
                      {inventoryEnabled && foodCostByMenuItemId[item.id] && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span
                            title={`Estimated plate cost: ${formatINR(foodCostByMenuItemId[item.id].plateCost)}`}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums ${
                              foodCostByMenuItemId[item.id].band === 'ideal'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : foodCostByMenuItemId[item.id].band === 'watch'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            FC {foodCostByMenuItemId[item.id].foodCostPercent.toFixed(0)}%
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-[80px] sm:pl-0">
                  {menuDynamicEnabled && (
                    <button
                      type="button"
                      data-testid={`stock-toggle-${item.id}`}
                      onClick={() => handleQuickToggleStock(item)}
                      aria-pressed={item.inStock}
                      aria-label={
                        item.inStock
                          ? `Mark ${item.name} sold out`
                          : `Mark ${item.name} in stock`
                      }
                      className={`h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-2 ${
                        item.inStock
                          ? 'border-emerald-200/90 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-rose-200/90 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <span
                        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                          item.inStock ? 'bg-emerald-600' : 'bg-rose-400'
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                            item.inStock ? 'translate-x-3.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                      {item.inStock ? 'In Stock' : 'Sold Out'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditDish(item)}
                    aria-label={`Edit ${item.name}`}
                    className="h-8 w-8 rounded-lg border border-zinc-200/80 bg-white text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 inline-flex items-center justify-center transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({ type: 'item', id: item.id, name: item.name })
                    }
                    aria-label={`Delete ${item.name}`}
                    className="h-8 w-8 rounded-lg border border-zinc-200/80 bg-white text-zinc-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 inline-flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Dish Modal */}
      {itemModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dish-modal-title"
        >
          <div className="bg-white rounded-2xl border border-zinc-200/80 w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200/80 shrink-0 bg-white">
              <div>
                <h2 id="dish-modal-title" className="text-base font-bold text-zinc-900">
                  {editingItem ? 'Edit Menu Item' : 'Add Menu Item'}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure dish pricing, photography, variants, and add-ons
                </p>
              </div>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Close dish modal"
                className="w-9 h-9 rounded-xl text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              id="dish-modal-form"
              onSubmit={handleSaveDish}
              className="flex-1 overflow-y-auto max-h-[70vh] p-6 space-y-4"
            >
              {itemError && (
                <div className="px-3 py-2 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                  {itemError}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="dish-name" className="block text-xs font-medium text-slate-700">
                  Dish Name *
                </label>
                <input
                  id="dish-name"
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Masala Dosa"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="dish-category" className="block text-xs font-medium text-slate-700">
                    Category *
                  </label>
                  <select
                    id="dish-category"
                    value={itemCategoryId}
                    onChange={(e) => setItemCategoryId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  >
                    {sortedCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="dish-price" className="block text-xs font-medium text-slate-700">
                    Price (₹) *
                  </label>
                  <input
                    id="dish-price"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    placeholder="249"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dish-desc" className="block text-xs font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  id="dish-desc"
                  rows={2}
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  placeholder="Short appetizing description for customers..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">Dietary Type</span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100">
                    <button
                      type="button"
                      onClick={() => setItemIsVeg(true)}
                      className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                        itemIsVeg ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <FoodTypeBadge isVeg={true} size="sm" />
                      Veg
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemIsVeg(false)}
                      className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                        !itemIsVeg ? 'bg-white text-red-800 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <FoodTypeBadge isVeg={false} size="sm" />
                      Non-Veg
                    </button>
                  </div>
                </div>

                {menuDynamicEnabled ? (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-700">Availability</span>
                    <button
                      type="button"
                      onClick={() => setItemInStock((v) => !v)}
                      className={`w-full h-10 px-3 rounded-lg border text-xs font-medium transition-colors ${
                        itemInStock
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-rose-200 bg-rose-50 text-rose-700'
                      }`}
                    >
                      {itemInStock ? 'In Stock (Orderable)' : 'Sold Out'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-700">Availability</span>
                    <div className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500 flex items-center">
                      Saved stock preserved
                    </div>
                  </div>
                )}
              </div>

              <ImageUploadField
                label="Dish Photo"
                value={itemImageUrl}
                onChange={setItemImageUrl}
                placeholder="Paste dish URL or upload photo"
                accentColor={restaurant.primaryColor}
                cloudMode={cloudMode}
                onUploadFile={
                  onUploadAsset
                    ? (file) => onUploadAsset(file, restaurant.id, 'dishes')
                    : undefined
                }
              />

              {kdsEnabled && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <ChefHat className="w-3.5 h-3.5 text-slate-600" />
                    <span className="text-xs font-semibold text-slate-900">
                      Kitchen Display Routing (KDS)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        Prep Station
                      </span>
                      <select
                        value={itemPrepStation}
                        onChange={(e) => setItemPrepStation(e.target.value)}
                        data-testid="modal-kds-station-select"
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      >
                        {(kdsStations.includes(itemPrepStation) || !itemPrepStation
                          ? kdsStations
                          : [itemPrepStation, ...kdsStations]
                        ).map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        Est. Prep Time (mins)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        step={1}
                        value={itemEstimatedPrepMinutes}
                        onChange={(e) => setItemEstimatedPrepMinutes(e.target.value)}
                        data-testid="modal-kds-prep-minutes"
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </label>
                  </div>
                </div>
              )}

              {menuDynamicEnabled ? (
                <>
                  {/* Dietary Tags */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Leaf className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-xs font-semibold text-slate-900">
                        Dietary Tags
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {DIETARY_TAGS.map((tag) => {
                        const selected = itemDietaryTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            data-testid={`modal-dietary-${tag}`}
                            onClick={() => toggleItemDietaryTag(tag)}
                            aria-pressed={selected}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                              selected
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {DIETARY_TAG_LABELS[tag]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Allergens */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                      <span className="text-xs font-semibold text-slate-900">
                        Allergens Present
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((allergen) => {
                        const selected = itemAllergens.includes(allergen);
                        return (
                          <button
                            key={allergen}
                            type="button"
                            data-testid={`modal-allergen-${allergen}`}
                            onClick={() => toggleItemAllergen(allergen)}
                            aria-pressed={selected}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                              selected
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {ALLERGEN_LABELS[allergen]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Spice Level */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-orange-600" />
                      <span className="text-xs font-semibold text-slate-900">
                        Spice Level
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {SPICE_LEVELS.map((level) => {
                        const selected = itemSpiceLevel === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            data-testid={`modal-spice-${level}`}
                            onClick={() => setItemSpiceLevel(level)}
                            aria-pressed={selected}
                            className={`h-8 rounded-lg text-[11px] font-semibold border transition-colors ${
                              selected
                                ? 'bg-zinc-900 text-white border-zinc-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {SPICE_LEVEL_LABELS[level]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Combo Bundle Builder */}
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-amber-600 shrink-0" />
                        <div>
                          <span className="block text-xs font-semibold text-slate-900">
                            Combo Bundle Builder
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            Bundle multiple items with a savings badge
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="modal-is-combo-toggle"
                        onClick={() => setItemIsCombo((prev) => !prev)}
                        aria-pressed={itemIsCombo}
                        className={`h-8 px-3 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          itemIsCombo
                            ? 'border-amber-300 bg-amber-100 text-amber-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {itemIsCombo ? 'Combo Enabled' : 'Mark as Combo Bundle'}
                      </button>
                    </div>

                    {itemIsCombo && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-3">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                          <div className="space-y-1 flex-1 min-w-[160px]">
                            <label
                              htmlFor="dish-compare-at"
                              className="block text-[11px] font-semibold text-amber-950"
                            >
                              Regular Combined Price (₹)
                            </label>
                            <input
                              id="dish-compare-at"
                              type="number"
                              min="0"
                              step="1"
                              value={itemCompareAtPrice}
                              onChange={(e) => setItemCompareAtPrice(e.target.value)}
                              placeholder="e.g. 549"
                              className="w-full h-9 px-3 rounded-lg border border-amber-200 bg-white text-xs font-mono tabular-nums text-slate-900"
                            />
                          </div>
                          {liveComboSavings > 0 && (
                            <span
                              data-testid="modal-combo-savings-preview"
                              className="h-9 px-3 rounded-lg bg-amber-600 text-white text-xs font-bold inline-flex items-center whitespace-nowrap tabular-nums"
                            >
                              Live Savings: Save {formatINR(liveComboSavings)}
                            </span>
                          )}
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-amber-950">
                              Included Items
                            </span>
                            <button
                              type="button"
                              data-testid="add-combo-item-button"
                              onClick={() =>
                                setItemComboItems((prev) => [
                                  ...prev,
                                  { name: '', quantity: 1 },
                                ])
                              }
                              className="h-7 px-2.5 rounded-lg border border-amber-300 bg-white text-[11px] font-semibold text-amber-900 hover:bg-amber-100/70 inline-flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" />
                              Add Item
                            </button>
                          </div>

                          {itemComboItems.map((ci, idx) => (
                            <div key={`combo-${idx}`} className="flex items-center gap-2">
                              <select
                                aria-label={`Pick combo item ${idx + 1}`}
                                value={ci.menuItemId || ''}
                                onChange={(e) => {
                                  const picked = comboMenuCandidates.find(
                                    (m) => m.id === e.target.value
                                  );
                                  setItemComboItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? picked
                                          ? {
                                              ...row,
                                              menuItemId: picked.id,
                                              name: picked.name,
                                            }
                                          : { ...row, menuItemId: undefined }
                                        : row
                                    )
                                  );
                                }}
                                className="w-36 h-9 px-2 rounded-lg border border-amber-200 bg-white text-[11px] text-slate-800 shrink-0"
                              >
                                <option value="">Custom item...</option>
                                {comboMenuCandidates.map((cand) => (
                                  <option key={cand.id} value={cand.id}>
                                    {cand.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={ci.name}
                                onChange={(e) =>
                                  setItemComboItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, name: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="Item name"
                                aria-label={`Combo item ${idx + 1} name`}
                                className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-amber-200 bg-white text-xs text-slate-900"
                              />
                              <input
                                type="number"
                                min="1"
                                max="50"
                                step="1"
                                value={ci.quantity}
                                onChange={(e) =>
                                  setItemComboItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? {
                                            ...row,
                                            quantity: Math.max(1, Number(e.target.value) || 1),
                                          }
                                        : row
                                    )
                                  )
                                }
                                aria-label={`Combo item ${idx + 1} quantity`}
                                className="w-16 h-9 px-2 rounded-lg border border-amber-200 bg-white text-xs font-mono tabular-nums text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setItemComboItems((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                aria-label={`Remove combo item ${idx + 1}`}
                                className="h-9 w-9 rounded-lg border border-amber-200 bg-white text-slate-500 hover:text-rose-600 inline-flex items-center justify-center shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Variants Editor */}
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-semibold text-slate-900">
                          Variants / Portions (Optional)
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          e.g. Half (₹180), Full (₹320)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setItemVariants((prev) => [...prev, { name: '', price: Number(itemPrice) || 199 }])
                        }
                        data-testid="add-variant-row-button"
                        className="h-8 px-2.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        Add Variant
                      </button>
                    </div>

                    {itemVariants.map((variant, idx) => (
                      <div key={`var-${idx}`} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={variant.name}
                          onChange={(e) =>
                            setItemVariants((prev) =>
                              prev.map((v, i) => (i === idx ? { ...v, name: e.target.value } : v))
                            )
                          }
                          placeholder="Variant name (e.g. Half)"
                          aria-label={`Variant ${idx + 1} name`}
                          className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900"
                        />
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={variant.price}
                          onChange={(e) =>
                            setItemVariants((prev) =>
                              prev.map((v, i) =>
                                i === idx ? { ...v, price: Number(e.target.value) } : v
                              )
                            )
                          }
                          placeholder="₹"
                          aria-label={`Variant ${idx + 1} price`}
                          className="w-24 h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono tabular-nums text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setItemVariants((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove variant ${idx + 1}`}
                          className="h-9 w-9 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 inline-flex items-center justify-center shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add-ons Editor */}
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-semibold text-slate-900">
                          Add-ons &amp; Extras (Optional)
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          e.g. Extra Cheese (+₹40), Garlic Dip (+₹25)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setItemAddons((prev) => [...prev, { name: '', price: 40 }])
                        }
                        data-testid="add-addon-row-button"
                        className="h-8 px-2.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        Add Add-on
                      </button>
                    </div>

                    {itemAddons.map((addon, idx) => (
                      <div key={`addon-${idx}`} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={addon.name}
                          onChange={(e) =>
                            setItemAddons((prev) =>
                              prev.map((a, i) => (i === idx ? { ...a, name: e.target.value } : a))
                            )
                          }
                          placeholder="Add-on name (e.g. Extra Cheese)"
                          aria-label={`Add-on ${idx + 1} name`}
                          className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900"
                        />
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={addon.price}
                          onChange={(e) =>
                            setItemAddons((prev) =>
                              prev.map((a, i) =>
                                i === idx ? { ...a, price: Number(e.target.value) } : a
                              )
                            )
                          }
                          placeholder="₹"
                          aria-label={`Add-on ${idx + 1} price`}
                          className="w-24 h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono tabular-nums text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setItemAddons((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove add-on ${idx + 1}`}
                          className="h-9 w-9 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 inline-flex items-center justify-center shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="pt-3 border-t border-slate-100 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-900">
                  Dynamic options (Dietary Tags, Allergens, Spice Level, Combos, Variants &amp; Add-ons) are hidden while Smart Dynamic Menu is OFF. Saved settings are preserved automatically on save.
                </div>
              )}

            </form>

            <div className="shrink-0 border-t border-zinc-200/80 bg-zinc-50/90 px-6 py-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="h-10 px-4 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="dish-modal-form"
                className="h-10 px-5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 shadow-xs transition-colors"
              >
                {editingItem ? 'Save Dish' : 'Add Dish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 shadow-xl space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Delete {deleteTarget.type === 'category' ? 'category' : 'dish'}?
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {deleteTarget.type === 'category'
                  ? `Removing "${deleteTarget.name}" will also remove dishes inside this category.`
                  : `"${deleteTarget.name}" will be removed immediately from your storefront menu.`}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (deleteTarget.type === 'category') {
                    onDeleteCategory(deleteTarget.id);
                    if (selectedCategoryId === deleteTarget.id) {
                      setSelectedCategoryId('all');
                    }
                  } else {
                    onDeleteMenuItem(deleteTarget.id);
                  }
                  setDeleteTarget(null);
                }}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Bulk CSV Menu Importer Modal */}
      {csvModalOpen && (
        <CsvMenuImportModal
          restaurant={restaurant}
          existingCategories={sortedCategories}
          onClose={() => setCsvModalOpen(false)}
          onConfirmImport={onBulkImportMenu}
        />
      )}
      </div>
    </div>
  );
}
