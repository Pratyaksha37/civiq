import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorResponse } from '@civiq/shared';
import type { Logger } from 'pino';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) return next(error);
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'Something went wrong. Please try again.';
    let details: ApiErrorResponse['error']['details'];
    if (error instanceof AppError) {
      ({ status, code, message } = error);
    } else if (error instanceof ZodError) {
      status = 400;
      code = 'VALIDATION_ERROR';
      message = 'Please check your input.';
      details = error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
    } else if (typeof error === 'object' && error !== null && 'type' in error) {
      if (error.type === 'entity.parse.failed') {
        status = 400;
        code = 'INVALID_JSON';
        message = 'Request body must be valid JSON.';
      } else if (error.type === 'entity.too.large') {
        status = 413;
        code = 'PAYLOAD_TOO_LARGE';
        message = 'Request body is too large.';
      }
    }
    if (status === 500) {
      // Error messages/stacks may embed DB credentials or private request content.
      logger.error(
        {
          requestId: req.id,
          errorType: error instanceof Error ? error.name : 'UnknownError',
        },
        'Request failed',
      );
    }
    const response: ApiErrorResponse = {
      error: { code, message, ...(details ? { details } : {}) },
      requestId: String(req.id),
    };
    res.status(status).json(response);
  };
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'This endpoint does not exist.'));
};
