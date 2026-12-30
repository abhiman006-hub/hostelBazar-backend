import mongoose from 'mongoose';
import { Product } from '../models/product.model.js';
import { Order } from '../models/order.model.js';
import { ORDER_STATUSES, PRODUCT_STATUSES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../config/logger.js';

const MAX_TRANSACTION_RETRIES = 3;

const isReplicaSetError = (err) => {
  const msg = err?.message || '';
  return (
    msg.includes('Transaction numbers are only allowed on a replica set') ||
    msg.includes('does not support retryable writes') ||
    err?.code === 20
  );
};

const isTransientTransactionError = (err) => {
  if (!err) return false;
  if (typeof err.hasErrorLabel === 'function') {
    if (
      err.hasErrorLabel('TransientTransactionError') ||
      err.hasErrorLabel('UnknownTransactionCommitResult')
    ) {
      return true;
    }
  }
  // WriteConflict (112)
  return err.code === 112;
};

/**
 * Runs an operation inside a MongoDB transaction with bounded retries on
 * transient write conflicts.
 */
const runInTransaction = async (operation, operationName) => {
  let attempt = 0;

  while (attempt < MAX_TRANSACTION_RETRIES) {
    attempt += 1;
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(
        async () => {
          result = await operation(session);
        },
        {
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
        }
      );
      return result;
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      if (isReplicaSetError(err)) {
        logger.error({ err, operationName }, 'MongoDB transactions require a replica set');
        throw ApiError.serviceUnavailable(
          'Database transactions are unavailable. Please use MongoDB Atlas or a local MongoDB replica set.',
          'TRANSACTIONS_UNSUPPORTED',
          `inventory.service.${operationName}`
        );
      }
      if (isTransientTransactionError(err) && attempt < MAX_TRANSACTION_RETRIES) {
        logger.warn(
          { attempt, operationName, code: err.code },
          'Transient transaction conflict detected, retrying'
        );
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw ApiError.conflict(
    'This item is being updated by another student right now. Please try again.',
    'CONCURRENT_MODIFICATION',
    `inventory.service.${operationName}`
  );
};

/**
 * Atomically reserves product quantity and creates an order snapshot inside a transaction.
 */
export const reserveProductInventory = async ({ productId, buyerId, quantity }) => {
  return runInTransaction(async (session) => {
    const product = await Product.findById(productId).session(session);

    if (!product || product.status === PRODUCT_STATUSES.REMOVED) {
      throw ApiError.notFound(
        'This product is no longer available.',
        'PRODUCT_NOT_FOUND',
        'inventory.service.reserveProductInventory'
      );
    }

    if (product.status !== PRODUCT_STATUSES.ACTIVE) {
      throw ApiError.badRequest(
        'This listing is currently paused by the seller.',
        'PRODUCT_UNAVAILABLE',
        [],
        'inventory.service.reserveProductInventory'
      );
    }

    if (product.seller.toString() === buyerId.toString()) {
      throw ApiError.badRequest(
        'You cannot reserve your own product listing.',
        'SELF_RESERVATION_NOT_ALLOWED',
        [],
        'inventory.service.reserveProductInventory'
      );
    }

    if (product.availableQuantity < quantity) {
      throw ApiError.conflict(
        product.availableQuantity === 0
          ? 'This product is sold out.'
          : `Only ${product.availableQuantity} unit(s) currently available.`,
        'INSUFFICIENT_INVENTORY',
        'inventory.service.reserveProductInventory'
      );
    }

    // Conditional atomic inventory update guarantees no overselling under concurrency
    const updatedProduct = await Product.findOneAndUpdate(
      {
        _id: product._id,
        status: PRODUCT_STATUSES.ACTIVE,
        availableQuantity: { $gte: quantity },
      },
      {
        $inc: {
          availableQuantity: -quantity,
          reservedQuantity: quantity,
        },
      },
      { new: true, session }
    );

    if (!updatedProduct) {
      throw ApiError.conflict(
        'Insufficient product quantity. Another student may have just reserved this item.',
        'INSUFFICIENT_INVENTORY',
        'inventory.service.reserveProductInventory'
      );
    }

    const unitPrice = updatedProduct.price;
    const totalPrice = Number((unitPrice * quantity).toFixed(2));

    const [createdOrder] = await Order.create(
      [
        {
          product: updatedProduct._id,
          buyer: buyerId,
          seller: updatedProduct.seller,
          productTitle: updatedProduct.title,
          productImage: updatedProduct.image.url,
          sellerRoomNumber: updatedProduct.sellerRoomNumber,
          hostelName: updatedProduct.hostelName || '',
          quantity,
          unitPrice,
          totalPrice,
          status: ORDER_STATUSES.RESERVED,
        },
      ],
      { session }
    );

    return {
      orderId: createdOrder._id,
      availableQuantity: updatedProduct.availableQuantity,
      reservedQuantity: updatedProduct.reservedQuantity,
    };
  }, 'reserveProductInventory');
};

/**
 * Seller confirms physical handover: transitions reserved -> completed and
 * reduces reservedQuantity without modifying availableQuantity.
 */
export const completeOrderInventory = async ({ orderId, sellerId }) => {
  return runInTransaction(async (session) => {
    const existingOrder = await Order.findById(orderId).session(session);

    if (!existingOrder) {
      throw ApiError.notFound(
        'Order not found.',
        'ORDER_NOT_FOUND',
        'inventory.service.completeOrderInventory'
      );
    }

    if (existingOrder.seller.toString() !== sellerId.toString()) {
      throw ApiError.forbidden(
        'Only the seller of this listing can confirm handover.',
        'FORBIDDEN_ORDER_ACTION',
        'inventory.service.completeOrderInventory'
      );
    }

    if (existingOrder.status !== ORDER_STATUSES.RESERVED) {
      throw ApiError.conflict(
        `This order is already ${existingOrder.status} and cannot be marked as collected.`,
        'INVALID_ORDER_STATUS',
        'inventory.service.completeOrderInventory'
      );
    }

    // Atomic state transition prevents double-completion on concurrent requests
    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: existingOrder._id,
        seller: sellerId,
        status: ORDER_STATUSES.RESERVED,
      },
      {
        $set: {
          status: ORDER_STATUSES.COMPLETED,
          completedAt: new Date(),
        },
      },
      { new: true, session }
    );

    if (!updatedOrder) {
      throw ApiError.conflict(
        'Order status changed while processing. Please refresh and try again.',
        'INVALID_ORDER_STATUS',
        'inventory.service.completeOrderInventory'
      );
    }

    // Decrease reservedQuantity ONLY — availableQuantity must NOT change on handover
    const updatedProduct = await Product.findOneAndUpdate(
      {
        _id: updatedOrder.product,
        reservedQuantity: { $gte: updatedOrder.quantity },
      },
      {
        $inc: { reservedQuantity: -updatedOrder.quantity },
      },
      { new: true, session }
    );

    if (!updatedProduct) {
      throw new ApiError(
        409,
        'Inventory reservation state is inconsistent. Please contact support.',
        'INVENTORY_STATE_ERROR',
        [],
        'inventory.service.completeOrderInventory'
      );
    }

    return {
      orderId: updatedOrder._id,
      productId: updatedOrder.product,
      availableQuantity: updatedProduct.availableQuantity,
      reservedQuantity: updatedProduct.reservedQuantity,
    };
  }, 'completeOrderInventory');
};

/**
 * Buyer or seller cancels a pending reservation: transitions reserved -> cancelled,
 * decrements reservedQuantity, and restores quantity to availableQuantity exactly once.
 * Works even if the associated product has been paused or soft-removed.
 */
export const cancelOrderInventory = async ({ orderId, userId }) => {
  return runInTransaction(async (session) => {
    const existingOrder = await Order.findById(orderId).session(session);

    if (!existingOrder) {
      throw ApiError.notFound(
        'Order not found.',
        'ORDER_NOT_FOUND',
        'inventory.service.cancelOrderInventory'
      );
    }

    const isBuyer = existingOrder.buyer.toString() === userId.toString();
    const isSeller = existingOrder.seller.toString() === userId.toString();

    if (!isBuyer && !isSeller) {
      throw ApiError.forbidden(
        'You are not authorized to cancel this reservation.',
        'FORBIDDEN_ORDER_ACTION',
        'inventory.service.cancelOrderInventory'
      );
    }

    if (existingOrder.status === ORDER_STATUSES.COMPLETED) {
      throw ApiError.conflict(
        'Completed orders cannot be cancelled because handover has already occurred.',
        'ORDER_ALREADY_COMPLETED',
        'inventory.service.cancelOrderInventory'
      );
    }

    if (existingOrder.status !== ORDER_STATUSES.RESERVED) {
      throw ApiError.conflict(
        'This reservation has already been cancelled.',
        'ORDER_ALREADY_CANCELLED',
        'inventory.service.cancelOrderInventory'
      );
    }

    // Conditional atomic transition ensures inventory is restored EXACTLY once
    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: existingOrder._id,
        status: ORDER_STATUSES.RESERVED,
        $or: [{ buyer: userId }, { seller: userId }],
      },
      {
        $set: {
          status: ORDER_STATUSES.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy: userId,
        },
      },
      { new: true, session }
    );

    if (!updatedOrder) {
      throw ApiError.conflict(
        'Order status changed while processing. Please refresh and try again.',
        'INVALID_ORDER_STATUS',
        'inventory.service.cancelOrderInventory'
      );
    }

    // Restore quantity regardless of whether product is active, paused, or removed
    const updatedProduct = await Product.findOneAndUpdate(
      {
        _id: updatedOrder.product,
        reservedQuantity: { $gte: updatedOrder.quantity },
      },
      {
        $inc: {
          reservedQuantity: -updatedOrder.quantity,
          availableQuantity: updatedOrder.quantity,
        },
      },
      { new: true, session }
    );

    if (!updatedProduct) {
      throw new ApiError(
        409,
        'Inventory reservation state is inconsistent. Please contact support.',
        'INVENTORY_STATE_ERROR',
        [],
        'inventory.service.cancelOrderInventory'
      );
    }

    return {
      orderId: updatedOrder._id,
      productId: updatedOrder.product,
      availableQuantity: updatedProduct.availableQuantity,
      reservedQuantity: updatedProduct.reservedQuantity,
    };
  }, 'cancelOrderInventory');
};
