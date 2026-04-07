// ============================================================
// Rate Limiter Middleware
// ============================================================

const rateLimit = require('express-rate-limit');
const { env } = require('../config/env');

const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'rate_limited',
    message: 'Too many requests. Please try again later.',
  },
  // Use X-Forwarded-For on Cloud Run (behind load balancer)
  keyGenerator: (req) => {
    return req.headers['x-forwarded-for']?.split(',')[0]?.trim()
      || req.ip
      || 'unknown';
  },
});

// Stricter limiter for data ingestion endpoints
const ingestLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 10, // max 10 data submissions per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'rate_limited',
    message: 'Data submission rate exceeded. Max 10 per minute.',
  },
});

module.exports = { apiLimiter, ingestLimiter };
