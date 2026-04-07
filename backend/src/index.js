// ============================================================
// Intervene Backend — Entry Point
// Predictive Craving Intervention System
// Google Cloud Run ready
// ============================================================

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');

const { initFirebase } = require('./config/firebase');
const { env } = require('./config/env');
const { apiLimiter } = require('./middleware/rateLimiter');

// Routes
const healthRoutes = require('./routes/health');
const calendarRoutes = require('./routes/calendar');
const predictionRoutes = require('./routes/prediction');
const nudgeRoutes = require('./routes/nudge');
const insightsRoutes = require('./routes/insights');

// ---- Initialize Firebase ----
initFirebase();

// ---- Express App ----
const app = express();

// ---- Global Middleware ----
app.use(helmet());
app.use(cors({
  origin: env.ALLOWED_ORIGINS,
  methods: ['GET', 'POST', 'PUT'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(morgan(env.IS_PROD ? 'combined' : 'dev'));

// Rate limiting on all /api routes
app.use('/api', apiLimiter);

// ---- Health Check (Cloud Run requires this) ----
app.get('/', (req, res) => {
  res.json({
    service: 'intervene-api',
    version: '1.0.0',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ---- API Routes ----
app.use('/api/health-data', healthRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/prediction', predictionRoutes);
app.use('/api/nudge', nudgeRoutes);
app.use('/api/insights', insightsRoutes);

// ---- 404 Handler ----
app.use((req, res) => {
  res.status(404).json({
    error: 'not_found',
    message: `Route ${req.method} ${req.path} not found`,
  });
});

// ---- Global Error Handler ----
app.use((err, req, res, _next) => {
  console.error('[ERROR]', err.message, err.stack);

  const status = err.statusCode || 500;
  res.status(status).json({
    error: err.code || 'internal_error',
    message: env.IS_PROD ? 'Something went wrong' : err.message,
  });
});

// ---- Start Server ----
const PORT = env.PORT;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n⚡ Intervene API running on port ${PORT}`);
  console.log(`   Environment: ${env.NODE_ENV}`);
  console.log(`   Firebase:    ${env.FIREBASE_PROJECT_ID || 'emulator/default'}\n`);
});

module.exports = app;
