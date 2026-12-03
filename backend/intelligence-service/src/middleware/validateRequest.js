import { AppError } from '../utils/AppError.js';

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
      return next(new AppError('Invalid query or request parameter', 400, 'INVALID_PARAMETER', errors));
    }

    return next();
  };
}
