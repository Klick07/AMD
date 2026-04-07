// ============================================================
// Health Data Routes (Step 1)
// Receives health signals from Android app (Health Connect)
// ============================================================

const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/auth');
const { ingestLimiter } = require('../middleware/rateLimiter');
const { validate, healthDataSchema, signalPayloadSchema } = require('../utils/validators');
const { buildFeatureVector, extractHealthFeatures } = require('../services/featureEngine');
const { predictCraving } = require('../services/predictionEngine');
const { generateNudge } = require('../services/nudgeGenerator');
const { scheduleNudge, sendNudgeNotification } = require('../services/notificationService');
const { getDb } = require('../config/firebase');

/**
 * POST /api/health-data/ingest
 * Receive raw health data from the Android app
 * This is the primary data ingestion endpoint
 */
router.post('/ingest', authenticate, ingestLimiter, validate(signalPayloadSchema), async (req, res, next) => {
  try {
    const userId = req.userId;
    const rawData = req.validated;

    // 1. Build feature vector
    const features = buildFeatureVector(rawData);

    // 2. Store signal + features in Firestore
    const db = getDb();

    const signalDoc = await db.collection('signals').add({
      user_id: userId,
      raw: rawData,
      features,
      created_at: new Date().toISOString(),
    });

    // 3. Run prediction
    const prediction = predictCraving(features);

    // 4. Store prediction
    await db.collection('predictions').add({
      user_id: userId,
      signal_id: signalDoc.id,
      prediction,
      features_snapshot: features,
      created_at: new Date().toISOString(),
    });

    // 5. Generate nudge if risk is medium or high
    let nudge = null;
    let notification = null;

    if (prediction.risk_level !== 'low') {
      nudge = generateNudge(prediction, features);

      // Store nudge
      await db.collection('nudges').add({
        user_id: userId,
        signal_id: signalDoc.id,
        nudge,
        status: 'pending',
        created_at: new Date().toISOString(),
      });

      // Schedule or send immediately based on urgency
      if (prediction.intervention_window.urgency === 'high') {
        notification = await sendNudgeNotification(userId, nudge);
      } else {
        notification = await scheduleNudge(
          userId,
          nudge,
          prediction.intervention_window.nudge_in_minutes
        );
      }
    }

    // 6. Update user's latest signal timestamp
    await db.collection('users').doc(userId).set({
      last_signal_at: new Date().toISOString(),
      signal_count: require('firebase-admin').firestore.FieldValue.increment(1),
    }, { merge: true });

    res.status(201).json({
      status: 'ok',
      signal_id: signalDoc.id,
      prediction: {
        probability: prediction.probability,
        risk_level: prediction.risk_level,
        craving_type: prediction.craving_type.primary,
        confidence: prediction.confidence,
      },
      nudge: nudge ? {
        id: nudge.id,
        title: nudge.title,
        body: nudge.body,
        deliver_at: nudge.deliver_at,
      } : null,
      notification: notification || null,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/health-data/health-only
 * Lightweight endpoint — just health data, no calendar
 */
router.post('/health-only', authenticate, ingestLimiter, validate(healthDataSchema), async (req, res, next) => {
  try {
    const userId = req.userId;
    const rawData = req.validated;

    const features = extractHealthFeatures(rawData);

    const db = getDb();
    await db.collection('signals').add({
      user_id: userId,
      type: 'health_only',
      raw: rawData,
      features,
      created_at: new Date().toISOString(),
    });

    res.status(201).json({
      status: 'ok',
      features,
      message: 'Health data ingested. Combine with calendar data for full prediction.',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/health-data/latest/:userId
 * Get latest health signal for a user (for debugging)
 */
router.get('/latest', authenticate, async (req, res, next) => {
  try {
    const db = getDb();
    const snapshot = await db.collection('signals')
      .where('user_id', '==', req.userId)
      .orderBy('created_at', 'desc')
      .limit(1)
      .get();

    if (snapshot.empty) {
      return res.json({ signal: null, message: 'No signals recorded yet' });
    }

    const doc = snapshot.docs[0];
    res.json({
      signal_id: doc.id,
      ...doc.data(),
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
