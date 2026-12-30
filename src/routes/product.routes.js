import { Router } from 'express';
import {
  createProduct,
  getAllProducts,
  getMyProducts,
  getProductById,
  updateProduct,
  updateProductQuantity,
  updateProductStatus,
} from '../controllers/product.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { uploadSingleImage } from '../middlewares/upload.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createProductSchema,
  listProductsQuerySchema,
  myListingsQuerySchema,
  productIdParamSchema,
  updateProductSchema,
  updateQuantitySchema,
  updateStatusSchema,
} from '../validators/product.validator.js';

const router = Router();

// Every marketplace endpoint requires authentication
router.use(requireAuth);

// Static paths MUST precede dynamic /:id routes
router.get('/', validate(listProductsQuerySchema), getAllProducts);
router.get('/my-listings', validate(myListingsQuerySchema), getMyProducts);
router.post(
  '/',
  uploadSingleImage.single('image'),
  validate(createProductSchema),
  createProduct
);

router.get('/:id', validate(productIdParamSchema), getProductById);
router.patch(
  '/:id',
  uploadSingleImage.single('image'),
  validate(updateProductSchema),
  updateProduct
);
router.patch(
  '/:id/quantity',
  validate(updateQuantitySchema),
  updateProductQuantity
);
router.patch(
  '/:id/status',
  validate(updateStatusSchema),
  updateProductStatus
);

export default router;
