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
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import {
  FoodTypeBadge,
  ImageUploadField,
  SafeFoodImage,
} from '@/src/components/shared/FoodIndicators';
import { CsvMenuImportModal } from '@/src/components/owner/CsvMenuImportModal';
import type {
  BulkMenuImportItem,
  Category,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Restaurant,
} from '@/src/types';

interface MenuManagerProps {
  restaurant: Restaurant;
  categories: Category[];
  menuItems: MenuItem[];
  cloudMode?: boolean;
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

    const cleanVariants = itemVariants
      .map((v) => ({ name: v.name.trim(), price: Number(v.price) }))
      .filter((v) => v.name && Number.isFinite(v.price) && v.price > 0);
    const cleanAddons = itemAddons
      .map((a) => ({ name: a.name.trim(), price: Number(a.price) }))
      .filter((a) => a.name && Number.isFinite(a.price) && a.price >= 0);

    const payload = {
      name: trimmedName,
      description: itemDesc.trim(),
      price: parsedPrice,
      categoryId: itemCategoryId,
      imageUrl: itemImageUrl.trim(),
      isVeg: itemIsVeg,
      inStock: itemInStock,
      variants: cleanVariants.length > 0 ? cleanVariants : undefined,
      addons: cleanAddons.length > 0 ? cleanAddons : undefined,
    };

    if (editingItem) {
      onUpdateMenuItem(editingItem.id, payload);
    } else {
      onCreateMenuItem(payload);
    }
    setItemModalOpen(false);
  };

  return (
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
                    <div className="flex items-center gap-2">
                      <FoodTypeBadge isVeg={item.isVeg} size="sm" />
                      <h3
                        className={`text-sm font-semibold truncate ${
                          item.inStock ? 'text-zinc-900' : 'text-zinc-500'
                        }`}
                      >
                        {item.name}
                      </h3>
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
                      {(item.variants?.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span className="text-zinc-600 font-medium tabular-nums">
                            {item.variants!.length} {item.variants!.length === 1 ? 'variant' : 'variants'}
                          </span>
                        </>
                      )}
                      {(item.addons?.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span className="text-zinc-600 font-medium tabular-nums">
                            {item.addons!.length} {item.addons!.length === 1 ? 'add-on' : 'add-ons'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-[80px] sm:pl-0">
                  <button
                    type="button"
                    onClick={() => onUpdateMenuItem(item.id, { inStock: !item.inStock })}
                    aria-label={
                      item.inStock
                        ? `Mark ${item.name} out of stock`
                        : `Mark ${item.name} in stock`
                    }
                    className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      item.inStock
                        ? 'border-emerald-200/80 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border-zinc-200/80 bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                    }`}
                  >
                    {item.inStock ? 'In Stock' : 'Out of Stock'}
                  </button>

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

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">Availability</span>
                  <button
                    type="button"
                    onClick={() => setItemInStock((v) => !v)}
                    className={`w-full h-10 px-3 rounded-lg border text-xs font-medium transition-colors ${
                      itemInStock
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-300 bg-slate-100 text-slate-700'
                    }`}
                  >
                    {itemInStock ? 'In Stock (Orderable)' : 'Out of Stock'}
                  </button>
                </div>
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
  );
}
