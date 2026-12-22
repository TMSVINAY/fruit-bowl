export const BRAND = {
  name: 'FRUIT BOWL',
  displayName: 'Fruit Bowl',
  tagline: 'Freshness Delivered.',
  city: 'Bengaluru',
  supportEmail: 'hello@fruitbowl.in',
  supportPhone: '+91 90000 00000',
  currency: 'INR',
} as const;

export const DELIVERY_SLOTS = {
  MORNING: 'Morning · 7:00 – 9:00 AM',
  EVENING: 'Evening · 5:00 – 7:00 PM',
} as const;

export type DeliverySlotKey = keyof typeof DELIVERY_SLOTS;

export const DELIVERY_WINDOWS = {
  MORNING: '7:00 – 9:00 AM',
  EVENING: '5:00 – 7:00 PM',
} as const;

/** One bowl per delivery day. Prices are configured by the admin, not the client. */
export const DEFAULT_PLANS = [
  {
    slug: 'trial-petite',
    name: '6-Day Trial',
    durationType: 'WEEKLY' as const,
    bowlSize: 'SMALL' as const,
    deliveryDays: 6,
    price: 349,
    sortOrder: 0,
    description: 'Try six fresh bowls for one week before you commit to a longer plan.',
  },
  {
    slug: 'weekly-small',
    name: 'Weekly Petite',
    durationType: 'WEEKLY' as const,
    bowlSize: 'SMALL' as const,
    deliveryDays: 6,
    price: 699,
    sortOrder: 1,
    description: 'A personal bowl of seasonal fruits, sprouts, dates or dry fruits, delivered Monday to Saturday for one week.',
  },
  {
    slug: 'weekly-medium',
    name: 'Weekly Classic',
    durationType: 'WEEKLY' as const,
    bowlSize: 'MEDIUM' as const,
    deliveryDays: 6,
    price: 999,
    sortOrder: 2,
    description: 'Our most-loved bowl with 3–4 seasonal picks — fruits, sprouts, dates or dry fruits — Monday to Saturday.',
  },
  {
    slug: 'weekly-large',
    name: 'Weekly Family',
    durationType: 'WEEKLY' as const,
    bowlSize: 'LARGE' as const,
    deliveryDays: 6,
    price: 1399,
    sortOrder: 3,
    description: 'A generous sharing bowl of 4–5 seasonal picks for the whole family, Monday to Saturday.',
  },
  {
    slug: 'monthly-small',
    name: 'Monthly Petite',
    durationType: 'MONTHLY' as const,
    bowlSize: 'SMALL' as const,
    deliveryDays: 30,
    price: 2599,
    sortOrder: 4,
    description: '30 actual nourishing bowls, Monday to Saturday. Sundays are never counted.'
  },
  {
    slug: 'monthly-medium',
    name: 'Monthly Classic',
    durationType: 'MONTHLY' as const,
    bowlSize: 'MEDIUM' as const,
    deliveryDays: 30,
    price: 3699,
    sortOrder: 5,
    description: '30 actual bowls of 3–4 seasonal picks — fruits, sprouts, dates and dry fruits. Our best value.'
  },
  {
    slug: 'monthly-premium',
    name: 'Monthly Premium',
    durationType: 'MONTHLY' as const,
    bowlSize: 'MEDIUM' as const,
    deliveryDays: 30,
    price: 4299,
    sortOrder: 5,
    description: '30 bowls with extra dry fruits and sprouts in every delivery. Our most nourishing plan.',
  },
  {
    slug: 'monthly-large',
    name: 'Monthly Family',
    durationType: 'MONTHLY' as const,
    bowlSize: 'LARGE' as const,
    deliveryDays: 30,
    price: 4999,
    sortOrder: 7,
    description: '30 family-sized sharing bowls, Monday to Saturday. Sundays are never counted.'
  },
];

export const PLAN_INCLUDES: Record<string, string[]> = {
  weekly: ['6 fresh bowls (Mon–Sat)', 'Fruits, sprouts, dates & dry fruits', 'Free doorstep delivery', 'Skip or pause future days'],
  monthly: ['30 actual fresh bowls', 'All four food groups in rotation', 'All Sundays excluded', 'End date auto-extended for Sundays'],
};

export const BOWL_SIZE_LABEL: Record<string, string> = {
  SMALL: 'Petite bowl',
  MEDIUM: 'Classic bowl',
  LARGE: 'Family bowl',
};

export const PRODUCT_CATEGORIES = {
  FRUITS: {
    label: 'Fruits',
    singular: 'Fruit',
    emoji: '🍎',
    blurb: 'Seasonal, hand-cut fruit for natural sweetness and daily vitamins.',
  },
  SPROUTS: {
    label: 'Sprouts',
    singular: 'Sprout',
    emoji: '🌱',
    blurb: 'Fresh moong, chana and mixed sprouts for protein and fibre.',
  },
  DATES: {
    label: 'Dates',
    singular: 'Date',
    emoji: '🌴',
    blurb: 'Soft, naturally sweet dates for quick energy without refined sugar.',
  },
  DRY_FRUITS: {
    label: 'Dry fruits',
    singular: 'Dry fruit',
    emoji: '🥜',
    blurb: 'Almonds, cashews, walnuts, pistachios, raisins and figs in every mix.',
  },
} as const;

export type ProductCategoryKey = keyof typeof PRODUCT_CATEGORIES;
export const PRODUCT_CATEGORY_KEYS = Object.keys(PRODUCT_CATEGORIES) as ProductCategoryKey[];

export function categoryLabel(category?: string | null): string {
  if (category && category in PRODUCT_CATEGORIES) return PRODUCT_CATEGORIES[category as ProductCategoryKey].label;
  return PRODUCT_CATEGORIES.FRUITS.label;
}

/** Menu items are grouped Monday (1) to Saturday (6). Sunday (0) has no delivery and no menu. */
export const MENU_DAYS = [1, 2, 3, 4, 5, 6] as const;

export const STOCK_UNIT_LABEL: Record<string, string> = {
  G: 'g',
  KG: 'kg',
  ML: 'ml',
  L: 'L',
  PCS: 'pcs',
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Failed delivery',
  CANCELLED: 'Cancelled',
};

export const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending payment',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Completed',
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  CREATED: 'Created',
  PENDING: 'Pending',
  SUCCESS: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  RAZORPAY: 'Razorpay',
  UPI: 'UPI',
  CARD: 'Card',
  NETBANKING: 'Net banking',
  WALLET: 'Wallet',
  OFFLINE: 'Offline / cash',
  DEMO: 'Demo (test)',
};

export const STOCK_TRANSACTION_LABEL: Record<string, string> = {
  PURCHASE: 'Supplier purchase',
  USAGE: 'Stock usage',
  WASTAGE: 'Wastage',
  ADJUSTMENT: 'Adjustment',
};
