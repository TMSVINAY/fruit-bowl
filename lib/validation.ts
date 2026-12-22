import { z } from 'zod';

export function normalizeMobile(raw: string): string {
  const compact = raw.replace(/[\s\-()]/g, '');
  return compact.replace(/^\+?91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
}

export const mobileSchema = z
  .string()
  .trim()
  .min(1, 'Mobile number is required')
  .transform((value) => normalizeMobile(value))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'));

export const optionalEmail = z
  .union([z.string().trim().email('Enter a valid email address'), z.literal(''), z.null(), z.undefined()])
  .transform((value) => (value ? value.toLowerCase() : undefined));

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code');

export const latitudeSchema = z.coerce.number().finite().min(-90, 'Invalid latitude').max(90, 'Invalid latitude');
export const longitudeSchema = z.coerce.number().finite().min(-180, 'Invalid longitude').max(180, 'Invalid longitude');

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80, 'Name is too long'),
  mobile: mobileSchema,
  email: optionalEmail,
  password: passwordSchema,
});

export const loginSchema = z.object({
  role: z.enum(['ADMIN', 'CUSTOMER', 'DELIVERY_BOY']),
  identifier: z.string().trim().min(1, 'Enter your email or mobile number'),
  password: z.string().min(1, 'Enter your password').max(200),
});

export const otpRequestSchema = z.object({
  mobile: mobileSchema,
});

export const otpVerifySchema = z.object({
  mobile: mobileSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

// ---------------------------------------------------------------------------
// Address
// ---------------------------------------------------------------------------
export const addressSchema = z.object({
  label: z.string().trim().min(1).max(30).optional().default('Home'),
  fullName: z.string().trim().min(2, 'Enter the recipient name').max(80),
  mobile: mobileSchema,
  houseFlat: z.string().trim().min(1, 'House / flat number is required').max(60),
  building: z.string().trim().max(100).optional().nullable(),
  street: z.string().trim().min(2, 'Street is required').max(120),
  area: z.string().trim().min(2, 'Area is required').max(80),
  city: z.string().trim().min(2, 'City is required').max(60),
  state: z.string().trim().max(60).optional().nullable(),
  pincode: pincodeSchema,
  landmark: z.string().trim().max(120).optional().nullable(),
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  isDefault: z.boolean().optional().default(false),
});

// ---------------------------------------------------------------------------
// Weekly menu
// ---------------------------------------------------------------------------
export const menuCreateSchema = z.object({
  title: z.string().trim().min(3, 'Menu title is required').max(100),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a week start date'),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid-from date').optional(),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid-to date').optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const menuUpdateSchema = z.object({
  title: z.string().trim().min(3).max(100).optional(),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const menuItemSchema = z.object({
  dayOfWeek: z.coerce
    .number()
    .int()
    .refine((day) => day >= 1 && day <= 6, 'Only Monday to Saturday can be part of the menu. Sunday is a no-delivery day.'),
  fruitId: z.string().min(1, 'Choose an item'),
  quantity: z.coerce.number().positive('Quantity must be greater than zero').max(100000),
  unit: z.enum(['G', 'KG', 'ML', 'L', 'PCS']),
  description: z.string().trim().max(240).optional().nullable(),
  imageUrl: z
    .union([z.string().trim().url('Image URL must be valid'), z.literal(''), z.null(), z.undefined()])
    .transform((value) => (value ? value : undefined)),
});

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export const paymentCreateSchema = z.object({
  planId: z.string().min(1, 'Choose a plan'),
  addressId: z.string().min(1, 'Choose a delivery address'),
  deliverySlot: z.enum(['MORNING', 'EVENING']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a start date').optional(),
  subscriptionId: z.string().optional(),
  renewal: z.boolean().optional().default(false),
});

export const paymentVerifySchema = z.object({
  razorpayOrderId: z.string().optional(),
  razorpayPaymentId: z.string().optional(),
  razorpaySignature: z.string().optional(),
  demoPaymentId: z.string().optional(),
  outcome: z.enum(['SUCCESS', 'FAILED']).optional(),
});

// ---------------------------------------------------------------------------
// Admin actions
// ---------------------------------------------------------------------------
export const subscriptionActionSchema = z.object({
  action: z.enum(['PAUSE', 'RESUME', 'CANCEL', 'RENEW_OFFLINE', 'ACTIVATE']),
  note: z.string().trim().max(300).optional(),
});

export const assignOrderSchema = z.object({
  deliveryBoyId: z.string().min(1, 'Choose a delivery partner'),
});

export const generateOrdersSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const deliveryBoyCreateSchema = z.object({
  name: z.string().trim().min(2, 'Enter the full name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  mobile: mobileSchema,
  password: passwordSchema,
  areas: z.array(z.string().trim().min(1).max(60)).min(1, 'Add at least one delivery area').max(20),
  vehicleType: z.string().trim().max(40).optional().nullable(),
  vehicleNumber: z.string().trim().max(30).optional().nullable(),
});

export const deliveryBoyUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  mobile: mobileSchema.optional(),
  areas: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  vehicleType: z.string().trim().max(40).optional().nullable(),
  vehicleNumber: z.string().trim().max(30).optional().nullable(),
  isActive: z.boolean().optional(),
  password: z.union([passwordSchema, z.literal('')]).optional(),
});

export const planUpdateSchema = z.object({
  price: z.coerce.number().positive('Price must be greater than zero').max(1000000).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
  name: z.string().trim().min(3).max(80).optional(),
});

export const productCategorySchema = z.enum(['FRUITS', 'SPROUTS', 'DATES', 'DRY_FRUITS']);

export const fruitCreateSchema = z.object({
  name: z.string().trim().min(2, 'Item name is required').max(60),
  category: productCategorySchema.optional().default('FRUITS'),
  unit: z.enum(['G', 'KG', 'ML', 'L', 'PCS']),
  currentStock: z.coerce.number().min(0, 'Stock cannot be negative').max(10000000).optional().default(0),
  lowStockThreshold: z.coerce.number().min(0, 'Threshold cannot be negative').max(10000000).optional().default(0),
  description: z.string().trim().max(240).optional().nullable(),
});

export const fruitUpdateSchema = z.object({
  category: productCategorySchema.optional(),
  lowStockThreshold: z.coerce.number().min(0).max(10000000).optional(),
  description: z.string().trim().max(240).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const stockTransactionSchema = z.object({
  fruitId: z.string().min(1, 'Choose an item'),
  type: z.enum(['PURCHASE', 'USAGE', 'WASTAGE', 'ADJUSTMENT']),
  quantity: z.coerce.number().positive('Quantity must be greater than zero').max(10000000),
  unitCost: z.coerce.number().min(0).max(10000000).optional().nullable(),
  supplierId: z.string().optional().nullable(),
  note: z.string().trim().max(240).optional().nullable(),
  reference: z.string().trim().max(80).optional().nullable(),
});

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(100),
  contactName: z.string().trim().max(80).optional().nullable(),
  phone: mobileSchema,
  email: optionalEmail,
  address: z.string().trim().max(240).optional().nullable(),
});

export const deliveryStatusSchema = z.object({
  status: z.enum(['ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED']),
  failureReason: z.string().trim().max(300).optional(),
});

export const notificationReadSchema = z.object({
  id: z.string().optional(),
  all: z.boolean().optional(),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: optionalEmail,
  phone: mobileSchema,
  message: z.string().trim().min(5, 'Tell us how we can help').max(1000),
});
