// Root-served background push worker for Web / iOS Home-Screen PWA (NOTIF-05,
// T-03-10). Registered at root scope by index.html; HTTPS is required in
// deployment. Foreground messages are handled in Dart via onMessage.
//
// FLAGGED ASSUMPTION (A-NOTIF-05): neither a Flutter toolchain nor an
// authoritative docs fetch is available in this checkout, so the compat SDK
// version below is a single PLACEHOLDER token, NOT a verified pin. Before any
// deployment, replace PLACEHOLDER_PINNED_SDK_VERSION in BOTH script URLs below
// with the exact version from FlutterFire's firebase_sdk_version.dart (or the
// current receive-messages guidance) and confirm a background push end-to-end.
// Do not copy an old v7/v8 gstatic URL. No real credential appears here.
importScripts('https://www.gstatic.com/firebasejs/PLACEHOLDER_PINNED_SDK_VERSION/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/PLACEHOLDER_PINNED_SDK_VERSION/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'PLACEHOLDER_WEB_API_KEY',
  authDomain: 'PLACEHOLDER_WEB_AUTH_DOMAIN',
  projectId: 'demo-educonnect',
  storageBucket: 'PLACEHOLDER_WEB_STORAGE_BUCKET',
  messagingSenderId: 'PLACEHOLDER_SENDER_ID',
  appId: 'PLACEHOLDER_WEB_APP_ID',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  if (!payload) return;
  // Announcement pushes are data-only and opaque (10-03, A-10-01): show fixed
  // generic copy keyed by the kind only. Operator text never crosses into the
  // payload, and no payload.data field is ever read as display text.
  const kind = payload.data && payload.data.kind;
  if (kind === 'announcement') {
    return self.registration.showNotification('EduConnect announcement', {
      body: 'An announcement was sent to you by an administrator.',
      icon: 'icons/192.png',
      badge: 'icons/maskable.png',
      data: payload.data || {},
      tag: 'educonnect-announcement',
    });
  }
  const notification = payload.notification || {};
  const body = notification.body || '';
  if (!body) return; // data-only messages have no background notification
  const title = notification.title || 'EduConnect';
  return self.registration.showNotification(title, {
    body: body,
    icon: 'icons/192.png',
    badge: 'icons/maskable.png',
    data: payload.data || {},
    tag: 'educonnect-background',
  });
});
