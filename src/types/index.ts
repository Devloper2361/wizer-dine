export type OrderType = 'delivery' | 'pickup' | 'dine_in';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface TrackingEvent {
  status: string;
  label: string;
  timestamp: string;
  note?: string;
}

export type PaymentMethod = 'upi_qr' | 'counter_cash' | 'card';

export type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid';

export type PaymentGatewayProvider = 'none' | 'demo_card' | 'razorpay' | 'cashfree';

export type SplitMode = 'equal' | 'by_item' | 'mixed_tender';

export type SplitPaymentMethod = 'upi_qr' | 'card' | 'cash' | 'cod';

export type SplitPaymentStatus = 'pending' | 'paid' | 'failed';

export interface AssignedSplitItem {
  name: string;
  quantity: number;
  lineTotal: number;
}

export interface OrderPaymentSplit {
  id: string;
  orderId: string;
  restaurantId: string;
  splitMode: SplitMode;
  label: string;
  paymentMethod: SplitPaymentMethod;
  amount: number;
  assignedItems: AssignedSplitItem[];
  status: SplitPaymentStatus;
  transactionRef: string;
  paidAt?: string | null;
  createdAt: string;
}

export interface PublicOrderSplit {
  id: string;
  splitMode: SplitMode;
  label: string;
  paymentMethod: SplitPaymentMethod;
  amount: number;
  assignedItems: AssignedSplitItem[];
  status: SplitPaymentStatus;
  transactionRef: string;
  paidAt?: string | null;
}

export interface OrderSplitSummary {
  orderId: string;
  grandTotal: number;
  totalPaid: number;
  remainingAmount: number;
  paidCount: number;
  totalCount: number;
  allPaid: boolean;
  splits: PublicOrderSplit[];
}

export interface PaymentModes {
  upi_qr: boolean;
  pay_at_counter: boolean;
  card?: boolean;
  cod?: boolean;
}

export type PortalView = 'admin' | 'owner' | 'storefront';

export type ReceiptPaperSize = '80mm' | '58mm';

export type PlanTier = 'starter' | 'growth' | 'pro' | 'enterprise';

export type BillingStatus = 'active' | 'past_due' | 'suspended';

export type SuperAdminAuditAction =
  | 'impersonate_start'
  | 'impersonate_end'
  | 'billing_suspend'
  | 'billing_past_due'
  | 'billing_reactivate';

