import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/user.model.js';
import { AUTH_COOKIE_NAME } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[AUTH_COOKIE_NAME];

  if (!token) {
    throw ApiError.unauthorized(
      'Please log in to access HostelBazaar.',
      'AUTH_TOKEN_MISSING',
      'auth.middleware.requireAuth'
    );
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized(
        'Your session has expired. Please log in again.',
        'AUTH_TOKEN_EXPIRED',
        'auth.middleware.requireAuth'
      );
    }
    throw ApiError.unauthorized(
      'Invalid authentication session. Please log in again.',
      'AUTH_TOKEN_INVALID',
      'auth.middleware.requireAuth'
    );
  }

  if (!decoded?.sub) {
    throw ApiError.unauthorized(
      'Invalid authentication token payload.',
      'AUTH_TOKEN_INVALID',
      'auth.middleware.requireAuth'
    );
  }

  const user = await User.findById(decoded.sub).select('-password');

  if (!user) {
    throw ApiError.unauthorized(
      'The account associated with this session no longer exists.',
      'AUTH_USER_NOT_FOUND',
      'auth.middleware.requireAuth'
    );
  }

  if (!user.isActive) {
    throw ApiError.forbidden(
      'Your account has been deactivated. Please contact the hostel administrator.',
      'AUTH_USER_INACTIVE',
      'auth.middleware.requireAuth'
    );
  }

  req.user = user;
  next();
});
