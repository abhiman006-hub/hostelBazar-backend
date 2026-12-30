import { ApiError } from '../utils/ApiError.js';

export const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse({
    body: req.body,
    query: req.query,
    params: req.params,
  });

  if (!result.success) {
    const errors = result.error.issues.map((issue) => {
      // Strip top-level body/query/params prefix for cleaner field names
      const fieldPath = issue.path.slice(1).join('.') || issue.path.join('.');
      return {
        field: fieldPath,
        message: issue.message,
      };
    });

    const firstMessage = errors[0]?.message || 'Validation failed';
    return next(
      ApiError.badRequest(firstMessage, 'VALIDATION_ERROR', errors, 'validate.middleware')
    );
  }

  if (result.data.body !== undefined) req.body = result.data.body;
  if (result.data.query !== undefined) req.query = result.data.query;
  if (result.data.params !== undefined) req.params = result.data.params;

  return next();
};
