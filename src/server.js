import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import app from './app.js';

let server;

const startServer = async () => {
  try {
    await connectDB();

    if (!env.isCloudinaryConfigured) {
      logger.warn(
        'Cloudinary credentials are missing or placeholder values. Image uploads will return 503 until configured in server/.env.'
      );
    }

    server = app.listen(env.PORT, () => {
      logger.info(
        {
          port: env.PORT,
          env: env.NODE_ENV,
          allowedOrigins: env.allowedOrigins,
        },
        `HostelBazaar API listening on http://localhost:${env.PORT}`
      );
    });
  } catch (err) {
    logger.fatal({ err }, 'Failed to start HostelBazaar server');
    process.exit(1);
  }
};

const gracefulShutdown = async (signal) => {
  logger.info({ signal }, 'Shutdown signal received, closing server gracefully');
  if (server) {
    server.close(async () => {
      try {
        await disconnectDB();
        logger.info('HTTP server and MongoDB connection closed cleanly');
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'Error while shutting down');
        process.exit(1);
      }
    });

    // Force exit if connections hang too long
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10000).unref();
  } else {
    await disconnectDB();
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection');
  gracefulShutdown('unhandledRejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  process.exit(1);
});

startServer();
