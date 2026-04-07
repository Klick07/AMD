// ============================================================
// Firebase Auth Middleware
// Verifies Firebase ID tokens from the Android app
// ============================================================

const admin = require('firebase-admin');
const { env } = require('../config/env');

/**
 * Middleware: Verify Firebase Auth token
 * Extracts user ID from the token and attaches to req.userId
 */
async function authenticate(req, res, next) {
  // In development, allow a test user header
  if (!env.IS_PROD && req.headers['x-test-user-id']) {
    req.userId = req.headers['x-test-user-id'];
    return next();
  }

  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'unauthorized',
      message: 'Missing or invalid Authorization header. Expected: Bearer <token>',
    });
  }

  const token = authHeader.split('Bearer ')[1];

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    req.userId = decoded.uid;
    req.userEmail = decoded.email || null;
    next();
  } catch (error) {
    console.error('[Auth] Token verification failed:', error.message);

    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({
        error: 'token_expired',
        message: 'Authentication token has expired. Please re-authenticate.',
      });
    }

    return res.status(401).json({
      error: 'unauthorized',
      message: 'Invalid authentication token.',
    });
  }
}

module.exports = { authenticate };
