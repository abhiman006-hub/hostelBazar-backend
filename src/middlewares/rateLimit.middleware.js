import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const createRateLimitHandler = (message, code) => (req, res) => {
  res.status(429).json({
    success: false,
    message,
    code,
    requestId: req.id || null,
    errors: [],
  });
};

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: env.isTest ? 500 : 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: createRateLimitHandler(
    'Too many authentication attempts. Please wait a few minutes and try again.',
    'AUTH_RATE_LIMITED'
  ),
});

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 2000 : 400,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: createRateLimitHandler(
    'Too many requests. Please slow down and try again shortly.',
    'RATE_LIMITED'
  ),
});
