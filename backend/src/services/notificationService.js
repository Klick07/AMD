// ============================================================
// Notification Service
// Firebase Cloud Messaging (FCM) push notifications
// ============================================================

const { getMessaging } = require('../config/firebase');
const { getDb } = require('../config/firebase');

/**
 * Send a nudge as a push notification to the user's device
 */
async function sendNudgeNotification(userId, nudge) {
  const db = getDb();

  // Get user's FCM token
  const userDoc = await db.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    console.log(`[Notification] No user doc found for ${userId}`);
    return { sent: false, reason: 'user_not_found' };
  }

  const userData = userDoc.data();
  const fcmToken = userData.fcm_token;

  if (!fcmToken) {
    console.log(`[Notification] No FCM token for user ${userId}`);
    return { sent: false, reason: 'no_fcm_token' };
  }

  // Build FCM message
  const message = {
    token: fcmToken,
    notification: {
      title: nudge.title,
      body: nudge.body,
    },
    data: {
      nudge_id: nudge.id,
      craving_type: nudge.craving_type,
      risk_level: nudge.risk_level,
      probability: nudge.probability.toString(),
      action_text: nudge.action_text,
      type: 'craving_nudge',
    },
    android: {
      priority: nudge.urgency === 'high' ? 'high' : 'normal',
      notification: {
        channelId: 'craving_nudges',
        icon: 'ic_nudge',
        color: '#8b5cf6',
        sound: nudge.urgency === 'high' ? 'nudge_alert' : 'default',
        clickAction: 'OPEN_NUDGE',
        tag: `nudge_${nudge.craving_type}`, // Replace previous nudge of same type
      },
      ttl: 30 * 60 * 1000, // 30 minute TTL — nudge is time-sensitive
    },
    // APNs config for future iOS support
    apns: {
      payload: {
        aps: {
          alert: {
            title: nudge.title,
            body: nudge.body,
          },
          badge: 1,
          sound: 'default',
          'mutable-content': 1,
          'content-available': 1,
        },
      },
    },
  };

  try {
    const messaging = getMessaging();
    const messageId = await messaging.send(message);

    console.log(`[Notification] Sent nudge ${nudge.id} to user ${userId}: ${messageId}`);

    // Log the notification
    await db.collection('notification_log').add({
      user_id: userId,
      nudge_id: nudge.id,
      message_id: messageId,
      sent_at: new Date().toISOString(),
      status: 'sent',
    });

    return { sent: true, messageId };
  } catch (error) {
    console.error(`[Notification] Failed to send to ${userId}:`, error.message);

    // Handle invalid tokens
    if (
      error.code === 'messaging/invalid-registration-token' ||
      error.code === 'messaging/registration-token-not-registered'
    ) {
      // Clear invalid token
      await db.collection('users').doc(userId).update({ fcm_token: null });
      console.log(`[Notification] Cleared invalid FCM token for ${userId}`);
    }

    return { sent: false, reason: error.message };
  }
}

/**
 * Register/update FCM token for a user
 */
async function registerFcmToken(userId, fcmToken, deviceInfo) {
  const db = getDb();

  await db.collection('users').doc(userId).set({
    fcm_token: fcmToken,
    device_info: deviceInfo || {},
    token_updated_at: new Date().toISOString(),
  }, { merge: true });

  console.log(`[Notification] Registered FCM token for user ${userId}`);
}

/**
 * Schedule a delayed nudge notification
 * Uses Cloud Tasks in production, setTimeout for dev
 */
async function scheduleNudge(userId, nudge, delayMinutes) {
  const deliverAt = new Date(Date.now() + delayMinutes * 60 * 1000);

  const db = getDb();

  // Store scheduled nudge
  await db.collection('scheduled_nudges').add({
    user_id: userId,
    nudge,
    deliver_at: deliverAt.toISOString(),
    status: 'pending',
    created_at: new Date().toISOString(),
  });

  // In production: use Google Cloud Tasks or Cloud Scheduler
  // For MVP: simple setTimeout (note: won't survive server restarts)
  console.log(`[Notification] Nudge ${nudge.id} scheduled for ${deliverAt.toISOString()} (${delayMinutes}min)`);

  // Dev mode: fire after delay
  if (process.env.NODE_ENV !== 'production') {
    setTimeout(async () => {
      console.log(`[Notification] Firing scheduled nudge ${nudge.id}`);
      await sendNudgeNotification(userId, nudge);
    }, delayMinutes * 60 * 1000);
  }

  return { scheduled: true, deliver_at: deliverAt.toISOString() };
}

module.exports = {
  sendNudgeNotification,
  registerFcmToken,
  scheduleNudge,
};
