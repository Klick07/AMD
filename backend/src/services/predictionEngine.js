// ============================================================
// Prediction Engine
// Calculates craving probability and type from feature vector
// 
// MVP: Rule-based scoring model
// Production: Replace with TFLite / ONNX model inference
// ============================================================

const { env } = require('../config/env');

/**
 * Main prediction function
 * Takes a feature vector and returns craving prediction
 */
function predictCraving(features) {
  // Calculate base probability from individual signal scores
  const probabilities = calculateProbabilities(features);

  // Determine overall craving probability
  const overallProbability = calculateOverallProbability(probabilities, features);

  // Determine craving type
  const cravingType = predictCravingType(features);

  // Determine risk level
  const riskLevel = getRiskLevel(overallProbability);

  // Calculate optimal intervention time
  const interventionWindow = calculateInterventionWindow(overallProbability, features);

  // Determine confidence based on data completeness
  const confidence = calculateConfidence(features);

  return {
    probability: round(overallProbability),
    craving_type: cravingType,
    risk_level: riskLevel,
    confidence: round(confidence),
    intervention_window: interventionWindow,
    signal_breakdown: probabilities,
    predicted_at: new Date().toISOString(),
  };
}

/**
 * Calculate individual signal contributions to craving probability
 */
function calculateProbabilities(features) {
  // Sleep signal: poor sleep → higher cravings
  const sleepSignal = features.sleep_deficit_flag === 1
    ? 0.6 + (features.sleep_deficit * 0.1)
    : 0.15;

  // Activity signal: sedentary → higher cravings
  const activitySignal = 1 - features.activity_score;

  // Stress signal: high calendar stress → higher cravings
  const stressSignal = features.calendar_stress_score || 0.3;

  // Meal gap signal: longer gap → higher cravings
  const mealSignal = features.meal_gap_score || 0.3;

  // Time signal: certain windows are inherently riskier
  const timeSignal = features.time_risk_score || 0.3;

  // Heart rate signal (if available)
  const heartRateSignal = features.heart_rate_stress || 0;

  return {
    sleep: round(clamp(sleepSignal, 0, 1)),
    activity: round(clamp(activitySignal, 0, 1)),
    stress: round(clamp(stressSignal, 0, 1)),
    meal_gap: round(clamp(mealSignal, 0, 1)),
    time_of_day: round(clamp(timeSignal, 0, 1)),
    heart_rate: round(clamp(heartRateSignal, 0, 1)),
  };
}

/**
 * Weighted combination of signal probabilities
 * Weights calibrated for behavioral science research:
 * - Sleep deprivation is the #1 predictor of poor food choices
 * - Stress is #2
 * - Meal timing is #3
 */
function calculateOverallProbability(signals, features) {
  // Base weights (these would be learned in production ML model)
  const weights = {
    sleep: 0.25,
    stress: 0.22,
    meal_gap: 0.20,
    time_of_day: 0.15,
    activity: 0.10,
    heart_rate: 0.08,
  };

  let weighted = 0;
  let totalWeight = 0;

  for (const [signal, weight] of Object.entries(weights)) {
    if (signals[signal] != null) {
      weighted += signals[signal] * weight;
      totalWeight += weight;
    }
  }

  // Normalize by actual weights used
  let probability = totalWeight > 0 ? weighted / totalWeight : 0.3;

  // ---- Interaction Effects (non-linear boosts) ----

  // Poor sleep + high stress = compounding effect
  if (signals.sleep > 0.5 && signals.stress > 0.6) {
    probability += 0.1;
  }

  // Long meal gap + afternoon slump = danger zone
  if (signals.meal_gap > 0.6 && features.time_window === 'afternoon') {
    probability += 0.08;
  }

  // Post-lunch food coma + sedentary = sweet craving spike
  if (features.time_window === 'afternoon' && signals.activity > 0.7) {
    probability += 0.05;
  }

  // Late night + sleep deficit = comfort food mode
  if (features.time_window === 'night' && signals.sleep > 0.5) {
    probability += 0.08;
  }

  // Weekend + low activity = snacking risk
  if (features.is_weekend && signals.activity > 0.6) {
    probability += 0.05;
  }

  return clamp(probability, 0.05, 0.98);
}

