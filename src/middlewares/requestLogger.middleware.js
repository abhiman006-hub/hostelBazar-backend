import crypto from 'node:crypto';
import { logger } from '../config/logger.js';

export const requestLogger = (req, res, next) => {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && incomingId.trim().length > 0 && incomingId.length <= 100
      ? incomingId.trim()
      : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const logData = {
      requestId,
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      userId: req.user?._id?.toString() || undefined,
      timestamp: new Date().toISOString(),
    };

    if (res.statusCode >= 500) {
      logger.error(logData, 'HTTP request failed');
    } else if (res.statusCode >= 400) {
      logger.warn(logData, 'HTTP request client error');
    } else {
      logger.info(logData, 'HTTP request completed');
    }
  });

  next();
};
