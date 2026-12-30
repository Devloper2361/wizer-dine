'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Minus, ShoppingBag, ArrowRight, Utensils, QrCode } from 'lucide-react';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import { formatINR } from '@/src/lib/billing';

interface PreviewDish {
  id: string;
  name: string;
  desc: string;
  price: number;
  isVeg: boolean;
}

interface PreviewStore {
  id: string;
  name: string;
  shortLabel: string;
  tagline: string;
  slug: string;
  table: string;
  color: string;
  banner: string;
  upiId: string;
  dishes: PreviewDish[];
}

const PREVIEW_STORES: PreviewStore[] = [
  {
    id: 'spice',
    name: 'Spice Route Kitchen',
    shortLabel: 'Spice Route',
    tagline: 'Royal North Indian curries & charcoal tandoor',
    slug: 'spice-route',
    table: '5',
    color: '#C2410C',
    banner:
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1400&q=80',
    upiId: 'demo.spiceroute@upi',
    dishes: [
      {
        id: 'sr_tikka',
        name: 'Paneer Tikka',
        desc: 'Chargrilled cottage cheese with peppers & mint chutney',
        price: 265,
        isVeg: true,
      },
      {
        id: 'sr_butter_chicken',
        name: 'Butter Chicken',
        desc: 'Tandoori chicken simmered in velvety tomato-butter gravy',
        price: 365,
        isVeg: false,
      },
      {
        id: 'sr_naan',
        name: 'Garlic Butter Naan',
        desc: 'Tandoor-baked leavened flatbread brushed with ghee',
        price: 69,
        isVeg: true,
      },
    ],
  },
  {
    id: 'brew',
    name: 'Brew & Crumb Café',
    shortLabel: 'Brew & Crumb',
    tagline: 'Chikmagalur espresso & French bakes',
    slug: 'brew-and-crumb',
    table: '3',
    color: '#92400E',
    banner:
      'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1400&q=80',
    upiId: 'demo.brewandcrumb@upi',
    dishes: [
      {
        id: 'bc_coldcoffee',
        name: 'Thick Cold Coffee',
        desc: 'Chilled Chikmagalur espresso blended silky smooth',
        price: 210,
        isVeg: true,
      },
      {
        id: 'bc_burger',
        name: 'Crispy Paneer Burger',
        desc: 'Spiced cottage cheese patty in toasted brioche bun',
        price: 235,
        isVeg: true,
      },
      {
        id: 'bc_brownie',
        name: 'Dark Chocolate Brownie',
        desc: 'Warm dark chocolate brownie with vanilla scoop',
        price: 175,
        isVeg: true,
      },
    ],
  },
  {
    id: 'nizam',
    name: "Nizam's Royal Biryani",
    shortLabel: "Nizam's",
    tagline: 'Kachchi dum biryani in copper handis',
    slug: 'nizams-biryani',
    table: '3',
    color: '#065F46',
    banner:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=80',
    upiId: 'demo.nizamsbiryani@upi',
    dishes: [
      {
        id: 'nb_dum_biryani',
        name: 'Hyderabadi Chicken Dum Biryani',
        desc: 'Saffron-infused basmati slow-cooked with mirchi ka salan',
        price: 329,
        isVeg: false,
      },
      {
        id: 'nb_subz',
        name: 'Subz Zafrani Dum Biryani',
        desc: 'Garden vegetables & paneer layered with aromatic rice',
        price: 269,
        isVeg: true,
      },
      {
        id: 'nb_tukda',
        name: 'Shahi Tukda',
        desc: 'Ghee-toasted bread soaked in saffron rabri & nuts',
        price: 149,
        isVeg: true,
      },
    ],
  },
];

