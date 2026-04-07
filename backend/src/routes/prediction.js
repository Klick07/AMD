// ============================================================
// Prediction Routes
// On-demand craving prediction
// ============================================================

const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/auth');
const { buildFeatureVector } = require('../services/featureEngine');
const { predictCraving } = require('../services/predictionEngine');
const { generateNudge } = require('../services/nudgeGenerator');
const { getDb } = require('../config/firebase');

/**
 * GET /api/prediction/current
 * Get a craving prediction using the user's latest stored signals
 */
router.get('/current', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const db = getDb();

    // Get latest health signal
    const healthSnap = await db.collection('signals')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(1)
      .get();

    // Get latest calendar signal
    const calendarSnap = await db.collection('calendar_signals')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(1)
      .get();

    // Combine latest signals
    const healthData = !healthSnap.empty ? healthSnap.docs[0].data().raw : null;
    const calendarData = !calendarSnap.empty ? calendarSnap.docs[0].data().raw_signals : null;

    if (!healthData) {
      return res.status(404).json({
        error: 'no_data',
        message: 'No health signals recorded yet. Send data to /api/health-data/ingest first.',
      });
    }

    // Merge signals
    const mergedData = {
      timestamp: new Date().toISOString(),
      ...healthData,
      ...(calendarData || {}),
    };

    // Build features and predict
    const features = buildFeatureVector(mergedData);
    const prediction = predictCraving(features);
    const nudge = prediction.risk_level !== 'low'
      ? generateNudge(prediction, features)
      : null;

    res.json({
      prediction,
      nudge,
      data_freshness: {
        health: healthData ? healthSnap.docs[0].data().created_at : null,
        calendar: calendarData ? calendarSnap.docs[0].data().created_at : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/prediction/simulate
 * Run a prediction with provided data (for testing / simulator)
 * Does NOT require auth — powers the landing page simulator too
 */
router.post('/simulate', async (req, res, next) => {
  try {
    const {
      sleep_hours = 7,
      steps = 5000,
      meetings_last_3h = 1,
      meetings_next_3h = 0,
      back_to_back_count = 0,
      free_gap_minutes = 120,
      hours_since_last_meal = 3,
      manual_stress_level,
      heart_rate_avg,
      timestamp,
    } = req.body;

    const data = {
      timestamp: timestamp || new Date().toISOString(),
      sleep_hours,
      steps,
      meetings_last_3h,
      meetings_next_3h,
      back_to_back_count,
      free_gap_minutes,
      hours_since_last_meal,
      manual_stress_level,
      heart_rate_avg,
    };

    const features = buildFeatureVector(data);
    const prediction = predictCraving(features);
    const nudge = generateNudge(prediction, features);

    res.json({
      input: data,
      features,
      prediction,
      nudge,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/prediction/history
 * Get prediction history for the user
 */
router.get('/history', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const db = getDb();

    const snapshot = await db.collection('predictions')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .get();

    const predictions = [];
    snapshot.forEach(doc => {
      predictions.push({ id: doc.id, ...doc.data() });
    });

    res.json({
      count: predictions.length,
      predictions,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
