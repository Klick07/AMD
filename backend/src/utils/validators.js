// ============================================================
// Input Validation Schemas (Joi)
// ============================================================

const Joi = require('joi');

// ---- Health Data (Step 1) ----
const healthDataSchema = Joi.object({
  timestamp: Joi.string().isoDate().required(),
  sleep_hours: Joi.number().min(0).max(24).required(),
  steps: Joi.number().integer().min(0).max(100000).default(0),
  heart_rate_avg: Joi.number().min(30).max(250).optional(),
  hrv: Joi.number().min(0).max(300).optional(),
}).options({ stripUnknown: true });

// ---- Calendar / Stress Data (Step 2) ----
const calendarDataSchema = Joi.object({
  timestamp: Joi.string().isoDate().required(),
  meetings_last_3h: Joi.number().integer().min(0).max(20).required(),
  meetings_next_3h: Joi.number().integer().min(0).max(20).default(0),
  back_to_back_count: Joi.number().integer().min(0).max(10).default(0),
  free_gap_minutes: Joi.number().min(0).max(360).default(180),
}).options({ stripUnknown: true });

// ---- Combined Signal Payload (Health + Calendar) ----
const signalPayloadSchema = Joi.object({
  timestamp: Joi.string().isoDate().required(),

  // Step 1: Health signals
  sleep_hours: Joi.number().min(0).max(24).required(),
  steps: Joi.number().integer().min(0).max(100000).default(0),
  heart_rate_avg: Joi.number().min(30).max(250).optional(),

  // Step 2: Calendar signals
  meetings_last_3h: Joi.number().integer().min(0).max(20).default(0),
  meetings_next_3h: Joi.number().integer().min(0).max(20).default(0),
  back_to_back_count: Joi.number().integer().min(0).max(10).default(0),
  free_gap_minutes: Joi.number().min(0).max(360).default(180),

  // Step 2 MVP shortcut: manual stress level
  manual_stress_level: Joi.string().valid('low', 'medium', 'high').optional(),

  // Meal timing
  hours_since_last_meal: Joi.number().min(0).max(48).optional(),
  last_meal_type: Joi.string().valid('breakfast', 'lunch', 'dinner', 'snack').optional(),
}).options({ stripUnknown: true });

// ---- Nudge Feedback ---- 
const nudgeFeedbackSchema = Joi.object({
  nudge_id: Joi.string().required(),
  action: Joi.string().valid('followed', 'dismissed', 'snoozed', 'no_craving').required(),
  craving_occurred: Joi.boolean().required(),
  craving_type: Joi.string().valid('sweet', 'salty', 'comfort', 'none').optional(),
  notes: Joi.string().max(500).optional(),
}).options({ stripUnknown: true });

// ---- FCM Token Registration ----
const fcmTokenSchema = Joi.object({
  fcm_token: Joi.string().min(10).max(500).required(),
  device_info: Joi.object({
    platform: Joi.string().valid('android', 'ios', 'web').default('android'),
    model: Joi.string().max(100).optional(),
    os_version: Joi.string().max(20).optional(),
  }).optional(),
}).options({ stripUnknown: true });

/**
 * Express middleware factory for Joi validation
 */
function validate(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        error: 'validation_error',
        message: error.details[0].message,
        field: error.details[0].path.join('.'),
      });
    }
    req.validated = value;
    next();
  };
}

module.exports = {
  healthDataSchema,
  calendarDataSchema,
  signalPayloadSchema,
  nudgeFeedbackSchema,
  fcmTokenSchema,
  validate,
};