export function HeroPhonePreview() {
  const [activeStoreId, setActiveStoreId] = useState<string>('spice');
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({
    sr_tikka: 1,
    sr_butter_chicken: 1,
    bc_coldcoffee: 1,
    nb_dum_biryani: 1,
  });

  const store = useMemo(
    () => PREVIEW_STORES.find((s) => s.id === activeStoreId) || PREVIEW_STORES[0],
    [activeStoreId]
  );

  const adjustQty = (dishId: string, delta: number) => {
    setQtyMap((prev) => {
      const next = Math.max(0, (prev[dishId] || 0) + delta);
      return { ...prev, [dishId]: next };
    });
  };

  const cartSummary = useMemo(() => {
    let items = 0;
    let total = 0;
    for (const d of store.dishes) {
      const q = qtyMap[d.id] || 0;
      items += q;
      total += q * d.price;
    }
    return { items, total };
  }, [store, qtyMap]);

  return (
    <div className="flex flex-col items-center lg:items-end gap-4">
      {/* Store Switcher Pill */}
      <div
        className="inline-flex items-center p-1 rounded-full bg-white/10 border border-white/15 backdrop-blur-md"
        role="group"
        aria-label="Preview storefront theme"
      >
        {PREVIEW_STORES.map((s) => {
          const active = s.id === activeStoreId;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveStoreId(s.id)}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition-all duration-200 whitespace-nowrap ${
                active
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {s.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Realistic Sleek Phone Frame */}
      <div className="w-full max-w-[332px] rounded-[36px] bg-zinc-950 p-2.5 shadow-[0_28px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/15">
        <div className="rounded-[28px] overflow-hidden bg-[#FAF9F6] text-zinc-900 flex flex-col">
          {/* Status bar / Dynamic Island */}
          <div className="relative h-7 bg-zinc-950 text-white flex items-center justify-between px-5 text-[10px] font-medium">
            <span>9:41</span>
            <span className="w-16 h-4 rounded-full bg-black border border-white/10" aria-hidden="true" />
            <span className="font-mono opacity-80">5G</span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={store.id}
              initial={{ opacity: 0.2, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0.2 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col"
            >
              {/* Hero Banner */}
              <div className="relative h-36 overflow-hidden rounded-b-2xl bg-zinc-900">
                <img
                  src={store.banner}
                  alt={`${store.name} preview banner`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />

                <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold bg-white/95 text-zinc-900">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Open Now
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold bg-white/95 text-zinc-900">
                    <Utensils className="w-2.5 h-2.5" style={{ color: store.color }} />
                    Table {store.table}
                  </span>
                </div>

                <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                  <div className="text-base font-bold leading-tight">{store.name}</div>
                  <div className="text-[10px] text-white/85 truncate mt-0.5">
                    {store.tagline}
                  </div>
                </div>
              </div>

              {/* Menu Rows */}
              <div className="p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Popular Dishes
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <QrCode className="w-2.5 h-2.5" />
                    0% UPI Fee
                  </span>
                </div>

                {store.dishes.map((dish) => {
                  const qty = qtyMap[dish.id] || 0;
                  return (
                    <div
                      key={dish.id}
                      className="bg-white border border-stone-200/80 rounded-xl p-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.03)] flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <FoodTypeBadge isVeg={dish.isVeg} size="sm" />
                          <span className="text-[11px] font-bold text-zinc-900 truncate">
                            {dish.name}
                          </span>
                        </div>
                        <p className="text-[10px] text-stone-500 truncate mt-0.5">
                          {dish.desc}
                        </p>
                        <p className="text-[11px] font-bold text-zinc-900 tabular-nums mt-1">
                          {formatINR(dish.price)}
                        </p>
                      </div>

                      {qty > 0 ? (
                        <div
                          className="h-7 w-[68px] rounded-full flex items-center justify-between px-1 text-white shrink-0 shadow-xs"
                          style={{ backgroundColor: store.color }}
                        >
                          <button
                            type="button"
                            onClick={() => adjustQty(dish.id, -1)}
                            aria-label={`Remove ${dish.name}`}
                            className="w-5 h-5 flex items-center justify-center rounded-full hover:bg-black/15"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="text-[10px] font-bold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => adjustQty(dish.id, 1)}
                            aria-label={`Add more ${dish.name}`}
                            className="w-5 h-5 flex items-center justify-center rounded-full hover:bg-black/15"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => adjustQty(dish.id, 1)}
                          className="h-7 px-3 rounded-full bg-white border text-[10px] font-bold shrink-0 transition-colors hover:bg-stone-50"
                          style={{ borderColor: store.color, color: store.color }}
                        >
                          ADD
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Floating Pill CTA inside phone */}
              <div className="px-3 pb-3.5 pt-1">
                <Link
                  href={`/r/${store.slug}`}
                  className="w-full h-11 px-4 rounded-full text-white text-[11px] font-bold flex items-center justify-between shadow-[0_8px_20px_rgba(0,0,0,0.18)] transition-opacity hover:opacity-95"
                  style={{ backgroundColor: store.color }}
                >
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    {cartSummary.items > 0
                      ? `${cartSummary.items} items | ${formatINR(cartSummary.total)}`
                      : `Explore /r/${store.slug}`}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    Open Live
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </Link>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
