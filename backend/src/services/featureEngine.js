// ============================================================
// Feature Engineering Service
// Transforms raw health + calendar signals into model-ready features
// ============================================================

/**
 * Process raw health data (Step 1) into features
 * Input: { sleep_hours, steps, heart_rate_avg?, hrv? }
 * Output: normalized feature vector
 */
function extractHealthFeatures(data) {
  const { sleep_hours, steps, heart_rate_avg, hrv } = data;

  // Sleep deficit: < 6 hours is deficit territory
  const sleepDeficit = Math.max(0, 7 - sleep_hours);
  const sleepDeficitFlag = sleep_hours < 6 ? 1 : 0;
  const sleepQualityScore = clamp(sleep_hours / 8, 0, 1); // 0 = terrible, 1 = great

  // Activity level from steps
  let activityLevel;
  let activityScore;
  if (steps < 2000) {
    activityLevel = 'sedentary';
    activityScore = 0.1;
  } else if (steps < 5000) {
    activityLevel = 'low';
    activityScore = 0.3;
  } else if (steps < 8000) {
    activityLevel = 'medium';
    activityScore = 0.6;
  } else {
    activityLevel = 'high';
    activityScore = 0.9;
  }

  // Heart rate stress indicator (if available)
  let heartRateStress = 0;
  if (heart_rate_avg) {
    // Elevated resting HR > 80 suggests stress
    heartRateStress = clamp((heart_rate_avg - 60) / 40, 0, 1);
  }

  // HRV-based recovery (if available) — lower HRV = more stressed
  let hrvRecovery = 0.5; // default neutral
  if (hrv) {
    hrvRecovery = clamp(hrv / 100, 0, 1); // Higher HRV = better recovery
  }

  return {
    sleep_hours,
    sleep_deficit: sleepDeficit,
    sleep_deficit_flag: sleepDeficitFlag,
    sleep_quality_score: round(sleepQualityScore),
    steps,
    activity_level: activityLevel,
    activity_score: round(activityScore),
    heart_rate_stress: round(heartRateStress),
    hrv_recovery: round(hrvRecovery),
  };
}

/**
 * Process calendar data (Step 2) into stress features
 * Input: { meetings_last_3h, meetings_next_3h, back_to_back_count, free_gap_minutes, manual_stress_level? }
 * Output: stress feature vector
 */
function extractCalendarFeatures(data) {
  const {
    meetings_last_3h = 0,
    meetings_next_3h = 0,
    back_to_back_count = 0,
    free_gap_minutes = 180,
    manual_stress_level,
  } = data;

  // Meeting density score (past meetings = accumulated stress)
  let meetingDensityScore;
  if (meetings_last_3h >= 4) meetingDensityScore = 1.0;
  else if (meetings_last_3h >= 3) meetingDensityScore = 0.8;
  else if (meetings_last_3h >= 2) meetingDensityScore = 0.6;
  else if (meetings_last_3h >= 1) meetingDensityScore = 0.3;
  else meetingDensityScore = 0.1;

  // Upcoming meeting pressure (anticipatory stress)
  let upcomingPressure;
  if (meetings_next_3h >= 3) upcomingPressure = 0.9;
  else if (meetings_next_3h >= 2) upcomingPressure = 0.6;
  else if (meetings_next_3h >= 1) upcomingPressure = 0.3;
  else upcomingPressure = 0.0;

  // Back-to-back penalty — no recovery time = stress compounds
  const backToBackPenalty = clamp(back_to_back_count * 0.2, 0, 1);

  // Free gap relief — more free time = lower pressure
  const freeGapRelief = clamp(free_gap_minutes / 180, 0, 1);

  // Combined calendar stress score
  let calendarStressScore = (
    meetingDensityScore * 0.35 +
    upcomingPressure * 0.25 +
    backToBackPenalty * 0.25 +
    (1 - freeGapRelief) * 0.15
  );

  // MVP shortcut: if manual stress level provided, weight it heavily
  if (manual_stress_level) {
    const manualScore = { low: 0.2, medium: 0.5, high: 0.9 }[manual_stress_level];
    calendarStressScore = manualScore * 0.6 + calendarStressScore * 0.4;
  }

  return {
    meetings_last_3h,
    meetings_next_3h,
    back_to_back_count,
    free_gap_minutes,
    meeting_density_score: round(meetingDensityScore),
    upcoming_pressure: round(upcomingPressure),
    back_to_back_penalty: round(backToBackPenalty),
    free_gap_relief: round(freeGapRelief),
    calendar_stress_score: round(calendarStressScore),
  };
}

