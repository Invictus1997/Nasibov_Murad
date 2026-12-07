import rateLimit from 'express-rate-limit';

// Strict limiter for authentication (login / register) to prevent brute-force
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // Max 10 attempts per 15 min window per IP
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test', // в автотестах ліміти вимкнені
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Забагато спроб автентифікації. Будь ласка, зачекайте 15 хвилин.',
    },
  },
});

// General API limiter
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 120, // Max 120 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test', // в автотестах ліміти вимкнені
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Забагато запитів до API. Спробуйте пізніше.',
    },
  },
});

// Скарги: не більше 20 за годину з однієї IP (ТЗ 11: обмеження частоти для скарг)
export const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test', // в автотестах ліміти вимкнені
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Забагато скарг. Спробуйте пізніше.',
    },
  },
});
