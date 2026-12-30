import { ApiError } from '../utils/ApiError.js';

export const notFoundHandler = (req, _res, next) => {
  next(
    ApiError.notFound(
      `API endpoint not found: ${req.method} ${req.originalUrl}`,
      'ROUTE_NOT_FOUND',
      'notFound.middleware'
    )
  );
};
