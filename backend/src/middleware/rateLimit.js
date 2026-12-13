import rateLimit from 'express-rate-limit';

export const createAuthLimiter = (limit = 20) => rateLimit({
  windowMs: 60_000,
  limit,                         
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({
    error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
  }),
});