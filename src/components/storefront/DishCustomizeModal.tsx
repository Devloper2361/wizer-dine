'use client';

import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Plus, Minus, Check, StickyNote } from 'lucide-react';
import { formatINR, getContrastTextColor, hexToRgba } from '@/src/lib/billing';
import { computeCustomizedUnitPrice } from '@/src/lib/growth';
import { FoodTypeBadge, SafeFoodImage } from '@/src/components/shared/FoodIndicators';
import type { MenuItem, MenuItemAddon, MenuItemVariant } from '@/src/types';

interface DishCustomizeModalProps {
  item: MenuItem | null;
  accentColor: string;
  onClose: () => void;
  onConfirm: (payload: {
    item: MenuItem;
    unitPrice: number;
    qty: number;
    selectedVariant?: MenuItemVariant;
    selectedAddons?: MenuItemAddon[];
    cookingNote?: string;
  }) => void;
}

const QUICK_COOKING_NOTES = [
  'Jain / No Onion-Garlic',
  'Less Spicy',
  'Extra Spicy',
  'Less Oil',
  'Extra Crisp',
];

function DishCustomizeModalContent({
  item,
  accentColor,
  onClose,
  onConfirm,
}: Omit<DishCustomizeModalProps, 'item'> & { item: MenuItem }) {
  const variants = useMemo(() => item.variants ?? [], [item.variants]);
  const addons = useMemo(() => item.addons ?? [], [item.addons]);

  const [selectedVariantName, setSelectedVariantName] = useState<string>(
    variants[0]?.name || ''
  );
  const [selectedAddonNames, setSelectedAddonNames] = useState<string[]>([]);
  const [cookingNote, setCookingNote] = useState('');
  const [qty, setQty] = useState(1);

  const selectedVariant = useMemo(
    () => variants.find((v) => v.name === selectedVariantName),
    [variants, selectedVariantName]
  );

  const selectedAddons = useMemo(
    () => addons.filter((a) => selectedAddonNames.includes(a.name)),
    [addons, selectedAddonNames]
  );

  const unitPrice = useMemo(
    () => computeCustomizedUnitPrice(item.price, selectedVariant, selectedAddons),
    [item.price, selectedVariant, selectedAddons]
  );

  const totalPrice = unitPrice * qty;
  const accentFg = getContrastTextColor(accentColor);

  const toggleAddon = (name: string) => {
    setSelectedAddonNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const applyQuickNote = (note: string) => {
    setCookingNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return note;
      if (trimmed.toLowerCase().includes(note.toLowerCase())) return prev;
      return `${trimmed}, ${note}`.slice(0, 120);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      item,
      unitPrice,
      qty,
      selectedVariant,
      selectedAddons: selectedAddons.length > 0 ? selectedAddons : undefined,
      cookingNote: cookingNote.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-dish-title"
      data-testid="dish-customize-modal"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        className="absolute inset-0 bg-zinc-950/50 backdrop-blur-[2px]"
      />

      <motion.form
        onSubmit={handleSubmit}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 32, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        className="relative z-10 w-full sm:max-w-lg max-h-[90vh] bg-[#FAF9F6] rounded-t-3xl sm:rounded-3xl border border-stone-200/80 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Drag Handle (mobile sheet cue) */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-white shrink-0">
          <span className="w-10 h-1 rounded-full bg-stone-200" aria-hidden="true" />
        </div>

        {/* Dish Header */}
        <div className="px-5 py-4 bg-white border-b border-stone-200/80 flex items-start gap-3.5 shrink-0">
          <div className="w-14 h-14 rounded-2xl overflow-hidden border border-stone-200/70 bg-stone-100 shrink-0">
            <SafeFoodImage
              src={item.imageUrl}
              alt={item.name}
              accentColor={accentColor}
              compact
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-0.5">
              <FoodTypeBadge isVeg={item.isVeg} size="sm" />
              <span className="text-[11px] font-medium text-stone-500">
                Customize Dish
              </span>
            </div>
            <h2
              id="customize-dish-title"
              className="text-base font-bold text-zinc-900 leading-snug"
            >
              {item.name}
            </h2>
            {item.description && (
              <p className="text-xs text-stone-500 line-clamp-2 mt-0.5 leading-relaxed">
                {item.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization modal"
            className="w-9 h-9 rounded-xl text-stone-400 hover:text-zinc-900 hover:bg-stone-100 inline-flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Customization Options */}
        <div className="flex-1 overflow-y-auto max-h-[70vh] p-6 space-y-5">
          {/* Variant Radio Selector */}
          {variants.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-zinc-900">Choose Portion / Variant</h3>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10px] font-semibold text-stone-600">
                  Required
                </span>
              </div>
              <div className="bg-white rounded-2xl border border-stone-200/80 divide-y divide-stone-100 overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                {variants.map((variant) => {
                  const selected = selectedVariantName === variant.name;
                  return (
                    <button
                      key={variant.name}
                      type="button"
                      onClick={() => setSelectedVariantName(variant.name)}
                      role="radio"
                      aria-checked={selected}
                      data-testid={`variant-option-${variant.name.toLowerCase().replace(/\s+/g, '-')}`}
                      className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            selected ? 'border-transparent' : 'border-stone-300'
                          }`}
                          style={selected ? { borderColor: accentColor } : undefined}
                        >
                          {selected && (
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: accentColor }}
                            />
                          )}
                        </span>
                        <span
                          className={`text-sm truncate ${
                            selected ? 'font-bold text-zinc-900' : 'font-medium text-stone-700'
                          }`}
                        >
                          {variant.name}
                        </span>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-zinc-900 shrink-0">
                        {formatINR(variant.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Add-ons Checkboxes */}
          {addons.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-zinc-900">Add-ons &amp; Extras</h3>
                <span className="text-[11px] font-medium text-stone-400">Optional</span>
              </div>
              <div className="bg-white rounded-2xl border border-stone-200/80 divide-y divide-stone-100 overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                {addons.map((addon) => {
                  const checked = selectedAddonNames.includes(addon.name);
                  return (
                    <button
                      key={addon.name}
                      type="button"
                      onClick={() => toggleAddon(addon.name)}
                      role="checkbox"
                      aria-checked={checked}
                      data-testid={`addon-option-${addon.name.toLowerCase().replace(/\s+/g, '-')}`}
                      className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked ? 'border-transparent text-white' : 'border-stone-300 bg-white'
                          }`}
                          style={checked ? { backgroundColor: accentColor } : undefined}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span
                          className={`text-sm truncate ${
                            checked ? 'font-semibold text-zinc-900' : 'font-medium text-stone-700'
                          }`}
                        >
                          {addon.name}
                        </span>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-stone-700 shrink-0">
                        +{formatINR(addon.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Cooking Instructions */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="dish-cooking-note"
                className="text-xs font-bold text-zinc-900 inline-flex items-center gap-1.5"
              >
                <StickyNote className="w-3.5 h-3.5 text-stone-400" />
                Cooking Instructions
              </label>
              <span className="text-[11px] text-stone-400 tabular-nums">
                {cookingNote.length}/120
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_COOKING_NOTES.map((note) => {
                const active = cookingNote.toLowerCase().includes(note.toLowerCase());
                return (
                  <button
                    key={note}
                    type="button"
                    onClick={() => applyQuickNote(note)}
                    className="h-8 px-3 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: hexToRgba(accentColor, 0.1),
                            borderColor: hexToRgba(accentColor, 0.35),
                            color: accentColor,
                          }
                        : {
                            backgroundColor: '#FFFFFF',
                            borderColor: 'rgba(231,229,228,0.9)',
                            color: '#57534E',
                          }
                    }
                  >
                    + {note}
                  </button>
                );
              })}
            </div>

            <textarea
              id="dish-cooking-note"
              rows={2}
              maxLength={120}
              value={cookingNote}
              onChange={(e) => setCookingNote(e.target.value)}
              placeholder='e.g. "Jain / No Onion-Garlic", "Less spicy", "Send extra chutney"'
              data-testid="cooking-note-input"
              className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200/80 bg-white text-xs text-zinc-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 resize-none shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
            />
          </section>
        </div>

        {/* Sticky Footer: Qty Stepper + Add to Cart CTA */}
        <div
          className="px-6 py-4 bg-zinc-50/90 border-t border-zinc-200/80 flex items-center gap-3 shrink-0"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-center border border-stone-200/80 bg-stone-50 rounded-2xl h-12 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="w-10 h-full flex items-center justify-center text-stone-700 hover:bg-stone-100 transition-colors"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center text-sm font-bold tabular-nums text-zinc-900">
              {qty}
            </span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(20, q + 1))}
              aria-label="Increase quantity"
              className="w-10 h-full flex items-center justify-center text-stone-700 hover:bg-stone-100 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="submit"
            data-testid="confirm-customize-add-button"
            className="flex-1 h-12 px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(0,0,0,0.12)] transition-all hover:opacity-95 active:scale-[0.99] whitespace-nowrap"
            style={{ backgroundColor: accentColor, color: accentFg }}
          >
            <span>Add to Cart</span>
            <span aria-hidden="true" className="opacity-60">·</span>
            <span className="tabular-nums">{formatINR(totalPrice)}</span>
          </button>
        </div>
      </motion.form>
    </div>
  );
}

export function DishCustomizeModal({
  item,
  accentColor,
  onClose,
  onConfirm,
}: DishCustomizeModalProps) {
  return (
    <AnimatePresence>
      {item && (
        <DishCustomizeModalContent
          key={item.id}
          item={item}
          accentColor={accentColor}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    </AnimatePresence>
  );
}
