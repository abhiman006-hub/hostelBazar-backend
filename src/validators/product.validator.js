import { z } from 'zod';
import mongoose from 'mongoose';
import {
  PAGINATION,
  PRODUCT_CATEGORIES,
  PRODUCT_STATUSES,
} from '../utils/constants.js';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid ID format');

const priceSchema = z.coerce
  .number({ invalid_type_error: 'Price must be a valid number' })
  .finite('Price must be a valid number')
  .min(0, 'Price cannot be negative')
  .max(1000000, 'Price cannot exceed ₹10,00,000')
  .transform((val) => Number(val.toFixed(2)));

export const productIdParamSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
});

export const createProductSchema = z.object({
  body: z.object({
    title: z
      .string({ required_error: 'Product name is required' })
      .trim()
      .min(2, 'Product name must be at least 2 characters')
      .max(120, 'Product name must be at most 120 characters'),
    description: z
      .string({ required_error: 'Description is required' })
      .trim()
      .min(10, 'Description must be at least 10 characters')
      .max(2000, 'Description must be at most 2000 characters'),
    category: z.enum(PRODUCT_CATEGORIES, {
      errorMap: () => ({ message: 'Please select a valid category' }),
    }),
    price: priceSchema,
    availableQuantity: z.coerce
      .number({ invalid_type_error: 'Quantity must be a valid number' })
      .int('Quantity must be a whole number')
      .min(1, 'Initial quantity must be at least 1')
      .max(10000, 'Quantity cannot exceed 10,000'),
    sellerRoomNumber: z
      .string({ required_error: 'Seller room number is required' })
      .trim()
      .min(1, 'Seller room number is required')
      .max(40, 'Room number must be at most 40 characters'),
    hostelName: z
      .string()
      .trim()
      .max(80, 'Hostel name must be at most 80 characters')
      .optional()
      .default(''),
  }),
});

export const updateProductSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    title: z
      .string()
      .trim()
      .min(2, 'Product name must be at least 2 characters')
      .max(120, 'Product name must be at most 120 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .min(10, 'Description must be at least 10 characters')
      .max(2000, 'Description must be at most 2000 characters')
      .optional(),
    category: z
      .enum(PRODUCT_CATEGORIES, {
        errorMap: () => ({ message: 'Please select a valid category' }),
      })
      .optional(),
    price: priceSchema.optional(),
    sellerRoomNumber: z
      .string()
      .trim()
      .min(1, 'Seller room number is required')
      .max(40, 'Room number must be at most 40 characters')
      .optional(),
    hostelName: z
      .string()
      .trim()
      .max(80, 'Hostel name must be at most 80 characters')
      .optional(),
  }),
});

export const updateQuantitySchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    availableQuantity: z.coerce
      .number({ invalid_type_error: 'Available quantity must be a valid number' })
      .int('Available quantity must be a whole number')
      .min(0, 'Available quantity cannot be negative')
      .max(10000, 'Available quantity cannot exceed 10,000'),
  }),
});

export const updateStatusSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    status: z.enum(
      [PRODUCT_STATUSES.ACTIVE, PRODUCT_STATUSES.PAUSED, PRODUCT_STATUSES.REMOVED],
      {
        errorMap: () => ({ message: 'Status must be active, paused, or removed' }),
      }
    ),
  }),
});

export const listProductsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).optional().default(''),
    category: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && PRODUCT_CATEGORIES.includes(val) ? val : '')),
    sort: z
      .enum(['latest', 'price_asc', 'price_desc', 'oldest'])
      .optional()
      .default('latest'),
    page: z.coerce.number().int().min(1).optional().default(PAGINATION.DEFAULT_PAGE),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(PAGINATION.MAX_LIMIT)
      .optional()
      .default(PAGINATION.DEFAULT_LIMIT),
  }),
});

export const myListingsQuerySchema = z.object({
  query: z.object({
    status: z
      .enum(['all', PRODUCT_STATUSES.ACTIVE, PRODUCT_STATUSES.PAUSED, PRODUCT_STATUSES.REMOVED])
      .optional()
      .default('all'),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(PAGINATION.MAX_LIMIT).optional().default(20),
  }),
});
