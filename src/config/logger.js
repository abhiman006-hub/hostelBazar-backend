import pino from 'pino';
import { env } from './env.js';

const loggerOptions = {
  level: env.LOG_LEVEL || (env.isProduction ? 'info' : 'debug'),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.confirmPassword',
      '*.token',
      '*.jwt',
      '*.JWT_SECRET',
      '*.CLOUDINARY_API_SECRET',
      '*.MONGODB_URI',
      'password',
      'confirmPassword',
      'token',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'hostelbazaar-api',
    env: env.NODE_ENV,
  },
};

if (env.isDevelopment) {
  loggerOptions.transport = {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname,service,env',
    },
  };
}

export const logger = pino(loggerOptions);