export interface SuperAdminAuditLog {
  id: string;
  restaurantId: string;
  actorId: string;
  action: SuperAdminAuditAction;
  reason: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ImpersonationSession {
  tenantId: string;
  restaurantName: string;
  slug: string;
  startedAt: string;
  expiresAt: string;
  actorId: string;
}

export type FeatureModule =
  | 'core'
  | 'storefront'
  | 'pos_kitchen'
  | 'inventory_admin'
  | 'marketing'
  | 'ai';

export type FeatureSource =
  | 'core'
  | 'override_on'
  | 'override_off'
  | 'plan'
  | 'dependency_blocked';

export interface TenantFeatureOverride {
  id?: string;
  restaurantId: string;
  /** Typed alias for restaurantId inside the feature-flag layer. */
  tenantId?: string;
  featureKey: string;
  isEnabled: boolean;
  updatedBy?: string | null;
  updatedAt: string;
}

export interface ResolvedFeature {
  effective: boolean;
  source: FeatureSource;
  /** Raw setting before parent-dependency enforcement (preserved on soft-disable). */
  rawEffective?: boolean;
  /** Saved explicit override before parent-dependency enforcement (null when inheriting plan). */
  storedOverride?: boolean | null;
  /** Direct required parent keys declared on this feature. */
  dependsOn?: string[];
  /** Disabled direct/transitive ancestor keys currently blocking this feature. */
  blockedBy?: string[];
}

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

export type DietaryTag =
  | 'veg'
  | 'non_veg'
  | 'egg'
  | 'vegan'
  | 'jain'
  | 'gluten_free';

export type Allergen =
  | 'dairy'
  | 'nuts'
  | 'gluten'
  | 'soy'
  | 'shellfish'
  | 'sesame'
  | 'egg';

export type SpiceLevel = 'none' | 'mild' | 'medium' | 'spicy';

export interface ComboItem {
  menuItemId?: string;
  name: string;
  quantity: number;
}

export type CouponDiscountType = 'percent' | 'flat';

export type CouponLifecycleStatus =
  | 'live'
  | 'scheduled'
  | 'happy_hour_waiting'
  | 'paused'
  | 'limit_reached'
  | 'expired';

export interface Coupon {
  id: string;
  restaurantId: string;
  code: string;
  title?: string;
  description?: string;
  discountType: CouponDiscountType;
  value: number;
  maxDiscount?: number;
  minOrderAmount: number;
  isAutoApply?: boolean;
  isHappyHour?: boolean;
  happyHourStart?: string;
  happyHourEnd?: string;
  activeDays?: number[];
  applicableOrderTypes?: OrderType[];
  usageLimit?: number;
  usageCount?: number;
  startsAt?: string | null;
  expiresAt?: string | null;
  priority?: number;
  isActive: boolean;
  createdAt: string;
}

export interface PublicOfferSummary {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: CouponDiscountType;
  value: number;
  maxDiscount: number;
  minOrderAmount: number;
  isAutoApply: boolean;
  isHappyHour: boolean;
  happyHourStart: string;
  happyHourEnd: string;
  activeDays: number[];
  applicableOrderTypes: OrderType[];
  priority: number;
  lifecycleStatus: CouponLifecycleStatus;
  discountLabel: string;
  appliedLabel: string;
}

export interface NextAutoDiscountHint {
  couponId: string;
  code: string;
  title: string;
  minOrderAmount: number;
  amountNeeded: number;
  potentialDiscountLabel: string;
}

export type FeedbackRoutingAction = 'private_manager' | 'google_review';
export type FeedbackResolutionStatus = 'open' | 'acknowledged' | 'resolved';
export type FeedbackPositiveThreshold = 4 | 5;

export interface FeedbackMetrics {
  totalCount: number;
  averageRating: number;
  privateCount: number;
  openPrivateCount: number;
  resolvedPrivateCount: number;
  positiveCount: number;
  googleClicksCount: number;
  resolutionRatePercent: number;
}

export interface FeedbackShieldSettings {
  googleReviewUrl: string;
  feedbackPositiveThreshold: FeedbackPositiveThreshold;
  feedbackShieldEnabled: boolean;
}

export interface CustomerFeedback {
  id: string;
  restaurantId: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment: string;
  tags?: string[];
  routingAction?: FeedbackRoutingAction;
  resolutionStatus?: FeedbackResolutionStatus;
  managerNote?: string;
  googleClickTracked?: boolean;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  updatedAt?: string;
  createdAt: string;
}

export interface Restaurant {
  id: string;
  slug: string;
  subdomain?: string;
  customDomain?: string;
  name: string;
  tagline: string;
  logoUrl: string;
  bannerUrl: string;
  primaryColor: string;
  phone: string;
  address: string;
  latitude?: number;
  longitude?: number;
  isOpen: boolean;
  isActive: boolean;
  deliveryFee: number;
  packagingFee: number;
  gstPercent: number;
  minOrderAmount: number;
  freeDeliveryAbove?: number;
  estimatedDeliveryMins?: number;
  serviceablePincodes?: string[];
  estimatedPickupMins?: number;
  allowScheduledPreorders?: boolean;
  preorderSlotIntervalMins?: 15 | 30 | 60;
  preorderMaxDaysAhead?: number;
  pickupInstructions?: string;
  upiId: string;
  upiQrImageUrl: string;
  paymentModes: PaymentModes;
  allowBillSplit?: boolean;
  maxBillSplits?: number;
  paymentGatewayProvider?: PaymentGatewayProvider;
  loyaltyPercent?: number;
  loyaltyEnabled?: boolean;
  loyaltyMaxRedemptionPercent?: number;
  referralEnabled?: boolean;
  referralReferrerCredit?: number;
  referralRefereeCredit?: number;
  referralMinOrder?: number;
  googleReviewUrl?: string;
  feedbackPositiveThreshold?: FeedbackPositiveThreshold;
  feedbackShieldEnabled?: boolean;
  openingTime?: string;
  closingTime?: string;
  overrideHours?: boolean;
  gstin?: string;
  fssaiNumber?: string;
  receiptPaperSize?: ReceiptPaperSize;
  receiptFooterNote?: string;
  requireDineInPin?: boolean;
  dineInPin?: string;
  dineInPayAtTable?: boolean;
  dineInPayAtCounter?: boolean;
  dineInServiceChargePercent?: number;
  planTier?: PlanTier;
  billingStatus?: BillingStatus;
  suspendedReason?: string;
  suspendedAt?: string | null;
  suspendedBy?: string;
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
  dietaryTags?: DietaryTag[];
  allergens?: Allergen[];
  spiceLevel?: SpiceLevel;
  isCombo?: boolean;
  comboItems?: ComboItem[];
  compareAtPrice?: number;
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
  deliveryLandmark?: string;
  deliveryPincode?: string;
  deliveryInstructions?: string;
  orderType: OrderType;
  tableNumber?: string;
  isScheduled?: boolean;
  scheduledFor?: string;
  pickupCode?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  packagingFee: number;
  serviceChargeAmount?: number;
  gstAmount: number;
  grandTotal: number;
  couponCode?: string;
  discountAmount?: number;
  appliedCouponId?: string;
  autoDiscountApplied?: boolean;
  appliedDiscountLabel?: string;
  loyaltyRedeemed?: number;
  loyaltyEarned?: number;
  referralCodeUsed?: string;
  referralDiscount?: number;
  customerRating?: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  upiRef?: string;
  ebillSentAt?: string;
  publicBillToken?: string;
  riderName?: string;
  riderPhone?: string;
  riderLat?: number | null;
  riderLng?: number | null;
  riderHeading?: number;
  riderLocationUpdatedAt?: string | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  etaMinutes?: number | null;
  trackingEvents?: TrackingEvent[];
  paymentSplits?: OrderPaymentSplit[];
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

export type AddressLabel = 'Home' | 'Work' | 'Other';

export interface CustomerSavedAddress {
  id: string;
  restaurantId: string;
  customerPhone: string;
  label: AddressLabel;
  addressLine: string;
  landmark: string;
  pincode: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerFavorite {
  id: string;
  restaurantId: string;
  customerPhone: string;
  menuItemId: string;
  createdAt: string;
}

export interface CustomerProfileOrderSummary {
  id: string;
  createdAt: string;
  orderType: OrderType;
  status: OrderStatus;
  grandTotal: number;
  items: OrderItem[];
}

export interface ReorderSkippedItem {
  name: string;
  reason: string;
}

export interface ReconciledReorderItem {
  menuItemId: string;
  name: string;
  qty: number;
  isVeg: boolean;
  imageUrl: string;
  unitPrice: number;
  previousPrice: number;
  selectedVariant?: MenuItemVariant;
  selectedAddons?: MenuItemAddon[];
  cookingNote?: string;
}

export interface ReconcileReorderResult {
  itemsToAdd: ReconciledReorderItem[];
  skippedItems: ReorderSkippedItem[];
  priceChanged: boolean;
}

export type LoyaltyTxType =
  | 'cashback_earn'
  | 'wallet_redeem'
  | 'referral_referrer_bonus'
  | 'referral_referee_credit'
  | 'manual_adjustment';

export interface LoyaltyTransaction {
  id: string;
  restaurantId: string;
  customerPhone: string;
  orderId?: string | null;
  txType: LoyaltyTxType;
  amount: number;
  balanceAfter: number;
  note: string;
  createdAt: string;
}

export interface CustomerReferral {
  id: string;
  restaurantId: string;
  referralCode: string;
  referrerPhone: string;
  refereePhone: string;
  orderId?: string | null;
  referrerCredit: number;
  refereeCredit: number;
  createdAt: string;
}

export interface CustomerLoyaltySummary {
  phone: string;
  balance: number;
  referralCode: string;
  totalReferrals: number;
  totalReferralEarned: number;
  loyaltyEnabled: boolean;
  loyaltyPercent: number;
  maxRedemptionPercent: number;
  referralEnabled: boolean;
  referralReferrerCredit: number;
  referralRefereeCredit: number;
  referralMinOrder: number;
  recentTransactions: LoyaltyTransaction[];
}

export interface PlatformData {
  restaurants: Restaurant[];
  categories: Category[];
  menuItems: MenuItem[];
  orders: Order[];
  coupons?: Coupon[];
  customerFeedback?: CustomerFeedback[];
  tables?: RestaurantTable[];
  tenantFeatureOverrides?: TenantFeatureOverride[];
  superadminAuditLogs?: SuperAdminAuditLog[];
  orderPaymentSplits?: OrderPaymentSplit[];
  customerSavedAddresses?: CustomerSavedAddress[];
  customerFavorites?: CustomerFavorite[];
  loyaltyTransactions?: LoyaltyTransaction[];
  customerReferrals?: CustomerReferral[];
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
  serviceChargePercent?: number;
  serviceChargeAmount?: number;
  gstPercent: number;
  gstAmount: number;
  loyaltyRedeemed?: number;
  loyaltyEarned?: number;
  referralDiscount?: number;
  grandTotal: number;
}

export interface CreateRestaurantInput {
  name: string;
  slug: string;
  subdomain?: string;
  customDomain?: string;
  tagline: string;
  logoUrl: string;
  bannerUrl: string;
  primaryColor: string;
  phone: string;
  address: string;
  latitude?: number;
  longitude?: number;
  deliveryFee: number;
  packagingFee: number;
  gstPercent: number;
  minOrderAmount: number;
  freeDeliveryAbove?: number;
  estimatedDeliveryMins?: number;
  serviceablePincodes?: string[];
  estimatedPickupMins?: number;
  allowScheduledPreorders?: boolean;
  preorderSlotIntervalMins?: 15 | 30 | 60;
  preorderMaxDaysAhead?: number;
  pickupInstructions?: string;
  upiId: string;
  upiQrImageUrl: string;
  paymentModes: PaymentModes;
  allowBillSplit?: boolean;
  maxBillSplits?: number;
  paymentGatewayProvider?: PaymentGatewayProvider;
  loyaltyPercent?: number;
  loyaltyEnabled?: boolean;
  loyaltyMaxRedemptionPercent?: number;
  referralEnabled?: boolean;
  referralReferrerCredit?: number;
  referralRefereeCredit?: number;
  referralMinOrder?: number;
  googleReviewUrl?: string;
  feedbackPositiveThreshold?: FeedbackPositiveThreshold;
  feedbackShieldEnabled?: boolean;
  openingTime?: string;
  closingTime?: string;
  overrideHours?: boolean;
  gstin?: string;
  fssaiNumber?: string;
  receiptPaperSize?: ReceiptPaperSize;
  receiptFooterNote?: string;
  requireDineInPin?: boolean;
  dineInPin?: string;
  dineInPayAtTable?: boolean;
  dineInPayAtCounter?: boolean;
  dineInServiceChargePercent?: number;
  planTier?: PlanTier;
  billingStatus?: BillingStatus;
  suspendedReason?: string;
  suspendedAt?: string | null;
  suspendedBy?: string;
}
