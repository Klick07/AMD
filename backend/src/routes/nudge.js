// ============================================================
// Nudge Routes
// Nudge feedback + FCM token management
// ============================================================

const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/auth');
const { validate, nudgeFeedbackSchema, fcmTokenSchema } = require('../utils/validators');
const { registerFcmToken } = require('../services/notificationService');
const { getDb } = require('../config/firebase');

/**
 * POST /api/nudge/feedback
 * User reports whether the nudge worked
 * This is the LEARNING LOOP (Step 5 of the timeline)
 */
router.post('/feedback', authenticate, validate(nudgeFeedbackSchema), async (req, res, next) => {
  try {
    const userId = req.userId;
    const feedback = req.validated;

    const db = getDb();

    // Store feedback
    await db.collection('nudge_feedback').add({
      user_id: userId,
      nudge_id: feedback.nudge_id,
      action: feedback.action,
      craving_occurred: feedback.craving_occurred,
      craving_type: feedback.craving_type || null,
      notes: feedback.notes || null,
      created_at: new Date().toISOString(),
    });

    // Update user stats
    const statsUpdate = {
      total_nudges_received: require('firebase-admin').firestore.FieldValue.increment(1),
      last_feedback_at: new Date().toISOString(),
    };

    if (feedback.action === 'followed') {
      statsUpdate.nudges_followed = require('firebase-admin').firestore.FieldValue.increment(1);
    }

    if (!feedback.craving_occurred) {
      statsUpdate.cravings_prevented = require('firebase-admin').firestore.FieldValue.increment(1);
    }

    await db.collection('user_stats').doc(userId).set(statsUpdate, { merge: true });

    // Calculate success rate
    const statsDoc = await db.collection('user_stats').doc(userId).get();
    const stats = statsDoc.data() || {};
    const successRate = stats.total_nudges_received > 0
      ? ((stats.cravings_prevented || 0) / stats.total_nudges_received * 100).toFixed(1)
      : 0;

    res.json({
      status: 'ok',
      message: 'Feedback recorded. The system will learn from this.',
      stats: {
        total_nudges: stats.total_nudges_received || 1,
        cravings_prevented: stats.cravings_prevented || 0,
        success_rate: `${successRate}%`,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/nudge/register-device
 * Register or update the user's FCM push token
 */
router.post('/register-device', authenticate, validate(fcmTokenSchema), async (req, res, next) => {
  try {
    const userId = req.userId;
    const { fcm_token, device_info } = req.validated;

    await registerFcmToken(userId, fcm_token, device_info);

    res.json({
      status: 'ok',
      message: 'Device registered for push notifications',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/nudge/history
 * Get nudge history for the user
 */
router.get('/history', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const limit = Math.min(parseInt(req.query.limit) || 20, 50);
    const db = getDb();

    const snapshot = await db.collection('nudges')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .get();

    const nudges = [];
    snapshot.forEach(doc => {
      nudges.push({ id: doc.id, ...doc.data() });
    });

    res.json({ count: nudges.length, nudges });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
