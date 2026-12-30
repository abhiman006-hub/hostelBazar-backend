import { z } from 'zod';
import mongoose from 'mongoose';
import { ORDER_STATUSES, PAGINATION } from '../utils/constants.js';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid ID format');

export const createOrderSchema = z.object({
  body: z.object({
    productId: objectIdSchema,
    quantity: z.coerce
      .number({ invalid_type_error: 'Quantity must be a valid number' })
      .int('Quantity must be a whole number')
      .min(1, 'Please reserve at least 1 unit')
      .max(1000, 'Quantity exceeds reservation limit'),
  }),
});

export const orderIdParamSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
});

export const listOrdersQuerySchema = z.object({
  query: z.object({
    status: z
      .enum(['all', ORDER_STATUSES.RESERVED, ORDER_STATUSES.COMPLETED, ORDER_STATUSES.CANCELLED])
      .optional()
      .default('all'),
    page: z.coerce.number().int().min(1).optional().default(PAGINATION.DEFAULT_PAGE),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(PAGINATION.MAX_LIMIT)
      .optional()
      .default(10),
  }),
});