/**
 * Predict the TYPE of craving based on context
 */
function predictCravingType(features) {
  const scores = {
    sweet: 0,
    salty: 0,
    comfort: 0,
  };

  // Sleep deficit → sweet cravings (glucose seeking)
  if (features.sleep_deficit_flag === 1) {
    scores.sweet += 0.4;
    scores.comfort += 0.1;
  }

  // High stress → comfort food
  if (features.calendar_stress_score > 0.6) {
    scores.comfort += 0.5;
    scores.sweet += 0.1;
  } else if (features.calendar_stress_score > 0.3) {
    scores.sweet += 0.2;
    scores.salty += 0.15;
  }

  // Long meal gap → salty/savory (real hunger)
  if (features.meal_gap_score > 0.6) {
    scores.salty += 0.4;
    scores.comfort += 0.15;
  }

  // Afternoon → sweet (energy dip)
  if (features.time_window === 'afternoon') {
    scores.sweet += 0.3;
  }

  // Night → comfort
  if (features.time_window === 'night' || features.time_window === 'late_night') {
    scores.comfort += 0.3;
    scores.salty += 0.15;
  }

  // Low activity → comfort
  if (features.activity_score < 0.3) {
    scores.comfort += 0.15;
  }

  // Find highest scoring type
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);

  return {
    primary: sorted[0][0],
    primary_score: round(sorted[0][1]),
    secondary: sorted[1][0],
    secondary_score: round(sorted[1][1]),
  };
}

/**
 * Calculate optimal intervention window
 * When should the nudge be delivered?
 */
function calculateInterventionWindow(probability, features) {
  let minutesBeforeCraving = 30; // default

  // Higher probability = earlier intervention needed
  if (probability > 0.8) {
    minutesBeforeCraving = 15; // Urgent — intervene soon
  } else if (probability > 0.6) {
    minutesBeforeCraving = 25;
  } else if (probability > 0.4) {
    minutesBeforeCraving = 30;
  } else {
    minutesBeforeCraving = 45; // Low risk — gentle early nudge
  }

  // If a meeting is ending soon, nudge right when it ends
  // (post-meeting stress snacking is a real pattern)
  if (features.meetings_next_3h > 0 && features.back_to_back_count > 0) {
    minutesBeforeCraving = 10;
  }

  const now = new Date();
  const nudgeTime = new Date(now.getTime() + minutesBeforeCraving * 60000);
  const cravingTime = new Date(nudgeTime.getTime() + minutesBeforeCraving * 60000);

  return {
    nudge_in_minutes: minutesBeforeCraving,
    nudge_at: nudgeTime.toISOString(),
    estimated_craving_at: cravingTime.toISOString(),
    urgency: probability > 0.7 ? 'high' : probability > 0.4 ? 'medium' : 'low',
  };
}

/**
 * Calculate prediction confidence based on data completeness
 */
function calculateConfidence(features) {
  let score = 0.3; // base confidence

  // Required signals boost confidence
  if (features.sleep_hours != null) score += 0.2;
  if (features.steps != null) score += 0.1;

  // Calendar data boosts further
  if (features.meetings_last_3h != null) score += 0.15;

  // Optional enrichment signals
  if (features.heart_rate_stress > 0) score += 0.1;
  if (features.hours_since_last_meal != null) score += 0.1;
  if (features.hrv_recovery !== 0.5) score += 0.05;

  return clamp(score, 0.1, 0.95);
}

/**
 * Classify risk level
 */
function getRiskLevel(probability) {
  if (probability >= env.CRAVING_HIGH_THRESHOLD) return 'high';
  if (probability >= env.CRAVING_MEDIUM_THRESHOLD) return 'medium';
  return 'low';
}

// ---- Helpers ----

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round(val, decimals = 2) {
  return Math.round(val * Math.pow(10, decimals)) / Math.pow(10, decimals);
}

module.exports = { predictCraving };
