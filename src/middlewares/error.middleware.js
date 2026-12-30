import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';

const normalizeError = (err) => {
  if (err instanceof ApiError) {
    return {
      statusCode: err.statusCode,
      message: err.message,
      code: err.code,
      errors: err.errors || [],
      origin: err.origin,
      isOperational: true,
    };
  }

  // Malformed JSON body
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return {
      statusCode: 400,
      message: 'Malformed JSON request body.',
      code: 'INVALID_JSON',
      errors: [],
      isOperational: true,
    };
  }

  // Zod validation error (if thrown directly outside middleware)
  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return {
      statusCode: 400,
      message: errors[0]?.message || 'Validation failed.',
      code: 'VALIDATION_ERROR',
      errors,
      isOperational: true,
    };
  }

  // Mongoose ValidationError
  if (err?.name === 'ValidationError') {
    const errors = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return {
      statusCode: 400,
      message: errors[0]?.message || 'Database validation failed.',
      code: 'MONGOOSE_VALIDATION_ERROR',
      errors,
      isOperational: true,
    };
  }

  // Mongoose CastError (invalid ObjectId, wrong field type)
  if (err?.name === 'CastError') {
    return {
      statusCode: 400,
      message: `Invalid ${err.path || 'identifier'} provided.`,
      code: 'INVALID_ID',
      errors: [{ field: err.path || 'id', message: `Invalid value for ${err.path || 'field'}` }],
      isOperational: true,
    };
  }

  // MongoDB duplicate key error (E11000)
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    const message =
      field === 'email'
        ? 'An account with this email address already exists.'
        : `A record with this ${field} already exists.`;
    return {
      statusCode: 409,
      message,
      code: 'DUPLICATE_KEY',
      errors: [{ field, message }],
      isOperational: true,
    };
  }

  // MongoDB connection / network errors
  if (
    err?.name === 'MongoNetworkError' ||
    err?.name === 'MongoServerSelectionError' ||
    err?.name === 'MongooseServerSelectionError'
  ) {
    return {
      statusCode: 503,
      message: 'Database service is temporarily unavailable. Please try again shortly.',
      code: 'DATABASE_UNAVAILABLE',
      errors: [],
      isOperational: true,
    };
  }

  // JWT errors
  if (err?.name === 'JsonWebTokenError') {
    return {
      statusCode: 401,
      message: 'Invalid authentication token. Please log in again.',
      code: 'AUTH_TOKEN_INVALID',
      errors: [],
      isOperational: true,
    };
  }
  if (err?.name === 'TokenExpiredError') {
    return {
      statusCode: 401,
      message: 'Your session has expired. Please log in again.',
      code: 'AUTH_TOKEN_EXPIRED',
      errors: [],
      isOperational: true,
    };
  }

  // Multer upload errors
  if (err instanceof multer.MulterError) {
    let message = 'Image upload failed.';
    let code = 'UPLOAD_ERROR';
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Image size must be 5 MB or smaller.';
      code = 'IMAGE_TOO_LARGE';
    } else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Please upload a single product image.';
      code = 'INVALID_UPLOAD_FIELD';
    }
    return {
      statusCode: 400,
      message,
      code,
      errors: [{ field: 'image', message }],
      isOperational: true,
    };
  }

  // Cloudinary API error shape
  if (err?.http_code && err?.name === 'Error' && String(err?.message || '').toLowerCase().includes('cloudinary')) {
    return {
      statusCode: 502,
      message: 'Image hosting service error. Please try uploading again.',
      code: 'CLOUDINARY_ERROR',
      errors: [],
      isOperational: true,
    };
  }

  // CORS origin rejection
  if (String(err?.message || '').startsWith('CORS policy:')) {
    return {
      statusCode: 403,
      message: 'Origin not allowed by CORS policy.',
      code: 'CORS_FORBIDDEN',
      errors: [],
      isOperational: true,
    };
  }

  // Fallback unexpected error
  return {
    statusCode: 500,
    message: env.isProduction
      ? 'Something went wrong on our end. Please try again later.'
      : err?.message || 'Internal server error',
    code: 'INTERNAL_SERVER_ERROR',
    errors: [],
    isOperational: false,
  };
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, _next) => {
  const normalized = normalizeError(err);
  const requestId = req.id || null;

  const logPayload = {
    requestId,
    method: req.method,
    url: req.originalUrl,
    statusCode: normalized.statusCode,
    code: normalized.code,
    origin: normalized.origin,
    userId: req.user?._id?.toString() || undefined,
    err: {
      name: err?.name,
      message: err?.message,
      code: err?.code,
      stack: err?.stack,
    },
  };

  if (normalized.statusCode >= 500) {
    logger.error(logPayload, 'Server error handled');
  } else {
    logger.warn(logPayload, 'Client error handled');
  }

  const responseBody = {
    success: false,
    message: normalized.message,
    code: normalized.code,
    requestId,
    errors: normalized.errors,
  };

  if (env.isDevelopment) {
    responseBody.stack = err?.stack;
    if (normalized.origin) {
      responseBody.origin = normalized.origin;
    }
  }

  return res.status(normalized.statusCode).json(responseBody);
};
