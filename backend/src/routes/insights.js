// ============================================================
// Insights Routes
// User analytics and craving pattern insights
// ============================================================

const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/auth');
const { getDb } = require('../config/firebase');

/**
 * GET /api/insights/summary
 * Get a user's overall insights summary
 */
router.get('/summary', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const db = getDb();

    // Get user stats
    const statsDoc = await db.collection('user_stats').doc(userId).get();
    const stats = statsDoc.exists ? statsDoc.data() : {};

    // Get recent predictions for pattern analysis
    const predictionsSnap = await db.collection('predictions')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(50)
      .get();

    const predictions = [];
    predictionsSnap.forEach(doc => predictions.push(doc.data()));

    // Calculate patterns
    const patterns = analyzePatterns(predictions);

    // Get recent feedback
    const feedbackSnap = await db.collection('nudge_feedback')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(30)
      .get();

    const feedbacks = [];
    feedbackSnap.forEach(doc => feedbacks.push(doc.data()));

    const feedbackAnalysis = analyzeFeedback(feedbacks);

    res.json({
      user_id: userId,
      stats: {
        total_nudges: stats.total_nudges_received || 0,
        nudges_followed: stats.nudges_followed || 0,
        cravings_prevented: stats.cravings_prevented || 0,
        success_rate: stats.total_nudges_received > 0
          ? `${((stats.cravings_prevented || 0) / stats.total_nudges_received * 100).toFixed(1)}%`
          : 'N/A',
        member_since: stats.created_at || null,
      },
      patterns,
      feedback_analysis: feedbackAnalysis,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/insights/weekly
 * Get weekly craving trend report
 */
router.get('/weekly', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const db = getDb();

    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const predictionsSnap = await db.collection('predictions')
      .where('user_id', '==', userId)
      .where('created_at', '>=', oneWeekAgo)
      .orderBy('created_at', 'desc')
      .get();

    const predictions = [];
    predictionsSnap.forEach(doc => predictions.push(doc.data()));

    if (predictions.length === 0) {
      return res.json({
        message: 'Not enough data for weekly report yet. Keep using the app!',
        predictions_this_week: 0,
      });
    }

    // Daily breakdown
    const dailyBreakdown = {};
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    predictions.forEach(p => {
      const day = dayNames[new Date(p.created_at).getDay()];
      if (!dailyBreakdown[day]) {
        dailyBreakdown[day] = { count: 0, avg_probability: 0, total_prob: 0 };
      }
      dailyBreakdown[day].count++;
      dailyBreakdown[day].total_prob += p.prediction.probability;
    });

    for (const day of Object.keys(dailyBreakdown)) {
      dailyBreakdown[day].avg_probability =
        Math.round((dailyBreakdown[day].total_prob / dailyBreakdown[day].count) * 100) / 100;
      delete dailyBreakdown[day].total_prob;
    }

    // Average probability this week
    const avgProb = predictions.reduce((sum, p) => sum + p.prediction.probability, 0) / predictions.length;

    // Most common craving type
    const typeCounts = {};
    predictions.forEach(p => {
      const type = p.prediction.craving_type?.primary || 'unknown';
      typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    const dominantType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0];

    // Peak risk hours
    const hourCounts = {};
    predictions.forEach(p => {
      const hour = new Date(p.created_at).getHours();
      if (!hourCounts[hour]) hourCounts[hour] = { count: 0, total_prob: 0 };
      hourCounts[hour].count++;
      hourCounts[hour].total_prob += p.prediction.probability;
    });

    const peakHours = Object.entries(hourCounts)
      .map(([hour, data]) => ({
        hour: parseInt(hour),
        avg_risk: Math.round((data.total_prob / data.count) * 100),
        count: data.count,
      }))
      .sort((a, b) => b.avg_risk - a.avg_risk)
      .slice(0, 3);

    res.json({
      week_of: oneWeekAgo.split('T')[0],
      predictions_count: predictions.length,
      average_craving_probability: Math.round(avgProb * 100) + '%',
      dominant_craving_type: dominantType ? dominantType[0] : 'unknown',
      peak_risk_hours: peakHours,
      daily_breakdown: dailyBreakdown,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/insights/triggers
 * Identify top craving triggers for the user
 */
router.get('/triggers', authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    const db = getDb();

    // Get high-risk predictions
    const predictionsSnap = await db.collection('predictions')
      .where('user_id', '==', userId)
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const predictions = [];
    predictionsSnap.forEach(doc => predictions.push(doc.data()));

    const highRisk = predictions.filter(p => p.prediction.probability > 0.6);

    if (highRisk.length < 5) {
      return res.json({
        message: 'Need more data to identify triggers. Keep logging!',
        data_points: predictions.length,
        high_risk_count: highRisk.length,
      });
    }

    // Analyze common signals in high-risk predictions
    const triggers = [];

    // Sleep trigger
    const sleepDeprived = highRisk.filter(p => p.features_snapshot?.sleep_deficit_flag === 1);
    if (sleepDeprived.length > highRisk.length * 0.4) {
      triggers.push({
        trigger: 'Poor Sleep',
        icon: '😴',
        frequency: `${Math.round(sleepDeprived.length / highRisk.length * 100)}% of high-risk moments`,
        insight: 'Sleep under 6 hours is your biggest craving trigger',
        recommendation: 'Prioritize sleep — even 30 extra minutes reduces cravings significantly',
      });
    }

    // Stress trigger
    const highStress = highRisk.filter(p => (p.features_snapshot?.calendar_stress_score || 0) > 0.6);
    if (highStress.length > highRisk.length * 0.3) {
      triggers.push({
        trigger: 'High Meeting Load',
        icon: '📅',
        frequency: `${Math.round(highStress.length / highRisk.length * 100)}% of high-risk moments`,
        insight: 'Back-to-back meetings consistently precede cravings',
        recommendation: 'Block 15-min buffer between meetings for recovery',
      });
    }

    // Meal gap trigger
    const longGap = highRisk.filter(p => (p.features_snapshot?.meal_gap_score || 0) > 0.6);
    if (longGap.length > highRisk.length * 0.3) {
      triggers.push({
        trigger: 'Long Meal Gaps',
        icon: '🍽️',
        frequency: `${Math.round(longGap.length / highRisk.length * 100)}% of high-risk moments`,
        insight: 'Going 4+ hours without eating triggers cravings',
        recommendation: 'Keep healthy snacks (nuts, fruit) within reach',
      });
    }

    // Afternoon trigger
    const afternoon = highRisk.filter(p => {
      const hour = new Date(p.created_at).getHours();
      return hour >= 14 && hour <= 17;
    });
    if (afternoon.length > highRisk.length * 0.3) {
      triggers.push({
        trigger: 'Afternoon Slump',
        icon: '🌅',
        frequency: `${Math.round(afternoon.length / highRisk.length * 100)}% of high-risk moments`,
        insight: '2-5pm is your vulnerable window',
        recommendation: 'A short walk or green tea at 2pm can preempt the dip',
      });
    }

    res.json({
      total_analyzed: predictions.length,
      high_risk_count: highRisk.length,
      triggers: triggers.sort((a, b) => {
        const aNum = parseInt(a.frequency);
        const bNum = parseInt(b.frequency);
        return bNum - aNum;
      }),
    });
  } catch (error) {
    next(error);
  }
});

// ---- Helper Functions ----

function analyzePatterns(predictions) {
  if (predictions.length === 0) {
    return { message: 'No predictions yet' };
  }

  // Average probability
  const avgProb = predictions.reduce((sum, p) => sum + (p.prediction?.probability || 0), 0) / predictions.length;

  // Craving type distribution
  const typeDistribution = {};
  predictions.forEach(p => {
    const type = p.prediction?.craving_type?.primary || 'unknown';
    typeDistribution[type] = (typeDistribution[type] || 0) + 1;
  });

  // Risk level distribution
  const riskDistribution = { low: 0, medium: 0, high: 0 };
  predictions.forEach(p => {
    const level = p.prediction?.risk_level || 'low';
    riskDistribution[level]++;
  });

  return {
    total_predictions: predictions.length,
    average_probability: Math.round(avgProb * 100) + '%',
    craving_type_distribution: typeDistribution,
    risk_distribution: riskDistribution,
  };
}

function analyzeFeedback(feedbacks) {
  if (feedbacks.length === 0) {
    return { message: 'No feedback recorded yet' };
  }

  const actionCounts = {};
  let cravingsPrevented = 0;

  feedbacks.forEach(f => {
    actionCounts[f.action] = (actionCounts[f.action] || 0) + 1;
    if (!f.craving_occurred) cravingsPrevented++;
  });

  return {
    total_feedback: feedbacks.length,
    actions: actionCounts,
    cravings_prevented: cravingsPrevented,
    prevention_rate: `${Math.round(cravingsPrevented / feedbacks.length * 100)}%`,
  };
}

module.exports = router;
