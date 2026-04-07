// ============================================================
// Nudge Generator
// Creates personalized, contextual intervention messages
// ============================================================

/**
 * Generate a personalized nudge based on prediction results and features
 */
function generateNudge(prediction, features) {
  const { probability, craving_type, risk_level, intervention_window } = prediction;
  const { primary: cravingType } = craving_type;

  // Pick nudge template
  const template = selectTemplate(cravingType, risk_level, features);

  // Build the nudge
  const nudge = {
    id: generateNudgeId(),
    title: template.title,
    body: template.body,
    action_text: template.action,
    craving_type: cravingType,
    risk_level,
    probability: Math.round(probability * 100),
    deliver_at: intervention_window.nudge_at,
    urgency: intervention_window.urgency,
    created_at: new Date().toISOString(),
  };

  return nudge;
}

/**
 * Select the best nudge template based on context
 */
function selectTemplate(cravingType, riskLevel, features) {
  const timeWindow = features.time_window;
  const isPostMeeting = features.back_to_back_count > 0;
  const isSleepDeprived = features.sleep_deficit_flag === 1;

  // ---- Sweet cravings ----
  if (cravingType === 'sweet') {
    if (timeWindow === 'afternoon') {
      return {
        title: 'Afternoon energy dip incoming',
        body: `Your body will want sugar in ~${features.intervention_window_min || 30} min. A handful of almonds + dark chocolate squares gives the same lift without the crash.`,
        action: 'Try this instead →',
      };
    }
    if (isSleepDeprived) {
      return {
        title: 'Your brain is hunting for glucose',
        body: 'Sleep deficit is driving a sweet craving. Try a banana with peanut butter — sustained energy without the spike.',
        action: 'Got it →',
      };
    }
    return {
      title: 'Sweet craving detected ahead',
      body: 'A small fruit + handful of nuts in the next 20 min can preempt the craving entirely.',
      action: 'Simple swap →',
    };
  }

  // ---- Salty / savory cravings ----
  if (cravingType === 'salty') {
    if (features.meal_gap_level === 'critical') {
      return {
        title: "You haven't eaten in a while",
        body: `It's been ${features.hours_since_last_meal || 'several'}h since your last meal. Your body needs real food. Try hummus with veggies or a handful of roasted makhana.`,
        action: 'Time to eat →',
      };
    }
    return {
      title: 'Savory craving building',
      body: 'Your body is asking for salt and crunch. Try roasted chana, makhana, or a small portion of trail mix.',
      action: 'Healthy crunch →',
    };
  }

  // ---- Comfort food cravings ----
  if (cravingType === 'comfort') {
    if (isPostMeeting) {
      return {
        title: 'Post-meeting decompression window',
        body: "Back-to-back meetings trigger comfort eating. Take a 5-minute walk or make yourself a warm cup of chai. The urge will pass.",
        action: 'Take a break →',
      };
    }
    if (features.calendar_stress_score > 0.7) {
      return {
        title: 'Stress eating alert',
        body: "Your stress load is high right now. Before reaching for comfort food, try 3 deep breaths and a glass of warm water. Give yourself 10 minutes.",
        action: '10 min pause →',
      };
    }
    if (timeWindow === 'night' || timeWindow === 'late_night') {
      return {
        title: 'Late night comfort mode detected',
        body: "Evenings are your vulnerable window. A warm glass of milk with turmeric or a handful of dry fruits can satisfy the urge.",
        action: 'Wind down →',
      };
    }
    return {
      title: 'Comfort craving incoming',
      body: "You're likely to reach for something heavy. A cup of green tea and a short walk can shift the pattern. The craving fades in ~12 min.",
      action: 'Try this first →',
    };
  }

  // ---- Low risk / default ----
  if (riskLevel === 'low') {
    return {
      title: "You're in a good zone",
      body: "Low craving risk right now. Stay hydrated and keep the momentum going.",
      action: 'Stay on track →',
    };
  }

  // Generic fallback
  return {
    title: 'A craving may be ahead',
    body: 'Based on your patterns, a craving is likely in the next 30 minutes. A glass of water and a brief pause can help.',
    action: 'Noted →',
  };
}

/**
 * Generate a unique nudge ID
 */
function generateNudgeId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `ndg_${timestamp}_${random}`;
}

/**
 * Generate a batch of alternative nudges (for A/B testing later)
 */
function generateNudgeVariants(prediction, features, count = 3) {
  const nudges = [];
  // For now, return the primary nudge
  // In production, generate multiple variants for A/B testing
  nudges.push(generateNudge(prediction, features));
  return nudges;
}

module.exports = {
  generateNudge,
  generateNudgeVariants,
};
