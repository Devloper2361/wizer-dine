import { generatePickupSlots } from '@/src/lib/pickupSlots';
import { DEMO_STAFF_PIN_HASHES } from '@/src/lib/staffRbacShared';
import type {
  Allergen,
  DietaryTag,
  MenuItem,
  PlatformData,
  SpiceLevel,
} from '@/src/types';

type DynamicMeta = {
  dietaryTags: DietaryTag[];
  allergens: Allergen[];
  spiceLevel: SpiceLevel;
};

const SEED_DYNAMIC_MENU_META: Record<string, DynamicMeta> = {
  // Spice Route Kitchen
  item_sr_paneer_tikka: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_sr_malai_chaap: { dietaryTags: ['veg'], allergens: ['dairy', 'nuts', 'soy'], spiceLevel: 'mild' },
  item_sr_chicken_tikka: { dietaryTags: ['non_veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_sr_paneer_bm: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy', 'nuts'], spiceLevel: 'mild' },
  item_sr_butter_chicken: { dietaryTags: ['non_veg', 'gluten_free'], allergens: ['dairy', 'nuts'], spiceLevel: 'mild' },
  item_sr_kadhai_paneer: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'spicy' },
  item_sr_dal_makhani: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'mild' },
  item_sr_jeera_rice: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'none' },
  item_sr_butter_naan: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy'], spiceLevel: 'none' },
  item_sr_garlic_naan: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy'], spiceLevel: 'none' },
  item_sr_tandoori_roti: { dietaryTags: ['veg', 'vegan', 'jain'], allergens: ['gluten'], spiceLevel: 'none' },
  item_sr_laccha_paratha: { dietaryTags: ['veg', 'jain'], allergens: ['gluten', 'dairy'], spiceLevel: 'none' },
  item_sr_mango_lassi: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy', 'nuts'], spiceLevel: 'none' },
  item_sr_masala_chaas: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'mild' },
  item_sr_gulab_jamun: { dietaryTags: ['veg', 'jain'], allergens: ['dairy', 'gluten', 'nuts'], spiceLevel: 'none' },
  item_sr_rasmalai: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy', 'nuts'], spiceLevel: 'none' },

  // Brew & Crumb Café
  item_bc_cappuccino: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'none' },
  item_bc_hazelnut_latte: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy', 'nuts'], spiceLevel: 'none' },
  item_bc_espresso_tonic: { dietaryTags: ['veg', 'vegan', 'gluten_free'], allergens: [], spiceLevel: 'none' },
  item_bc_iced_americano: { dietaryTags: ['veg', 'vegan', 'jain', 'gluten_free'], allergens: [], spiceLevel: 'none' },
  item_bc_cold_coffee: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'none' },
  item_bc_choco_shake: { dietaryTags: ['veg'], allergens: ['dairy', 'gluten', 'soy'], spiceLevel: 'none' },
  item_bc_bombay_sandwich: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy'], spiceLevel: 'medium' },
  item_bc_paneer_burger: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy', 'sesame'], spiceLevel: 'medium' },
  item_bc_alfredo: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy'], spiceLevel: 'mild' },
  item_bc_arrabbiata: { dietaryTags: ['veg', 'vegan'], allergens: ['gluten'], spiceLevel: 'spicy' },
  item_bc_garlic_bread: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy'], spiceLevel: 'mild' },
  item_bc_peri_fries: { dietaryTags: ['veg', 'vegan', 'gluten_free'], allergens: [], spiceLevel: 'spicy' },
  item_bc_croissant: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy'], spiceLevel: 'none' },
  item_bc_brownie: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy', 'nuts'], spiceLevel: 'none' },
  item_bc_biscoff_cheesecake: { dietaryTags: ['veg'], allergens: ['gluten', 'dairy', 'soy'], spiceLevel: 'none' },

  // Nizam's Royal Biryani
  item_nb_chicken_dum: { dietaryTags: ['non_veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_nb_mutton_dum: { dietaryTags: ['non_veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_nb_subz_dum: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_nb_egg_dum: { dietaryTags: ['egg', 'gluten_free'], allergens: ['egg', 'dairy'], spiceLevel: 'medium' },
  item_nb_fry_piece: { dietaryTags: ['non_veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'spicy' },
  item_nb_paneer_biryani: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_nb_chicken_handi: { dietaryTags: ['non_veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_nb_veg_handi: { dietaryTags: ['veg', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'medium' },
  item_nb_chicken_65: { dietaryTags: ['non_veg'], allergens: ['egg', 'dairy', 'gluten'], spiceLevel: 'spicy' },
  item_nb_galouti: { dietaryTags: ['non_veg'], allergens: ['nuts', 'dairy', 'gluten'], spiceLevel: 'medium' },
  item_nb_paneer_65: { dietaryTags: ['veg'], allergens: ['dairy', 'gluten'], spiceLevel: 'spicy' },
  item_nb_salan: { dietaryTags: ['veg', 'vegan', 'gluten_free'], allergens: ['nuts', 'sesame'], spiceLevel: 'medium' },
  item_nb_raita: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy'], spiceLevel: 'none' },
  item_nb_masala_eggs: { dietaryTags: ['egg', 'gluten_free'], allergens: ['egg'], spiceLevel: 'medium' },
  item_nb_rose_lassi: { dietaryTags: ['veg', 'jain', 'gluten_free'], allergens: ['dairy', 'nuts'], spiceLevel: 'none' },
  item_nb_shahi_tukda: { dietaryTags: ['veg'], allergens: ['dairy', 'gluten', 'nuts'], spiceLevel: 'none' },
  item_nb_double_meetha: { dietaryTags: ['veg'], allergens: ['dairy', 'gluten', 'nuts'], spiceLevel: 'none' },
};

const SEED_COMBO_ITEMS: MenuItem[] = [
  // Spice Route Kitchen (2 combos)
  {
    id: 'item_sr_combo_paneer_thali',
    restaurantId: 'rest_spice_route',
    categoryId: 'cat_sr_curries',
    name: 'Royal Paneer Thali Combo',
    description: 'Complete vegetarian feast pairing Paneer Butter Masala with Garlic Naan and chilled Kesar Mango Lassi.',
    price: 399,
    compareAtPrice: 493,
    imageUrl: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
    isVeg: true,
    inStock: true,
    isCombo: true,
    dietaryTags: ['veg'],
    allergens: ['dairy', 'gluten', 'nuts'],
    spiceLevel: 'mild',
    comboItems: [
      { menuItemId: 'item_sr_paneer_bm', name: 'Paneer Butter Masala', quantity: 1 },
      { menuItemId: 'item_sr_garlic_naan', name: 'Garlic Butter Naan', quantity: 1 },
      { menuItemId: 'item_sr_mango_lassi', name: 'Kesar Mango Lassi', quantity: 1 },
    ],
  },
  {
    id: 'item_sr_combo_tandoori_duo',
    restaurantId: 'rest_spice_route',
    categoryId: 'cat_sr_starters',
    name: 'Tandoori Dinner For Two',
    description: 'Smoky Chicken Tikka paired with creamy Butter Chicken and 2 Tandoori Rotis — ideal for sharing.',
    price: 599,
    compareAtPrice: 750,
    imageUrl: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
    isVeg: false,
    inStock: true,
    isCombo: true,
    dietaryTags: ['non_veg'],
    allergens: ['dairy', 'gluten', 'nuts'],
    spiceLevel: 'medium',
    comboItems: [
      { menuItemId: 'item_sr_chicken_tikka', name: 'Chicken Tikka', quantity: 1 },
      { menuItemId: 'item_sr_butter_chicken', name: 'Butter Chicken', quantity: 1 },
      { menuItemId: 'item_sr_tandoori_roti', name: 'Tandoori Roti', quantity: 2 },
    ],
  },
  // Brew & Crumb Café (2 combos)
  {
    id: 'item_bc_combo_morning',
    restaurantId: 'rest_brew_crumb',
    categoryId: 'cat_bc_hot_coffee',
    name: 'Morning Brew & Bake Combo',
    description: 'Double-shot Classic Cappuccino with a warm flaky French Butter Croissant at café-bundle savings.',
    price: 299,
    compareAtPrice: 360,
    imageUrl: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80',
    isVeg: true,
    inStock: true,
    isCombo: true,
    dietaryTags: ['veg'],
    allergens: ['dairy', 'gluten'],
    spiceLevel: 'none',
    comboItems: [
      { menuItemId: 'item_bc_cappuccino', name: 'Classic Cappuccino', quantity: 1 },
      { menuItemId: 'item_bc_croissant', name: 'Butter Croissant', quantity: 1 },
    ],
  },
  {
    id: 'item_bc_combo_pasta_duo',
    restaurantId: 'rest_brew_crumb',
    categoryId: 'cat_bc_pasta',
    name: 'Italian Cafe Lunch Combo',
    description: 'Fiery Penne Arrabbiata paired with crispy Peri-Peri Fries and a chilled Iced Americano.',
    price: 449,
    compareAtPrice: 545,
    imageUrl: 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80',
    isVeg: true,
    inStock: true,
    isCombo: true,
    dietaryTags: ['veg', 'vegan'],
    allergens: ['gluten'],
    spiceLevel: 'spicy',
    comboItems: [
      { menuItemId: 'item_bc_arrabbiata', name: 'Penne Arrabbiata', quantity: 1 },
      { menuItemId: 'item_bc_peri_fries', name: 'Peri-Peri Fries', quantity: 1 },
      { menuItemId: 'item_bc_iced_americano', name: 'Iced Americano', quantity: 1 },
    ],
  },
  // Nizam's Royal Biryani (2 combos)
  {
    id: 'item_nb_combo_meal_box',
    restaurantId: 'rest_nizams_biryani',
    categoryId: 'cat_nb_dum',
    name: 'Nizam Solo Biryani Box',
    description: 'Single-serve Hyderabadi Chicken Dum Biryani with Mirchi Ka Salan, Burhani Raita, and Rose Lassi.',
    price: 399,
    compareAtPrice: 495,
    imageUrl: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
    isVeg: false,
    inStock: true,
    isCombo: true,
    dietaryTags: ['non_veg', 'gluten_free'],
    allergens: ['dairy', 'nuts', 'sesame'],
    spiceLevel: 'medium',
    comboItems: [
      { menuItemId: 'item_nb_chicken_dum', name: 'Chicken Dum Biryani', quantity: 1 },
      { menuItemId: 'item_nb_salan', name: 'Mirchi Ka Salan', quantity: 1 },
      { menuItemId: 'item_nb_raita', name: 'Burhani Raita', quantity: 1 },
      { menuItemId: 'item_nb_rose_lassi', name: 'Rose Lassi', quantity: 1 },
    ],
  },
  {
    id: 'item_nb_combo_family_handi',
    restaurantId: 'rest_nizams_biryani',
    categoryId: 'cat_nb_handi',
    name: 'Royal Family Handi Feast',
    description: 'Sealed Chicken Handi Biryani served with crispy Chicken 65 and warm Shahi Tukda for the table.',
    price: 999,
    compareAtPrice: 1215,
    imageUrl: 'https://images.unsplash.com/photo-1633945274405-b6c8069047b0?auto=format&fit=crop&w=800&q=80',
    isVeg: false,
    inStock: true,
    isCombo: true,
    dietaryTags: ['non_veg'],
    allergens: ['dairy', 'gluten', 'nuts', 'egg'],
    spiceLevel: 'spicy',
    comboItems: [
      { menuItemId: 'item_nb_chicken_handi', name: 'Chicken Handi Biryani', quantity: 1 },
      { menuItemId: 'item_nb_chicken_65', name: 'Chicken 65', quantity: 1 },
      { menuItemId: 'item_nb_shahi_tukda', name: 'Shahi Tukda', quantity: 2 },
    ],
  },
];

export function createSeedData(): PlatformData {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();
  const nowDate = new Date(now);
  const srSlots = generatePickupSlots({
    openingTime: '11:00',
    closingTime: '23:30',
    estimatedPickupMins: 20,
    slotIntervalMins: 30,
    maxDaysAhead: 2,
    now: nowDate,
  });
  const srScheduledFor =
    srSlots[srSlots.length - 1]?.slots[0]?.iso ??
    new Date(now + 4 * 60 * 60 * 1000).toISOString();
  const bcSlots = generatePickupSlots({
    openingTime: '08:30',
    closingTime: '22:30',
    estimatedPickupMins: 15,
    slotIntervalMins: 15,
    maxDaysAhead: 1,
    now: nowDate,
  });
  const bcScheduledFor =
    bcSlots[bcSlots.length - 1]?.slots[0]?.iso ??
    new Date(now + 3 * 60 * 60 * 1000).toISOString();

  const baseData: PlatformData = {
  "restaurants": [
    {
      "id": "rest_spice_route",
      "slug": "spice-route",
      "subdomain": "spice-route",
      "name": "Spice Route Kitchen",
      "tagline": "Royal North Indian curries, charcoal tandoor & slow-cooked dal",
      "logoUrl": "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=400&q=80",
      "bannerUrl": "https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1400&q=80",
      "primaryColor": "#C2410C",
      "phone": "+91 98765 00001",
      "address": "748, 12th Main Road, Indiranagar, Bengaluru 560038",
      "latitude": 12.971891,
      "longitude": 77.641154,
      "isOpen": true,
      "isActive": true,
      "deliveryFee": 40,
      "packagingFee": 25,
      "gstPercent": 5,
      "minOrderAmount": 199,
      "freeDeliveryAbove": 499,
      "estimatedDeliveryMins": 35,
      "serviceablePincodes": [],
      "estimatedPickupMins": 20,
      "allowScheduledPreorders": true,
      "preorderSlotIntervalMins": 30,
      "preorderMaxDaysAhead": 2,
      "pickupInstructions": "Collect from the Express Takeaway counter beside the main reception.",
      "upiId": "demo.spiceroute@upi",
      "upiQrImageUrl": "",
      "paymentModes": {
        "upi_qr": true,
        "pay_at_counter": true,
        "card": true,
        "cod": true
      },
      "allowBillSplit": true,
      "maxBillSplits": 8,
      "paymentGatewayProvider": "demo_card",
      "loyaltyPercent": 5,
      "loyaltyEnabled": true,
      "googleReviewUrl": "https://g.page/r/spice-route-kitchen-demo/review",
      "feedbackPositiveThreshold": 4,
      "feedbackShieldEnabled": true,
      "openingTime": "11:00",
      "closingTime": "23:30",
      "overrideHours": true,
      "gstin": "29DEMO0001A1Z5",
      "fssaiNumber": "11220000000101",
      "receiptPaperSize": "80mm",
      "receiptFooterNote": "DEMO INVOICE · Thank you for dining at Spice Route Kitchen! Visit again.",
      "requireDineInPin": false,
      "dineInPin": "4829",
      "dineInPayAtTable": true,
      "dineInPayAtCounter": true,
      "dineInServiceChargePercent": 0,
      "billingStatus": "active",
      "suspendedReason": "",
      "suspendedAt": null,
      "suspendedBy": "",
      "createdAt": minsAgo(60 * 24 * 45)
    },
    {
      "id": "rest_brew_crumb",
      "slug": "brew-and-crumb",
      "subdomain": "brew-and-crumb",
      "name": "Brew & Crumb Café",
      "tagline": "Specialty Chikmagalur coffee, artisanal sandwiches & French bakes",
      "logoUrl": "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=400&q=80",
      "bannerUrl": "https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1400&q=80",
      "primaryColor": "#92400E",
      "phone": "+91 98765 00002",
      "address": "14, Chapel Road, Bandra West, Mumbai 400050",
      "latitude": 19.054420,
      "longitude": 72.828640,
      "isOpen": true,
      "isActive": true,
      "deliveryFee": 35,
      "packagingFee": 20,
      "gstPercent": 5,
      "minOrderAmount": 150,
      "freeDeliveryAbove": 399,
      "estimatedDeliveryMins": 30,
      "serviceablePincodes": [],
      "estimatedPickupMins": 15,
      "allowScheduledPreorders": true,
      "preorderSlotIntervalMins": 15,
      "preorderMaxDaysAhead": 1,
      "pickupInstructions": "Show your PK-XXXX code at the Espresso Bar pickup ledge.",
      "upiId": "demo.brewandcrumb@upi",
      "upiQrImageUrl": "",
      "paymentModes": {
        "upi_qr": true,
        "pay_at_counter": true,
        "card": true,
        "cod": true
      },
      "allowBillSplit": true,
      "maxBillSplits": 8,
      "paymentGatewayProvider": "demo_card",
      "loyaltyPercent": 5,
      "loyaltyEnabled": true,
      "googleReviewUrl": "https://g.page/r/brew-and-crumb-demo/review",
      "feedbackPositiveThreshold": 4,
      "feedbackShieldEnabled": true,
      "openingTime": "08:30",
      "closingTime": "22:30",
      "overrideHours": true,
      "gstin": "27DEMO0002B1Z2",
      "fssaiNumber": "11520000000202",
      "receiptPaperSize": "80mm",
      "receiptFooterNote": "DEMO INVOICE · Freshly roasted daily. Sip slow & visit again!",
      "requireDineInPin": false,
      "dineInPin": "7315",
      "dineInPayAtTable": true,
      "dineInPayAtCounter": true,
      "dineInServiceChargePercent": 0,
      "billingStatus": "active",
      "suspendedReason": "",
      "suspendedAt": null,
      "suspendedBy": "",
      "createdAt": minsAgo(60 * 24 * 35)
    },
    {
      "id": "rest_nizams_biryani",
      "slug": "nizams-biryani",
      "subdomain": "nizams-biryani",
      "name": "Nizam's Royal Biryani",
      "tagline": "Kachchi dum biryani sealed in copper handis & charcoal kebabs",
      "logoUrl": "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=400&q=80",
      "bannerUrl": "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=80",
      "primaryColor": "#065F46",
      "phone": "+91 98765 00003",
      "address": "Plot 21, Road No. 12, Banjara Hills, Hyderabad 500034",
      "latitude": 17.412627,
      "longitude": 78.448236,
      "isOpen": true,
      "isActive": true,
      "deliveryFee": 40,
      "packagingFee": 30,
      "gstPercent": 5,
      "minOrderAmount": 249,
      "freeDeliveryAbove": 599,
      "estimatedDeliveryMins": 40,
      "serviceablePincodes": [],
      "estimatedPickupMins": 25,
      "allowScheduledPreorders": true,
      "preorderSlotIntervalMins": 30,
      "preorderMaxDaysAhead": 3,
      "pickupInstructions": "Sealed handis are ready at the Valet Pickup Window.",
      "upiId": "demo.nizamsbiryani@upi",
      "upiQrImageUrl": "",
      "paymentModes": {
        "upi_qr": true,
        "pay_at_counter": true,
        "card": true,
        "cod": true
      },
      "allowBillSplit": true,
      "maxBillSplits": 8,
      "paymentGatewayProvider": "demo_card",
      "loyaltyPercent": 5,
      "loyaltyEnabled": true,
      "googleReviewUrl": "https://g.page/r/nizams-royal-biryani-demo/review",
      "feedbackPositiveThreshold": 4,
      "feedbackShieldEnabled": true,
      "openingTime": "12:00",
      "closingTime": "23:59",
      "overrideHours": true,
      "gstin": "36DEMO0003C1Z9",
      "fssaiNumber": "13620000000303",
      "receiptPaperSize": "80mm",
      "receiptFooterNote": "DEMO INVOICE · Royal Hyderabadi flavours crafted fresh per handi.",
      "requireDineInPin": false,
      "dineInPin": "5942",
      "dineInPayAtTable": true,
      "dineInPayAtCounter": true,
      "dineInServiceChargePercent": 0,
      "billingStatus": "active",
      "suspendedReason": "",
      "suspendedAt": null,
      "suspendedBy": "",
      "createdAt": minsAgo(60 * 24 * 30)
    }
  ],
  "categories": [
    {
      "id": "cat_sr_starters",
      "restaurantId": "rest_spice_route",
      "name": "Starters & Tandoor",
      "sortOrder": 1
    },
    {
      "id": "cat_sr_curries",
      "restaurantId": "rest_spice_route",
      "name": "Signature Curries",
      "sortOrder": 2
    },
    {
      "id": "cat_sr_dal_rice",
      "restaurantId": "rest_spice_route",
      "name": "Dal & Rice",
      "sortOrder": 3
    },
    {
      "id": "cat_sr_breads",
      "restaurantId": "rest_spice_route",
      "name": "Indian Breads",
      "sortOrder": 4
    },
    {
      "id": "cat_sr_beverages",
      "restaurantId": "rest_spice_route",
      "name": "Beverages",
      "sortOrder": 5
    },
    {
      "id": "cat_sr_desserts",
      "restaurantId": "rest_spice_route",
      "name": "Desserts",
      "sortOrder": 6
    },
    {
      "id": "cat_bc_hot_coffee",
      "restaurantId": "rest_brew_crumb",
      "name": "Hot Coffee",
      "sortOrder": 1
    },
    {
      "id": "cat_bc_cold_coffee",
      "restaurantId": "rest_brew_crumb",
      "name": "Cold Brew & Shakes",
      "sortOrder": 2
    },
    {
      "id": "cat_bc_sandwiches",
      "restaurantId": "rest_brew_crumb",
      "name": "Sandwiches & Burgers",
      "sortOrder": 3
    },
    {
      "id": "cat_bc_pasta",
      "restaurantId": "rest_brew_crumb",
      "name": "Pasta & Small Plates",
      "sortOrder": 4
    },
    {
      "id": "cat_bc_bakery",
      "restaurantId": "rest_brew_crumb",
      "name": "Bakery & Desserts",
      "sortOrder": 5
    },
    {
      "id": "cat_nb_dum",
      "restaurantId": "rest_nizams_biryani",
      "name": "Dum Biryanis",
      "sortOrder": 1
    },
    {
      "id": "cat_nb_handi",
      "restaurantId": "rest_nizams_biryani",
      "name": "Handi & Family Packs",
      "sortOrder": 2
    },
    {
      "id": "cat_nb_kebabs",
      "restaurantId": "rest_nizams_biryani",
      "name": "Kebabs & Starters",
      "sortOrder": 3
    },
    {
      "id": "cat_nb_sides",
      "restaurantId": "rest_nizams_biryani",
      "name": "Sides & Raita",
      "sortOrder": 4
    },
    {
      "id": "cat_nb_sweets",
      "restaurantId": "rest_nizams_biryani",
      "name": "Drinks & Shahi Desserts",
      "sortOrder": 5
    }
  ],
  "menuItems": [
    {
      "id": "item_sr_paneer_tikka",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_starters",
      "name": "Paneer Tikka",
      "description": "Bestseller · Malai cottage cheese marinated in hung curd and ajwain, charred over live charcoal. Jain / less spicy on request.",
      "price": 265,
      "imageUrl": "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Half (4 pcs)",
          "price": 169
        },
        {
          "name": "Full (8 pcs)",
          "price": 265
        }
      ],
      "addons": [
        {
          "name": "Mint Chutney",
          "price": 25
        },
        {
          "name": "Extra Butter",
          "price": 30
        },
        {
          "name": "Extra Cheese",
          "price": 45
        }
      ]
    },
    {
      "id": "item_sr_malai_chaap",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_starters",
      "name": "Tandoori Malai Chaap",
      "description": "Silky soya chaap skewers glazed with cashew cream, green cardamom, and roasted white pepper.",
      "price": 245,
      "imageUrl": "https://images.pexels.com/photos/2233729/pexels-photo-2233729.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Half (4 pcs)",
          "price": 155
        },
        {
          "name": "Full (8 pcs)",
          "price": 245
        }
      ],
      "addons": [
        {
          "name": "Butter Garlic Dip",
          "price": 35
        },
        {
          "name": "Mint Chutney",
          "price": 25
        }
      ]
    },
    {
      "id": "item_sr_chicken_tikka",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_starters",
      "name": "Chicken Tikka",
      "description": "Bestseller · Smoky boneless chicken thighs basted in Kashmiri chilli, mustard oil, and roasted cumin.",
      "price": 315,
      "imageUrl": "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=800&q=80",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Half (4 pcs)",
          "price": 199
        },
        {
          "name": "Full (8 pcs)",
          "price": 315
        }
      ],
      "addons": [
        {
          "name": "Mint Chutney",
          "price": 25
        },
        {
          "name": "Butter Garlic Dip",
          "price": 35
        }
      ]
    },
    {
      "id": "item_sr_paneer_bm",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_curries",
      "name": "Paneer Butter Masala",
      "description": "Bestseller · Velvety heirloom tomato-cashew makhani gravy finished with kasuri methi and white butter. Jain option available.",
      "price": 295,
      "imageUrl": "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Half (250ml)",
          "price": 189
        },
        {
          "name": "Full (500ml)",
          "price": 295
        }
      ],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 30
        },
        {
          "name": "Extra Cheese",
          "price": 45
        }
      ]
    },
    {
      "id": "item_sr_butter_chicken",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_curries",
      "name": "Butter Chicken",
      "description": "Bestseller · Old Delhi style tandoor-roasted chicken folded into rich slow-reduced tomato cream gravy.",
      "price": 365,
      "imageUrl": "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Half (2 pcs)",
          "price": 235
        },
        {
          "name": "Full (4 pcs)",
          "price": 365
        }
      ],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 30
        },
        {
          "name": "Mint Chutney",
          "price": 25
        }
      ]
    },
    {
      "id": "item_sr_kadhai_paneer",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_curries",
      "name": "Kadhai Paneer",
      "description": "Wok-tossed cottage cheese with bell peppers, crushed coriander seeds, and freshly pounded kadhai masala.",
      "price": 285,
      "imageUrl": "https://images.pexels.com/photos/2474661/pexels-photo-2474661.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Half (250ml)",
          "price": 179
        },
        {
          "name": "Full (500ml)",
          "price": 285
        }
      ],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 30
        },
        {
          "name": "Extra Cheese",
          "price": 45
        }
      ]
    },
    {
      "id": "item_sr_dal_makhani",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_dal_rice",
      "name": "Dal Makhani (24-Hr Slow Cooked)",
      "description": "Bestseller · Whole black urad lentils simmered overnight on embers with hand-churned butter and cream. Jain friendly.",
      "price": 255,
      "imageUrl": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Half (250ml)",
          "price": 165
        },
        {
          "name": "Full (500ml)",
          "price": 255
        }
      ],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 30
        }
      ]
    },
    {
      "id": "item_sr_jeera_rice",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_dal_rice",
      "name": "Jeera Rice",
      "description": "Long-grain aged basmati steamed with ghee-tempered cumin seeds and fresh coriander leaves.",
      "price": 165,
      "imageUrl": "https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular",
          "price": 165
        },
        {
          "name": "Large",
          "price": 245
        }
      ],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 25
        }
      ]
    },
    {
      "id": "item_sr_butter_naan",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_breads",
      "name": "Butter Naan",
      "description": "Hand-stretched tandoor flatbread brushed generously with melted salted Amul butter.",
      "price": 55,
      "imageUrl": "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 20
        },
        {
          "name": "Butter Garlic Dip",
          "price": 30
        }
      ]
    },
    {
      "id": "item_sr_garlic_naan",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_breads",
      "name": "Garlic Butter Naan",
      "description": "Bestseller · Crisp blistered naan topped with roasted golden garlic flakes, coriander, and herb butter.",
      "price": 69,
      "imageUrl": "https://images.pexels.com/photos/7625056/pexels-photo-7625056.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 35
        },
        {
          "name": "Butter Garlic Dip",
          "price": 30
        }
      ]
    },
    {
      "id": "item_sr_tandoori_roti",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_breads",
      "name": "Tandoori Roti",
      "description": "Whole-wheat chakki atta roti baked crisp on the clay tandoor walls. Option for plain or butter.",
      "price": 35,
      "imageUrl": "https://images.unsplash.com/photo-1567337710282-00832b415979?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Plain",
          "price": 35
        },
        {
          "name": "Butter",
          "price": 45
        }
      ],
      "addons": []
    },
    {
      "id": "item_sr_laccha_paratha",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_breads",
      "name": "Laccha Paratha",
      "description": "Multi-layered flaky whole-wheat paratha brushed with pure desi ghee and flaky sea salt.",
      "price": 65,
      "imageUrl": "https://images.pexels.com/photos/1117862/pexels-photo-1117862.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Extra Butter",
          "price": 20
        }
      ]
    },
    {
      "id": "item_sr_mango_lassi",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_beverages",
      "name": "Kesar Mango Lassi",
      "description": "Bestseller · Thick chilled dahi churned with Alphonso mango pulp, saffron strands, and crushed pistachios.",
      "price": 129,
      "imageUrl": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 129
        },
        {
          "name": "Large (450ml)",
          "price": 179
        }
      ],
      "addons": []
    },
    {
      "id": "item_sr_masala_chaas",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_beverages",
      "name": "Masala Chaas",
      "description": "Refreshing spiced buttermilk tempered with roasted jeera, black salt, mint, and green chilli.",
      "price": 79,
      "imageUrl": "https://images.pexels.com/photos/5946968/pexels-photo-5946968.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 79
        },
        {
          "name": "Large (450ml)",
          "price": 119
        }
      ],
      "addons": []
    },
    {
      "id": "item_sr_gulab_jamun",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_desserts",
      "name": "Warm Gulab Jamun",
      "description": "Soft khoya dumplings steeped in warm cardamom-rose sugar syrup, garnished with toasted almonds.",
      "price": 119,
      "imageUrl": "https://images.pexels.com/photos/8887054/pexels-photo-8887054.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "2 Pieces",
          "price": 119
        },
        {
          "name": "4 Pieces",
          "price": 219
        }
      ],
      "addons": []
    },
    {
      "id": "item_sr_rasmalai",
      "restaurantId": "rest_spice_route",
      "categoryId": "cat_sr_desserts",
      "name": "Rasmalai",
      "description": "Feather-light chenna discs soaked in chilled saffron-cardamom rabri topped with slivered pistachios.",
      "price": 139,
      "imageUrl": "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "2 Pieces",
          "price": 139
        },
        {
          "name": "4 Pieces",
          "price": 249
        }
      ],
      "addons": []
    },
    {
      "id": "item_bc_cappuccino",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_hot_coffee",
      "name": "Classic Cappuccino",
      "description": "Bestseller · Double-shot medium-roast Chikmagalur espresso crowned with velvety micro-foam.",
      "price": 175,
      "imageUrl": "https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (240ml)",
          "price": 175
        },
        {
          "name": "Large (350ml)",
          "price": 225
        }
      ],
      "addons": [
        {
          "name": "Oat Milk",
          "price": 45
        },
        {
          "name": "Extra Espresso Shot",
          "price": 50
        }
      ]
    },
    {
      "id": "item_bc_hazelnut_latte",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_hot_coffee",
      "name": "Hazelnut Latte",
      "description": "Smooth steamed milk poured over house espresso and toasted Piedmont hazelnut syrup.",
      "price": 215,
      "imageUrl": "https://images.unsplash.com/photo-1485808191679-5f86510681a2?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (240ml)",
          "price": 215
        },
        {
          "name": "Large (350ml)",
          "price": 265
        }
      ],
      "addons": [
        {
          "name": "Oat Milk",
          "price": 45
        },
        {
          "name": "Extra Espresso Shot",
          "price": 50
        },
        {
          "name": "Whipped Cream",
          "price": 35
        }
      ]
    },
    {
      "id": "item_bc_espresso_tonic",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_hot_coffee",
      "name": "Espresso Tonic",
      "description": "Chilled botanical tonic water layered with bright estate espresso and a twist of orange peel.",
      "price": 225,
      "imageUrl": "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 225
        },
        {
          "name": "Large (450ml)",
          "price": 275
        }
      ],
      "addons": [
        {
          "name": "Extra Espresso Shot",
          "price": 50
        }
      ]
    },
    {
      "id": "item_bc_iced_americano",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_cold_coffee",
      "name": "Iced Americano",
      "description": "Crisp double-shot espresso poured over crystal ice and filtered chilled water for zero bitterness.",
      "price": 165,
      "imageUrl": "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 165
        },
        {
          "name": "Large (450ml)",
          "price": 205
        }
      ],
      "addons": [
        {
          "name": "Extra Espresso Shot",
          "price": 50
        }
      ]
    },
    {
      "id": "item_bc_cold_coffee",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_cold_coffee",
      "name": "Thick Cold Coffee",
      "description": "Bestseller · Cafe-style blended iced coffee spun with fresh cream, jaggery sweetness, and roasted cocoa.",
      "price": 210,
      "imageUrl": "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 210
        },
        {
          "name": "Large (450ml)",
          "price": 265
        }
      ],
      "addons": [
        {
          "name": "Whipped Cream",
          "price": 35
        },
        {
          "name": "Vanilla Ice Cream Scoop",
          "price": 55
        },
        {
          "name": "Extra Espresso Shot",
          "price": 50
        }
      ]
    },
    {
      "id": "item_bc_choco_shake",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_cold_coffee",
      "name": "Belgian Chocolate Shake",
      "description": "Indulgent dark chocolate couverture blended thick with chilled milk, fudge drizzle, and cookie crumble.",
      "price": 245,
      "imageUrl": "https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 245
        },
        {
          "name": "Large (450ml)",
          "price": 299
        }
      ],
      "addons": [
        {
          "name": "Whipped Cream",
          "price": 35
        },
        {
          "name": "Vanilla Ice Cream Scoop",
          "price": 55
        }
      ]
    },
    {
      "id": "item_bc_bombay_sandwich",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_sandwiches",
      "name": "Bombay Masala Grilled Sandwich",
      "description": "Bestseller · Spiced potato mash, beetroot, cucumber, Amul cheese, and fiery coriander chutney grilled crisp.",
      "price": 195,
      "imageUrl": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (2 Slices)",
          "price": 195
        },
        {
          "name": "Jumbo Club (3 Slices)",
          "price": 255
        }
      ],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 40
        }
      ]
    },
    {
      "id": "item_bc_paneer_burger",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_sandwiches",
      "name": "Crispy Paneer Burger",
      "description": "Crunchy spiced paneer fillet, pickled jalapeños, charred onions, and smoky chipotle mayo in toasted brioche.",
      "price": 235,
      "imageUrl": "https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 40
        }
      ]
    },
    {
      "id": "item_bc_alfredo",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_pasta",
      "name": "Alfredo White Sauce Pasta",
      "description": "Bestseller · Al dente pasta tossed in silky roasted-garlic parmesan cream sauce with broccoli and sweet corn.",
      "price": 295,
      "imageUrl": "https://images.unsplash.com/photo-1612874742237-6526221588e3?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular",
          "price": 295
        },
        {
          "name": "Large",
          "price": 375
        }
      ],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 45
        }
      ]
    },
    {
      "id": "item_bc_arrabbiata",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_pasta",
      "name": "Arrabbiata Penne",
      "description": "Slow-simmered San Marzano tomato sauce spiked with red chilli flakes, fresh basil, and olives.",
      "price": 275,
      "imageUrl": "https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular",
          "price": 275
        },
        {
          "name": "Large",
          "price": 355
        }
      ],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 45
        }
      ]
    },
    {
      "id": "item_bc_garlic_bread",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_pasta",
      "name": "Cheesy Garlic Bread",
      "description": "Stone-baked sourdough slices smothered in roasted garlic herb butter and melted mozzarella.",
      "price": 165,
      "imageUrl": "https://images.unsplash.com/photo-1619535860434-ba1d8fa12536?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "4 Pieces",
          "price": 165
        },
        {
          "name": "6 Pieces",
          "price": 225
        }
      ],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 40
        }
      ]
    },
    {
      "id": "item_bc_peri_fries",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_pasta",
      "name": "Peri Peri Fries",
      "description": "Double-fried golden skin-on fries dusted generously with tangy African bird-eye peri peri spice.",
      "price": 145,
      "imageUrl": "https://images.unsplash.com/photo-1576107232684-1279f390859f?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular",
          "price": 145
        },
        {
          "name": "Large",
          "price": 195
        }
      ],
      "addons": [
        {
          "name": "Extra Cheese",
          "price": 35
        }
      ]
    },
    {
      "id": "item_bc_croissant",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_bakery",
      "name": "Butter Croissant",
      "description": "72-hour laminated French butter pastry baked golden with crisp honeycomb layers every morning.",
      "price": 155,
      "imageUrl": "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Whipped Cream",
          "price": 30
        }
      ]
    },
    {
      "id": "item_bc_brownie",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_bakery",
      "name": "Dark Chocolate Brownie",
      "description": "Fudgy 70% dark chocolate walnut brownie served warm with glossy ganache drizzle.",
      "price": 175,
      "imageUrl": "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Vanilla Ice Cream Scoop",
          "price": 55
        },
        {
          "name": "Whipped Cream",
          "price": 35
        }
      ]
    },
    {
      "id": "item_bc_biscoff_cheesecake",
      "restaurantId": "rest_brew_crumb",
      "categoryId": "cat_bc_bakery",
      "name": "Biscoff Cheesecake",
      "description": "Bestseller · Velvety cream cheese slab over caramelized Lotus Biscoff biscuit crust topped with berry glaze.",
      "price": 265,
      "imageUrl": "https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Vanilla Ice Cream Scoop",
          "price": 55
        }
      ]
    },
    {
      "id": "item_nb_chicken_dum",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_dum",
      "name": "Hyderabadi Chicken Dum Biryani",
      "description": "Bestseller · Authentic kachchi dum basmati layered with saffron, birista, fresh mint, and tender marinated chicken.",
      "price": 329,
      "imageUrl": "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Single",
          "price": 229
        },
        {
          "name": "Regular",
          "price": 329
        },
        {
          "name": "Jumbo",
          "price": 479
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 35
        },
        {
          "name": "Extra Raita",
          "price": 30
        },
        {
          "name": "Double Masala",
          "price": 40
        },
        {
          "name": "Boiled Egg",
          "price": 25
        }
      ]
    },
    {
      "id": "item_nb_mutton_dum",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_dum",
      "name": "Nizami Mutton Dum Biryani",
      "description": "Bestseller · Bone-in goat marinated overnight in hung curd and Deccan potli spices, slow-sealed in dough.",
      "price": 429,
      "imageUrl": "https://images.pexels.com/photos/9609863/pexels-photo-9609863.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Single",
          "price": 299
        },
        {
          "name": "Regular",
          "price": 429
        },
        {
          "name": "Jumbo",
          "price": 619
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 35
        },
        {
          "name": "Extra Raita",
          "price": 30
        },
        {
          "name": "Double Masala",
          "price": 45
        },
        {
          "name": "Fried Onions",
          "price": 25
        }
      ]
    },
    {
      "id": "item_nb_subz_dum",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_dum",
      "name": "Subz Zafrani Dum Biryani",
      "description": "Seasonal garden vegetables and paneer layered with saffron milk, mint, and whole aromatic spices.",
      "price": 269,
      "imageUrl": "https://images.unsplash.com/photo-1642821373181-696a54913e93?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Single",
          "price": 189
        },
        {
          "name": "Regular",
          "price": 269
        },
        {
          "name": "Jumbo",
          "price": 399
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 35
        },
        {
          "name": "Extra Raita",
          "price": 30
        },
        {
          "name": "Fried Onions",
          "price": 25
        }
      ]
    },
    {
      "id": "item_nb_egg_dum",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_dum",
      "name": "Egg Dum Biryani",
      "description": "Spiced roasted farm eggs nestled in fragrant saffron-mint dum rice served with mirchi ka salan.",
      "price": 239,
      "imageUrl": "https://images.pexels.com/photos/9609853/pexels-photo-9609853.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Single (1 Egg)",
          "price": 179
        },
        {
          "name": "Regular (2 Eggs)",
          "price": 239
        },
        {
          "name": "Jumbo (3 Eggs)",
          "price": 339
        }
      ],
      "addons": [
        {
          "name": "Boiled Egg",
          "price": 25
        },
        {
          "name": "Extra Salan",
          "price": 35
        },
        {
          "name": "Double Masala",
          "price": 35
        }
      ]
    },
    {
      "id": "item_nb_fry_piece",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_dum",
      "name": "Chicken Fry Piece Biryani",
      "description": "Crispy Andhra-spiced fried chicken tossed over steaming aromatic ghee-roasted dum biryani rice.",
      "price": 349,
      "imageUrl": "https://images.pexels.com/photos/9609840/pexels-photo-9609840.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Single",
          "price": 249
        },
        {
          "name": "Regular",
          "price": 349
        },
        {
          "name": "Jumbo",
          "price": 499
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 35
        },
        {
          "name": "Extra Raita",
          "price": 30
        },
        {
          "name": "Double Masala",
          "price": 40
        }
      ]
    },
    {
      "id": "item_nb_paneer_biryani",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_dum",
      "name": "Paneer Tikka Biryani",
      "description": "Chargrilled smoky paneer tikka folded through layered saffron biryani rice with crispy birista.",
      "price": 299,
      "imageUrl": "https://images.pexels.com/photos/9609859/pexels-photo-9609859.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Single",
          "price": 215
        },
        {
          "name": "Regular",
          "price": 299
        },
        {
          "name": "Jumbo",
          "price": 439
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 35
        },
        {
          "name": "Extra Raita",
          "price": 30
        },
        {
          "name": "Fried Onions",
          "price": 25
        }
      ]
    },
    {
      "id": "item_nb_chicken_handi",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_handi",
      "name": "Chicken Family Handi (Serves 4)",
      "description": "Bestseller · Signature clay matka packed with Hyderabadi Chicken Dum Biryani, 4 boiled eggs, salan, and raita.",
      "price": 899,
      "imageUrl": "https://images.pexels.com/photos/7394819/pexels-photo-7394819.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Family Handi (Serves 4)",
          "price": 899
        },
        {
          "name": "Party Handi (Serves 6)",
          "price": 1299
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 50
        },
        {
          "name": "Extra Raita",
          "price": 45
        },
        {
          "name": "Fried Onions",
          "price": 35
        }
      ]
    },
    {
      "id": "item_nb_veg_handi",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_handi",
      "name": "Veg Royal Handi (Serves 4)",
      "description": "Grand festive handi of saffron vegetable and paneer dum biryani served with cooling burhani raita.",
      "price": 749,
      "imageUrl": "https://images.pexels.com/photos/5410401/pexels-photo-5410401.jpeg?auto=compress&cs=tinysrgb&w=800",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Family Handi (Serves 4)",
          "price": 749
        },
        {
          "name": "Party Handi (Serves 6)",
          "price": 1099
        }
      ],
      "addons": [
        {
          "name": "Extra Salan",
          "price": 50
        },
        {
          "name": "Extra Raita",
          "price": 45
        },
        {
          "name": "Fried Onions",
          "price": 35
        }
      ]
    },
    {
      "id": "item_nb_chicken_65",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_kebabs",
      "name": "Chicken 65",
      "description": "Bestseller · Fiery South Indian crisp chicken bites tempered with curry leaves, green chillies, and yogurt glaze.",
      "price": 259,
      "imageUrl": "https://images.unsplash.com/photo-1626074353765-517a681e40be?auto=format&fit=crop&w=800&q=80",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Half",
          "price": 169
        },
        {
          "name": "Full",
          "price": 259
        }
      ],
      "addons": [
        {
          "name": "Extra Raita",
          "price": 30
        }
      ]
    },
    {
      "id": "item_nb_galouti",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_kebabs",
      "name": "Mutton Galouti Kebab",
      "description": "Melt-in-mouth smoked minced mutton medallions infused with clove, nutmeg, and saffron ghee.",
      "price": 349,
      "imageUrl": "https://images.unsplash.com/photo-1698555756393-f04971cc2483?auto=format&fit=crop&w=800&q=80",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "Half (4 pcs)",
          "price": 219
        },
        {
          "name": "Full (8 pcs)",
          "price": 349
        }
      ],
      "addons": [
        {
          "name": "Extra Raita",
          "price": 30
        }
      ]
    },
    {
      "id": "item_nb_paneer_65",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_kebabs",
      "name": "Paneer 65",
      "description": "Crisp fried paneer fingers tossed with red chillies, garlic, and fragrant curry-leaf tempering.",
      "price": 229,
      "imageUrl": "https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Half",
          "price": 149
        },
        {
          "name": "Full",
          "price": 229
        }
      ],
      "addons": [
        {
          "name": "Extra Raita",
          "price": 30
        }
      ]
    },
    {
      "id": "item_nb_salan",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_sides",
      "name": "Mirchi ka Salan",
      "description": "Traditional nutty Hyderabadi green chilli curry made with roasted peanuts, sesame, and tamarind.",
      "price": 99,
      "imageUrl": "https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": []
    },
    {
      "id": "item_nb_raita",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_sides",
      "name": "Burhani Garlic Raita",
      "description": "Cooling whisked curd enriched with crisp fried garlic, cucumber, fresh mint, and roasted cumin.",
      "price": 79,
      "imageUrl": "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": [
        {
          "name": "Fried Onions",
          "price": 20
        }
      ]
    },
    {
      "id": "item_nb_masala_eggs",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_sides",
      "name": "Double Masala Boiled Eggs",
      "description": "Two halved farm eggs seared with black pepper, red chilli, turmeric, and aromatic garam masala.",
      "price": 69,
      "imageUrl": "https://images.unsplash.com/photo-1482049016688-2d3e1b311543?auto=format&fit=crop&w=800&q=80",
      "isVeg": false,
      "inStock": true,
      "variants": [
        {
          "name": "2 Eggs",
          "price": 69
        },
        {
          "name": "4 Eggs",
          "price": 129
        }
      ],
      "addons": []
    },
    {
      "id": "item_nb_rose_lassi",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_sweets",
      "name": "Sweet Rose Lassi",
      "description": "Chilled royal yogurt churned with fragrant Damask rose syrup, gulkand, and cardamom.",
      "price": 119,
      "imageUrl": "https://images.unsplash.com/photo-1579954115545-a95591f28bfc?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [
        {
          "name": "Regular (300ml)",
          "price": 119
        },
        {
          "name": "Large (450ml)",
          "price": 169
        }
      ],
      "addons": []
    },
    {
      "id": "item_nb_shahi_tukda",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_sweets",
      "name": "Shahi Tukda",
      "description": "Crisp ghee-toasted royal bread layered in thickened saffron rabri and garnished with edible silver and pistachios.",
      "price": 149,
      "imageUrl": "https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": []
    },
    {
      "id": "item_nb_double_meetha",
      "restaurantId": "rest_nizams_biryani",
      "categoryId": "cat_nb_sweets",
      "name": "Double ka Meetha",
      "description": "Classic Hyderabadi bread pudding steeped in cardamom-saffron milk syrup with caramelized cashews and raisins.",
      "price": 139,
      "imageUrl": "https://images.unsplash.com/photo-1517244683847-7456b63c5969?auto=format&fit=crop&w=800&q=80",
      "isVeg": true,
      "inStock": true,
      "variants": [],
      "addons": []
    }
  ],
  "orders": [
    {
      "id": "ORD-1101",
      "restaurantId": "rest_spice_route",
      "customerName": "Aarav Kulkarni",
      "customerPhone": "9876500001",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_sr_paneer_bm",
          "name": "Paneer Butter Masala",
          "price": 325,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (500ml)",
            "price": 295
          },
          "selectedAddons": [
            {
              "name": "Extra Butter",
              "price": 30
            }
          ],
          "cookingNote": "Less spicy"
        },
        {
          "menuItemId": "item_sr_garlic_naan",
          "name": "Garlic Butter Naan",
          "price": 69,
          "qty": 2,
          "isVeg": true
        },
        {
          "menuItemId": "item_sr_mango_lassi",
          "name": "Kesar Mango Lassi",
          "price": 129,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 592,
      "deliveryFee": 40,
      "packagingFee": 25,
      "gstAmount": 29.89,
      "grandTotal": 627.69,
      "status": "pending",
      "paymentMethod": "upi_qr",
      "paymentStatus": "pending_verification",
      "publicBillToken": "a9f3c2e1b84d7a05e6f12c9b8d4a3017",
      "deliveryAddress": "Flat 402, Palm Grove, Indiranagar",
      "couponCode": "DIRECT10",
      "discountAmount": 59.2,
      "loyaltyEarned": 26.64,
      "upiRef": "482910",
      "createdAt": minsAgo(12)
    },
    {
      "id": "ORD-1102",
      "restaurantId": "rest_spice_route",
      "customerName": "Priya Nair",
      "customerPhone": "9876500002",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_sr_butter_chicken",
          "name": "Butter Chicken",
          "price": 365,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full (4 pcs)",
            "price": 365
          }
        },
        {
          "menuItemId": "item_sr_butter_naan",
          "name": "Butter Naan",
          "price": 55,
          "qty": 3,
          "isVeg": true
        },
        {
          "menuItemId": "item_sr_masala_chaas",
          "name": "Masala Chaas",
          "price": 79,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 688,
      "deliveryFee": 0,
      "packagingFee": 25,
      "gstAmount": 35.65,
      "grandTotal": 748.65,
      "status": "preparing",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "4b7e91d0c3a58f221e9d7b6c5a0f8342",
      "tableNumber": "4",
      "loyaltyEarned": 34.4,
      "ebillSentAt": minsAgo(30),
      "createdAt": minsAgo(35)
    },
    {
      "id": "ORD-1103",
      "restaurantId": "rest_spice_route",
      "customerName": "Rohan Deshmukh",
      "customerPhone": "9876500003",
      "orderType": "pickup",
      "isScheduled": true,
      "scheduledFor": srScheduledFor,
      "pickupCode": "PK-1103",
      "items": [
        {
          "menuItemId": "item_sr_paneer_tikka",
          "name": "Paneer Tikka",
          "price": 290,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (8 pcs)",
            "price": 265
          },
          "selectedAddons": [
            {
              "name": "Mint Chutney",
              "price": 25
            }
          ],
          "cookingNote": "Jain / no onion-garlic"
        },
        {
          "menuItemId": "item_sr_dal_makhani",
          "name": "Dal Makhani (24-Hr Slow Cooked)",
          "price": 255,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (500ml)",
            "price": 255
          }
        },
        {
          "menuItemId": "item_sr_laccha_paratha",
          "name": "Laccha Paratha",
          "price": 65,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 675,
      "deliveryFee": 0,
      "packagingFee": 25,
      "gstAmount": 35,
      "grandTotal": 735,
      "status": "ready",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "1f9a6e3c8d2b40759c1e6a4f8b3d2051",
      "loyaltyEarned": 33.75,
      "upiRef": "771204",
      "ebillSentAt": minsAgo(75),
      "createdAt": minsAgo(80)
    },
    {
      "id": "ORD-1104",
      "restaurantId": "rest_spice_route",
      "customerName": "Sneha Reddy",
      "customerPhone": "9876500004",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_sr_chicken_tikka",
          "name": "Chicken Tikka",
          "price": 315,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full (8 pcs)",
            "price": 315
          }
        },
        {
          "menuItemId": "item_sr_kadhai_paneer",
          "name": "Kadhai Paneer",
          "price": 179,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Half (250ml)",
            "price": 179
          }
        },
        {
          "menuItemId": "item_sr_garlic_naan",
          "name": "Garlic Butter Naan",
          "price": 69,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 632,
      "deliveryFee": 40,
      "packagingFee": 25,
      "gstAmount": 32.35,
      "grandTotal": 679.35,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "8c3d7b2a5f1e9406b8d2c7a4e1f39062",
      "deliveryAddress": "22 Defence Colony, HAL 2nd Stage",
      "couponCode": "THALI50",
      "discountAmount": 50,
      "loyaltyEarned": 29.1,
      "customerRating": 5,
      "upiRef": "554019",
      "ebillSentAt": minsAgo(1555),
      "createdAt": minsAgo(1560)
    },
    {
      "id": "ORD-1105",
      "restaurantId": "rest_spice_route",
      "customerName": "Vikram Menon",
      "customerPhone": "9876500005",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_sr_dal_makhani",
          "name": "Dal Makhani (24-Hr Slow Cooked)",
          "price": 255,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (500ml)",
            "price": 255
          }
        },
        {
          "menuItemId": "item_sr_jeera_rice",
          "name": "Jeera Rice",
          "price": 245,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large",
            "price": 245
          }
        },
        {
          "menuItemId": "item_sr_gulab_jamun",
          "name": "Warm Gulab Jamun",
          "price": 119,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "2 Pieces",
            "price": 119
          }
        }
      ],
      "subtotal": 619,
      "deliveryFee": 0,
      "packagingFee": 25,
      "gstAmount": 32.2,
      "grandTotal": 676.2,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "3e5f8a1c7d4b2960e2a7c5d8f1b46309",
      "tableNumber": "2",
      "loyaltyEarned": 30.95,
      "customerRating": 3,
      "upiRef": "991843",
      "ebillSentAt": minsAgo(3115),
      "createdAt": minsAgo(3120)
    },
    {
      "id": "ORD-1106",
      "restaurantId": "rest_spice_route",
      "customerName": "Ananya Sharma",
      "customerPhone": "9876500006",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_sr_malai_chaap",
          "name": "Tandoori Malai Chaap",
          "price": 245,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (8 pcs)",
            "price": 245
          }
        },
        {
          "menuItemId": "item_sr_paneer_bm",
          "name": "Paneer Butter Masala",
          "price": 295,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (500ml)",
            "price": 295
          }
        },
        {
          "menuItemId": "item_sr_tandoori_roti",
          "name": "Tandoori Roti",
          "price": 45,
          "qty": 4,
          "isVeg": true,
          "selectedVariant": {
            "name": "Butter",
            "price": 45
          }
        }
      ],
      "subtotal": 720,
      "deliveryFee": 40,
      "packagingFee": 25,
      "gstAmount": 39.25,
      "grandTotal": 824.25,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "6a1b9c4e2d8f3057c4b8e1a6f9d25074",
      "deliveryAddress": "18 CMH Road, Indiranagar",
      "loyaltyEarned": 36,
      "customerRating": 5,
      "ebillSentAt": minsAgo(4375),
      "createdAt": minsAgo(4380)
    },
    {
      "id": "ORD-1107",
      "restaurantId": "rest_spice_route",
      "customerName": "Karthik Iyer",
      "customerPhone": "9876500007",
      "orderType": "pickup",
      "pickupCode": "PK-1107",
      "items": [
        {
          "menuItemId": "item_sr_butter_chicken",
          "name": "Butter Chicken",
          "price": 365,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full (4 pcs)",
            "price": 365
          }
        },
        {
          "menuItemId": "item_sr_garlic_naan",
          "name": "Garlic Butter Naan",
          "price": 69,
          "qty": 3,
          "isVeg": true
        },
        {
          "menuItemId": "item_sr_rasmalai",
          "name": "Rasmalai",
          "price": 139,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "2 Pieces",
            "price": 139
          }
        }
      ],
      "subtotal": 711,
      "deliveryFee": 0,
      "packagingFee": 25,
      "gstAmount": 33.24,
      "grandTotal": 698.14,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "9d4e2f7a1b6c8305a7e2d9f4c1b68035",
      "couponCode": "DIRECT10",
      "discountAmount": 71.1,
      "loyaltyEarned": 32,
      "customerRating": 5,
      "upiRef": "220987",
      "createdAt": minsAgo(5940)
    },
    {
      "id": "ORD-1108",
      "restaurantId": "rest_spice_route",
      "customerName": "Meera Kapoor",
      "customerPhone": "9876500008",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_sr_paneer_tikka",
          "name": "Paneer Tikka",
          "price": 265,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (8 pcs)",
            "price": 265
          }
        },
        {
          "menuItemId": "item_sr_butter_naan",
          "name": "Butter Naan",
          "price": 55,
          "qty": 2,
          "isVeg": true
        },
        {
          "menuItemId": "item_sr_mango_lassi",
          "name": "Kesar Mango Lassi",
          "price": 129,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 633,
      "deliveryFee": 0,
      "packagingFee": 25,
      "gstAmount": 32.9,
      "grandTotal": 690.9,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "2b7c5d8e4a9f1063e5c8b2d7a4f91046",
      "tableNumber": "6",
      "loyaltyEarned": 31.65,
      "customerRating": 4,
      "upiRef": "618302",
      "createdAt": minsAgo(7320)
    },
    {
      "id": "ORD-1109",
      "restaurantId": "rest_spice_route",
      "customerName": "Siddharth Rao",
      "customerPhone": "9876500009",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_sr_kadhai_paneer",
          "name": "Kadhai Paneer",
          "price": 285,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (500ml)",
            "price": 285
          }
        },
        {
          "menuItemId": "item_sr_dal_makhani",
          "name": "Dal Makhani (24-Hr Slow Cooked)",
          "price": 165,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Half (250ml)",
            "price": 165
          }
        },
        {
          "menuItemId": "item_sr_laccha_paratha",
          "name": "Laccha Paratha",
          "price": 65,
          "qty": 3,
          "isVeg": true
        }
      ],
      "subtotal": 645,
      "deliveryFee": 40,
      "packagingFee": 25,
      "gstAmount": 35.5,
      "grandTotal": 745.5,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "5c8d1e4f7a2b9036d8e1c5f7b2a94087",
      "deliveryAddress": "91 Domlur Layout, Bengaluru",
      "loyaltyEarned": 32.25,
      "customerRating": 5,
      "createdAt": minsAgo(8940)
    },
    {
      "id": "ORD-1091",
      "restaurantId": "rest_spice_route",
      "customerName": "Kavita Joshi",
      "customerPhone": "9876500010",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_sr_butter_chicken",
          "name": "Butter Chicken",
          "price": 365,
          "qty": 2,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full (4 pcs)",
            "price": 365
          }
        },
        {
          "menuItemId": "item_sr_garlic_naan",
          "name": "Garlic Butter Naan",
          "price": 69,
          "qty": 4,
          "isVeg": true
        },
        {
          "menuItemId": "item_sr_gulab_jamun",
          "name": "Warm Gulab Jamun",
          "price": 219,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "4 Pieces",
            "price": 219
          }
        }
      ],
      "subtotal": 1225,
      "deliveryFee": 40,
      "packagingFee": 25,
      "gstAmount": 64.5,
      "grandTotal": 1354.5,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "7e2f5a8c1d4b6903f5a2e7c1d4b89012",
      "deliveryAddress": "305 Brigade Orchards, Bengaluru",
      "loyaltyEarned": 61.25,
      "customerRating": 5,
      "upiRef": "330198",
      "createdAt": minsAgo(26040)
    },
    {
      "id": "ORD-1088",
      "restaurantId": "rest_spice_route",
      "customerName": "Deepak Verma",
      "customerPhone": "9876500011",
      "orderType": "pickup",
      "pickupCode": "PK-1088",
      "items": [
        {
          "menuItemId": "item_sr_paneer_bm",
          "name": "Paneer Butter Masala",
          "price": 295,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full (500ml)",
            "price": 295
          }
        },
        {
          "menuItemId": "item_sr_jeera_rice",
          "name": "Jeera Rice",
          "price": 165,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular",
            "price": 165
          }
        },
        {
          "menuItemId": "item_sr_masala_chaas",
          "name": "Masala Chaas",
          "price": 79,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 618,
      "deliveryFee": 0,
      "packagingFee": 25,
      "gstAmount": 32.15,
      "grandTotal": 675.15,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "4d9a2c6e8f1b5073a2c9d4e8f1b65023",
      "loyaltyEarned": 30.9,
      "customerRating": 4,
      "upiRef": "198432",
      "createdAt": minsAgo(30480)
    },
    {
      "id": "ORD-2101",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Nisha Mehta",
      "customerPhone": "9876500012",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_bc_cappuccino",
          "name": "Classic Cappuccino",
          "price": 220,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular (240ml)",
            "price": 175
          },
          "selectedAddons": [
            {
              "name": "Oat Milk",
              "price": 45
            }
          ]
        },
        {
          "menuItemId": "item_bc_biscoff_cheesecake",
          "name": "Biscoff Cheesecake",
          "price": 265,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 705,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 30.96,
      "grandTotal": 650.21,
      "status": "pending",
      "paymentMethod": "upi_qr",
      "paymentStatus": "pending_verification",
      "publicBillToken": "7c2d8f4a6b1e9053d4a7c8b2f6e15098",
      "tableNumber": "3",
      "couponCode": "BREW15",
      "discountAmount": 105.75,
      "loyaltyEarned": 29.96,
      "upiRef": "910421",
      "createdAt": minsAgo(10)
    },
    {
      "id": "ORD-2102",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Arjun Malhotra",
      "customerPhone": "9876500013",
      "orderType": "pickup",
      "isScheduled": true,
      "scheduledFor": bcScheduledFor,
      "pickupCode": "PK-2102",
      "items": [
        {
          "menuItemId": "item_bc_cold_coffee",
          "name": "Thick Cold Coffee",
          "price": 300,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large (450ml)",
            "price": 265
          },
          "selectedAddons": [
            {
              "name": "Whipped Cream",
              "price": 35
            }
          ]
        },
        {
          "menuItemId": "item_bc_bombay_sandwich",
          "name": "Bombay Masala Grilled Sandwich",
          "price": 255,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Jumbo Club (3 Slices)",
            "price": 255
          }
        }
      ],
      "subtotal": 855,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 43.75,
      "grandTotal": 918.75,
      "status": "preparing",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "2e8a5c9f1d4b7603a5c8e2d9f1b46730",
      "loyaltyEarned": 42.75,
      "upiRef": "662145",
      "ebillSentAt": minsAgo(23),
      "createdAt": minsAgo(28)
    },
    {
      "id": "ORD-2103",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Riya Chatterjee",
      "customerPhone": "9876500014",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_bc_alfredo",
          "name": "Alfredo White Sauce Pasta",
          "price": 340,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular",
            "price": 295
          },
          "selectedAddons": [
            {
              "name": "Extra Cheese",
              "price": 45
            }
          ]
        },
        {
          "menuItemId": "item_bc_garlic_bread",
          "name": "Cheesy Garlic Bread",
          "price": 165,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "4 Pieces",
            "price": 165
          }
        },
        {
          "menuItemId": "item_bc_espresso_tonic",
          "name": "Espresso Tonic",
          "price": 225,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 730,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 37.5,
      "grandTotal": 787.5,
      "status": "ready",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "9a4b7c2d5e8f1036b7c4a9d2e5f81024",
      "tableNumber": "1",
      "loyaltyEarned": 36.5,
      "ebillSentAt": minsAgo(60),
      "createdAt": minsAgo(65)
    },
    {
      "id": "ORD-2104",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Kabir Bhatia",
      "customerPhone": "9876500015",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_bc_paneer_burger",
          "name": "Crispy Paneer Burger",
          "price": 275,
          "qty": 2,
          "isVeg": true,
          "selectedAddons": [
            {
              "name": "Extra Cheese",
              "price": 40
            }
          ]
        },
        {
          "menuItemId": "item_bc_peri_fries",
          "name": "Peri Peri Fries",
          "price": 195,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large",
            "price": 195
          }
        },
        {
          "menuItemId": "item_bc_choco_shake",
          "name": "Belgian Chocolate Shake",
          "price": 245,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular (300ml)",
            "price": 245
          }
        }
      ],
      "subtotal": 990,
      "deliveryFee": 35,
      "packagingFee": 20,
      "gstAmount": 47.25,
      "grandTotal": 992.25,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "3d6e9f1a4b7c2085e9f6d3a1b4c72089",
      "deliveryAddress": "802 Sea Breeze, Pali Hill, Bandra",
      "couponCode": "COMBO100",
      "discountAmount": 100,
      "loyaltyEarned": 44.5,
      "customerRating": 5,
      "upiRef": "449012",
      "ebillSentAt": minsAgo(1615),
      "createdAt": minsAgo(1620)
    },
    {
      "id": "ORD-2105",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Tanvi Deshpande",
      "customerPhone": "9876500016",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_bc_hazelnut_latte",
          "name": "Hazelnut Latte",
          "price": 265,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large (350ml)",
            "price": 265
          }
        },
        {
          "menuItemId": "item_bc_croissant",
          "name": "Butter Croissant",
          "price": 155,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 840,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 43,
      "grandTotal": 903,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "6b9c2d5e8f1a4073c2d9b6e5f8a14076",
      "tableNumber": "5",
      "loyaltyEarned": 42,
      "customerRating": 5,
      "upiRef": "382914",
      "createdAt": minsAgo(2940)
    },
    {
      "id": "ORD-2106",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Aditya Joshi",
      "customerPhone": "9876500017",
      "orderType": "pickup",
      "pickupCode": "PK-2106",
      "items": [
        {
          "menuItemId": "item_bc_arrabbiata",
          "name": "Arrabbiata Penne",
          "price": 355,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large",
            "price": 355
          }
        },
        {
          "menuItemId": "item_bc_iced_americano",
          "name": "Iced Americano",
          "price": 165,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular (300ml)",
            "price": 165
          }
        }
      ],
      "subtotal": 685,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 35.25,
      "grandTotal": 740.25,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "1a4b7c9d2e5f8306b7c1a4d9e2f58301",
      "loyaltyEarned": 34.25,
      "customerRating": 3,
      "createdAt": minsAgo(4620)
    },
    {
      "id": "ORD-2107",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Pooja Sethi",
      "customerPhone": "9876500018",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_bc_brownie",
          "name": "Dark Chocolate Brownie",
          "price": 230,
          "qty": 2,
          "isVeg": true,
          "selectedAddons": [
            {
              "name": "Vanilla Ice Cream Scoop",
              "price": 55
            }
          ]
        },
        {
          "menuItemId": "item_bc_cappuccino",
          "name": "Classic Cappuccino",
          "price": 225,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large (350ml)",
            "price": 225
          }
        }
      ],
      "subtotal": 685,
      "deliveryFee": 35,
      "packagingFee": 20,
      "gstAmount": 31.86,
      "grandTotal": 669.11,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "8e1f4a7b2c5d9603f4a8e1b2c5d96034",
      "deliveryAddress": "19 Carter Road, Bandra West",
      "couponCode": "BREW15",
      "discountAmount": 102.75,
      "loyaltyEarned": 29.11,
      "customerRating": 5,
      "upiRef": "774301",
      "createdAt": minsAgo(5880)
    },
    {
      "id": "ORD-2108",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Manav Shah",
      "customerPhone": "9876500019",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_bc_bombay_sandwich",
          "name": "Bombay Masala Grilled Sandwich",
          "price": 195,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular (2 Slices)",
            "price": 195
          }
        },
        {
          "menuItemId": "item_bc_cold_coffee",
          "name": "Thick Cold Coffee",
          "price": 210,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular (300ml)",
            "price": 210
          }
        }
      ],
      "subtotal": 810,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 41.5,
      "grandTotal": 871.5,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "5f8a1b4c7d2e9306a1b5f8c7d2e93067",
      "tableNumber": "2",
      "loyaltyEarned": 40.5,
      "customerRating": 4,
      "upiRef": "520918",
      "createdAt": minsAgo(7440)
    },
    {
      "id": "ORD-2109",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Ishita Sen",
      "customerPhone": "9876500020",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_bc_alfredo",
          "name": "Alfredo White Sauce Pasta",
          "price": 375,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large",
            "price": 375
          }
        },
        {
          "menuItemId": "item_bc_biscoff_cheesecake",
          "name": "Biscoff Cheesecake",
          "price": 265,
          "qty": 1,
          "isVeg": true
        },
        {
          "menuItemId": "item_bc_iced_americano",
          "name": "Iced Americano",
          "price": 165,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 805,
      "deliveryFee": 35,
      "packagingFee": 20,
      "gstAmount": 43,
      "grandTotal": 903,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "4c7d1e5f8a2b6903d1e4c7f8a2b69038",
      "deliveryAddress": "42 Hill Road, Bandra West",
      "loyaltyEarned": 40.25,
      "customerRating": 5,
      "createdAt": minsAgo(8760)
    },
    {
      "id": "ORD-2085",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Zoya Khan",
      "customerPhone": "9876500001",
      "orderType": "pickup",
      "pickupCode": "PK-2085",
      "items": [
        {
          "menuItemId": "item_bc_hazelnut_latte",
          "name": "Hazelnut Latte",
          "price": 215,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular (240ml)",
            "price": 215
          }
        },
        {
          "menuItemId": "item_bc_croissant",
          "name": "Butter Croissant",
          "price": 155,
          "qty": 2,
          "isVeg": true
        },
        {
          "menuItemId": "item_bc_brownie",
          "name": "Dark Chocolate Brownie",
          "price": 175,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 915,
      "deliveryFee": 0,
      "packagingFee": 20,
      "gstAmount": 46.75,
      "grandTotal": 981.75,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "2d5e8f1a4b7c9306e8f2d5a4b7c93061",
      "loyaltyEarned": 45.75,
      "customerRating": 5,
      "upiRef": "291844",
      "createdAt": minsAgo(24540)
    },
    {
      "id": "ORD-2081",
      "restaurantId": "rest_brew_crumb",
      "customerName": "Devansh Parekh",
      "customerPhone": "9876500003",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_bc_choco_shake",
          "name": "Belgian Chocolate Shake",
          "price": 299,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Large (450ml)",
            "price": 299
          }
        },
        {
          "menuItemId": "item_bc_garlic_bread",
          "name": "Cheesy Garlic Bread",
          "price": 225,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "6 Pieces",
            "price": 225
          }
        }
      ],
      "subtotal": 823,
      "deliveryFee": 35,
      "packagingFee": 20,
      "gstAmount": 43.9,
      "grandTotal": 921.9,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "9b2c5d8e1f4a7306c5d9b2e1f4a73062",
      "deliveryAddress": "11 Turner Road, Bandra West",
      "loyaltyEarned": 41.15,
      "customerRating": 5,
      "upiRef": "817263",
      "createdAt": minsAgo(31860)
    },
    {
      "id": "ORD-3101",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Farhan Siddiqui",
      "customerPhone": "9876500002",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_nb_chicken_dum",
          "name": "Hyderabadi Chicken Dum Biryani",
          "price": 389,
          "qty": 2,
          "isVeg": false,
          "selectedVariant": {
            "name": "Regular",
            "price": 329
          },
          "selectedAddons": [
            {
              "name": "Extra Salan",
              "price": 35
            },
            {
              "name": "Boiled Egg",
              "price": 25
            }
          ],
          "cookingNote": "Double masala, medium spicy"
        },
        {
          "menuItemId": "item_nb_rose_lassi",
          "name": "Sweet Rose Lassi",
          "price": 119,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 1016,
      "deliveryFee": 40,
      "packagingFee": 30,
      "gstAmount": 44.14,
      "grandTotal": 926.94,
      "status": "pending",
      "paymentMethod": "upi_qr",
      "paymentStatus": "pending_verification",
      "publicBillToken": "d5f1a8c3e7b24906c8a2f5d1e9b47362",
      "deliveryAddress": "Plot 88, Road No. 7, Banjara Hills",
      "couponCode": "BIRYANI20",
      "discountAmount": 203.2,
      "loyaltyEarned": 40.64,
      "upiRef": "734902",
      "createdAt": minsAgo(15)
    },
    {
      "id": "ORD-3102",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Srinivas Rao",
      "customerPhone": "9876500004",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_nb_mutton_dum",
          "name": "Nizami Mutton Dum Biryani",
          "price": 649,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Jumbo",
            "price": 619
          },
          "selectedAddons": [
            {
              "name": "Extra Raita",
              "price": 30
            }
          ]
        },
        {
          "menuItemId": "item_nb_chicken_65",
          "name": "Chicken 65",
          "price": 259,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full",
            "price": 259
          }
        },
        {
          "menuItemId": "item_nb_double_meetha",
          "name": "Double ka Meetha",
          "price": 139,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 1186,
      "deliveryFee": 0,
      "packagingFee": 30,
      "gstAmount": 60.8,
      "grandTotal": 1276.8,
      "status": "preparing",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "c3e6f9a2b5d81407f9a3c6b2d5e81408",
      "tableNumber": "2",
      "loyaltyEarned": 59.3,
      "ebillSentAt": minsAgo(35),
      "createdAt": minsAgo(40)
    },
    {
      "id": "ORD-3103",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Aisha Begum",
      "customerPhone": "9876500005",
      "orderType": "pickup",
      "pickupCode": "PK-3103",
      "items": [
        {
          "menuItemId": "item_nb_chicken_handi",
          "name": "Chicken Family Handi (Serves 4)",
          "price": 994,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Family Handi (Serves 4)",
            "price": 899
          },
          "selectedAddons": [
            {
              "name": "Extra Salan",
              "price": 50
            },
            {
              "name": "Extra Raita",
              "price": 45
            }
          ]
        },
        {
          "menuItemId": "item_nb_galouti",
          "name": "Mutton Galouti Kebab",
          "price": 349,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full (8 pcs)",
            "price": 349
          }
        }
      ],
      "subtotal": 1343,
      "deliveryFee": 0,
      "packagingFee": 30,
      "gstAmount": 63.65,
      "grandTotal": 1336.65,
      "status": "ready",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "e7a1b4c8d2f59306a1b7e4c8d2f59307",
      "couponCode": "HANDI100",
      "discountAmount": 100,
      "loyaltyEarned": 62.15,
      "upiRef": "441820",
      "ebillSentAt": minsAgo(90),
      "createdAt": minsAgo(95)
    },
    {
      "id": "ORD-3104",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Prashanth Reddy",
      "customerPhone": "9876500006",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_nb_fry_piece",
          "name": "Chicken Fry Piece Biryani",
          "price": 349,
          "qty": 2,
          "isVeg": false,
          "selectedVariant": {
            "name": "Regular",
            "price": 349
          }
        },
        {
          "menuItemId": "item_nb_salan",
          "name": "Mirchi ka Salan",
          "price": 99,
          "qty": 1,
          "isVeg": true
        },
        {
          "menuItemId": "item_nb_shahi_tukda",
          "name": "Shahi Tukda",
          "price": 149,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 946,
      "deliveryFee": 40,
      "packagingFee": 30,
      "gstAmount": 50.8,
      "grandTotal": 1066.8,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "f2b5c8d1e4a76903b5c2f8d1e4a76904",
      "deliveryAddress": "404 Jubilee Residency, Road 36",
      "loyaltyEarned": 47.3,
      "customerRating": 5,
      "upiRef": "609283",
      "ebillSentAt": minsAgo(1495),
      "createdAt": minsAgo(1500)
    },
    {
      "id": "ORD-3105",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Harsha Vardhan",
      "customerPhone": "9876500007",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_nb_subz_dum",
          "name": "Subz Zafrani Dum Biryani",
          "price": 269,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular",
            "price": 269
          }
        },
        {
          "menuItemId": "item_nb_paneer_65",
          "name": "Paneer 65",
          "price": 229,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Full",
            "price": 229
          }
        },
        {
          "menuItemId": "item_nb_raita",
          "name": "Burhani Garlic Raita",
          "price": 79,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 925,
      "deliveryFee": 0,
      "packagingFee": 30,
      "gstAmount": 47.75,
      "grandTotal": 1002.75,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "a8c1d4e7f2b59603c1d8a4e7f2b59605",
      "tableNumber": "5",
      "loyaltyEarned": 46.25,
      "customerRating": 5,
      "createdAt": minsAgo(3060)
    },
    {
      "id": "ORD-3106",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Nadia Mirza",
      "customerPhone": "9876500008",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_nb_veg_handi",
          "name": "Veg Royal Handi (Serves 4)",
          "price": 749,
          "qty": 1,
          "isVeg": true,
          "selectedVariant": {
            "name": "Family Handi (Serves 4)",
            "price": 749
          }
        },
        {
          "menuItemId": "item_nb_rose_lassi",
          "name": "Sweet Rose Lassi",
          "price": 119,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 987,
      "deliveryFee": 40,
      "packagingFee": 30,
      "gstAmount": 47.85,
      "grandTotal": 1004.85,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "b4d7e1f5a8c23906d7e4b1f5a8c23907",
      "deliveryAddress": "12 Somajiguda Enclave, Hyderabad",
      "couponCode": "HANDI100",
      "discountAmount": 100,
      "loyaltyEarned": 44.35,
      "customerRating": 2,
      "upiRef": "883214",
      "createdAt": minsAgo(4440)
    },
    {
      "id": "ORD-3107",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Naveen Kumar",
      "customerPhone": "9876500009",
      "orderType": "pickup",
      "pickupCode": "PK-3107",
      "items": [
        {
          "menuItemId": "item_nb_egg_dum",
          "name": "Egg Dum Biryani",
          "price": 239,
          "qty": 2,
          "isVeg": false,
          "selectedVariant": {
            "name": "Regular (2 Eggs)",
            "price": 239
          }
        },
        {
          "menuItemId": "item_nb_masala_eggs",
          "name": "Double Masala Boiled Eggs",
          "price": 129,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "4 Eggs",
            "price": 129
          }
        }
      ],
      "subtotal": 607,
      "deliveryFee": 0,
      "packagingFee": 30,
      "gstAmount": 31.85,
      "grandTotal": 668.85,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "6e9f2a5b8c1d4703f2a6e9b5c8d14708",
      "loyaltyEarned": 30.35,
      "customerRating": 5,
      "upiRef": "154920",
      "createdAt": minsAgo(5820)
    },
    {
      "id": "ORD-3108",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Sameer Ali",
      "customerPhone": "9876500011",
      "orderType": "dine_in",
      "items": [
        {
          "menuItemId": "item_nb_mutton_dum",
          "name": "Nizami Mutton Dum Biryani",
          "price": 474,
          "qty": 2,
          "isVeg": false,
          "selectedVariant": {
            "name": "Regular",
            "price": 429
          },
          "selectedAddons": [
            {
              "name": "Double Masala",
              "price": 45
            }
          ]
        },
        {
          "menuItemId": "item_nb_double_meetha",
          "name": "Double ka Meetha",
          "price": 139,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 1226,
      "deliveryFee": 0,
      "packagingFee": 30,
      "gstAmount": 62.8,
      "grandTotal": 1318.8,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "8a2b5c9d3e6f1407b5c8a2d9e3f61409",
      "tableNumber": "4",
      "loyaltyEarned": 61.3,
      "customerRating": 5,
      "createdAt": minsAgo(7380)
    },
    {
      "id": "ORD-3109",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Swathi Goud",
      "customerPhone": "9876500012",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_nb_paneer_biryani",
          "name": "Paneer Tikka Biryani",
          "price": 299,
          "qty": 2,
          "isVeg": true,
          "selectedVariant": {
            "name": "Regular",
            "price": 299
          }
        },
        {
          "menuItemId": "item_nb_raita",
          "name": "Burhani Garlic Raita",
          "price": 79,
          "qty": 1,
          "isVeg": true
        },
        {
          "menuItemId": "item_nb_shahi_tukda",
          "name": "Shahi Tukda",
          "price": 149,
          "qty": 1,
          "isVeg": true
        }
      ],
      "subtotal": 826,
      "deliveryFee": 40,
      "packagingFee": 30,
      "gstAmount": 36.54,
      "grandTotal": 767.34,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "1c4d7e2f5a8b9603d7e1c4f2a5b89610",
      "deliveryAddress": "71 Srinagar Colony, Hyderabad",
      "couponCode": "BIRYANI20",
      "discountAmount": 165.2,
      "loyaltyEarned": 33.04,
      "customerRating": 4,
      "upiRef": "391048",
      "createdAt": minsAgo(8880)
    },
    {
      "id": "ORD-3089",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Imran Qureshi",
      "customerPhone": "9876500014",
      "orderType": "delivery",
      "items": [
        {
          "menuItemId": "item_nb_chicken_dum",
          "name": "Hyderabadi Chicken Dum Biryani",
          "price": 479,
          "qty": 2,
          "isVeg": false,
          "selectedVariant": {
            "name": "Jumbo",
            "price": 479
          }
        },
        {
          "menuItemId": "item_nb_chicken_65",
          "name": "Chicken 65",
          "price": 259,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Full",
            "price": 259
          }
        },
        {
          "menuItemId": "item_nb_rose_lassi",
          "name": "Sweet Rose Lassi",
          "price": 119,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 1455,
      "deliveryFee": 40,
      "packagingFee": 30,
      "gstAmount": 76.25,
      "grandTotal": 1601.25,
      "status": "delivered",
      "paymentMethod": "upi_qr",
      "paymentStatus": "paid",
      "publicBillToken": "3f6a9b2c5d8e1704a9b3f6c2d5e81711",
      "deliveryAddress": "28 Masab Tank, Hyderabad",
      "loyaltyEarned": 72.75,
      "customerRating": 5,
      "upiRef": "558290",
      "createdAt": minsAgo(23340)
    },
    {
      "id": "ORD-3082",
      "restaurantId": "rest_nizams_biryani",
      "customerName": "Lakshmi Narayana",
      "customerPhone": "9876500016",
      "orderType": "pickup",
      "pickupCode": "PK-3082",
      "items": [
        {
          "menuItemId": "item_nb_chicken_handi",
          "name": "Chicken Family Handi (Serves 4)",
          "price": 899,
          "qty": 1,
          "isVeg": false,
          "selectedVariant": {
            "name": "Family Handi (Serves 4)",
            "price": 899
          }
        },
        {
          "menuItemId": "item_nb_salan",
          "name": "Mirchi ka Salan",
          "price": 99,
          "qty": 2,
          "isVeg": true
        }
      ],
      "subtotal": 1097,
      "deliveryFee": 0,
      "packagingFee": 30,
      "gstAmount": 56.35,
      "grandTotal": 1183.35,
      "status": "delivered",
      "paymentMethod": "counter_cash",
      "paymentStatus": "paid",
      "publicBillToken": "5b8c1d4e7f2a9306c1d5b8e4f7a29312",
      "loyaltyEarned": 54.85,
      "customerRating": 5,
      "createdAt": minsAgo(28920)
    }
  ],
  "coupons": [
    {
      "id": "cpn_sr_direct10",
      "restaurantId": "rest_spice_route",
      "code": "DIRECT10",
      "title": "Direct Order 10% Off",
      "description": "Save 10% on direct orders above ₹199 (max ₹120).",
      "discountType": "percent",
      "value": 10,
      "maxDiscount": 120,
      "minOrderAmount": 199,
      "isAutoApply": false,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 0,
      "usageCount": 14,
      "priority": 10,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 20)
    },
    {
      "id": "cpn_sr_thali50",
      "restaurantId": "rest_spice_route",
      "code": "THALI50",
      "title": "Flat ₹50 Off Thali Combos",
      "description": "Instant ₹50 savings on orders ₹299 and above.",
      "discountType": "flat",
      "value": 50,
      "maxDiscount": 0,
      "minOrderAmount": 299,
      "isAutoApply": false,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 100,
      "usageCount": 22,
      "priority": 15,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 15)
    },
    {
      "id": "cpn_sr_auto599",
      "restaurantId": "rest_spice_route",
      "code": "FEAST75",
      "title": "Family Feast Auto-Save",
      "description": "Auto-applied flat ₹75 off on carts ₹599 or more.",
      "discountType": "flat",
      "value": 75,
      "maxDiscount": 0,
      "minOrderAmount": 599,
      "isAutoApply": true,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": ["delivery", "pickup"],
      "usageLimit": 0,
      "usageCount": 9,
      "priority": 25,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 10)
    },
    {
      "id": "cpn_sr_hh_dinner",
      "restaurantId": "rest_spice_route",
      "code": "EARLYBIRD20",
      "title": "Early Dinner Happy Hour",
      "description": "20% off up to ₹150 every evening 5:00–7:30 PM IST.",
      "discountType": "percent",
      "value": 20,
      "maxDiscount": 150,
      "minOrderAmount": 249,
      "isAutoApply": true,
      "isHappyHour": true,
      "happyHourStart": "17:00",
      "happyHourEnd": "19:30",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 200,
      "usageCount": 18,
      "priority": 30,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 8)
    },
    {
      "id": "cpn_bc_brew15",
      "restaurantId": "rest_brew_crumb",
      "code": "BREW15",
      "title": "Fresh Brew 15% Off",
      "description": "15% off coffee & bakery orders above ₹199 (max ₹100).",
      "discountType": "percent",
      "value": 15,
      "maxDiscount": 100,
      "minOrderAmount": 199,
      "isAutoApply": false,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 0,
      "usageCount": 11,
      "priority": 10,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 18)
    },
    {
      "id": "cpn_bc_combo100",
      "restaurantId": "rest_brew_crumb",
      "code": "COMBO100",
      "title": "Cafe Combo ₹100 Off",
      "description": "Save ₹100 flat on brunch & combo spreads ₹499+.",
      "discountType": "flat",
      "value": 100,
      "maxDiscount": 0,
      "minOrderAmount": 499,
      "isAutoApply": false,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 75,
      "usageCount": 16,
      "priority": 15,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 12)
    },
    {
      "id": "cpn_bc_auto499",
      "restaurantId": "rest_brew_crumb",
      "code": "CAFETREAT60",
      "title": "Bakery Box Auto-Discount",
      "description": "Automatically get ₹60 off carts ₹499 and above.",
      "discountType": "flat",
      "value": 60,
      "maxDiscount": 0,
      "minOrderAmount": 499,
      "isAutoApply": true,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 0,
      "usageCount": 7,
      "priority": 20,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 7)
    },
    {
      "id": "cpn_bc_hh_coffee",
      "restaurantId": "rest_brew_crumb",
      "code": "BREW25HH",
      "title": "Afternoon Coffee Happy Hour",
      "description": "25% off up to ₹125 between 3:00–6:00 PM IST.",
      "discountType": "percent",
      "value": 25,
      "maxDiscount": 125,
      "minOrderAmount": 199,
      "isAutoApply": true,
      "isHappyHour": true,
      "happyHourStart": "15:00",
      "happyHourEnd": "18:00",
      "activeDays": [1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 150,
      "usageCount": 12,
      "priority": 30,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 5)
    },
    {
      "id": "cpn_nb_biryani20",
      "restaurantId": "rest_nizams_biryani",
      "code": "BIRYANI20",
      "title": "Royal Biryani 20% Off",
      "description": "Enjoy 20% off up to ₹160 on orders ₹399+.",
      "discountType": "percent",
      "value": 20,
      "maxDiscount": 160,
      "minOrderAmount": 399,
      "isAutoApply": false,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 0,
      "usageCount": 19,
      "priority": 10,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 16)
    },
    {
      "id": "cpn_nb_handi100",
      "restaurantId": "rest_nizams_biryani",
      "code": "HANDI100",
      "title": "Family Handi ₹100 Off",
      "description": "Flat ₹100 off on dum biryani handi orders ₹699+.",
      "discountType": "flat",
      "value": 100,
      "maxDiscount": 0,
      "minOrderAmount": 699,
      "isAutoApply": false,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 120,
      "usageCount": 24,
      "priority": 15,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 10)
    },
    {
      "id": "cpn_nb_auto699",
      "restaurantId": "rest_nizams_biryani",
      "code": "DAWAT100",
      "title": "Dawat Auto-Save ₹100",
      "description": "Auto-applied flat ₹100 off on family carts ₹699+.",
      "discountType": "flat",
      "value": 100,
      "maxDiscount": 0,
      "minOrderAmount": 699,
      "isAutoApply": true,
      "isHappyHour": false,
      "happyHourStart": "",
      "happyHourEnd": "",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": ["delivery", "pickup"],
      "usageLimit": 0,
      "usageCount": 15,
      "priority": 25,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 9)
    },
    {
      "id": "cpn_nb_hh_lunch",
      "restaurantId": "rest_nizams_biryani",
      "code": "LUNCHFEAST15",
      "title": "Midday Dum Happy Hour",
      "description": "15% off up to ₹140 during lunch 12:00–3:00 PM IST.",
      "discountType": "percent",
      "value": 15,
      "maxDiscount": 140,
      "minOrderAmount": 299,
      "isAutoApply": true,
      "isHappyHour": true,
      "happyHourStart": "12:00",
      "happyHourEnd": "15:00",
      "activeDays": [0, 1, 2, 3, 4, 5, 6],
      "applicableOrderTypes": [],
      "usageLimit": 250,
      "usageCount": 27,
      "priority": 30,
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 6)
    }
  ],
  "customerFeedback": [
    {
      "id": "fb_sr_1",
      "restaurantId": "rest_spice_route",
      "orderId": "ORD-1104",
      "customerName": "Sneha Reddy",
      "customerPhone": "9876500004",
      "rating": 5,
      "comment": "Butter chicken and garlic naan arrived piping hot in 25 minutes. Way better than ordering on apps!",
      "tags": ["Delicious Food", "Hot & Fresh", "Fast Delivery"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": true,
      "resolvedAt": minsAgo(60 * 24 * 1),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 1),
      "createdAt": minsAgo(60 * 24 * 1)
    },
    {
      "id": "fb_sr_2",
      "restaurantId": "rest_spice_route",
      "orderId": "ORD-1105",
      "customerName": "Vikram Menon",
      "customerPhone": "9876500005",
      "rating": 3,
      "comment": "Dal Makhani was super creamy, though gulab jamun syrup leaked slightly in the delivery bag.",
      "tags": ["Packaging Issue"],
      "routingAction": "private_manager",
      "resolutionStatus": "open",
      "managerNote": "",
      "googleClickTracked": false,
      "resolvedAt": null,
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 2),
      "createdAt": minsAgo(60 * 24 * 2)
    },
    {
      "id": "fb_sr_3",
      "restaurantId": "rest_spice_route",
      "orderId": "ORD-1106",
      "customerName": "Ananya Sharma",
      "customerPhone": "9876500006",
      "rating": 5,
      "comment": "Loved the Malai Chaap and easy UPI payment right on the table QR.",
      "tags": ["Delicious Food", "Easy Ordering"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": false,
      "resolvedAt": minsAgo(60 * 24 * 3),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 3),
      "createdAt": minsAgo(60 * 24 * 3)
    },
    {
      "id": "fb_sr_4",
      "restaurantId": "rest_spice_route",
      "orderId": "ORD-1107",
      "customerName": "Karthik Iyer",
      "customerPhone": "9876500007",
      "rating": 5,
      "comment": "Instant WhatsApp e-Bill with GSTIN saved us time for our office dinner reimbursement.",
      "tags": ["Easy Ordering", "Good Value"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": true,
      "resolvedAt": minsAgo(60 * 24 * 4),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 4),
      "createdAt": minsAgo(60 * 24 * 4)
    },
    {
      "id": "fb_bc_1",
      "restaurantId": "rest_brew_crumb",
      "orderId": "ORD-2104",
      "customerName": "Kabir Bhatia",
      "customerPhone": "9876500015",
      "rating": 5,
      "comment": "Crispy Paneer Burger and Peri Peri Fries were still crunchy on delivery. Huge fan!",
      "tags": ["Delicious Food", "Great Packaging"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": true,
      "resolvedAt": minsAgo(60 * 24 * 1),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 1),
      "createdAt": minsAgo(60 * 24 * 1)
    },
    {
      "id": "fb_bc_2",
      "restaurantId": "rest_brew_crumb",
      "orderId": "ORD-2105",
      "customerName": "Tanvi Deshpande",
      "customerPhone": "9876500016",
      "rating": 5,
      "comment": "Best Hazelnut Latte in Bandra. Ordering straight from the table QR was effortless.",
      "tags": ["Delicious Food", "Easy Ordering"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": false,
      "resolvedAt": minsAgo(60 * 24 * 2),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 2),
      "createdAt": minsAgo(60 * 24 * 2)
    },
    {
      "id": "fb_bc_3",
      "restaurantId": "rest_brew_crumb",
      "orderId": "ORD-2106",
      "customerName": "Aditya Joshi",
      "customerPhone": "9876500017",
      "rating": 3,
      "comment": "Great Arrabbiata flavour, please pack extra chilli flakes and tissues for pickup orders.",
      "tags": ["Packaging Issue", "Missing Item"],
      "routingAction": "private_manager",
      "resolutionStatus": "acknowledged",
      "managerNote": "Noted with pickup counter team to double-check condiment sachets.",
      "googleClickTracked": false,
      "resolvedAt": null,
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 2),
      "createdAt": minsAgo(60 * 24 * 3)
    },
    {
      "id": "fb_bc_4",
      "restaurantId": "rest_brew_crumb",
      "orderId": "ORD-2107",
      "customerName": "Pooja Sethi",
      "customerPhone": "9876500018",
      "rating": 5,
      "comment": "Warm brownie with vanilla scoop + BREW15 coupon made our Friday evening!",
      "tags": ["Delicious Food", "Good Value"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": true,
      "resolvedAt": minsAgo(60 * 24 * 4),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 4),
      "createdAt": minsAgo(60 * 24 * 4)
    },
    {
      "id": "fb_nb_1",
      "restaurantId": "rest_nizams_biryani",
      "orderId": "ORD-3104",
      "customerName": "Prashanth Reddy",
      "customerPhone": "9876500006",
      "rating": 5,
      "comment": "Authentic kachchi dum aroma! Chicken Fry Piece Biryani reminded me of Old City weddings.",
      "tags": ["Delicious Food", "Hot & Fresh"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": true,
      "resolvedAt": minsAgo(60 * 24 * 1),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 1),
      "createdAt": minsAgo(60 * 24 * 1)
    },
    {
      "id": "fb_nb_2",
      "restaurantId": "rest_nizams_biryani",
      "orderId": "ORD-3105",
      "customerName": "Harsha Vardhan",
      "customerPhone": "9876500007",
      "rating": 5,
      "comment": "Ordered Subz Zafrani Biryani and Paneer 65 for our team lunch—super fast table service.",
      "tags": ["Friendly Staff", "Fast Delivery"],
      "routingAction": "google_review",
      "resolutionStatus": "resolved",
      "managerNote": "",
      "googleClickTracked": false,
      "resolvedAt": minsAgo(60 * 24 * 2),
      "resolvedBy": null,
      "updatedAt": minsAgo(60 * 24 * 2),
      "createdAt": minsAgo(60 * 24 * 2)
    },
    {
      "id": "fb_nb_3",
      "restaurantId": "rest_nizams_biryani",
      "orderId": "ORD-3106",
      "customerName": "Nadia Mirza",
      "customerPhone": "9876500008",
      "rating": 2,
      "comment": "The handi biryani tasted wonderful, but extra raita cup was missing from our family pack.",
      "tags": ["Missing Item"],
      "routingAction": "private_manager",
      "resolutionStatus": "resolved",
      "managerNote": "Sent apology on WhatsApp and issued ₹75 complimentary credit.",
      "googleClickTracked": false,
      "resolvedAt": minsAgo(60 * 24 * 2),
      "resolvedBy": "Owner",
      "updatedAt": minsAgo(60 * 24 * 2),
      "createdAt": minsAgo(60 * 24 * 3)
    },
    {
      "id": "fb_nb_4",
      "restaurantId": "rest_nizams_biryani",
      "orderId": "ORD-3107",
      "customerName": "Naveen Kumar",
      "customerPhone": "9876500009",
      "rating": 5,
      "comment": "Zero commission ordering with instant UPI receipt and Shahi Tukda to finish—10/10!",
      "createdAt": minsAgo(60 * 24 * 4)
    }
  ],
  "tables": [
    {
      "id": "tbl_sr_1",
      "restaurantId": "rest_spice_route",
      "tableNumber": "1",
      "qrToken": "srT1x7Kp4mNv9qWz",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 40)
    },
    {
      "id": "tbl_sr_2",
      "restaurantId": "rest_spice_route",
      "tableNumber": "2",
      "qrToken": "srT2b8Lr6pYw3cVn",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 40)
    },
    {
      "id": "tbl_sr_3",
      "restaurantId": "rest_spice_route",
      "tableNumber": "3",
      "qrToken": "srT3d4Ms8nZx5fHj",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 40)
    },
    {
      "id": "tbl_sr_4",
      "restaurantId": "rest_spice_route",
      "tableNumber": "4",
      "qrToken": "srT4g6Nt2qCv7kPm",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 40)
    },
    {
      "id": "tbl_sr_5",
      "restaurantId": "rest_spice_route",
      "tableNumber": "5",
      "qrToken": "srT5k9mQp2xR7vLn",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 40)
    },
    {
      "id": "tbl_sr_6",
      "restaurantId": "rest_spice_route",
      "tableNumber": "6",
      "qrToken": "srT6h3Pw5rBt8yDq",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 40)
    },
    {
      "id": "tbl_bc_1",
      "restaurantId": "rest_brew_crumb",
      "tableNumber": "1",
      "qrToken": "bcT1f5Qx9wJm2nKs",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 32)
    },
    {
      "id": "tbl_bc_2",
      "restaurantId": "rest_brew_crumb",
      "tableNumber": "2",
      "qrToken": "bcT2r7Tz3cVn6pLy",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 32)
    },
    {
      "id": "tbl_bc_3",
      "restaurantId": "rest_brew_crumb",
      "tableNumber": "3",
      "qrToken": "bcT3m8Wp4kHb9vRx",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 32)
    },
    {
      "id": "tbl_bc_4",
      "restaurantId": "rest_brew_crumb",
      "tableNumber": "4",
      "qrToken": "bcT4n2Ys6dFq8gTz",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 32)
    },
    {
      "id": "tbl_bc_5",
      "restaurantId": "rest_brew_crumb",
      "tableNumber": "5",
      "qrToken": "bcT5q4Bv8jMc3wDn",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 32)
    },
    {
      "id": "tbl_bc_6",
      "restaurantId": "rest_brew_crumb",
      "tableNumber": "6",
      "qrToken": "bcT6w9Cd5xGp7hKj",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 32)
    },
    {
      "id": "tbl_nb_1",
      "restaurantId": "rest_nizams_biryani",
      "tableNumber": "1",
      "qrToken": "nbQ8x2Lm5vRp9kTz",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 28)
    },
    {
      "id": "tbl_nb_2",
      "restaurantId": "rest_nizams_biryani",
      "tableNumber": "2",
      "qrToken": "nbK4w7Vn3qHs6jYx",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 28)
    },
    {
      "id": "tbl_nb_3",
      "restaurantId": "rest_nizams_biryani",
      "tableNumber": "3",
      "qrToken": "nbM9c3Pz8dGf2rWn",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 28)
    },
    {
      "id": "tbl_nb_4",
      "restaurantId": "rest_nizams_biryani",
      "tableNumber": "4",
      "qrToken": "nbR6t5Kb2xJp7nVq",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 28)
    },
    {
      "id": "tbl_nb_5",
      "restaurantId": "rest_nizams_biryani",
      "tableNumber": "5",
      "qrToken": "nbD2y8Nc4mWt9sLh",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 28)
    },
    {
      "id": "tbl_nb_6",
      "restaurantId": "rest_nizams_biryani",
      "tableNumber": "6",
      "qrToken": "nbF7p4Xq6bKr3vJm",
      "isActive": true,
      "createdAt": minsAgo(60 * 24 * 28)
    }
  ]
  };

  const baseSeed: PlatformData = {
    ...baseData,
    menuItems: [
      ...baseData.menuItems.map((item) => {
        const meta = SEED_DYNAMIC_MENU_META[item.id];
        return {
          ...item,
          dietaryTags: meta?.dietaryTags ?? (item.isVeg ? ['veg'] : ['non_veg']),
          allergens: meta?.allergens ?? [],
          spiceLevel: meta?.spiceLevel ?? 'none',
          isCombo: false,
          comboItems: [],
          compareAtPrice: 0,
        };
      }),
      ...SEED_COMBO_ITEMS,
    ],
    orders: [
      {
        id: 'ORD-1199',
        restaurantId: 'rest_spice_route',
        customerName: 'Ananya Rao',
        customerPhone: '9876501199',
        deliveryAddress: '18, 4th Cross, Domlur Layout, Bengaluru 560071',
        deliveryLandmark: 'Near Domlur Flyover Park',
        deliveryPincode: '560071',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_sr_paneer_tikka', name: 'Paneer Tikka', price: 265, qty: 1, isVeg: true },
          { menuItemId: 'item_sr_garlic_naan', name: 'Garlic Butter Naan', price: 69, qty: 2, isVeg: true },
        ],
        subtotal: 403,
        deliveryFee: 40,
        packagingFee: 25,
        gstAmount: 23.4,
        grandTotal: 491.4,
        status: 'out_for_delivery',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: '774102',
        publicBillToken: 'a1b2c3d4e5f60718293a4b5c6d7e8f91',
        riderName: 'Rohan Verma',
        riderPhone: '9820112233',
        riderLat: 12.965277,
        riderLng: 77.639895,
        riderHeading: 190.75,
        riderLocationUpdatedAt: minsAgo(1),
        deliveryLat: 12.959172,
        deliveryLng: 77.638732,
        etaMinutes: 4,
        trackingEvents: [
          { status: 'pending', label: 'Pending', timestamp: minsAgo(28), note: 'Order received from storefront' },
          { status: 'accepted', label: 'Accepted', timestamp: minsAgo(25), note: 'Confirmed by kitchen' },
          { status: 'preparing', label: 'Preparing', timestamp: minsAgo(21), note: 'Chef started live tandoor prep' },
          { status: 'ready', label: 'Ready', timestamp: minsAgo(10), note: 'Packed & sealed for dispatch' },
          { status: 'out_for_delivery', label: 'Out for Delivery', timestamp: minsAgo(6), note: 'Assigned to Rohan Verma' },
        ],
        createdAt: minsAgo(28),
      },
      {
        id: 'ORD-2199',
        restaurantId: 'rest_brew_crumb',
        customerName: 'Meher Kapoor',
        customerPhone: '9876502199',
        deliveryAddress: '204 Sea Breeze, Pali Hill, Bandra West, Mumbai 400050',
        deliveryLandmark: 'Opposite Pali Naka',
        deliveryPincode: '400050',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_bc_paneer_burger', name: 'Crispy Paneer Burger', price: 235, qty: 1, isVeg: true },
          { menuItemId: 'item_bc_iced_latte', name: 'Iced Caramel Latte', price: 215, qty: 1, isVeg: true },
        ],
        subtotal: 450,
        deliveryFee: 0,
        packagingFee: 20,
        gstAmount: 23.5,
        grandTotal: 493.5,
        status: 'out_for_delivery',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: '883219',
        publicBillToken: 'b2c3d4e5f60718293a4b5c6d7e8f9202',
        riderName: 'Imran Shaikh',
        riderPhone: '9820445566',
        riderLat: 19.059885,
        riderLng: 72.826823,
        riderHeading: 342.5,
        riderLocationUpdatedAt: minsAgo(1),
        deliveryLat: 19.066840,
        deliveryLng: 72.824510,
        etaMinutes: 3,
        trackingEvents: [
          { status: 'pending', label: 'Pending', timestamp: minsAgo(22), note: 'Order placed online' },
          { status: 'accepted', label: 'Accepted', timestamp: minsAgo(20) },
          { status: 'preparing', label: 'Preparing', timestamp: minsAgo(16), note: 'Brewing fresh espresso' },
          { status: 'ready', label: 'Ready', timestamp: minsAgo(8) },
          { status: 'out_for_delivery', label: 'Out for Delivery', timestamp: minsAgo(5), note: 'Assigned to Imran Shaikh' },
        ],
        createdAt: minsAgo(22),
      },
      {
        id: 'ORD-3199',
        restaurantId: 'rest_nizams_biryani',
        customerName: 'Siddharth Nair',
        customerPhone: '9876503199',
        deliveryAddress: '12B Crest Villas, Road 36, Jubilee Hills, Hyderabad 500033',
        deliveryLandmark: 'Near Jubilee Checkpost',
        deliveryPincode: '500033',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Chicken Dum Biryani', price: 349, qty: 2, isVeg: false },
          { menuItemId: 'item_nb_salan', name: 'Mirchi ka Salan', price: 99, qty: 1, isVeg: true },
        ],
        subtotal: 797,
        deliveryFee: 0,
        packagingFee: 30,
        gstAmount: 41.35,
        grandTotal: 868.35,
        status: 'out_for_delivery',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: '991408',
        publicBillToken: 'c3d4e5f60718293a4b5c6d7e8f930303',
        riderName: 'Vikram Reddy',
        riderPhone: '9849077889',
        riderLat: 17.424197,
        riderLng: 78.423566,
        riderHeading: 296.2,
        riderLocationUpdatedAt: minsAgo(1),
        deliveryLat: 17.431910,
        deliveryLng: 78.407120,
        etaMinutes: 5,
        trackingEvents: [
          { status: 'pending', label: 'Pending', timestamp: minsAgo(34) },
          { status: 'accepted', label: 'Accepted', timestamp: minsAgo(30) },
          { status: 'preparing', label: 'Preparing', timestamp: minsAgo(24), note: 'Handi sealed & ready on dum' },
          { status: 'ready', label: 'Ready', timestamp: minsAgo(11) },
          { status: 'out_for_delivery', label: 'Out for Delivery', timestamp: minsAgo(7), note: 'Assigned to Vikram Reddy' },
        ],
        createdAt: minsAgo(34),
      },
      {
        id: 'ORD-1205',
        restaurantId: 'rest_spice_route',
        customerName: 'Table T4 Group',
        customerPhone: '9876501205',
        orderType: 'dine_in',
        tableNumber: 'T4',
        items: [
          { menuItemId: 'item_sr_paneer', name: 'Paneer Butter Masala', price: 320, qty: 2, isVeg: true },
          { menuItemId: 'item_sr_butter_chicken', name: 'Butter Chicken', price: 380, qty: 1, isVeg: false },
          { menuItemId: 'item_sr_naan', name: 'Butter Naan', price: 60, qty: 3, isVeg: true },
        ],
        subtotal: 1200,
        deliveryFee: 0,
        packagingFee: 0,
        gstAmount: 60,
        grandTotal: 1260,
        status: 'ready',
        paymentMethod: 'upi_qr',
        paymentStatus: 'pending_verification',
        publicBillToken: 'd4e5f60718293a4b5c6d7e8f94040404',
        paymentSplits: [
          {
            id: 'split_1205_1',
            orderId: 'ORD-1205',
            restaurantId: 'rest_spice_route',
            splitMode: 'equal',
            label: 'Guest 1',
            paymentMethod: 'upi_qr',
            amount: 420,
            assignedItems: [],
            status: 'paid',
            transactionRef: 'UTR120501',
            paidAt: minsAgo(12),
            createdAt: minsAgo(40),
          },
          {
            id: 'split_1205_2',
            orderId: 'ORD-1205',
            restaurantId: 'rest_spice_route',
            splitMode: 'equal',
            label: 'Guest 2',
            paymentMethod: 'card',
            amount: 420,
            assignedItems: [],
            status: 'paid',
            transactionRef: 'CARD120502',
            paidAt: minsAgo(8),
            createdAt: minsAgo(40),
          },
          {
            id: 'split_1205_3',
            orderId: 'ORD-1205',
            restaurantId: 'rest_spice_route',
            splitMode: 'equal',
            label: 'Guest 3',
            paymentMethod: 'upi_qr',
            amount: 420,
            assignedItems: [],
            status: 'pending',
            transactionRef: '',
            paidAt: null,
            createdAt: minsAgo(40),
          },
        ],
        createdAt: minsAgo(42),
      },
      {
        id: 'ORD-2205',
        restaurantId: 'rest_brew_crumb',
        customerName: 'Neha Kulkarni',
        customerPhone: '9820102205',
        orderType: 'pickup',
        pickupCode: 'PK-2205',
        items: [
          { menuItemId: 'item_bc_spanish_latte', name: 'Spanish Iced Latte', price: 240, qty: 2, isVeg: true },
          { menuItemId: 'item_bc_avo_toast', name: 'Sourdough Avocado Toast', price: 300, qty: 1, isVeg: true },
        ],
        subtotal: 780,
        deliveryFee: 0,
        packagingFee: 20,
        gstAmount: 40,
        grandTotal: 840,
        status: 'delivered',
        paymentMethod: 'counter_cash',
        paymentStatus: 'paid',
        publicBillToken: 'e5f60718293a4b5c6d7e8f9505050505',
        paymentSplits: [
          {
            id: 'split_2205_1',
            orderId: 'ORD-2205',
            restaurantId: 'rest_brew_crumb',
            splitMode: 'mixed_tender',
            label: 'Cash Tender',
            paymentMethod: 'cash',
            amount: 500,
            assignedItems: [],
            status: 'paid',
            transactionRef: 'CASH-POS-2205',
            paidAt: minsAgo(55),
            createdAt: minsAgo(58),
          },
          {
            id: 'split_2205_2',
            orderId: 'ORD-2205',
            restaurantId: 'rest_brew_crumb',
            splitMode: 'mixed_tender',
            label: 'UPI Share',
            paymentMethod: 'upi_qr',
            amount: 340,
            assignedItems: [],
            status: 'paid',
            transactionRef: 'UPI220599',
            paidAt: minsAgo(54),
            createdAt: minsAgo(58),
          },
        ],
        createdAt: minsAgo(58),
      },
      {
        id: 'ORD-1291',
        restaurantId: 'rest_spice_route',
        customerName: 'Aarav Kulkarni',
        customerPhone: '9876500001',
        deliveryAddress: '42, Palm Grove Residency, 100 Feet Road, Indiranagar, Bengaluru 560038',
        deliveryLandmark: 'Near CMH Metro Gate 2',
        deliveryPincode: '560038',
        orderType: 'delivery',
        items: [
          {
            menuItemId: 'item_sr_paneer_bm',
            name: 'Paneer Butter Masala',
            price: 295,
            qty: 1,
            isVeg: true,
            selectedVariant: { name: 'Full (500ml)', price: 295 },
          },
          { menuItemId: 'item_sr_garlic_naan', name: 'Garlic Butter Naan', price: 69, qty: 2, isVeg: true },
          { menuItemId: 'item_sr_mango_lassi', name: 'Kesar Mango Lassi', price: 129, qty: 1, isVeg: true },
        ],
        subtotal: 562,
        deliveryFee: 0,
        packagingFee: 25,
        gstAmount: 29.35,
        grandTotal: 616.35,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: 'UTR129101',
        publicBillToken: 'f6a7b8c9d0e1f2a3b4c5d6e7f8091011',
        createdAt: minsAgo(60 * 24 * 3),
      },
      {
        id: 'ORD-1292',
        restaurantId: 'rest_spice_route',
        customerName: 'Aarav Kulkarni',
        customerPhone: '9876500001',
        deliveryAddress: 'WeWork Galaxy, 43 Residency Road, Shanthala Nagar, Bengaluru 560025',
        deliveryLandmark: 'Opposite Bishop Cotton Boys School',
        deliveryPincode: '560025',
        orderType: 'delivery',
        items: [
          {
            menuItemId: 'item_sr_paneer_tikka',
            name: 'Paneer Tikka',
            price: 169,
            qty: 1,
            isVeg: true,
            selectedVariant: { name: 'Half (4 pcs)', price: 169 },
          },
          { menuItemId: 'item_sr_dal_makhani', name: 'Dal Makhani (24-Hr Slow Cooked)', price: 255, qty: 1, isVeg: true },
        ],
        subtotal: 424,
        deliveryFee: 40,
        packagingFee: 25,
        gstAmount: 24.45,
        grandTotal: 513.45,
        status: 'delivered',
        paymentMethod: 'card',
        paymentStatus: 'paid',
        publicBillToken: 'f6a7b8c9d0e1f2a3b4c5d6e7f8091012',
        createdAt: minsAgo(60 * 24 * 7),
      },
      {
        id: 'ORD-2291',
        restaurantId: 'rest_brew_crumb',
        customerName: 'Aarav Kulkarni',
        customerPhone: '9876500001',
        deliveryAddress: '12B Seafront Apartments, Carter Road, Bandra West, Mumbai 400050',
        deliveryLandmark: 'Near Jogger Park Entrance',
        deliveryPincode: '400050',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_bc_cappuccino', name: 'Classic Cappuccino', price: 175, qty: 1, isVeg: true },
          { menuItemId: 'item_bc_croissant', name: 'Butter Croissant', price: 155, qty: 1, isVeg: true },
        ],
        subtotal: 330,
        deliveryFee: 35,
        packagingFee: 20,
        gstAmount: 19.25,
        grandTotal: 404.25,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: 'UTR229101',
        publicBillToken: 'f6a7b8c9d0e1f2a3b4c5d6e7f8092011',
        createdAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'ORD-2292',
        restaurantId: 'rest_brew_crumb',
        customerName: 'Aarav Kulkarni',
        customerPhone: '9876500001',
        deliveryAddress: 'Tower 4, One BKC, G Block, Bandra Kurla Complex, Mumbai 400051',
        deliveryLandmark: 'Beside Trident Hotel',
        deliveryPincode: '400051',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_bc_cold_coffee', name: 'Thick Cold Coffee', price: 210, qty: 1, isVeg: true },
          { menuItemId: 'item_bc_bombay_sandwich', name: 'Bombay Masala Grilled Sandwich', price: 195, qty: 1, isVeg: true },
        ],
        subtotal: 405,
        deliveryFee: 0,
        packagingFee: 20,
        gstAmount: 21.25,
        grandTotal: 446.25,
        status: 'delivered',
        paymentMethod: 'card',
        paymentStatus: 'paid',
        publicBillToken: 'f6a7b8c9d0e1f2a3b4c5d6e7f8092012',
        createdAt: minsAgo(60 * 24 * 5),
      },
      {
        id: 'ORD-3291',
        restaurantId: 'rest_nizams_biryani',
        customerName: 'Aarav Kulkarni',
        customerPhone: '9876500001',
        deliveryAddress: 'Plot 88, Road No. 10, Banjara Hills, Hyderabad 500034',
        deliveryLandmark: 'Behind GVK One Mall',
        deliveryPincode: '500034',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Hyderabadi Chicken Dum Biryani', price: 329, qty: 1, isVeg: false },
          { menuItemId: 'item_nb_salan', name: 'Mirchi Ka Salan', price: 99, qty: 1, isVeg: true },
          { menuItemId: 'item_nb_raita', name: 'Burhani Raita', price: 79, qty: 1, isVeg: true },
        ],
        subtotal: 507,
        deliveryFee: 40,
        packagingFee: 30,
        gstAmount: 28.85,
        grandTotal: 605.85,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: 'UTR329101',
        publicBillToken: 'f6a7b8c9d0e1f2a3b4c5d6e7f8093011',
        createdAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'ORD-3292',
        restaurantId: 'rest_nizams_biryani',
        customerName: 'Aarav Kulkarni',
        customerPhone: '9876500001',
        deliveryAddress: 'Cyber Towers Phase 2, HITEC City, Madhapur, Hyderabad 500081',
        deliveryLandmark: 'Near Shilparamam Craft Village',
        deliveryPincode: '500081',
        orderType: 'delivery',
        items: [
          { menuItemId: 'item_nb_mutton_dum', name: 'Nizami Mutton Dum Biryani', price: 429, qty: 1, isVeg: false },
          { menuItemId: 'item_nb_shahi_tukda', name: 'Shahi Tukda', price: 149, qty: 1, isVeg: true },
        ],
        subtotal: 578,
        deliveryFee: 40,
        packagingFee: 30,
        gstAmount: 32.4,
        grandTotal: 680.4,
        status: 'delivered',
        paymentMethod: 'counter_cash',
        paymentStatus: 'paid',
        publicBillToken: 'f6a7b8c9d0e1f2a3b4c5d6e7f8093012',
        createdAt: minsAgo(60 * 24 * 6),
      },
      // Module #18: RFM Demo Orders — Spice Route Kitchen (all 5 segments: vip, regular, new, at_risk, churned)
      {
        id: 'ORD-1901',
        restaurantId: 'rest_spice_route',
        orderType: 'delivery',
        customerName: 'Ananya Sharma',
        customerPhone: '9876500001',
        deliveryAddress: '42, Palm Grove Residency, Indiranagar, Bengaluru',
        items: [
          { menuItemId: 'item_sr_paneer_tikka', name: 'Paneer Tikka', price: 320, qty: 4, isVeg: true },
          { menuItemId: 'item_sr_paneer_bm', name: 'Paneer Butter Masala', price: 360, qty: 4, isVeg: true },
          { menuItemId: 'item_sr_garlic_naan', name: 'Garlic Naan', price: 80, qty: 6, isVeg: true },
        ],
        subtotal: 3200,
        deliveryFee: 0,
        packagingFee: 40,
        gstAmount: 162,
        grandTotal: 3402,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18a1b2c3d4e5f60718293a4b5c6d7e01',
        createdAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'ORD-1902',
        restaurantId: 'rest_spice_route',
        orderType: 'delivery',
        customerName: 'Priya Nair',
        customerPhone: '9876501103',
        deliveryAddress: '18, 12th Main, HAL 2nd Stage, Bengaluru',
        items: [
          { menuItemId: 'item_sr_paneer_tikka', name: 'Paneer Tikka', price: 320, qty: 1, isVeg: true },
          { menuItemId: 'item_sr_mango_lassi', name: 'Mango Lassi', price: 140, qty: 1, isVeg: true },
        ],
        subtotal: 460,
        deliveryFee: 40,
        packagingFee: 25,
        gstAmount: 26.25,
        grandTotal: 551.25,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18a1b2c3d4e5f60718293a4b5c6d7e02',
        createdAt: minsAgo(60 * 24 * 3),
      },
      {
        id: 'ORD-1903',
        restaurantId: 'rest_spice_route',
        orderType: 'delivery',
        customerName: 'Karthik Iyer',
        customerPhone: '9876501104',
        deliveryAddress: '7, Domlur Layout, Bengaluru',
        items: [
          { menuItemId: 'item_sr_paneer_bm', name: 'Paneer Butter Masala', price: 360, qty: 2, isVeg: true },
        ],
        subtotal: 720,
        deliveryFee: 40,
        packagingFee: 30,
        gstAmount: 39.5,
        grandTotal: 829.5,
        status: 'delivered',
        paymentMethod: 'counter_cash',
        paymentStatus: 'paid',
        publicBillToken: '18a1b2c3d4e5f60718293a4b5c6d7e03',
        createdAt: minsAgo(60 * 24 * 42),
      },
      {
        id: 'ORD-1904',
        restaurantId: 'rest_spice_route',
        orderType: 'delivery',
        customerName: 'Meera Krishnan',
        customerPhone: '9876501105',
        deliveryAddress: '91, Koramangala 4th Block, Bengaluru',
        items: [
          { menuItemId: 'item_sr_paneer_tikka', name: 'Paneer Tikka', price: 320, qty: 2, isVeg: true },
        ],
        subtotal: 640,
        deliveryFee: 40,
        packagingFee: 25,
        gstAmount: 35.25,
        grandTotal: 740.25,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18a1b2c3d4e5f60718293a4b5c6d7e04',
        createdAt: minsAgo(60 * 24 * 75),
      },
      {
        id: 'ORD-1905',
        restaurantId: 'rest_spice_route',
        orderType: 'pickup',
        customerName: 'Vikram Menon',
        customerPhone: '9876501102',
        deliveryAddress: 'Takeaway Counter',
        items: [
          { menuItemId: 'item_sr_paneer_bm', name: 'Paneer Butter Masala', price: 360, qty: 2, isVeg: true },
          { menuItemId: 'item_sr_garlic_naan', name: 'Garlic Naan', price: 80, qty: 2, isVeg: true },
        ],
        subtotal: 880,
        deliveryFee: 0,
        packagingFee: 20,
        gstAmount: 45,
        grandTotal: 945,
        status: 'delivered',
        paymentMethod: 'counter_cash',
        paymentStatus: 'paid',
        publicBillToken: '18a1b2c3d4e5f60718293a4b5c6d7e05',
        createdAt: minsAgo(60 * 24 * 18),
      },
      // Module #18: RFM Demo Orders — Brew & Crumb Café
      {
        id: 'ORD-2901',
        restaurantId: 'rest_brew_crumb',
        orderType: 'pickup',
        customerName: 'Ananya Sharma',
        customerPhone: '9876500001',
        deliveryAddress: 'Takeaway Counter',
        items: [
          { menuItemId: 'item_bc_cappuccino', name: 'Artisan Cappuccino', price: 240, qty: 6, isVeg: true },
          { menuItemId: 'item_bc_croissant', name: 'Butter Croissant', price: 220, qty: 6, isVeg: true },
          { menuItemId: 'item_bc_biscoff_cheesecake', name: 'Biscoff Cheesecake', price: 340, qty: 2, isVeg: true },
        ],
        subtotal: 3440,
        deliveryFee: 0,
        packagingFee: 30,
        gstAmount: 173.5,
        grandTotal: 3643.5,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18b1b2c3d4e5f60718293a4b5c6d7e01',
        createdAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'ORD-2902',
        restaurantId: 'rest_brew_crumb',
        orderType: 'dine_in',
        tableNumber: 'T2',
        customerName: 'Kavya Deshmukh',
        customerPhone: '9876502103',
        deliveryAddress: 'Table T2',
        items: [
          { menuItemId: 'item_bc_biscoff_cheesecake', name: 'Biscoff Cheesecake', price: 340, qty: 1, isVeg: true },
          { menuItemId: 'item_bc_cappuccino', name: 'Artisan Cappuccino', price: 240, qty: 1, isVeg: true },
        ],
        subtotal: 580,
        deliveryFee: 0,
        packagingFee: 0,
        gstAmount: 29,
        grandTotal: 609,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18b1b2c3d4e5f60718293a4b5c6d7e02',
        createdAt: minsAgo(60 * 24 * 4),
      },
      {
        id: 'ORD-2903',
        restaurantId: 'rest_brew_crumb',
        orderType: 'delivery',
        customerName: 'Arjun Kulkarni',
        customerPhone: '9876502104',
        deliveryAddress: 'Bandra West, Mumbai',
        items: [
          { menuItemId: 'item_bc_cold_coffee', name: 'Classic Cold Coffee', price: 260, qty: 2, isVeg: true },
        ],
        subtotal: 520,
        deliveryFee: 40,
        packagingFee: 20,
        gstAmount: 29,
        grandTotal: 609,
        status: 'delivered',
        paymentMethod: 'card',
        paymentStatus: 'paid',
        publicBillToken: '18b1b2c3d4e5f60718293a4b5c6d7e03',
        createdAt: minsAgo(60 * 24 * 40),
      },
      {
        id: 'ORD-2904',
        restaurantId: 'rest_brew_crumb',
        orderType: 'pickup',
        customerName: 'Siddharth Rao',
        customerPhone: '9876502102',
        deliveryAddress: 'Takeaway Counter',
        items: [
          { menuItemId: 'item_bc_cappuccino', name: 'Artisan Cappuccino', price: 240, qty: 2, isVeg: true },
          { menuItemId: 'item_bc_croissant', name: 'Butter Croissant', price: 220, qty: 1, isVeg: true },
        ],
        subtotal: 700,
        deliveryFee: 0,
        packagingFee: 20,
        gstAmount: 36,
        grandTotal: 756,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18b1b2c3d4e5f60718293a4b5c6d7e04',
        createdAt: minsAgo(60 * 24 * 18),
      },
      {
        id: 'ORD-2905',
        restaurantId: 'rest_brew_crumb',
        orderType: 'delivery',
        customerName: 'Neha Joshi',
        customerPhone: '9876502105',
        deliveryAddress: 'Khar West, Mumbai',
        items: [
          { menuItemId: 'item_bc_croissant', name: 'Butter Croissant', price: 220, qty: 2, isVeg: true },
          { menuItemId: 'item_bc_cold_coffee', name: 'Classic Cold Coffee', price: 260, qty: 1, isVeg: true },
        ],
        subtotal: 700,
        deliveryFee: 40,
        packagingFee: 25,
        gstAmount: 38.25,
        grandTotal: 803.25,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18b1b2c3d4e5f60718293a4b5c6d7e05',
        createdAt: minsAgo(60 * 24 * 78),
      },
      // Module #18: RFM Demo Orders — Nizam's Royal Biryani
      {
        id: 'ORD-3901',
        restaurantId: 'rest_nizams_biryani',
        orderType: 'delivery',
        customerName: 'Ananya Sharma',
        customerPhone: '9876500001',
        deliveryAddress: 'Plot 88, Banjara Hills, Hyderabad',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Hyderabadi Chicken Dum Biryani', price: 380, qty: 6, isVeg: false },
          { menuItemId: 'item_nb_salan', name: 'Mirchi ka Salan', price: 110, qty: 4, isVeg: true },
          { menuItemId: 'item_nb_shahi_tukda', name: 'Shahi Tukda', price: 149, qty: 4, isVeg: true },
        ],
        subtotal: 3316,
        deliveryFee: 0,
        packagingFee: 50,
        gstAmount: 168.3,
        grandTotal: 3534.3,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18c1b2c3d4e5f60718293a4b5c6d7e01',
        createdAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'ORD-3902',
        restaurantId: 'rest_nizams_biryani',
        orderType: 'dine_in',
        tableNumber: 'T4',
        customerName: 'Sana Mirza',
        customerPhone: '9876503103',
        deliveryAddress: 'Table T4',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Hyderabadi Chicken Dum Biryani', price: 380, qty: 1, isVeg: false },
          { menuItemId: 'item_nb_shahi_tukda', name: 'Shahi Tukda', price: 149, qty: 1, isVeg: true },
        ],
        subtotal: 529,
        deliveryFee: 0,
        packagingFee: 0,
        gstAmount: 26.45,
        grandTotal: 555.45,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18c1b2c3d4e5f60718293a4b5c6d7e02',
        createdAt: minsAgo(60 * 24 * 5),
      },
      {
        id: 'ORD-3903',
        restaurantId: 'rest_nizams_biryani',
        orderType: 'pickup',
        customerName: 'Rajesh Reddy',
        customerPhone: '9876503104',
        deliveryAddress: 'Takeaway Counter',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Hyderabadi Chicken Dum Biryani', price: 380, qty: 2, isVeg: false },
          { menuItemId: 'item_nb_salan', name: 'Mirchi ka Salan', price: 110, qty: 1, isVeg: true },
        ],
        subtotal: 870,
        deliveryFee: 0,
        packagingFee: 30,
        gstAmount: 45,
        grandTotal: 945,
        status: 'delivered',
        paymentMethod: 'counter_cash',
        paymentStatus: 'paid',
        publicBillToken: '18c1b2c3d4e5f60718293a4b5c6d7e03',
        createdAt: minsAgo(60 * 24 * 44),
      },
      {
        id: 'ORD-3904',
        restaurantId: 'rest_nizams_biryani',
        orderType: 'delivery',
        customerName: 'Deepika Naidu',
        customerPhone: '9876503105',
        deliveryAddress: 'Jubilee Hills, Hyderabad',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Hyderabadi Chicken Dum Biryani', price: 380, qty: 2, isVeg: false },
        ],
        subtotal: 760,
        deliveryFee: 40,
        packagingFee: 30,
        gstAmount: 41.5,
        grandTotal: 871.5,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        publicBillToken: '18c1b2c3d4e5f60718293a4b5c6d7e04',
        createdAt: minsAgo(60 * 24 * 82),
      },
      {
        id: 'ORD-3905',
        restaurantId: 'rest_nizams_biryani',
        orderType: 'delivery',
        customerName: 'Farhan Siddiqui',
        customerPhone: '9876503102',
        deliveryAddress: 'Gachibowli, Hyderabad',
        items: [
          { menuItemId: 'item_nb_chicken_dum', name: 'Hyderabadi Chicken Dum Biryani', price: 380, qty: 2, isVeg: false },
          { menuItemId: 'item_nb_salan', name: 'Mirchi ka Salan', price: 110, qty: 1, isVeg: true },
        ],
        subtotal: 870,
        deliveryFee: 40,
        packagingFee: 30,
        gstAmount: 47,
        grandTotal: 987,
        status: 'delivered',
        paymentMethod: 'counter_cash',
        paymentStatus: 'paid',
        publicBillToken: '18c1b2c3d4e5f60718293a4b5c6d7e05',
        createdAt: minsAgo(60 * 24 * 19),
      },
      ...baseData.orders,
    ],
    orderPaymentSplits: [
      {
        id: 'split_1205_1',
        orderId: 'ORD-1205',
        restaurantId: 'rest_spice_route',
        splitMode: 'equal',
        label: 'Guest 1',
        paymentMethod: 'upi_qr',
        amount: 420,
        assignedItems: [],
        status: 'paid',
        transactionRef: 'UTR120501',
        paidAt: minsAgo(12),
        createdAt: minsAgo(40),
      },
      {
        id: 'split_1205_2',
        orderId: 'ORD-1205',
        restaurantId: 'rest_spice_route',
        splitMode: 'equal',
        label: 'Guest 2',
        paymentMethod: 'card',
        amount: 420,
        assignedItems: [],
        status: 'paid',
        transactionRef: 'CARD120502',
        paidAt: minsAgo(8),
        createdAt: minsAgo(40),
      },
      {
        id: 'split_1205_3',
        orderId: 'ORD-1205',
        restaurantId: 'rest_spice_route',
        splitMode: 'equal',
        label: 'Guest 3',
        paymentMethod: 'upi_qr',
        amount: 420,
        assignedItems: [],
        status: 'pending',
        transactionRef: '',
        paidAt: null,
        createdAt: minsAgo(40),
      },
      {
        id: 'split_2205_1',
        orderId: 'ORD-2205',
        restaurantId: 'rest_brew_crumb',
        splitMode: 'mixed_tender',
        label: 'Cash Tender',
        paymentMethod: 'cash',
        amount: 500,
        assignedItems: [],
        status: 'paid',
        transactionRef: 'CASH-POS-2205',
        paidAt: minsAgo(55),
        createdAt: minsAgo(58),
      },
      {
        id: 'split_2205_2',
        orderId: 'ORD-2205',
        restaurantId: 'rest_brew_crumb',
        splitMode: 'mixed_tender',
        label: 'UPI Share',
        paymentMethod: 'upi_qr',
        amount: 340,
        assignedItems: [],
        status: 'paid',
        transactionRef: 'UPI220599',
        paidAt: minsAgo(54),
        createdAt: minsAgo(58),
      },
    ],
    customerSavedAddresses: [
      {
        id: 'addr_sr_home_1',
        restaurantId: 'rest_spice_route',
        customerPhone: '9876500001',
        label: 'Home',
        addressLine: '42, Palm Grove Residency, 100 Feet Road, Indiranagar, Bengaluru',
        landmark: 'Near CMH Metro Gate 2',
        pincode: '560038',
        isDefault: true,
        createdAt: minsAgo(60 * 24 * 12),
        updatedAt: minsAgo(60 * 24 * 3),
      },
      {
        id: 'addr_sr_work_1',
        restaurantId: 'rest_spice_route',
        customerPhone: '9876500001',
        label: 'Work',
        addressLine: 'WeWork Galaxy, 43 Residency Road, Shanthala Nagar, Bengaluru',
        landmark: 'Opposite Bishop Cotton Boys School',
        pincode: '560025',
        isDefault: false,
        createdAt: minsAgo(60 * 24 * 10),
        updatedAt: minsAgo(60 * 24 * 7),
      },
      {
        id: 'addr_bc_home_1',
        restaurantId: 'rest_brew_crumb',
        customerPhone: '9876500001',
        label: 'Home',
        addressLine: '12B Seafront Apartments, Carter Road, Bandra West, Mumbai',
        landmark: 'Near Jogger Park Entrance',
        pincode: '400050',
        isDefault: true,
        createdAt: minsAgo(60 * 24 * 9),
        updatedAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'addr_bc_work_1',
        restaurantId: 'rest_brew_crumb',
        customerPhone: '9876500001',
        label: 'Work',
        addressLine: 'Tower 4, One BKC, G Block, Bandra Kurla Complex, Mumbai',
        landmark: 'Beside Trident Hotel',
        pincode: '400051',
        isDefault: false,
        createdAt: minsAgo(60 * 24 * 8),
        updatedAt: minsAgo(60 * 24 * 5),
      },
      {
        id: 'addr_nb_home_1',
        restaurantId: 'rest_nizams_biryani',
        customerPhone: '9876500001',
        label: 'Home',
        addressLine: 'Plot 88, Road No. 10, Banjara Hills, Hyderabad',
        landmark: 'Behind GVK One Mall',
        pincode: '500034',
        isDefault: true,
        createdAt: minsAgo(60 * 24 * 11),
        updatedAt: minsAgo(60 * 24 * 2),
      },
      {
        id: 'addr_nb_work_1',
        restaurantId: 'rest_nizams_biryani',
        customerPhone: '9876500001',
        label: 'Work',
        addressLine: 'Cyber Towers Phase 2, HITEC City, Madhapur, Hyderabad',
        landmark: 'Near Shilparamam Craft Village',
        pincode: '500081',
        isDefault: false,
        createdAt: minsAgo(60 * 24 * 9),
        updatedAt: minsAgo(60 * 24 * 6),
      },
    ],
    customerFavorites: [
      // Spice Route Kitchen (4 favourites)
      { id: 'fav_sr_1', restaurantId: 'rest_spice_route', customerPhone: '9876500001', menuItemId: 'item_sr_paneer_tikka', createdAt: minsAgo(60 * 24 * 10) },
      { id: 'fav_sr_2', restaurantId: 'rest_spice_route', customerPhone: '9876500001', menuItemId: 'item_sr_paneer_bm', createdAt: minsAgo(60 * 24 * 8) },
      { id: 'fav_sr_3', restaurantId: 'rest_spice_route', customerPhone: '9876500001', menuItemId: 'item_sr_garlic_naan', createdAt: minsAgo(60 * 24 * 6) },
      { id: 'fav_sr_4', restaurantId: 'rest_spice_route', customerPhone: '9876500001', menuItemId: 'item_sr_mango_lassi', createdAt: minsAgo(60 * 24 * 3) },
      // Brew & Crumb Café (4 favourites)
      { id: 'fav_bc_1', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', menuItemId: 'item_bc_cappuccino', createdAt: minsAgo(60 * 24 * 9) },
      { id: 'fav_bc_2', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', menuItemId: 'item_bc_croissant', createdAt: minsAgo(60 * 24 * 7) },
      { id: 'fav_bc_3', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', menuItemId: 'item_bc_cold_coffee', createdAt: minsAgo(60 * 24 * 5) },
      { id: 'fav_bc_4', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', menuItemId: 'item_bc_biscoff_cheesecake', createdAt: minsAgo(60 * 24 * 2) },
      // Nizam's Royal Biryani (3 favourites)
      { id: 'fav_nb_1', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', menuItemId: 'item_nb_chicken_dum', createdAt: minsAgo(60 * 24 * 8) },
      { id: 'fav_nb_2', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', menuItemId: 'item_nb_salan', createdAt: minsAgo(60 * 24 * 6) },
      { id: 'fav_nb_3', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', menuItemId: 'item_nb_shahi_tukda', createdAt: minsAgo(60 * 24 * 4) },
    ],
    loyaltyTransactions: [
      // Spice Route Kitchen — regular customer 9876500001 (net wallet balance ₹145.50)
      { id: 'ltx_sr_1', restaurantId: 'rest_spice_route', customerPhone: '9876500001', orderId: 'ORD-1292', txType: 'cashback_earn', amount: 42.5, balanceAfter: 42.5, note: '5% cashback on ORD-1292', createdAt: minsAgo(60 * 24 * 12) },
      { id: 'ltx_sr_2', restaurantId: 'rest_spice_route', customerPhone: '9876500001', orderId: 'ORD-1291', txType: 'cashback_earn', amount: 53.0, balanceAfter: 95.5, note: '5% cashback on ORD-1291', createdAt: minsAgo(60 * 24 * 6) },
      { id: 'ltx_sr_3', restaurantId: 'rest_spice_route', customerPhone: '9876500001', orderId: null, txType: 'referral_referrer_bonus', amount: 50, balanceAfter: 145.5, note: 'Referral bonus (SPICE-0001)', createdAt: minsAgo(60 * 24 * 3) },
      // Brew & Crumb Café — regular customer 9876500001 (net wallet balance ₹118.00)
      { id: 'ltx_bc_1', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', orderId: 'ORD-2292', txType: 'cashback_earn', amount: 34.0, balanceAfter: 34.0, note: '5% cashback on ORD-2292', createdAt: minsAgo(60 * 24 * 11) },
      { id: 'ltx_bc_2', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', orderId: 'ORD-2291', txType: 'cashback_earn', amount: 34.0, balanceAfter: 68.0, note: '5% cashback on ORD-2291', createdAt: minsAgo(60 * 24 * 5) },
      { id: 'ltx_bc_3', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', orderId: null, txType: 'referral_referrer_bonus', amount: 50, balanceAfter: 118.0, note: 'Referral bonus (BREWC-0001)', createdAt: minsAgo(60 * 24 * 2) },
      // Nizam's Royal Biryani — regular customer 9876500001 (net wallet balance ₹132.00)
      { id: 'ltx_nb_1', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', orderId: 'ORD-3292', txType: 'cashback_earn', amount: 38.0, balanceAfter: 38.0, note: '5% cashback on ORD-3292', createdAt: minsAgo(60 * 24 * 9) },
      { id: 'ltx_nb_2', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', orderId: 'ORD-3291', txType: 'cashback_earn', amount: 44.0, balanceAfter: 82.0, note: '5% cashback on ORD-3291', createdAt: minsAgo(60 * 24 * 4) },
      { id: 'ltx_nb_3', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', orderId: null, txType: 'referral_referrer_bonus', amount: 50, balanceAfter: 132.0, note: 'Referral bonus (NIZAM-0001)', createdAt: minsAgo(60 * 24 * 1) },
    ],
    customerReferrals: [
      { id: 'ref_sr_1', restaurantId: 'rest_spice_route', referralCode: 'SPICE-0001', referrerPhone: '9876500001', refereePhone: '9876509101', orderId: null, referrerCredit: 50, refereeCredit: 50, createdAt: minsAgo(60 * 24 * 3) },
      { id: 'ref_bc_1', restaurantId: 'rest_brew_crumb', referralCode: 'BREWC-0001', referrerPhone: '9876500001', refereePhone: '9876509201', orderId: null, referrerCredit: 50, refereeCredit: 50, createdAt: minsAgo(60 * 24 * 2) },
      { id: 'ref_nb_1', restaurantId: 'rest_nizams_biryani', referralCode: 'NIZAM-0001', referrerPhone: '9876500001', refereePhone: '9876509301', orderId: null, referrerCredit: 50, refereeCredit: 50, createdAt: minsAgo(60 * 24 * 1) },
    ],
    customerCrmProfiles: [
      { id: 'crm_sr_1', restaurantId: 'rest_spice_route', customerPhone: '9876500001', displayName: 'Ananya Sharma', tags: ['VIP Diner', 'Spice Lover'], notes: 'Prefers extra mint chutney with starters.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 14), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: minsAgo(60 * 24 * 5), createdAt: minsAgo(60 * 24 * 25), updatedAt: minsAgo(60 * 24 * 2) },
      { id: 'crm_sr_2', restaurantId: 'rest_spice_route', customerPhone: '9876501102', displayName: 'Vikram Menon', tags: ['Weekend Regular'], notes: 'Usually orders dinner around 8 PM.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 20), whatsappOptOutAt: null, preferredOrderType: 'pickup', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 22), updatedAt: minsAgo(60 * 24 * 18) },
      { id: 'crm_sr_3', restaurantId: 'rest_spice_route', customerPhone: '9876501103', displayName: 'Priya Nair', tags: ['First Order'], notes: 'Discovered via Instagram reel.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 3), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 3), updatedAt: minsAgo(60 * 24 * 3) },
      { id: 'crm_sr_4', restaurantId: 'rest_spice_route', customerPhone: '9876501104', displayName: 'Karthik Iyer', tags: ['Veg Only'], notes: 'Likes mild spice level.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 45), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: minsAgo(60 * 24 * 7), createdAt: minsAgo(60 * 24 * 45), updatedAt: minsAgo(60 * 24 * 7) },
      { id: 'crm_sr_5', restaurantId: 'rest_spice_route', customerPhone: '9876501105', displayName: 'Meera Krishnan', tags: ['Win-Back Candidate'], notes: 'Asked for corporate lunch invoice once.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 80), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: minsAgo(60 * 24 * 14), createdAt: minsAgo(60 * 24 * 80), updatedAt: minsAgo(60 * 24 * 14) },
      { id: 'crm_sr_6', restaurantId: 'rest_spice_route', customerPhone: '9876501106', displayName: 'Rohan Verma', tags: ['Opted Out'], notes: 'Do not send promotional WhatsApp messages.', whatsappOptIn: false, whatsappOptInAt: null, whatsappOptOutAt: minsAgo(60 * 24 * 10), preferredOrderType: 'pickup', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 35), updatedAt: minsAgo(60 * 24 * 10) },
      { id: 'crm_bc_1', restaurantId: 'rest_brew_crumb', customerPhone: '9876500001', displayName: 'Ananya Sharma', tags: ['Coffee Club', 'VIP'], notes: 'Oat milk cappuccino regular.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 12), whatsappOptOutAt: null, preferredOrderType: 'pickup', lastCampaignSentAt: minsAgo(60 * 24 * 6), createdAt: minsAgo(60 * 24 * 24), updatedAt: minsAgo(60 * 24 * 2) },
      { id: 'crm_bc_2', restaurantId: 'rest_brew_crumb', customerPhone: '9876502102', displayName: 'Siddharth Rao', tags: ['Morning Regular'], notes: 'Orders croissant combo before 10 AM.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 20), whatsappOptOutAt: null, preferredOrderType: 'pickup', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 21), updatedAt: minsAgo(60 * 24 * 18) },
      { id: 'crm_bc_3', restaurantId: 'rest_brew_crumb', customerPhone: '9876502103', displayName: 'Kavya Deshmukh', tags: ['New Guest'], notes: 'Tried Biscoff cheesecake on first visit.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 4), whatsappOptOutAt: null, preferredOrderType: 'dine_in', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 4), updatedAt: minsAgo(60 * 24 * 4) },
      { id: 'crm_bc_4', restaurantId: 'rest_brew_crumb', customerPhone: '9876502104', displayName: 'Arjun Kulkarni', tags: ['Cold Coffee Fan'], notes: 'Last ordered over a month ago.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 42), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: minsAgo(60 * 24 * 8), createdAt: minsAgo(60 * 24 * 42), updatedAt: minsAgo(60 * 24 * 8) },
      { id: 'crm_bc_5', restaurantId: 'rest_brew_crumb', customerPhone: '9876502105', displayName: 'Neha Joshi', tags: ['Dormant'], notes: 'Previously ordered weekend brunch boxes.', whatsappOptIn: false, whatsappOptInAt: null, whatsappOptOutAt: minsAgo(60 * 24 * 20), preferredOrderType: 'delivery', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 82), updatedAt: minsAgo(60 * 24 * 20) },
      { id: 'crm_nb_1', restaurantId: 'rest_nizams_biryani', customerPhone: '9876500001', displayName: 'Ananya Sharma', tags: ['Biryani Royal', 'VIP'], notes: 'Always requests extra mirchi ka salan.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 15), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: minsAgo(60 * 24 * 4), createdAt: minsAgo(60 * 24 * 26), updatedAt: minsAgo(60 * 24 * 2) },
      { id: 'crm_nb_2', restaurantId: 'rest_nizams_biryani', customerPhone: '9876503102', displayName: 'Farhan Siddiqui', tags: ['Family Pack'], notes: 'Orders weekend handis for 4.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 21), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 21), updatedAt: minsAgo(60 * 24 * 19) },
      { id: 'crm_nb_3', restaurantId: 'rest_nizams_biryani', customerPhone: '9876503103', displayName: 'Sana Mirza', tags: ['New Diner'], notes: 'First order via QR table menu.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 5), whatsappOptOutAt: null, preferredOrderType: 'dine_in', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 5), updatedAt: minsAgo(60 * 24 * 5) },
      { id: 'crm_nb_4', restaurantId: 'rest_nizams_biryani', customerPhone: '9876503104', displayName: 'Rajesh Reddy', tags: ['Spicy Fan'], notes: 'Likes double masala dum biryani.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 46), whatsappOptOutAt: null, preferredOrderType: 'pickup', lastCampaignSentAt: minsAgo(60 * 24 * 9), createdAt: minsAgo(60 * 24 * 46), updatedAt: minsAgo(60 * 24 * 9) },
      { id: 'crm_nb_5', restaurantId: 'rest_nizams_biryani', customerPhone: '9876503105', displayName: 'Deepika Naidu', tags: ['Win-Back Candidate'], notes: 'No orders in 80+ days.', whatsappOptIn: true, whatsappOptInAt: minsAgo(60 * 24 * 85), whatsappOptOutAt: null, preferredOrderType: 'delivery', lastCampaignSentAt: null, createdAt: minsAgo(60 * 24 * 85), updatedAt: minsAgo(60 * 24 * 85) },
    ],
    crmWinbackCampaigns: [
      { id: 'camp_sr_1', restaurantId: 'rest_spice_route', name: 'We Miss You Comeback', targetSegment: 'at_risk', channel: 'whatsapp', couponCode: 'SPICE15', messageTemplate: 'Hi {name}, it has been a while since your last Spice Route meal! Use code {coupon} for a treat on your next direct order.', recipientCount: 1, excludedOptOutCount: 1, createdBy: 'owner', createdAt: minsAgo(60 * 24 * 7) },
      { id: 'camp_bc_1', restaurantId: 'rest_brew_crumb', name: 'Fresh Roast Return Offer', targetSegment: 'at_risk', channel: 'whatsapp', couponCode: null, messageTemplate: 'Hi {name}, fresh single-origin espresso is pouring at Brew & Crumb Café. Drop by for a warm cappuccino!', recipientCount: 1, excludedOptOutCount: 1, createdBy: 'owner', createdAt: minsAgo(60 * 24 * 8) },
      { id: 'camp_nb_1', restaurantId: 'rest_nizams_biryani', name: 'Weekend Dum Biryani Recall', targetSegment: 'at_risk', channel: 'whatsapp', couponCode: null, messageTemplate: 'Hi {name}, craving authentic Hyderabadi dum biryani at Nizam\'s Royal Biryani? Order direct for hot delivery.', recipientCount: 1, excludedOptOutCount: 0, createdBy: 'owner', createdAt: minsAgo(60 * 24 * 9) },
    ],
  };
  return enrichSeedWithFloorAndReservations(
    enrichSeedWithExpenses(
      enrichSeedWithInventory(enrichSeedWithStaffRbac(enrichSeedWithKds(baseSeed)))
    )
  );
}

const SEED_KDS_STATIONS: Record<string, { stations: string[]; warn: number; overdue: number }> = {
  rest_spice_route: {
    stations: ['Hot Kitchen', 'Tandoor & Grill', 'Beverages & Bar', 'Packing'],
    warn: 10,
    overdue: 20,
  },
  rest_brew_crumb: {
    stations: ['Espresso Bar', 'Bakery & Desserts', 'Cold Kitchen', 'Packing'],
    warn: 8,
    overdue: 16,
  },
  rest_nizams_biryani: {
    stations: ['Dum Handi', 'Grill & Starters', 'Beverages & Sweets', 'Packing'],
    warn: 10,
    overdue: 20,
  },
};

function inferSeedPrepStation(restaurantId: string, name: string): { station: string; mins: number } {
  const n = name.toLowerCase();
  if (restaurantId === 'rest_brew_crumb') {
    if (/(coffee|espresso|latte|cappuccino|mocha|americano|matcha|chai|tea|shake|frappe)/.test(n)) {
      return { station: 'Espresso Bar', mins: 5 };
    }
    if (/(cake|croissant|muffin|pastry|brownie|cookie|tart|tiramisu|waffle|pancake)/.test(n)) {
      return { station: 'Bakery & Desserts', mins: 8 };
    }
    if (/(salad|sandwich|toast|bowl|smoothie|wrap|sub)/.test(n)) {
      return { station: 'Cold Kitchen', mins: 10 };
    }
    return { station: 'Packing', mins: 4 };
  }
  if (restaurantId === 'rest_nizams_biryani') {
    if (/(biryani|handi|pulao|haleem|nihari|curry|korma|salan)/.test(n)) {
      return { station: 'Dum Handi', mins: 18 };
    }
    if (/(kebab|tikka|tandoor|65|wings|apollo|seekh|starter|roast)/.test(n)) {
      return { station: 'Grill & Starters', mins: 14 };
    }
    if (/(lassi|soda|lime|chaas|drink|juice|meetha|khubani|gulab|kheer|dessert|phirni)/.test(n)) {
      return { station: 'Beverages & Sweets', mins: 6 };
    }
    return { station: 'Packing', mins: 5 };
  }
  if (/(tandoor|tikka|kebab|naan|roti|kulcha|paratha|seekh|malai chaap|paneer)/.test(n)) {
    return { station: 'Tandoor & Grill', mins: 14 };
  }
  if (/(lassi|chaas|mojito|soda|juice|chai|coffee|drink|gulab|rasmalai|kulfi|dessert)/.test(n)) {
    return { station: 'Beverages & Bar', mins: 6 };
  }
  if (/(combo|thali|pack|box|raita|papad|salad)/.test(n)) {
    return { station: 'Packing', mins: 5 };
  }
  return { station: 'Hot Kitchen', mins: 15 };
}

function enrichSeedWithKds(data: PlatformData): PlatformData {
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const restaurants = data.restaurants.map((r) => {
    const cfg = SEED_KDS_STATIONS[r.id];
    if (!cfg) return r;
    return {
      ...r,
      kdsStations: [...cfg.stations],
      kdsWarnMinutes: cfg.warn,
      kdsOverdueMinutes: cfg.overdue,
    };
  });

  const menuItems = data.menuItems.map((item) => {
    const meta = inferSeedPrepStation(item.restaurantId, item.name);
    return {
      ...item,
      prepStation: item.prepStation || meta.station,
      estimatedPrepMinutes: item.estimatedPrepMinutes ?? meta.mins,
    };
  });

  const activeAges: Record<string, { ageMins: number; startedMins?: number; priority?: 'normal' | 'rush' }> = {
    'ORD-1101': { ageMins: 4, priority: 'normal' },
    'ORD-1102': { ageMins: 13, startedMins: 11, priority: 'normal' },
    'ORD-2101': { ageMins: 3, priority: 'normal' },
    'ORD-2102': { ageMins: 12, startedMins: 10, priority: 'normal' },
    'ORD-3101': { ageMins: 5, priority: 'normal' },
    'ORD-3102': { ageMins: 14, startedMins: 12, priority: 'normal' },
  };

  const orders = data.orders.map((o) => {
    const spec = activeAges[o.id];
    if (!spec) {
      return {
        ...o,
        kdsPriority: o.kdsPriority ?? 'normal',
        kdsStationStatus: o.kdsStationStatus ?? {},
      };
    }
    return {
      ...o,
      createdAt: minsAgo(spec.ageMins),
      kitchenStartedAt: spec.startedMins ? minsAgo(spec.startedMins) : null,
      kdsPriority: spec.priority ?? 'normal',
      kdsStationStatus: o.kdsStationStatus ?? {},
    };
  });

  const rushClones = [
    { sourceId: 'ORD-1102', id: 'ORD-1190', ageMins: 24, startedMins: 20 },
    { sourceId: 'ORD-2102', id: 'ORD-2190', ageMins: 23, startedMins: 19 },
    { sourceId: 'ORD-3102', id: 'ORD-3190', ageMins: 25, startedMins: 21 },
  ];

  const existingIds = new Set(orders.map((o) => o.id));
  for (const rc of rushClones) {
    if (existingIds.has(rc.id)) continue;
    const base = orders.find((o) => o.id === rc.sourceId);
    if (!base) continue;
    orders.push({
      ...base,
      id: rc.id,
      status: 'preparing',
      kdsPriority: 'rush',
      createdAt: minsAgo(rc.ageMins),
      kitchenStartedAt: minsAgo(rc.startedMins),
      kitchenReadyAt: null,
      kdsBumpedAt: null,
      kdsStationStatus: {},
    });
  }

  return {
    ...data,
    restaurants,
    menuItems,
    orders,
  };
}

function enrichSeedWithStaffRbac(data: PlatformData): PlatformData {
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const staffMembers: NonNullable<PlatformData['staffMembers']> = [
    { id: '11111111-1111-4111-8111-111111110001', userId: null, restaurantId: 'rest_spice_route', displayName: 'Vikram Rao', phone: '9845011101', email: 'vikram@spiceroute.in', role: 'owner', pinHash: DEMO_STAFF_PIN_HASHES.owner, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(20), createdAt: minsAgo(60 * 24 * 90), updatedAt: minsAgo(20) },
    { id: '11111111-1111-4111-8111-111111110002', userId: null, restaurantId: 'rest_spice_route', displayName: 'Meera Deshmukh', phone: '9845011102', email: 'meera@spiceroute.in', role: 'manager', pinHash: DEMO_STAFF_PIN_HASHES.manager, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(45), createdAt: minsAgo(60 * 24 * 60), updatedAt: minsAgo(45) },
    { id: '11111111-1111-4111-8111-111111110003', userId: null, restaurantId: 'rest_spice_route', displayName: 'Rohan Shetty', phone: '9845011103', email: 'rohan@spiceroute.in', role: 'cashier', pinHash: DEMO_STAFF_PIN_HASHES.cashier, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(15), createdAt: minsAgo(60 * 24 * 45), updatedAt: minsAgo(15) },
    { id: '11111111-1111-4111-8111-111111110004', userId: null, restaurantId: 'rest_spice_route', displayName: 'Chef Ravi Kumar', phone: '9845011104', email: 'ravi@spiceroute.in', role: 'chef', pinHash: DEMO_STAFF_PIN_HASHES.chef, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(10), createdAt: minsAgo(60 * 24 * 40), updatedAt: minsAgo(10) },
    { id: '11111111-1111-4111-8111-111111110005', userId: null, restaurantId: 'rest_spice_route', displayName: 'Deepak Nair', phone: '9845011105', email: 'deepak@spiceroute.in', role: 'waiter', pinHash: DEMO_STAFF_PIN_HASHES.waiter, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(35), createdAt: minsAgo(60 * 24 * 30), updatedAt: minsAgo(35) },
    { id: '22222222-2222-4222-8222-222222220001', userId: null, restaurantId: 'rest_brew_crumb', displayName: 'Ananya Kapoor', phone: '9820012201', email: 'ananya@brewandcrumb.in', role: 'owner', pinHash: DEMO_STAFF_PIN_HASHES.owner, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(30), createdAt: minsAgo(60 * 24 * 80), updatedAt: minsAgo(30) },
    { id: '22222222-2222-4222-8222-222222220002', userId: null, restaurantId: 'rest_brew_crumb', displayName: 'Kabir Malhotra', phone: '9820012202', email: 'kabir@brewandcrumb.in', role: 'manager', pinHash: DEMO_STAFF_PIN_HASHES.manager, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(60), createdAt: minsAgo(60 * 24 * 50), updatedAt: minsAgo(60) },
    { id: '22222222-2222-4222-8222-222222220003', userId: null, restaurantId: 'rest_brew_crumb', displayName: 'Neha Joshi', phone: '9820012203', email: 'neha@brewandcrumb.in', role: 'cashier', pinHash: DEMO_STAFF_PIN_HASHES.cashier, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(25), createdAt: minsAgo(60 * 24 * 35), updatedAt: minsAgo(25) },
    { id: '22222222-2222-4222-8222-222222220004', userId: null, restaurantId: 'rest_brew_crumb', displayName: 'Arjun Verma', phone: '9820012204', email: 'arjun@brewandcrumb.in', role: 'chef', pinHash: DEMO_STAFF_PIN_HASHES.chef, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(18), createdAt: minsAgo(60 * 24 * 28), updatedAt: minsAgo(18) },
    { id: '33333333-3333-4333-8333-333333330001', userId: null, restaurantId: 'rest_nizams_biryani', displayName: 'Farhan Siddiqui', phone: '9849013301', email: 'farhan@nizamsbiryani.in', role: 'owner', pinHash: DEMO_STAFF_PIN_HASHES.owner, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(40), createdAt: minsAgo(60 * 24 * 100), updatedAt: minsAgo(40) },
    { id: '33333333-3333-4333-8333-333333330002', userId: null, restaurantId: 'rest_nizams_biryani', displayName: 'Zoya Mirza', phone: '9849013302', email: 'zoya@nizamsbiryani.in', role: 'manager', pinHash: DEMO_STAFF_PIN_HASHES.manager, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(120), createdAt: minsAgo(60 * 24 * 70), updatedAt: minsAgo(120) },
    { id: '33333333-3333-4333-8333-333333330003', userId: null, restaurantId: 'rest_nizams_biryani', displayName: 'Imran Qureshi', phone: '9849013303', email: 'imran@nizamsbiryani.in', role: 'cashier', pinHash: DEMO_STAFF_PIN_HASHES.cashier, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(50), createdAt: minsAgo(60 * 24 * 42), updatedAt: minsAgo(50) },
    { id: '33333333-3333-4333-8333-333333330004', userId: null, restaurantId: 'rest_nizams_biryani', displayName: 'Chef Salim Khan', phone: '9849013304', email: 'salim@nizamsbiryani.in', role: 'chef', pinHash: DEMO_STAFF_PIN_HASHES.chef, isActive: true, permissionOverrides: {}, failedPinAttempts: 0, pinLockedUntil: null, lastLoginAt: minsAgo(12), createdAt: minsAgo(60 * 24 * 60), updatedAt: minsAgo(12) },
  ];
  const staffActivityLogs: NonNullable<PlatformData['staffActivityLogs']> = [
    { id: 'sal_sr_5', restaurantId: 'rest_spice_route', staffId: '11111111-1111-4111-8111-111111110004', staffName: 'Chef Ravi Kumar', staffRole: 'chef', action: 'permission_denied', resource: 'coupons:manage', details: { reason: 'Restricted to kitchen operations' }, createdAt: minsAgo(10) },
    { id: 'sal_sr_4', restaurantId: 'rest_spice_route', staffId: '11111111-1111-4111-8111-111111110003', staffName: 'Rohan Shetty', staffRole: 'cashier', action: 'pin_login', resource: 'pos', details: { counter: 'Main Counter' }, createdAt: minsAgo(15) },
    { id: 'sal_sr_3', restaurantId: 'rest_spice_route', staffId: '11111111-1111-4111-8111-111111110004', staffName: 'Chef Ravi Kumar', staffRole: 'chef', action: 'pin_login', resource: 'kds', details: { station: 'Tandoor & Grill' }, createdAt: minsAgo(45) },
    { id: 'sal_sr_2', restaurantId: 'rest_spice_route', staffId: '11111111-1111-4111-8111-111111110002', staffName: 'Meera Deshmukh', staffRole: 'manager', action: 'pin_login', resource: 'shift_pad', details: { device: 'Front Tablet' }, createdAt: minsAgo(120) },
    { id: 'sal_sr_1', restaurantId: 'rest_spice_route', staffId: '11111111-1111-4111-8111-111111110001', staffName: 'Vikram Rao', staffRole: 'owner', action: 'staff_created', resource: 'staff', details: { targetName: 'Deepak Nair', role: 'waiter' }, createdAt: minsAgo(60 * 24 * 3) },
    { id: 'sal_bc_4', restaurantId: 'rest_brew_crumb', staffId: '22222222-2222-4222-8222-222222220004', staffName: 'Arjun Verma', staffRole: 'chef', action: 'pin_login', resource: 'kds', details: { station: 'Bakery & Desserts' }, createdAt: minsAgo(18) },
    { id: 'sal_bc_3', restaurantId: 'rest_brew_crumb', staffId: '22222222-2222-4222-8222-222222220003', staffName: 'Neha Joshi', staffRole: 'cashier', action: 'pin_login', resource: 'pos', details: { counter: 'Espresso Bar' }, createdAt: minsAgo(25) },
    { id: 'sal_bc_2', restaurantId: 'rest_brew_crumb', staffId: '22222222-2222-4222-8222-222222220002', staffName: 'Kabir Malhotra', staffRole: 'manager', action: 'pin_login', resource: 'shift_pad', details: { device: 'Barista iPad' }, createdAt: minsAgo(90) },
    { id: 'sal_bc_1', restaurantId: 'rest_brew_crumb', staffId: '22222222-2222-4222-8222-222222220001', staffName: 'Ananya Kapoor', staffRole: 'owner', action: 'staff_created', resource: 'staff', details: { targetName: 'Neha Joshi', role: 'cashier' }, createdAt: minsAgo(60 * 24 * 2) },
    { id: 'sal_nb_4', restaurantId: 'rest_nizams_biryani', staffId: '33333333-3333-4333-8333-333333330004', staffName: 'Chef Salim Khan', staffRole: 'chef', action: 'pin_login', resource: 'kds', details: { station: 'Dum Handi' }, createdAt: minsAgo(12) },
    { id: 'sal_nb_3', restaurantId: 'rest_nizams_biryani', staffId: '33333333-3333-4333-8333-333333330003', staffName: 'Imran Qureshi', staffRole: 'cashier', action: 'pin_login', resource: 'pos', details: { counter: 'Dispatch Desk' }, createdAt: minsAgo(50) },
    { id: 'sal_nb_2', restaurantId: 'rest_nizams_biryani', staffId: '33333333-3333-4333-8333-333333330002', staffName: 'Zoya Mirza', staffRole: 'manager', action: 'role_updated', resource: 'staff', details: { targetName: 'Imran Qureshi', role: 'cashier' }, createdAt: minsAgo(60 * 24) },
    { id: 'sal_nb_1', restaurantId: 'rest_nizams_biryani', staffId: '33333333-3333-4333-8333-333333330001', staffName: 'Farhan Siddiqui', staffRole: 'owner', action: 'staff_created', resource: 'staff', details: { targetName: 'Chef Salim Khan', role: 'chef' }, createdAt: minsAgo(60 * 24 * 4) },
  ];
  return { ...data, staffMembers, staffActivityLogs };
}

function enrichSeedWithInventory(data: PlatformData): PlatformData {
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const created = minsAgo(60 * 24 * 14);
  const updated = minsAgo(45);

  const inventoryItems: NonNullable<PlatformData['inventoryItems']> = [
    // Spice Route Kitchen (9 SKUs: 2 low_stock, 1 out_of_stock)
    { id: 'inv_sr_paneer', restaurantId: 'rest_spice_route', name: 'Malai Paneer', sku: 'SR-DRY-001', category: 'dairy', unit: 'kg', currentStock: 4.5, parLevel: 3, unitCost: 380, supplierName: 'Nandini Dairy Co.', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_chicken', restaurantId: 'rest_spice_route', name: 'Boneless Chicken Thigh', sku: 'SR-PRT-001', category: 'protein', unit: 'kg', currentStock: 2.1, parLevel: 4, unitCost: 340, supplierName: 'FreshMeat Bengaluru', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_butter', restaurantId: 'rest_spice_route', name: 'Cultured White Butter', sku: 'SR-DRY-002', category: 'dairy', unit: 'kg', currentStock: 2.8, parLevel: 1.5, unitCost: 520, supplierName: 'Amul Institutional', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_cream', restaurantId: 'rest_spice_route', name: 'Fresh Cooking Cream', sku: 'SR-DRY-003', category: 'dairy', unit: 'l', currentStock: 3.5, parLevel: 2, unitCost: 240, supplierName: 'Amul Institutional', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_tomato', restaurantId: 'rest_spice_route', name: 'Roma Tomatoes', sku: 'SR-PRD-001', category: 'produce', unit: 'kg', currentStock: 12, parLevel: 6, unitCost: 48, supplierName: 'KR Market Greens', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_basmati', restaurantId: 'rest_spice_route', name: 'Aged Basmati Rice', sku: 'SR-OTH-001', category: 'other', unit: 'kg', currentStock: 18, parLevel: 8, unitCost: 118, supplierName: 'India Gate Wholesale', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_dal', restaurantId: 'rest_spice_route', name: 'Whole Black Urad Dal', sku: 'SR-OTH-002', category: 'other', unit: 'kg', currentStock: 5.4, parLevel: 3, unitCost: 145, supplierName: 'Deccan Pulses', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_masala', restaurantId: 'rest_spice_route', name: 'House Garam Masala', sku: 'SR-SPC-001', category: 'spices', unit: 'g', currentStock: 320, parLevel: 500, unitCost: 1.2, supplierName: 'Byadgi Spice House', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_sr_box', restaurantId: 'rest_spice_route', name: 'Kraft Delivery Container', sku: 'SR-PKG-001', category: 'packaging', unit: 'pcs', currentStock: 0, parLevel: 80, unitCost: 9.5, supplierName: 'EcoPack India', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    // Brew & Crumb Café (8 SKUs: 2 low_stock, 1 out_of_stock)
    { id: 'inv_bc_beans', restaurantId: 'rest_brew_crumb', name: 'Arabica Espresso Beans', sku: 'BC-BEV-001', category: 'beverage', unit: 'g', currentStock: 1400, parLevel: 1000, unitCost: 1.85, supplierName: 'Chikmagalur Roasters', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_milk', restaurantId: 'rest_brew_crumb', name: 'Barista Full Cream Milk', sku: 'BC-DRY-001', category: 'dairy', unit: 'l', currentStock: 3.2, parLevel: 6, unitCost: 68, supplierName: 'Akshayakalpa Farms', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_syrup', restaurantId: 'rest_brew_crumb', name: 'Hazelnut Syrup', sku: 'BC-BEV-002', category: 'beverage', unit: 'ml', currentStock: 1200, parLevel: 750, unitCost: 0.95, supplierName: 'Monin India', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_tonic', restaurantId: 'rest_brew_crumb', name: 'Artisanal Tonic Water', sku: 'BC-BEV-003', category: 'beverage', unit: 'ml', currentStock: 0, parLevel: 1500, unitCost: 0.38, supplierName: 'Svami Distributors', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_choco', restaurantId: 'rest_brew_crumb', name: 'Belgian Cocoa Sauce', sku: 'BC-BKR-001', category: 'bakery', unit: 'g', currentStock: 950, parLevel: 600, unitCost: 0.92, supplierName: 'Callebaut Partner', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_bread', restaurantId: 'rest_brew_crumb', name: 'Sourdough Sandwich Loaf', sku: 'BC-BKR-002', category: 'bakery', unit: 'pcs', currentStock: 18, parLevel: 10, unitCost: 14, supplierName: 'Subko Bakehouse Supply', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_patty', restaurantId: 'rest_brew_crumb', name: 'Crispy Paneer Patty', sku: 'BC-PRT-001', category: 'protein', unit: 'pcs', currentStock: 6, parLevel: 12, unitCost: 46, supplierName: 'Brew Prep Kitchen', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_bc_cup', restaurantId: 'rest_brew_crumb', name: 'Double-Wall Coffee Cup', sku: 'BC-PKG-001', category: 'packaging', unit: 'pcs', currentStock: 210, parLevel: 100, unitCost: 6.5, supplierName: 'EcoPack India', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    // Nizam's Royal Biryani (8 SKUs: 2 low_stock, 1 out_of_stock)
    { id: 'inv_nb_basmati', restaurantId: 'rest_nizams_biryani', name: 'Extra-Long Dum Basmati', sku: 'NB-OTH-001', category: 'other', unit: 'kg', currentStock: 24, parLevel: 10, unitCost: 132, supplierName: 'Charminar Grains', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_chicken', restaurantId: 'rest_nizams_biryani', name: 'Biryani Cut Chicken', sku: 'NB-PRT-001', category: 'protein', unit: 'kg', currentStock: 9.5, parLevel: 6, unitCost: 260, supplierName: 'Deccan Poultry', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_mutton', restaurantId: 'rest_nizams_biryani', name: 'Tender Goat Shoulder', sku: 'NB-PRT-002', category: 'protein', unit: 'kg', currentStock: 1.8, parLevel: 4, unitCost: 780, supplierName: 'Begum Bazar Meats', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_paneer', restaurantId: 'rest_nizams_biryani', name: 'Diced Malai Paneer', sku: 'NB-DRY-001', category: 'dairy', unit: 'kg', currentStock: 3.4, parLevel: 2, unitCost: 375, supplierName: 'Heritage Dairy', auto86MenuItems: true, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_ghee', restaurantId: 'rest_nizams_biryani', name: 'Pure Cow Ghee', sku: 'NB-DRY-002', category: 'dairy', unit: 'kg', currentStock: 2.2, parLevel: 1.5, unitCost: 690, supplierName: 'Heritage Dairy', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_saffron', restaurantId: 'rest_nizams_biryani', name: 'Kashmiri Saffron Strands', sku: 'NB-SPC-001', category: 'spices', unit: 'g', currentStock: 0, parLevel: 10, unitCost: 240, supplierName: 'Pampore Imports', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_eggs', restaurantId: 'rest_nizams_biryani', name: 'Farm Fresh Eggs', sku: 'NB-PRT-003', category: 'protein', unit: 'pcs', currentStock: 28, parLevel: 40, unitCost: 7.5, supplierName: 'Secunderabad Farms', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
    { id: 'inv_nb_handi', restaurantId: 'rest_nizams_biryani', name: 'Clay Dum Handi (Large)', sku: 'NB-PKG-001', category: 'packaging', unit: 'pcs', currentStock: 42, parLevel: 25, unitCost: 28, supplierName: 'Hyderabad Potteries', auto86MenuItems: false, isActive: true, createdAt: created, updatedAt: updated },
  ];

  const menuItemRecipes: NonNullable<PlatformData['menuItemRecipes']> = [
    // Spice Route Kitchen
    { id: 'rcp_sr_1', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_paneer_tikka', inventoryItemId: 'inv_sr_paneer', quantityPerServing: 0.16, wasteFactorPercent: 5, updatedAt: updated },
    { id: 'rcp_sr_2', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_paneer_tikka', inventoryItemId: 'inv_sr_cream', quantityPerServing: 0.03, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_sr_3', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_paneer_tikka', inventoryItemId: 'inv_sr_masala', quantityPerServing: 8, wasteFactorPercent: 2, updatedAt: updated },
    { id: 'rcp_sr_4', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_butter_chicken', inventoryItemId: 'inv_sr_chicken', quantityPerServing: 0.2, wasteFactorPercent: 5, updatedAt: updated },
    { id: 'rcp_sr_5', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_butter_chicken', inventoryItemId: 'inv_sr_butter', quantityPerServing: 0.045, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_sr_6', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_butter_chicken', inventoryItemId: 'inv_sr_cream', quantityPerServing: 0.04, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_sr_7', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_butter_chicken', inventoryItemId: 'inv_sr_tomato', quantityPerServing: 0.18, wasteFactorPercent: 8, updatedAt: updated },
    { id: 'rcp_sr_8', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_paneer_bm', inventoryItemId: 'inv_sr_paneer', quantityPerServing: 0.15, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_sr_9', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_paneer_bm', inventoryItemId: 'inv_sr_butter', quantityPerServing: 0.04, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_sr_10', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_paneer_bm', inventoryItemId: 'inv_sr_tomato', quantityPerServing: 0.16, wasteFactorPercent: 6, updatedAt: updated },
    { id: 'rcp_sr_11', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_dal_makhani', inventoryItemId: 'inv_sr_dal', quantityPerServing: 0.12, wasteFactorPercent: 3, updatedAt: updated },
    { id: 'rcp_sr_12', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_dal_makhani', inventoryItemId: 'inv_sr_butter', quantityPerServing: 0.035, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_sr_13', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_dal_makhani', inventoryItemId: 'inv_sr_cream', quantityPerServing: 0.03, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_sr_14', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_jeera_rice', inventoryItemId: 'inv_sr_basmati', quantityPerServing: 0.14, wasteFactorPercent: 2, updatedAt: updated },
    { id: 'rcp_sr_15', restaurantId: 'rest_spice_route', menuItemId: 'item_sr_jeera_rice', inventoryItemId: 'inv_sr_butter', quantityPerServing: 0.015, wasteFactorPercent: 0, updatedAt: updated },
    // Brew & Crumb Café
    { id: 'rcp_bc_1', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_cappuccino', inventoryItemId: 'inv_bc_beans', quantityPerServing: 18, wasteFactorPercent: 5, updatedAt: updated },
    { id: 'rcp_bc_2', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_cappuccino', inventoryItemId: 'inv_bc_milk', quantityPerServing: 0.18, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_bc_3', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_cappuccino', inventoryItemId: 'inv_bc_cup', quantityPerServing: 1, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_bc_4', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_hazelnut_latte', inventoryItemId: 'inv_bc_beans', quantityPerServing: 18, wasteFactorPercent: 5, updatedAt: updated },
    { id: 'rcp_bc_5', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_hazelnut_latte', inventoryItemId: 'inv_bc_milk', quantityPerServing: 0.22, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_bc_6', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_hazelnut_latte', inventoryItemId: 'inv_bc_syrup', quantityPerServing: 25, wasteFactorPercent: 2, updatedAt: updated },
    { id: 'rcp_bc_7', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_espresso_tonic', inventoryItemId: 'inv_bc_beans', quantityPerServing: 18, wasteFactorPercent: 5, updatedAt: updated },
    { id: 'rcp_bc_8', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_espresso_tonic', inventoryItemId: 'inv_bc_tonic', quantityPerServing: 180, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_bc_9', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_choco_shake', inventoryItemId: 'inv_bc_milk', quantityPerServing: 0.24, wasteFactorPercent: 3, updatedAt: updated },
    { id: 'rcp_bc_10', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_choco_shake', inventoryItemId: 'inv_bc_choco', quantityPerServing: 45, wasteFactorPercent: 3, updatedAt: updated },
    { id: 'rcp_bc_11', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_bombay_sandwich', inventoryItemId: 'inv_bc_bread', quantityPerServing: 2, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_bc_12', restaurantId: 'rest_brew_crumb', menuItemId: 'item_bc_paneer_burger', inventoryItemId: 'inv_bc_patty', quantityPerServing: 1, wasteFactorPercent: 0, updatedAt: updated },
    // Nizam's Royal Biryani
    { id: 'rcp_nb_1', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_chicken_dum', inventoryItemId: 'inv_nb_basmati', quantityPerServing: 0.16, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_nb_2', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_chicken_dum', inventoryItemId: 'inv_nb_chicken', quantityPerServing: 0.22, wasteFactorPercent: 6, updatedAt: updated },
    { id: 'rcp_nb_3', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_chicken_dum', inventoryItemId: 'inv_nb_ghee', quantityPerServing: 0.025, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_nb_4', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_mutton_dum', inventoryItemId: 'inv_nb_basmati', quantityPerServing: 0.16, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_nb_5', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_mutton_dum', inventoryItemId: 'inv_nb_mutton', quantityPerServing: 0.2, wasteFactorPercent: 6, updatedAt: updated },
    { id: 'rcp_nb_6', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_mutton_dum', inventoryItemId: 'inv_nb_ghee', quantityPerServing: 0.03, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_nb_7', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_paneer_biryani', inventoryItemId: 'inv_nb_basmati', quantityPerServing: 0.15, wasteFactorPercent: 3, updatedAt: updated },
    { id: 'rcp_nb_8', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_paneer_biryani', inventoryItemId: 'inv_nb_paneer', quantityPerServing: 0.15, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_nb_9', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_egg_dum', inventoryItemId: 'inv_nb_basmati', quantityPerServing: 0.15, wasteFactorPercent: 3, updatedAt: updated },
    { id: 'rcp_nb_10', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_egg_dum', inventoryItemId: 'inv_nb_eggs', quantityPerServing: 2, wasteFactorPercent: 0, updatedAt: updated },
    { id: 'rcp_nb_11', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_chicken_handi', inventoryItemId: 'inv_nb_basmati', quantityPerServing: 0.45, wasteFactorPercent: 4, updatedAt: updated },
    { id: 'rcp_nb_12', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_chicken_handi', inventoryItemId: 'inv_nb_chicken', quantityPerServing: 0.65, wasteFactorPercent: 5, updatedAt: updated },
    { id: 'rcp_nb_13', restaurantId: 'rest_nizams_biryani', menuItemId: 'item_nb_chicken_handi', inventoryItemId: 'inv_nb_handi', quantityPerServing: 1, wasteFactorPercent: 0, updatedAt: updated },
  ];

  const inventoryTransactions: NonNullable<PlatformData['inventoryTransactions']> = [
    { id: 'itx_sr_1', restaurantId: 'rest_spice_route', inventoryItemId: 'inv_sr_paneer', orderId: null, txType: 'purchase_restock', quantityDelta: 6, stockAfter: 6, unitCostSnapshot: 380, note: 'Morning dairy delivery', actorName: 'Meera Deshmukh', createdAt: minsAgo(60 * 24 * 3) },
    { id: 'itx_sr_2', restaurantId: 'rest_spice_route', inventoryItemId: 'inv_sr_chicken', orderId: null, txType: 'purchase_restock', quantityDelta: 5, stockAfter: 5, unitCostSnapshot: 340, note: 'Weekly butcher invoice #412', actorName: 'Meera Deshmukh', createdAt: minsAgo(60 * 24 * 2) },
    { id: 'itx_sr_3', restaurantId: 'rest_spice_route', inventoryItemId: 'inv_sr_tomato', orderId: null, txType: 'wastage', quantityDelta: -1.2, stockAfter: 12, unitCostSnapshot: 48, note: 'Bruised produce discarded during prep', actorName: 'Chef Ravi Kumar', createdAt: minsAgo(60 * 24) },
    { id: 'itx_sr_4', restaurantId: 'rest_spice_route', inventoryItemId: 'inv_sr_paneer', orderId: 'ORD-1101', txType: 'order_deduction', quantityDelta: -0.336, stockAfter: 4.5, unitCostSnapshot: 380, note: 'Auto-deduction for demo order', actorName: 'System', createdAt: minsAgo(360) },
    { id: 'itx_sr_5', restaurantId: 'rest_spice_route', inventoryItemId: 'inv_sr_box', orderId: null, txType: 'manual_adjustment', quantityDelta: -80, stockAfter: 0, unitCostSnapshot: 9.5, note: 'Stocktake reconciliation', actorName: 'Vikram Rao', createdAt: minsAgo(120) },
    { id: 'itx_bc_1', restaurantId: 'rest_brew_crumb', inventoryItemId: 'inv_bc_beans', orderId: null, txType: 'purchase_restock', quantityDelta: 2000, stockAfter: 2000, unitCostSnapshot: 1.85, note: 'Fresh roast batch #19', actorName: 'Kabir Malhotra', createdAt: minsAgo(60 * 24 * 4) },
    { id: 'itx_bc_2', restaurantId: 'rest_brew_crumb', inventoryItemId: 'inv_bc_milk', orderId: null, txType: 'purchase_restock', quantityDelta: 12, stockAfter: 12, unitCostSnapshot: 68, note: 'Farm milk crate', actorName: 'Kabir Malhotra', createdAt: minsAgo(60 * 24 * 2) },
    { id: 'itx_bc_3', restaurantId: 'rest_brew_crumb', inventoryItemId: 'inv_bc_beans', orderId: null, txType: 'wastage', quantityDelta: -85, stockAfter: 1400, unitCostSnapshot: 1.85, note: 'Morning grinder dial-in waste', actorName: 'Arjun Verma', createdAt: minsAgo(60 * 24) },
    { id: 'itx_bc_4', restaurantId: 'rest_brew_crumb', inventoryItemId: 'inv_bc_milk', orderId: 'ORD-2101', txType: 'order_deduction', quantityDelta: -0.374, stockAfter: 3.2, unitCostSnapshot: 68, note: 'Auto-deduction for demo order', actorName: 'System', createdAt: minsAgo(300) },
    { id: 'itx_bc_5', restaurantId: 'rest_brew_crumb', inventoryItemId: 'inv_bc_tonic', orderId: null, txType: 'manual_adjustment', quantityDelta: -500, stockAfter: 0, unitCostSnapshot: 0.38, note: 'Damaged crate written off', actorName: 'Ananya Kapoor', createdAt: minsAgo(180) },
    { id: 'itx_nb_1', restaurantId: 'rest_nizams_biryani', inventoryItemId: 'inv_nb_basmati', orderId: null, txType: 'purchase_restock', quantityDelta: 30, stockAfter: 30, unitCostSnapshot: 132, note: 'Monthly rice sack delivery', actorName: 'Zoya Mirza', createdAt: minsAgo(60 * 24 * 5) },
    { id: 'itx_nb_2', restaurantId: 'rest_nizams_biryani', inventoryItemId: 'inv_nb_mutton', orderId: null, txType: 'purchase_restock', quantityDelta: 5, stockAfter: 5, unitCostSnapshot: 780, note: 'Morning butcher delivery', actorName: 'Zoya Mirza', createdAt: minsAgo(60 * 24 * 2) },
    { id: 'itx_nb_3', restaurantId: 'rest_nizams_biryani', inventoryItemId: 'inv_nb_eggs', orderId: null, txType: 'wastage', quantityDelta: -4, stockAfter: 28, unitCostSnapshot: 7.5, note: 'Cracked during boiling', actorName: 'Chef Salim Khan', createdAt: minsAgo(60 * 24) },
    { id: 'itx_nb_4', restaurantId: 'rest_nizams_biryani', inventoryItemId: 'inv_nb_chicken', orderId: 'ORD-3101', txType: 'order_deduction', quantityDelta: -0.466, stockAfter: 9.5, unitCostSnapshot: 260, note: 'Auto-deduction for demo order', actorName: 'System', createdAt: minsAgo(240) },
    { id: 'itx_nb_5', restaurantId: 'rest_nizams_biryani', inventoryItemId: 'inv_nb_saffron', orderId: null, txType: 'manual_adjustment', quantityDelta: -5, stockAfter: 0, unitCostSnapshot: 240, note: 'Used in weekend catering batch', actorName: 'Farhan Siddiqui', createdAt: minsAgo(120) },
  ];

  return { ...data, inventoryItems, menuItemRecipes, inventoryTransactions };
}

function enrichSeedWithExpenses(data: PlatformData): PlatformData {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayIso = istNow.toISOString().slice(0, 10);
  const monthStart = `${todayIso.slice(0, 7)}-01`;
  const daysAgoIso = (days: number) => {
    const d = new Date(istNow.getTime() - days * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  };
  const nowIso = new Date().toISOString();

  const restaurantExpenses: NonNullable<PlatformData['restaurantExpenses']> = [
    // Spice Route Kitchen
    { id: 'exp_sr_1', restaurantId: 'rest_spice_route', title: 'Outlet Rent — Indiranagar', category: 'rent', amount: 85000, expenseDate: monthStart, paymentMethod: 'bank_transfer', isRecurringMonthly: true, vendorName: 'Prestige Commercial Estates', note: 'Monthly lease', createdBy: 'Meera Deshmukh', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_sr_2', restaurantId: 'rest_spice_route', title: 'Kitchen & Floor Staff Payroll', category: 'salaries', amount: 142000, expenseDate: monthStart, paymentMethod: 'bank_transfer', isRecurringMonthly: true, vendorName: 'Internal Payroll', note: '6 full-time staff', createdBy: 'Meera Deshmukh', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_sr_3', restaurantId: 'rest_spice_route', title: 'ThaliDesk Growth SaaS Plan', category: 'software', amount: 1999, expenseDate: monthStart, paymentMethod: 'upi', isRecurringMonthly: true, vendorName: 'ThaliDesk', note: 'Monthly subscription', createdBy: 'Meera Deshmukh', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_sr_4', restaurantId: 'rest_spice_route', title: 'BESCOM Electricity Bill', category: 'utilities', amount: 18450, expenseDate: daysAgoIso(4), paymentMethod: 'upi', isRecurringMonthly: false, vendorName: 'BESCOM', note: 'Kitchen load meter', createdBy: 'Meera Deshmukh', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_sr_5', restaurantId: 'rest_spice_route', title: 'Commercial LPG Refills (4x 19kg)', category: 'utilities', amount: 7600, expenseDate: daysAgoIso(2), paymentMethod: 'cash', isRecurringMonthly: false, vendorName: 'Indane Gas Agency', note: 'Tandoor & range burners', createdBy: 'Vikram Rao', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_sr_6', restaurantId: 'rest_spice_route', title: 'Eco Kraft Meal Boxes Batch', category: 'packaging', amount: 6200, expenseDate: daysAgoIso(6), paymentMethod: 'upi', isRecurringMonthly: false, vendorName: 'GreenPack India', note: '650 leak-proof containers', createdBy: 'Vikram Rao', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_sr_7', restaurantId: 'rest_spice_route', title: 'Instagram Local Reels Boost', category: 'marketing', amount: 4500, expenseDate: daysAgoIso(3), paymentMethod: 'card', isRecurringMonthly: false, vendorName: 'Meta Ads', note: 'Weekend dinner promo', createdBy: 'Meera Deshmukh', createdAt: nowIso, updatedAt: nowIso },
    // Brew & Crumb Cafe
    { id: 'exp_bc_1', restaurantId: 'rest_brew_crumb', title: 'Cafe Rent — Bandra West', category: 'rent', amount: 95000, expenseDate: monthStart, paymentMethod: 'bank_transfer', isRecurringMonthly: true, vendorName: 'Seaface Properties', note: 'Corner retail unit', createdBy: 'Kabir Malhotra', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_bc_2', restaurantId: 'rest_brew_crumb', title: 'Barista & Bakery Payroll', category: 'salaries', amount: 118000, expenseDate: monthStart, paymentMethod: 'bank_transfer', isRecurringMonthly: true, vendorName: 'Internal Payroll', note: '5 full-time staff', createdBy: 'Kabir Malhotra', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_bc_3', restaurantId: 'rest_brew_crumb', title: 'ThaliDesk Pro SaaS Plan', category: 'software', amount: 3499, expenseDate: monthStart, paymentMethod: 'card', isRecurringMonthly: true, vendorName: 'ThaliDesk', note: 'Monthly subscription', createdBy: 'Kabir Malhotra', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_bc_4', restaurantId: 'rest_brew_crumb', title: 'Specialty Roaster Bean Drop', category: 'ingredients_direct', amount: 14800, expenseDate: daysAgoIso(5), paymentMethod: 'bank_transfer', isRecurringMonthly: false, vendorName: 'Blue Tokai Roasters', note: '8kg espresso blend', createdBy: 'Kabir Malhotra', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_bc_5', restaurantId: 'rest_brew_crumb', title: 'Espresso Machine Descaling AMC', category: 'maintenance', amount: 3200, expenseDate: daysAgoIso(3), paymentMethod: 'upi', isRecurringMonthly: false, vendorName: 'LaMarzocco Service', note: 'Group head gasket service', createdBy: 'Ananya Kapoor', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_bc_6', restaurantId: 'rest_brew_crumb', title: 'Printed Double-Wall Cups (1000)', category: 'packaging', amount: 5400, expenseDate: daysAgoIso(7), paymentMethod: 'upi', isRecurringMonthly: false, vendorName: 'CupCraft Mumbai', note: '8oz & 12oz lids', createdBy: 'Ananya Kapoor', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_bc_7', restaurantId: 'rest_brew_crumb', title: 'Adani Electricity Bill', category: 'utilities', amount: 14200, expenseDate: daysAgoIso(1), paymentMethod: 'upi', isRecurringMonthly: false, vendorName: 'Adani Electricity', note: 'Monthly AC & chillers', createdBy: 'Kabir Malhotra', createdAt: nowIso, updatedAt: nowIso },
    // Nizam's Royal Biryani
    { id: 'exp_nb_1', restaurantId: 'rest_nizams_biryani', title: 'Central Kitchen Rent — Jubilee Hills', category: 'rent', amount: 72000, expenseDate: monthStart, paymentMethod: 'bank_transfer', isRecurringMonthly: true, vendorName: 'Deccan Realty', note: 'Cloud kitchen lease', createdBy: 'Zoya Mirza', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_nb_2', restaurantId: 'rest_nizams_biryani', title: 'Cooks & Riders Payroll', category: 'salaries', amount: 128000, expenseDate: monthStart, paymentMethod: 'bank_transfer', isRecurringMonthly: true, vendorName: 'Internal Payroll', note: '7 full-time staff', createdBy: 'Zoya Mirza', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_nb_3', restaurantId: 'rest_nizams_biryani', title: 'ThaliDesk Growth SaaS Plan', category: 'software', amount: 1999, expenseDate: monthStart, paymentMethod: 'upi', isRecurringMonthly: true, vendorName: 'ThaliDesk', note: 'Monthly subscription', createdBy: 'Zoya Mirza', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_nb_4', restaurantId: 'rest_nizams_biryani', title: 'Earthen Handi Pot Shipment', category: 'packaging', amount: 9600, expenseDate: daysAgoIso(5), paymentMethod: 'cash', isRecurringMonthly: false, vendorName: 'Charminar Terracotta', note: '400 clay dum handis', createdBy: 'Farhan Siddiqui', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_nb_5', restaurantId: 'rest_nizams_biryani', title: 'Local Rider Fuel Payouts', category: 'delivery_payout', amount: 6800, expenseDate: daysAgoIso(2), paymentMethod: 'upi', isRecurringMonthly: false, vendorName: 'In-House Fleet', note: 'Weekly direct delivery stipend', createdBy: 'Farhan Siddiqui', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_nb_6', restaurantId: 'rest_nizams_biryani', title: 'Commercial LPG Cylinders', category: 'utilities', amount: 9500, expenseDate: daysAgoIso(4), paymentMethod: 'cash', isRecurringMonthly: false, vendorName: 'HP Gas Agency', note: '5x 19kg cylinders', createdBy: 'Zoya Mirza', createdAt: nowIso, updatedAt: nowIso },
    { id: 'exp_nb_7', restaurantId: 'rest_nizams_biryani', title: 'Google Search Local Ads', category: 'marketing', amount: 3800, expenseDate: daysAgoIso(1), paymentMethod: 'card', isRecurringMonthly: false, vendorName: 'Google Ads', note: 'Biryani near me campaign', createdBy: 'Zoya Mirza', createdAt: nowIso, updatedAt: nowIso },
  ];

  return { ...data, restaurantExpenses };
}

function enrichSeedWithFloorAndReservations(data: PlatformData): PlatformData {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayIso = istNow.toISOString().slice(0, 10);
  const shiftDays = (days: number) => {
    const d = new Date(istNow.getTime() + days * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  };
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const nowIso = new Date().toISOString();

  const floorMeta: Record<
    string,
    {
      section: string;
      capacity: number;
      shape: 'square' | 'round' | 'rect';
      floorX: number;
      floorY: number;
      floorStatus: 'available' | 'occupied' | 'reserved' | 'cleaning' | 'blocked';
      currentPartyName: string;
      seatedAt: string | null;
    }
  > = {
    tbl_sr_1: { section: 'Main Hall', capacity: 2, shape: 'square', floorX: 0, floorY: 0, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_sr_2: { section: 'Main Hall', capacity: 4, shape: 'rect', floorX: 1, floorY: 0, floorStatus: 'occupied', currentPartyName: 'Aarav Kulkarni', seatedAt: minsAgo(38) },
    tbl_sr_3: { section: 'Main Hall', capacity: 4, shape: 'round', floorX: 2, floorY: 0, floorStatus: 'reserved', currentPartyName: 'Priya Menon', seatedAt: null },
    tbl_sr_4: { section: 'Rooftop', capacity: 6, shape: 'rect', floorX: 0, floorY: 1, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_sr_5: { section: 'Rooftop', capacity: 2, shape: 'round', floorX: 1, floorY: 1, floorStatus: 'cleaning', currentPartyName: '', seatedAt: null },
    tbl_sr_6: { section: 'AC Lounge', capacity: 8, shape: 'rect', floorX: 2, floorY: 1, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_bc_1: { section: 'Indoor Bar', capacity: 2, shape: 'round', floorX: 0, floorY: 0, floorStatus: 'occupied', currentPartyName: 'Siddharth Rao', seatedAt: minsAgo(25) },
    tbl_bc_2: { section: 'Indoor Bar', capacity: 2, shape: 'square', floorX: 1, floorY: 0, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_bc_3: { section: 'Patio', capacity: 4, shape: 'round', floorX: 2, floorY: 0, floorStatus: 'reserved', currentPartyName: 'Nandini Desai', seatedAt: null },
    tbl_bc_4: { section: 'Patio', capacity: 4, shape: 'rect', floorX: 0, floorY: 1, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_bc_5: { section: 'Mezzanine', capacity: 6, shape: 'rect', floorX: 1, floorY: 1, floorStatus: 'cleaning', currentPartyName: '', seatedAt: null },
    tbl_bc_6: { section: 'Mezzanine', capacity: 8, shape: 'rect', floorX: 2, floorY: 1, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_nb_1: { section: 'Main Hall', capacity: 4, shape: 'square', floorX: 0, floorY: 0, floorStatus: 'occupied', currentPartyName: 'Harshvardhan Reddy', seatedAt: minsAgo(42) },
    tbl_nb_2: { section: 'Main Hall', capacity: 4, shape: 'square', floorX: 1, floorY: 0, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_nb_3: { section: 'Family Room', capacity: 6, shape: 'rect', floorX: 2, floorY: 0, floorStatus: 'reserved', currentPartyName: 'Mirza Family', seatedAt: null },
    tbl_nb_4: { section: 'Family Room', capacity: 8, shape: 'rect', floorX: 0, floorY: 1, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_nb_5: { section: 'Courtyard', capacity: 2, shape: 'round', floorX: 1, floorY: 1, floorStatus: 'available', currentPartyName: '', seatedAt: null },
    tbl_nb_6: { section: 'Courtyard', capacity: 4, shape: 'round', floorX: 2, floorY: 1, floorStatus: 'blocked', currentPartyName: '', seatedAt: null },
  };

  const tables = (data.tables ?? []).map((t) => {
    const meta = floorMeta[t.id];
    if (!meta) return t;
    return {
      ...t,
      section: meta.section,
      capacity: meta.capacity,
      shape: meta.shape,
      floorX: meta.floorX,
      floorY: meta.floorY,
      floorStatus: meta.floorStatus,
      currentPartyName: meta.currentPartyName,
      seatedAt: meta.seatedAt,
    };
  });

  const restaurants = data.restaurants.map((r) => ({
    ...r,
    reservationsEnabled: r.reservationsEnabled ?? true,
    reservationSlotMinutes: r.reservationSlotMinutes ?? 30,
    reservationAvgTurnMinutes: r.reservationAvgTurnMinutes ?? 75,
    reservationOpenTime: r.reservationOpenTime ?? '11:30',
    reservationCloseTime: r.reservationCloseTime ?? '22:30',
    reservationMaxPartySize: r.reservationMaxPartySize ?? 12,
    reservationAdvanceDays: r.reservationAdvanceDays ?? 14,
    reservationAutoConfirm: r.reservationAutoConfirm ?? true,
  }));

  const tableReservations: NonNullable<PlatformData['tableReservations']> = [
    { id: 'res_sr_1', restaurantId: 'rest_spice_route', tableId: 'tbl_sr_2', bookingCode: 'TR-SR1A', customerName: 'Aarav Kulkarni', customerPhone: '9845091001', partySize: 4, reservationDate: todayIso, slotTime: '19:00', durationMinutes: 75, seatingPreference: 'Main Hall', occasion: 'family', specialRequest: 'Corner booth near AC', status: 'seated', source: 'online', lookupTokenHash: '', assignedBy: 'Deepak Nair', seatedAt: minsAgo(38), cancelledAt: null, createdAt: minsAgo(180), updatedAt: minsAgo(38) },
    { id: 'res_sr_2', restaurantId: 'rest_spice_route', tableId: 'tbl_sr_3', bookingCode: 'TR-SR2B', customerName: 'Priya Menon', customerPhone: '9845091002', partySize: 4, reservationDate: todayIso, slotTime: '20:30', durationMinutes: 75, seatingPreference: 'Main Hall', occasion: 'birthday', specialRequest: 'Chocolate cake candle request', status: 'confirmed', source: 'online', lookupTokenHash: '', assignedBy: 'Meera Deshmukh', seatedAt: null, cancelledAt: null, createdAt: minsAgo(140), updatedAt: minsAgo(120) },
    { id: 'res_sr_3', restaurantId: 'rest_spice_route', tableId: 'tbl_sr_4', bookingCode: 'TR-SR3C', customerName: 'Raghav Bhat', customerPhone: '9845091003', partySize: 6, reservationDate: todayIso, slotTime: '21:00', durationMinutes: 90, seatingPreference: 'Rooftop', occasion: 'business', specialRequest: 'Quiet table for client dinner', status: 'confirmed', source: 'phone', lookupTokenHash: '', assignedBy: 'Vikram Rao', seatedAt: null, cancelledAt: null, createdAt: minsAgo(90), updatedAt: minsAgo(90) },
    { id: 'res_sr_4', restaurantId: 'rest_spice_route', tableId: 'tbl_sr_1', bookingCode: 'TR-SR4D', customerName: 'Kavya Iyer', customerPhone: '9845091004', partySize: 2, reservationDate: todayIso, slotTime: '19:30', durationMinutes: 60, seatingPreference: 'Main Hall', occasion: 'anniversary', specialRequest: 'Window seating if possible', status: 'pending', source: 'online', lookupTokenHash: '', assignedBy: '', seatedAt: null, cancelledAt: null, createdAt: minsAgo(25), updatedAt: minsAgo(25) },
    { id: 'res_sr_5', restaurantId: 'rest_spice_route', tableId: 'tbl_sr_6', bookingCode: 'TR-SR5E', customerName: 'Nikhil Sharma', customerPhone: '9845091005', partySize: 7, reservationDate: shiftDays(1), slotTime: '20:00', durationMinutes: 90, seatingPreference: 'AC Lounge', occasion: 'family', specialRequest: 'High chair for toddler', status: 'confirmed', source: 'online', lookupTokenHash: '', assignedBy: 'Meera Deshmukh', seatedAt: null, cancelledAt: null, createdAt: minsAgo(320), updatedAt: minsAgo(300) },
    { id: 'res_sr_6', restaurantId: 'rest_spice_route', tableId: 'tbl_sr_4', bookingCode: 'TR-SR6F', customerName: 'Tanvi Deshpande', customerPhone: '9845091006', partySize: 5, reservationDate: shiftDays(-1), slotTime: '20:00', durationMinutes: 75, seatingPreference: 'Rooftop', occasion: '', specialRequest: '', status: 'completed', source: 'online', lookupTokenHash: '', assignedBy: 'Deepak Nair', seatedAt: minsAgo(60 * 24), cancelledAt: null, createdAt: minsAgo(60 * 28), updatedAt: minsAgo(60 * 22) },
    { id: 'res_bc_1', restaurantId: 'rest_brew_crumb', tableId: 'tbl_bc_1', bookingCode: 'TR-BC1A', customerName: 'Siddharth Rao', customerPhone: '9820092001', partySize: 2, reservationDate: todayIso, slotTime: '18:30', durationMinutes: 60, seatingPreference: 'Indoor Bar', occasion: 'business', specialRequest: 'Power outlet seat', status: 'seated', source: 'walk_in', lookupTokenHash: '', assignedBy: 'Kabir Malhotra', seatedAt: minsAgo(25), cancelledAt: null, createdAt: minsAgo(30), updatedAt: minsAgo(25) },
    { id: 'res_bc_2', restaurantId: 'rest_brew_crumb', tableId: 'tbl_bc_3', bookingCode: 'TR-BC2B', customerName: 'Nandini Desai', customerPhone: '9820092002', partySize: 4, reservationDate: todayIso, slotTime: '19:30', durationMinutes: 75, seatingPreference: 'Patio', occasion: 'birthday', specialRequest: 'Outdoor fairy light table', status: 'confirmed', source: 'online', lookupTokenHash: '', assignedBy: 'Ananya Kapoor', seatedAt: null, cancelledAt: null, createdAt: minsAgo(150), updatedAt: minsAgo(140) },
    { id: 'res_bc_3', restaurantId: 'rest_brew_crumb', tableId: 'tbl_bc_4', bookingCode: 'TR-BC3C', customerName: 'Rhea Kapoor', customerPhone: '9820092003', partySize: 3, reservationDate: todayIso, slotTime: '20:30', durationMinutes: 75, seatingPreference: 'Patio', occasion: '', specialRequest: 'Oat milk latte pre-note', status: 'pending', source: 'online', lookupTokenHash: '', assignedBy: '', seatedAt: null, cancelledAt: null, createdAt: minsAgo(20), updatedAt: minsAgo(20) },
    { id: 'res_bc_4', restaurantId: 'rest_brew_crumb', tableId: 'tbl_bc_6', bookingCode: 'TR-BC4D', customerName: 'Devansh Shah', customerPhone: '9820092004', partySize: 6, reservationDate: shiftDays(1), slotTime: '12:30', durationMinutes: 75, seatingPreference: 'Mezzanine', occasion: 'business', specialRequest: 'Team brunch meeting', status: 'confirmed', source: 'phone', lookupTokenHash: '', assignedBy: 'Kabir Malhotra', seatedAt: null, cancelledAt: null, createdAt: minsAgo(200), updatedAt: minsAgo(200) },
    { id: 'res_bc_5', restaurantId: 'rest_brew_crumb', tableId: 'tbl_bc_5', bookingCode: 'TR-BC5E', customerName: 'Isha Nair', customerPhone: '9820092005', partySize: 5, reservationDate: shiftDays(-1), slotTime: '17:30', durationMinutes: 75, seatingPreference: 'Mezzanine', occasion: 'family', specialRequest: '', status: 'completed', source: 'online', lookupTokenHash: '', assignedBy: 'Kabir Malhotra', seatedAt: minsAgo(60 * 24), cancelledAt: null, createdAt: minsAgo(60 * 29), updatedAt: minsAgo(60 * 22) },
    { id: 'res_nb_1', restaurantId: 'rest_nizams_biryani', tableId: 'tbl_nb_1', bookingCode: 'TR-NB1A', customerName: 'Harshvardhan Reddy', customerPhone: '9849093001', partySize: 4, reservationDate: todayIso, slotTime: '19:00', durationMinutes: 75, seatingPreference: 'Main Hall', occasion: 'family', specialRequest: 'Extra mirchi ka salan', status: 'seated', source: 'online', lookupTokenHash: '', assignedBy: 'Zoya Mirza', seatedAt: minsAgo(42), cancelledAt: null, createdAt: minsAgo(160), updatedAt: minsAgo(42) },
    { id: 'res_nb_2', restaurantId: 'rest_nizams_biryani', tableId: 'tbl_nb_3', bookingCode: 'TR-NB2B', customerName: 'Mirza Family', customerPhone: '9849093002', partySize: 6, reservationDate: todayIso, slotTime: '20:30', durationMinutes: 90, seatingPreference: 'Family Room', occasion: 'anniversary', specialRequest: 'Traditional dum handi service', status: 'confirmed', source: 'phone', lookupTokenHash: '', assignedBy: 'Farhan Siddiqui', seatedAt: null, cancelledAt: null, createdAt: minsAgo(110), updatedAt: minsAgo(110) },
    { id: 'res_nb_3', restaurantId: 'rest_nizams_biryani', tableId: 'tbl_nb_4', bookingCode: 'TR-NB3C', customerName: 'Sandeep Varma', customerPhone: '9849093003', partySize: 8, reservationDate: todayIso, slotTime: '21:15', durationMinutes: 90, seatingPreference: 'Family Room', occasion: 'business', specialRequest: 'Group dinner platter', status: 'pending', source: 'online', lookupTokenHash: '', assignedBy: '', seatedAt: null, cancelledAt: null, createdAt: minsAgo(18), updatedAt: minsAgo(18) },
    { id: 'res_nb_4', restaurantId: 'rest_nizams_biryani', tableId: 'tbl_nb_2', bookingCode: 'TR-NB4D', customerName: 'Anjali Rao', customerPhone: '9849093004', partySize: 3, reservationDate: shiftDays(1), slotTime: '13:00', durationMinutes: 75, seatingPreference: 'Main Hall', occasion: '', specialRequest: '', status: 'confirmed', source: 'online', lookupTokenHash: '', assignedBy: 'Zoya Mirza', seatedAt: null, cancelledAt: null, createdAt: minsAgo(240), updatedAt: minsAgo(240) },
    { id: 'res_nb_5', restaurantId: 'rest_nizams_biryani', tableId: 'tbl_nb_5', bookingCode: 'TR-NB5E', customerName: 'Sameer Ali', customerPhone: '9849093005', partySize: 2, reservationDate: shiftDays(-1), slotTime: '20:00', durationMinutes: 60, seatingPreference: 'Courtyard', occasion: '', specialRequest: '', status: 'completed', source: 'online', lookupTokenHash: '', assignedBy: 'Zoya Mirza', seatedAt: minsAgo(60 * 24), cancelledAt: null, createdAt: minsAgo(60 * 27), updatedAt: minsAgo(60 * 22) },
  ];

  const walkinWaitlist: NonNullable<PlatformData['walkinWaitlist']> = [
    { id: 'wl_sr_1', restaurantId: 'rest_spice_route', customerName: 'Shreya Joshi', customerPhone: '9845094001', partySize: 2, seatingPreference: 'Main Hall', quotedWaitMinutes: 10, positionNumber: 1, status: 'notified', assignedTableId: null, note: 'Prefers quiet corner', notifiedAt: minsAgo(3), seatedAt: null, createdAt: minsAgo(14), updatedAt: minsAgo(3) },
    { id: 'wl_sr_2', restaurantId: 'rest_spice_route', customerName: 'Karthik Hegde', customerPhone: '9845094002', partySize: 4, seatingPreference: 'Rooftop', quotedWaitMinutes: 20, positionNumber: 2, status: 'waiting', assignedTableId: null, note: 'Happy to take AC Lounge if faster', notifiedAt: null, seatedAt: null, createdAt: minsAgo(9), updatedAt: minsAgo(9) },
    { id: 'wl_sr_3', restaurantId: 'rest_spice_route', customerName: 'Pooja Verma', customerPhone: '9845094003', partySize: 5, seatingPreference: 'AC Lounge', quotedWaitMinutes: 30, positionNumber: 3, status: 'waiting', assignedTableId: null, note: 'Senior citizen in party', notifiedAt: null, seatedAt: null, createdAt: minsAgo(4), updatedAt: nowIso },
    { id: 'wl_bc_1', restaurantId: 'rest_brew_crumb', customerName: 'Aditi Kulkarni', customerPhone: '9820095001', partySize: 2, seatingPreference: 'Patio', quotedWaitMinutes: 15, positionNumber: 1, status: 'notified', assignedTableId: null, note: 'Near plants please', notifiedAt: minsAgo(2), seatedAt: null, createdAt: minsAgo(12), updatedAt: minsAgo(2) },
    { id: 'wl_bc_2', restaurantId: 'rest_brew_crumb', customerName: 'Rohan Mehta', customerPhone: '9820095002', partySize: 3, seatingPreference: 'Indoor Bar', quotedWaitMinutes: 20, positionNumber: 2, status: 'waiting', assignedTableId: null, note: 'Quick coffee & sandwich', notifiedAt: null, seatedAt: null, createdAt: minsAgo(8), updatedAt: minsAgo(8) },
    { id: 'wl_bc_3', restaurantId: 'rest_brew_crumb', customerName: 'Maya Thomas', customerPhone: '9820095003', partySize: 4, seatingPreference: 'Mezzanine', quotedWaitMinutes: 25, positionNumber: 3, status: 'waiting', assignedTableId: null, note: 'Birthday pastry ordered', notifiedAt: null, seatedAt: null, createdAt: minsAgo(3), updatedAt: nowIso },
    { id: 'wl_nb_1', restaurantId: 'rest_nizams_biryani', customerName: 'Vivek Naidu', customerPhone: '9849096001', partySize: 4, seatingPreference: 'Main Hall', quotedWaitMinutes: 15, positionNumber: 1, status: 'notified', assignedTableId: null, note: 'Ready for handi table', notifiedAt: minsAgo(4), seatedAt: null, createdAt: minsAgo(16), updatedAt: minsAgo(4) },
    { id: 'wl_nb_2', restaurantId: 'rest_nizams_biryani', customerName: 'Farah Khan', customerPhone: '9849096002', partySize: 6, seatingPreference: 'Family Room', quotedWaitMinutes: 25, positionNumber: 2, status: 'waiting', assignedTableId: null, note: 'Need baby chair', notifiedAt: null, seatedAt: null, createdAt: minsAgo(10), updatedAt: minsAgo(10) },
    { id: 'wl_nb_3', restaurantId: 'rest_nizams_biryani', customerName: 'Pranav Rao', customerPhone: '9849096003', partySize: 2, seatingPreference: 'Courtyard', quotedWaitMinutes: 10, positionNumber: 3, status: 'waiting', assignedTableId: null, note: 'Outdoor preferred', notifiedAt: null, seatedAt: null, createdAt: minsAgo(5), updatedAt: minsAgo(5) },
  ];

  return { ...data, restaurants, tables, tableReservations, walkinWaitlist };
}

