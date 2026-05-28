import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/AppError.js';

export function validateBody<T extends z.ZodTypeAny>(schema: T): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      // Zod always populates errors[0] on parse failure; fallback exists for TypeScript strictness only
      /* istanbul ignore next */
      next(new AppError(result.error.errors[0]?.message ?? 'Validation error', 422, 'VALIDATION_ERROR'));
      return;
    }
    req.body = result.data as z.infer<T>;
    next();
  };
}

export function validateQuery<T extends z.ZodTypeAny>(schema: T): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      // Zod always populates errors[0] on parse failure; fallback exists for TypeScript strictness only
      /* istanbul ignore next */
      next(new AppError(result.error.errors[0]?.message ?? 'Validation error', 422, 'VALIDATION_ERROR'));
      return;
    }
    res.locals.query = result.data as z.infer<T>;
    next();
  };
}
