import pino from 'pino';

const isDev = process.env['NODE_ENV'] !== 'production';

const logger = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  // Wildcard paths (e.g. '*.password') match only one level deep in the logged object.
  // If deeply nested objects are ever logged, add explicit dot-separated paths here.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.password',
      '*.token',
      '*.refreshToken',
      '*.accessToken',
      '*.email',
    ],
    censor: '[REDACTED]',
  },
  transport: isDev
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined,
});

export default logger;
