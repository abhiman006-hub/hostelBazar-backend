import { Router } from 'express';
import {
  cancelOrder,
  completeOrder,
  createReservation,
  getMyPurchases,
  getMySales,
} from '../controllers/order.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
} from '../validators/order.validator.js';

const router = Router();

router.use(requireAuth);

router.post('/', validate(createOrderSchema), createReservation);
router.get('/my-purchases', validate(listOrdersQuerySchema), getMyPurchases);
router.get('/my-sales', validate(listOrdersQuerySchema), getMySales);

router.patch('/:id/complete', validate(orderIdParamSchema), completeOrder);
router.patch('/:id/cancel', validate(orderIdParamSchema), cancelOrder);

export default router;