/**
 * Process meal timing features
 */
function extractMealFeatures(data) {
  const { hours_since_last_meal, last_meal_type } = data;

  let mealGapScore = 0;
  let mealGapLevel = 'normal';

  if (hours_since_last_meal != null) {
    if (hours_since_last_meal >= 6) {
      mealGapScore = 1.0;
      mealGapLevel = 'critical';
    } else if (hours_since_last_meal >= 4) {
      mealGapScore = 0.7;
      mealGapLevel = 'high';
    } else if (hours_since_last_meal >= 3) {
      mealGapScore = 0.4;
      mealGapLevel = 'moderate';
    } else {
      mealGapScore = 0.1;
      mealGapLevel = 'low';
    }
  }

  return {
    hours_since_last_meal: hours_since_last_meal || null,
    last_meal_type: last_meal_type || null,
    meal_gap_score: round(mealGapScore),
    meal_gap_level: mealGapLevel,
  };
}

/**
 * Time-of-day features (circadian patterns)
 * Certain times are naturally higher risk for cravings
 */
function extractTimeFeatures(timestamp) {
  const date = new Date(timestamp);
  const hour = date.getHours();
  const dayOfWeek = date.getDay(); // 0=Sun, 6=Sat
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  // Known craving risk windows (India patterns)
  // Late morning (11-12), Afternoon slump (3-5pm), Late night (9-11pm)
  let timeRiskScore = 0.2;
  if (hour >= 11 && hour <= 12) timeRiskScore = 0.5;       // Pre-lunch
  else if (hour >= 15 && hour <= 17) timeRiskScore = 0.7;   // Afternoon slump
  else if (hour >= 21 && hour <= 23) timeRiskScore = 0.8;   // Late night snacking
  else if (hour >= 14 && hour <= 15) timeRiskScore = 0.4;   // Post-lunch
  else if (hour >= 0 && hour <= 5) timeRiskScore = 0.1;     // Sleeping

  // Weekends slightly higher risk (less structure)
  if (isWeekend) timeRiskScore = Math.min(1, timeRiskScore + 0.1);

  return {
    hour,
    day_of_week: dayOfWeek,
    is_weekend: isWeekend,
    time_risk_score: round(timeRiskScore),
    time_window: getTimeWindow(hour),
  };
}

/**
 * Combine ALL features into a single feature vector
 */
function buildFeatureVector(rawData) {
  const healthFeatures = extractHealthFeatures(rawData);
  const calendarFeatures = extractCalendarFeatures(rawData);
  const mealFeatures = extractMealFeatures(rawData);
  const timeFeatures = extractTimeFeatures(rawData.timestamp);

  return {
    ...healthFeatures,
    ...calendarFeatures,
    ...mealFeatures,
    ...timeFeatures,
    computed_at: new Date().toISOString(),
  };
}

// ---- Helpers ----

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round(val, decimals = 2) {
  return Math.round(val * Math.pow(10, decimals)) / Math.pow(10, decimals);
}

function getTimeWindow(hour) {
  if (hour >= 5 && hour < 9) return 'early_morning';
  if (hour >= 9 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 14) return 'lunch';
  if (hour >= 14 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  if (hour >= 20 && hour < 23) return 'night';
  return 'late_night';
}

module.exports = {
  extractHealthFeatures,
  extractCalendarFeatures,
  extractMealFeatures,
  extractTimeFeatures,
  buildFeatureVector,
};
