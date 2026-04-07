// ============================================================
// Calendar Routes (Step 2)
// Google Calendar integration for stress signal extraction
// ============================================================

const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/auth');
const { validate, calendarDataSchema } = require('../utils/validators');
const { getCalendarStressSignals, processCalendarEvents } = require('../services/calendarService');
const { extractCalendarFeatures } = require('../services/featureEngine');
const { getDb } = require('../config/firebase');

/**
 * POST /api/calendar/sync
 * Fetch and process user's Google Calendar events
 * Android app sends the user's Google OAuth access token
 */
router.post('/sync', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const { google_access_token, timestamp } = req.body;

    if (!google_access_token) {
      return res.status(400).json({
        error: 'missing_token',
        message: 'google_access_token is required. Obtain via Google Sign-In on Android.',
      });
    }

    // 1. Fetch calendar events via Google Calendar API
    const result = await getCalendarStressSignals(google_access_token, timestamp);

    // 2. Extract calendar stress features
    const calendarFeatures = extractCalendarFeatures(result.signals);

    // 3. Store calendar signal
    const db = getDb();
    await db.collection('calendar_signals').add({
      user_id: userId,
      raw_signals: result.signals,
      features: calendarFeatures,
      events_fetched: result.events_fetched,
      api_success: result.success,
      created_at: new Date().toISOString(),
    });

    // 4. Update user's latest calendar sync
    await db.collection('users').doc(userId).set({
      last_calendar_sync: new Date().toISOString(),
      calendar_connected: true,
    }, { merge: true });

    res.json({
      status: 'ok',
      calendar: result.signals,
      stress_features: calendarFeatures,
      api_success: result.success,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/calendar/manual
 * MVP shortcut: User manually reports stress level
 * "How busy is your day today?" → Low / Medium / High
 */
router.post('/manual', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const { stress_level, timestamp } = req.body;

    if (!['low', 'medium', 'high'].includes(stress_level)) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'stress_level must be one of: low, medium, high',
      });
    }

    // Convert manual input to calendar-like features
    const manualSignals = {
      meetings_last_3h: stress_level === 'high' ? 4 : stress_level === 'medium' ? 2 : 0,
      meetings_next_3h: stress_level === 'high' ? 3 : stress_level === 'medium' ? 1 : 0,
      back_to_back_count: stress_level === 'high' ? 2 : 0,
      free_gap_minutes: stress_level === 'high' ? 30 : stress_level === 'medium' ? 90 : 180,
      manual_stress_level: stress_level,
    };

    const calendarFeatures = extractCalendarFeatures(manualSignals);

    // Store
    const db = getDb();
    await db.collection('calendar_signals').add({
      user_id: userId,
      type: 'manual',
      raw_signals: manualSignals,
      features: calendarFeatures,
      created_at: timestamp || new Date().toISOString(),
    });

    res.json({
      status: 'ok',
      message: 'Manual stress level recorded',
      stress_level,
      stress_features: calendarFeatures,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/calendar/events
 * Alternative: Android app sends pre-processed calendar data
 * (when server-side Google API call isn't desired)
 */
router.post('/events', authenticate, validate(calendarDataSchema), async (req, res, next) => {
  try {
    const userId = req.userId;
    const calendarData = req.validated;

    const calendarFeatures = extractCalendarFeatures(calendarData);

    const db = getDb();
    await db.collection('calendar_signals').add({
      user_id: userId,
      type: 'client_processed',
      raw_signals: calendarData,
      features: calendarFeatures,
      created_at: new Date().toISOString(),
    });

    res.json({
      status: 'ok',
      stress_features: calendarFeatures,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
