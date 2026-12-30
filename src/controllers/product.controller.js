import { Product } from '../models/product.model.js';
import { Order } from '../models/order.model.js';
import { ORDER_STATUSES, PRODUCT_STATUSES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  deleteImageByPublicId,
  uploadImageBuffer,
} from '../services/cloudinary.service.js';

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORT_MAP = {
  latest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
};

export const createProduct = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw ApiError.badRequest(
      'Please upload at least one product image.',
      'IMAGE_REQUIRED',
      [{ field: 'image', message: 'Product image is required.' }],
      'product.controller.createProduct'
    );
  }

  const {
    title,
    description,
    category,
    price,
    availableQuantity,
    sellerRoomNumber,
    hostelName,
  } = req.body;

  const uploadedImage = await uploadImageBuffer(req.file.buffer, {
    folder: 'hostelbazaar/products',
  });

  let product;
  try {
    product = await Product.create({
      title,
      description,
      category,
      price,
      image: uploadedImage,
      availableQuantity,
      reservedQuantity: 0,
      seller: req.user._id, // Always derived from authenticated user
      sellerRoomNumber,
      hostelName: hostelName || '',
      status: PRODUCT_STATUSES.ACTIVE,
    });
  } catch (err) {
    // Clean up orphaned Cloudinary image if database save fails
    await deleteImageByPublicId(uploadedImage.publicId);
    throw err;
  }

  await product.populate('seller', 'fullName avatar email');

  return ApiResponse.send(res, 201, 'Product listed successfully!', {
    product,
  });
});

export const getAllProducts = asyncHandler(async (req, res) => {
  const { search, category, sort, page, limit } = req.query;

  // Marketplace shows ONLY active products with availableQuantity > 0
  const filter = {
    status: PRODUCT_STATUSES.ACTIVE,
    availableQuantity: { $gt: 0 },
  };

  if (category) {
    filter.category = category;
  }

  if (search) {
    const safeRegex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: safeRegex }, { description: safeRegex }];
  }

  const sortOrder = SORT_MAP[sort] || SORT_MAP.latest;
  const skip = (page - 1) * limit;

  const [products, totalItems] = await Promise.all([
    Product.find(filter)
      .sort(sortOrder)
      .skip(skip)
      .limit(limit)
      .populate('seller', 'fullName avatar')
      .lean(),
    Product.countDocuments(filter),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return ApiResponse.send(res, 200, 'Products fetched successfully.', {
    products,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
});

export const getMyProducts = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query;
  const sellerId = req.user._id;

  const filter = { seller: sellerId };
  if (status && status !== 'all') {
    filter.status = status;
  }

  const skip = (page - 1) * limit;

  const [products, totalItems, statsAgg, pendingReservations, completedSales] =
    await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(filter),
      Product.aggregate([
        { $match: { seller: sellerId } },
        {
          $group: {
            _id: null,
            totalListings: {
              $sum: { $cond: [{ $ne: ['$status', PRODUCT_STATUSES.REMOVED] }, 1, 0] },
            },
            activeListings: {
              $sum: { $cond: [{ $eq: ['$status', PRODUCT_STATUSES.ACTIVE] }, 1, 0] },
            },
            pausedListings: {
              $sum: { $cond: [{ $eq: ['$status', PRODUCT_STATUSES.PAUSED] }, 1, 0] },
            },
            removedListings: {
              $sum: { $cond: [{ $eq: ['$status', PRODUCT_STATUSES.REMOVED] }, 1, 0] },
            },
            availableUnits: {
              $sum: {
                $cond: [
                  { $ne: ['$status', PRODUCT_STATUSES.REMOVED] },
                  '$availableQuantity',
                  0,
                ],
              },
            },
            reservedUnits: { $sum: '$reservedQuantity' },
          },
        },
      ]),
      Order.countDocuments({ seller: sellerId, status: ORDER_STATUSES.RESERVED }),
      Order.countDocuments({ seller: sellerId, status: ORDER_STATUSES.COMPLETED }),
    ]);

  const baseStats = statsAgg[0] || {
    totalListings: 0,
    activeListings: 0,
    pausedListings: 0,
    removedListings: 0,
    availableUnits: 0,
    reservedUnits: 0,
  };

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return ApiResponse.send(res, 200, 'Your listings fetched successfully.', {
    products,
    summary: {
      totalListings: baseStats.totalListings,
      activeListings: baseStats.activeListings,
      pausedListings: baseStats.pausedListings,
      removedListings: baseStats.removedListings,
      availableUnits: baseStats.availableUnits,
      reservedUnits: baseStats.reservedUnits,
      pendingReservations,
      completedSales,
    },
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
});

