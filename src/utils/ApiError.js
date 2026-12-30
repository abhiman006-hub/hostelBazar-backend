export class ApiError extends Error {
  /**
   * @param {object|number} statusCode - HTTP status code
   * @param {string} message - User-facing error message
   * @param {string} [code='INTERNAL_ERROR'] - Machine-readable error code
   * @param {Array<{field?: string, message: string}>} [errors=[]] - Field-level errors
   * @param {string} [origin] - Optional module/controller identifier for diagnostics
   */
  constructor(
    statusCode,
    message,
    code = 'INTERNAL_ERROR',
    errors = [],
    origin = undefined
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.errors = Array.isArray(errors) ? errors : [];
    this.isOperational = true;
    this.origin = origin;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  static badRequest(message, code = 'BAD_REQUEST', errors = [], origin) {
    return new ApiError(400, message, code, errors, origin);
  }

  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED', origin) {
    return new ApiError(401, message, code, [], origin);
  }

  static forbidden(message = 'You do not have permission to perform this action', code = 'FORBIDDEN', origin) {
    return new ApiError(403, message, code, [], origin);
  }

  static notFound(message = 'Resource not found', code = 'NOT_FOUND', origin) {
    return new ApiError(404, message, code, [], origin);
  }

  static conflict(message, code = 'CONFLICT', origin) {
    return new ApiError(409, message, code, [], origin);
  }

  static serviceUnavailable(message, code = 'SERVICE_UNAVAILABLE', origin) {
    return new ApiError(503, message, code, [], origin);
  }
}
