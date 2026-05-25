import { randomUUID } from 'crypto';
import pinoHttp from 'pino-http';
import type { IncomingMessage, ServerResponse } from 'http';
import logger from '../lib/logger.js';

export const httpLogger = pinoHttp({
  logger,
  customProps(req: IncomingMessage, _res: ServerResponse): Record<string, unknown> {
    return {
      requestId: (req.headers['x-request-id'] as string | undefined) ?? randomUUID(),
    };
  },
  customSuccessMessage(req: IncomingMessage, res: ServerResponse, _responseTime: number): string {
    // Express guarantees req.method and req.url are set; ?? fallbacks exist for TypeScript strictness only
    /* istanbul ignore next */
    return `${req.method ?? 'UNKNOWN'} ${req.url ?? ''} → ${res.statusCode}`;
  },
  autoLogging: {
    ignore(req: IncomingMessage): boolean {
      return req.url === '/health' || req.url === '/ready';
    },
  },
});
