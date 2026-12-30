import { User } from '../models/user.model.js';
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

export const getProfile = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const [listingsCount, purchasesCount, salesCount, activeReservationsCount] =
    await Promise.all([
      Product.countDocuments({ seller: userId, status: { $ne: PRODUCT_STATUSES.REMOVED } }),
      Order.countDocuments({ buyer: userId }),
      Order.countDocuments({ seller: userId, status: ORDER_STATUSES.COMPLETED }),
      Order.countDocuments({
        $or: [{ buyer: userId }, { seller: userId }],
        status: ORDER_STATUSES.RESERVED,
      }),
    ]);

  return ApiResponse.send(res, 200, 'Profile fetched successfully.', {
    user: req.user,
    stats: {
      listingsCount,
      purchasesCount,
      salesCount,
      activeReservationsCount,
    },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { fullName, removeAvatar } = req.body;
  const user = await User.findById(req.user._id);

  if (!user) {
    throw ApiError.notFound('User not found.', 'USER_NOT_FOUND', 'user.controller.updateProfile');
  }

  let uploadedAvatar = null;
  const previousPublicId = user.avatar?.publicId || '';

  if (req.file) {
    uploadedAvatar = await uploadImageBuffer(req.file.buffer, {
      folder: 'hostelbazaar/avatars',
      transformation: [
        { width: 400, height: 400, crop: 'fill', gravity: 'face' },
        { quality: 'auto:good', fetch_format: 'auto' },
      ],
    });
  }

  try {
    if (fullName !== undefined) {
      user.fullName = fullName;
    }

    if (uploadedAvatar) {
      user.avatar = uploadedAvatar;
    } else if (removeAvatar) {
      user.avatar = { url: '', publicId: '' };
    }

    await user.save();
  } catch (err) {
    if (uploadedAvatar?.publicId) {
      await deleteImageByPublicId(uploadedAvatar.publicId);
    }
    throw err;
  }

  if ((uploadedAvatar || removeAvatar) && previousPublicId) {
    await deleteImageByPublicId(previousPublicId);
  }

  return ApiResponse.send(res, 200, 'Profile updated successfully.', {
    user,
  });
});