export const getProductById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id).populate('seller', 'fullName avatar createdAt');

  if (!product) {
    throw ApiError.notFound(
      'Product not found.',
      'PRODUCT_NOT_FOUND',
      'product.controller.getProductById'
    );
  }

  const isOwner = product.seller._id.toString() === req.user._id.toString();

  // Do not expose removed or paused listings to unrelated students
  if (!isOwner && product.status !== PRODUCT_STATUSES.ACTIVE) {
    throw ApiError.notFound(
      'This product is no longer available on the marketplace.',
      'PRODUCT_UNAVAILABLE',
      'product.controller.getProductById'
    );
  }

  return ApiResponse.send(res, 200, 'Product details fetched.', {
    product,
    isOwner,
  });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);

  if (!product) {
    throw ApiError.notFound(
      'Product not found.',
      'PRODUCT_NOT_FOUND',
      'product.controller.updateProduct'
    );
  }

  if (product.seller.toString() !== req.user._id.toString()) {
    throw ApiError.forbidden(
      'You can only edit your own product listings.',
      'FORBIDDEN_PRODUCT_ACTION',
      'product.controller.updateProduct'
    );
  }

  if (product.status === PRODUCT_STATUSES.REMOVED) {
    throw ApiError.badRequest(
      'Removed listings cannot be edited.',
      'PRODUCT_REMOVED',
      [],
      'product.controller.updateProduct'
    );
  }

  const allowedFields = [
    'title',
    'description',
    'category',
    'price',
    'sellerRoomNumber',
    'hostelName',
  ];

  let uploadedImage = null;
  const previousPublicId = product.image?.publicId || '';

  if (req.file) {
    uploadedImage = await uploadImageBuffer(req.file.buffer, {
      folder: 'hostelbazaar/products',
    });
  }

  try {
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        product[field] = req.body[field];
      }
    }

    if (uploadedImage) {
      product.image = uploadedImage;
    }

    await product.save();
  } catch (err) {
    if (uploadedImage?.publicId) {
      await deleteImageByPublicId(uploadedImage.publicId);
    }
    throw err;
  }

  if (uploadedImage && previousPublicId) {
    await deleteImageByPublicId(previousPublicId);
  }

  await product.populate('seller', 'fullName avatar');

  return ApiResponse.send(res, 200, 'Product updated successfully.', {
    product,
  });
});

export const updateProductQuantity = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { availableQuantity } = req.body;

  const product = await Product.findById(id);
  if (!product) {
    throw ApiError.notFound(
      'Product not found.',
      'PRODUCT_NOT_FOUND',
      'product.controller.updateProductQuantity'
    );
  }

  if (product.seller.toString() !== req.user._id.toString()) {
    throw ApiError.forbidden(
      'You can only update inventory for your own listings.',
      'FORBIDDEN_PRODUCT_ACTION',
      'product.controller.updateProductQuantity'
    );
  }

  if (product.status === PRODUCT_STATUSES.REMOVED) {
    throw ApiError.badRequest(
      'Cannot modify available quantity of a removed listing.',
      'PRODUCT_REMOVED',
      [],
      'product.controller.updateProductQuantity'
    );
  }

  // Atomic update of availableQuantity only — leaves reservedQuantity untouched
  const updatedProduct = await Product.findOneAndUpdate(
    {
      _id: id,
      seller: req.user._id,
      status: { $ne: PRODUCT_STATUSES.REMOVED },
    },
    { $set: { availableQuantity } },
    { new: true, runValidators: true }
  );

  return ApiResponse.send(res, 200, 'Available quantity updated successfully.', {
    product: updatedProduct,
  });
});

export const updateProductStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const product = await Product.findById(id);
  if (!product) {
    throw ApiError.notFound(
      'Product not found.',
      'PRODUCT_NOT_FOUND',
      'product.controller.updateProductStatus'
    );
  }

  if (product.seller.toString() !== req.user._id.toString()) {
    throw ApiError.forbidden(
      'You can only change the status of your own listings.',
      'FORBIDDEN_PRODUCT_ACTION',
      'product.controller.updateProductStatus'
    );
  }

  if (product.status === PRODUCT_STATUSES.REMOVED && status !== PRODUCT_STATUSES.REMOVED) {
    throw ApiError.badRequest(
      'Removed listings cannot be reactivated. Please create a new listing instead.',
      'PRODUCT_REMOVED',
      [],
      'product.controller.updateProductStatus'
    );
  }

  // Soft removal preserves order history and active reservation accounting
  product.status = status;
  await product.save();

  const statusMessages = {
    [PRODUCT_STATUSES.ACTIVE]: 'Listing reactivated and visible on the marketplace.',
    [PRODUCT_STATUSES.PAUSED]: 'Listing paused and hidden from new buyers.',
    [PRODUCT_STATUSES.REMOVED]: 'Listing removed from the marketplace. Existing orders are preserved.',
  };

  return ApiResponse.send(res, 200, statusMessages[status], {
    product,
  });
});
