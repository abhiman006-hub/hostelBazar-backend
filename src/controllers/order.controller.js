import { Order } from '../models/order.model.js';
import { ORDER_STATUSES } from '../utils/constants.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  cancelOrderInventory,
  completeOrderInventory,
  reserveProductInventory,
} from '../services/inventory.service.js';

const populateOrder = (query) =>
  query
    .populate('buyer', 'fullName email avatar')
    .populate('seller', 'fullName email avatar')
    .populate('product', 'status availableQuantity reservedQuantity');

const getOrderStatusCounts = async (matchFilter) => {
  const rows = await Order.aggregate([
    { $match: matchFilter },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = {
    all: 0,
    [ORDER_STATUSES.RESERVED]: 0,
    [ORDER_STATUSES.COMPLETED]: 0,
    [ORDER_STATUSES.CANCELLED]: 0,
  };

  for (const row of rows) {
    counts[row._id] = row.count;
    counts.all += row.count;
  }

  return counts;
};

export const createReservation = asyncHandler(async (req, res) => {
  const { productId, quantity } = req.body;
  const buyerId = req.user._id;

  const { orderId, availableQuantity, reservedQuantity } =
    await reserveProductInventory({
      productId,
      buyerId,
      quantity,
    });

  const order = await populateOrder(Order.findById(orderId));

  return ApiResponse.send(res, 201, 'Reservation created successfully!', {
    order,
    inventory: {
      availableQuantity,
      reservedQuantity,
    },
  });
});

export const getMyPurchases = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query;
  const buyerId = req.user._id;

  const filter = { buyer: buyerId };
  if (status && status !== 'all') {
    filter.status = status;
  }

  const skip = (page - 1) * limit;

  const [orders, totalItems, counts] = await Promise.all([
    populateOrder(
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ).lean(),
    Order.countDocuments(filter),
    getOrderStatusCounts({ buyer: buyerId }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return ApiResponse.send(res, 200, 'Purchases fetched successfully.', {
    orders,
    counts,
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

export const getMySales = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query;
  const sellerId = req.user._id;

  const filter = { seller: sellerId };
  if (status && status !== 'all') {
    filter.status = status;
  }

  const skip = (page - 1) * limit;

  const [orders, totalItems, counts] = await Promise.all([
    populateOrder(
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ).lean(),
    Order.countDocuments(filter),
    getOrderStatusCounts({ seller: sellerId }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return ApiResponse.send(res, 200, 'Sales fetched successfully.', {
    orders,
    counts,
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

export const completeOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const sellerId = req.user._id;

  const { orderId, availableQuantity, reservedQuantity } =
    await completeOrderInventory({
      orderId: id,
      sellerId,
    });

  const order = await populateOrder(Order.findById(orderId));

  return ApiResponse.send(res, 200, 'Order marked as collected.', {
    order,
    inventory: {
      availableQuantity,
      reservedQuantity,
    },
  });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user._id;

  const { orderId, availableQuantity, reservedQuantity } =
    await cancelOrderInventory({
      orderId: id,
      userId,
    });

  const order = await populateOrder(Order.findById(orderId));

  return ApiResponse.send(res, 200, 'Reservation cancelled and quantity restored.', {
    order,
    inventory: {
      availableQuantity,
      reservedQuantity,
    },
  });
});
