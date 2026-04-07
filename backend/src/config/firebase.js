// ============================================================
// Firebase Admin Initialization
// ============================================================

const admin = require('firebase-admin');
const { env } = require('./env');

let db = null;
let messaging = null;

function initFirebase() {
  try {
    // In production, use service account from env or default credentials (Cloud Run)
    if (env.FIREBASE_SERVICE_ACCOUNT) {
      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: env.FIREBASE_PROJECT_ID,
      });
    } else if (env.IS_PROD) {
      // Cloud Run automatically provides default credentials
      admin.initializeApp({
        projectId: env.FIREBASE_PROJECT_ID,
      });
    } else {
      // Development: use emulator or application default credentials
      admin.initializeApp({
        projectId: env.FIREBASE_PROJECT_ID || 'intervene-dev',
      });
    }

    db = admin.firestore();
    messaging = admin.messaging();

    // Firestore settings optimized for India
    db.settings({
      ignoreUndefinedProperties: true,
    });

    console.log('[Firebase] Initialized successfully');
  } catch (error) {
    console.error('[Firebase] Initialization failed:', error.message);
    // In dev mode, create a mock db for local testing
    if (!env.IS_PROD) {
      console.log('[Firebase] Running in mock mode for local development');
      db = createMockFirestore();
      messaging = createMockMessaging();
    } else {
      throw error;
    }
  }
}

function getDb() {
  if (!db) throw new Error('Firestore not initialized. Call initFirebase() first.');
  return db;
}

function getMessaging() {
  if (!messaging) throw new Error('Messaging not initialized. Call initFirebase() first.');
  return messaging;
}

// ---- Mock Firestore for local dev without Firebase ----
function createMockFirestore() {
  const store = new Map();

  const mockDoc = (path) => ({
    get: async () => {
      const data = store.get(path);
      return {
        exists: !!data,
        data: () => data || null,
        id: path.split('/').pop(),
      };
    },
    set: async (data, options) => {
      const existing = store.get(path) || {};
      store.set(path, options?.merge ? { ...existing, ...data } : data);
    },
    update: async (data) => {
      const existing = store.get(path) || {};
      store.set(path, { ...existing, ...data });
    },
    delete: async () => { store.delete(path); },
  });

  const mockCollection = (name) => ({
    doc: (id) => mockDoc(`${name}/${id}`),
    add: async (data) => {
      const id = `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      store.set(`${name}/${id}`, { ...data, id });
      return { id };
    },
    where: () => ({
      where: function() { return this; },
      orderBy: function() { return this; },
      limit: function() { return this; },
      get: async () => ({
        empty: true,
        docs: [],
        forEach: () => {},
      }),
    }),
    orderBy: function() { return this.where(); },
    limit: function() { return this.where(); },
  });

  return {
    collection: mockCollection,
    doc: (path) => mockDoc(path),
  };
}

function createMockMessaging() {
  return {
    send: async (message) => {
      console.log('[MockFCM] Would send:', JSON.stringify(message, null, 2));
      return 'mock_message_id';
    },
  };
}

module.exports = { initFirebase, getDb, getMessaging };
