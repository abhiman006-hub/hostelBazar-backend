
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';

import { env } from './config/env.js';

import { requestLogger } from './middlewares/requestLogger.middleware.js';
import { apiRateLimiter } from './middlewares/rateLimit.middleware.js';
import { notFoundHandler } from './middlewares/notFound.middleware.js';
import { errorHandler } from './middlewares/error.middleware.js';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import productRoutes from './routes/product.routes.js';
import orderRoutes from './routes/order.routes.js';

import { ApiResponse } from './utils/ApiResponse.js';

const app = express();

// Trust Render's reverse proxy in production
app.set('trust proxy', env.isProduction ? 1 : false);

// Security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Credentialed CORS configuration
app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without Origin (Postman, curl, server-to-server)
      if (!origin) return callback(null, true);

      const normalized = origin.replace(/\/$/, '');

      if (env.allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }

      return callback(
        new Error(`CORS policy: origin ${origin} is not allowed`)
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  })
);

// Body parsing
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Cookie parsing
app.use(cookieParser());

// Request logging and request ID
app.use(requestLogger);

// General API rate limiter
app.use('/api/v1', apiRateLimiter);

// Root endpoint
app.get('/', (_req, res) => {
  return ApiResponse.send(
    res,
    200,
    'Welcome to HostelBazaar API',
    {
      service: 'HostelBazaar API',
      environment: env.nodeEnv,
      healthEndpoint: '/api/v1/health',
    }
  );
});

// Health check endpoint
app.get('/api/v1/health', (_req, res) => {
  const dbStateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  const dbStatus =
    dbStateMap[mongoose.connection.readyState] || 'unknown';

  const isHealthy = mongoose.connection.readyState === 1;

  return ApiResponse.send(
    res,
    isHealthy ? 200 : 503,
    isHealthy
      ? 'HostelBazaar API is healthy'
      : 'Database connection is not ready',
    {
      status: isHealthy ? 'ok' : 'degraded',
      database: dbStatus,
      cloudinaryConfigured: env.isCloudinaryConfigured,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    }
  );
});

// Feature routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/orders', orderRoutes);

// Handle unknown routes
app.use(notFoundHandler);

// Centralized error handler (must remain last)
app.use(errorHandler);

export default app;
