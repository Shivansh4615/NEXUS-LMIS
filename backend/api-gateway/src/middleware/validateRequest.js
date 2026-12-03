import { AppError } from '../utils/AppError.js';

/**
 * Validates request body, query, or params against Zod schemas.
 * @param {{ body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 */
export function validateRequest(schemas) {
  return (req, _res, next) => {
    const errors = {};

    for (const part of ['body', 'query', 'params']) {
      if (schemas[part]) {
        const result = schemas[part].safeParse(req[part]);
        if (!result.success) {
          errors[part] = result.error.flatten().fieldErrors;
        } else {
          req[part] = result.data;
        }
      }
    }

    if (Object.keys(errors).length > 0) {
      return next(new AppError('Request validation failed', 400, 'VALIDATION_ERROR', errors));
    }

    return next();
  };
}
