export type OrderType = 'delivery' | 'pickup' | 'dine_in';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'upi_qr' | 'counter_cash';

export type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid';

export interface PaymentModes {
  upi_qr: boolean;
  pay_at_counter: boolean;
}

export type PortalView = 'admin' | 'owner' | 'storefront';

export type ReceiptPaperSize = '80mm' | '58mm';

export type OwnerTab =
  | 'pos'
  | 'orders'
  | 'menu'
  | 'settings'
  | 'coupons'
  | 'crm'
  | 'qr_posters'
  | 'analytics';

export interface BulkMenuImportItem {
  categoryName: string;
  name: string;
  description: string;
  price: number;
  isVeg: boolean;
  imageUrl: string;
  inStock: boolean;
}

export type DataMode = 'supabase' | 'local';

export type StaffRole = 'super_admin' | 'owner';

export interface StaffMembership {
  id: string;
  userId: string;
  restaurantId: string | null;
  role: StaffRole;
}

export interface MenuItemVariant {
  name: string;
  price: number;
}

export interface MenuItemAddon {
  name: string;
  price: number;
}

export type CouponDiscountType = 'percent' | 'flat';

export interface Coupon {
  id: string;
  restaurantId: string;
  code: string;
  discountType: CouponDiscountType;
  value: number;
  minOrderAmount: number;
  isActive: boolean;
  createdAt: string;
}

export interface CustomerFeedback {
  id: string;
  restaurantId: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl: string;
  bannerUrl: string;
  primaryColor: string;
  phone: string;
  address: string;
  isOpen: boolean;
  isActive: boolean;
  deliveryFee: number;
  packagingFee: number;
  gstPercent: number;
  minOrderAmount: number;
  upiId: string;
  upiQrImageUrl: string;
  paymentModes: PaymentModes;
  loyaltyPercent?: number;
  loyaltyEnabled?: boolean;
  googleReviewUrl?: string;
  openingTime?: string;
  closingTime?: string;
  overrideHours?: boolean;
  gstin?: string;
  fssaiNumber?: string;
  receiptPaperSize?: ReceiptPaperSize;
  receiptFooterNote?: string;
  requireDineInPin?: boolean;
  dineInPin?: string;
  createdAt: string;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  tableNumber: string;
  qrToken: string;
  isActive: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  restaurantId: string;
  name: string;
  sortOrder: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  isVeg: boolean;
  inStock: boolean;
  variants?: MenuItemVariant[];
  addons?: MenuItemAddon[];
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  qty: number;
  isVeg?: boolean;
  selectedVariant?: MenuItemVariant;
  selectedAddons?: MenuItemAddon[];
  cookingNote?: string;
}

export interface Order {
  id: string;
  restaurantId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  orderType: OrderType;
  tableNumber?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  packagingFee: number;
  gstAmount: number;
  grandTotal: number;
  couponCode?: string;
  discountAmount?: number;
  loyaltyRedeemed?: number;
  loyaltyEarned?: number;
  customerRating?: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  upiRef?: string;
  ebillSentAt?: string;
  publicBillToken?: string;
  createdAt: string;
}

export interface CartItem {
  cartKey?: string;
  menuItemId: string;
  restaurantId: string;
  name: string;
  price: number;
  qty: number;
  isVeg: boolean;
  imageUrl: string;
  selectedVariant?: MenuItemVariant;
  selectedAddons?: MenuItemAddon[];
  cookingNote?: string;
}

export type CartByRestaurant = Record<string, CartItem[]>;

export interface PlatformData {
  restaurants: Restaurant[];
  categories: Category[];
  menuItems: MenuItem[];
  orders: Order[];
  coupons?: Coupon[];
  customerFeedback?: CustomerFeedback[];
  tables?: RestaurantTable[];
}

export interface CustomerRecord {
  phoneKey: string;
  phone: string;
  name: string;
  totalOrders: number;
  totalSpent: number;
  loyaltyEarned: number;
  loyaltyRedeemed: number;
  loyaltyBalance: number;
  lastOrderDate: string;
  lastOrderId: string;
  lastOrderItems: OrderItem[];
}

export interface BillBreakdown {
  subtotal: number;
  discountAmount?: number;
  packagingFee: number;
  deliveryFee: number;
  gstPercent: number;
  gstAmount: number;
  loyaltyRedeemed?: number;
  loyaltyEarned?: number;
  grandTotal: number;
}

export interface CreateRestaurantInput {
  name: string;
  slug: string;
  tagline: string;
  logoUrl: string;
  bannerUrl: string;
  primaryColor: string;
  phone: string;
  address: string;
  deliveryFee: number;
  packagingFee: number;
  gstPercent: number;
  minOrderAmount: number;
  upiId: string;
  upiQrImageUrl: string;
  paymentModes: PaymentModes;
  loyaltyPercent?: number;
  loyaltyEnabled?: boolean;
  googleReviewUrl?: string;
  openingTime?: string;
  closingTime?: string;
  overrideHours?: boolean;
  gstin?: string;
  fssaiNumber?: string;
  receiptPaperSize?: ReceiptPaperSize;
  receiptFooterNote?: string;
  requireDineInPin?: boolean;
  dineInPin?: string;
}
