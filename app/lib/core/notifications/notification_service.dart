// Single notification facade (NOTIF-01/02/05, Pattern 3).
//
// Feature code and AuthGate depend only on this stable surface. The facade
// resolves a platform implementation internally: mobile/Web delegate to
// PushPlatform (FCM), desktop is a no-op here because plan 03-04 owns the
// Firestore-listener/local-notification fallback. No token, key or credential
// is ever held or committed by the facade itself.
import 'package:firebase_messaging/firebase_messaging.dart';

import 'foreground_toast.dart';
import 'push_platform.dart';

class NotificationService {
  NotificationService({PushPlatform? platform, ForegroundToast? toast})
      : _platform = platform ?? PushPlatform(),
        _toast = toast ?? ForegroundToast();

  final PushPlatform _platform;
  final ForegroundToast _toast;

  /// Desktop has no native FCM path in Phase 3; the honest fallback lands in
  // 03-04. Consumers use this to decide whether to show a permission control.
  bool get isSupported => pushSupportedOnPlatform;

  /// Register this device's token for [uid] (Web VAPID, native mobile token).
  /// Returns `true` only when a token was obtained and written; `false` covers
  /// denied permission, a missing VAPID key and unsupported platforms, so the
  /// permission UI can show an accurate non-blocking note (Rule 2, Task 3).
  Future<bool> register(String uid) async =>
      await _platform.register(uid) != null;

  /// Remove the exact presenting token for [uid]; never clear the whole array.
  Future<void> unregister(String uid) => _platform.unregister(uid);

  /// Hand a foreground message to the single-slot plain-text toast presenter.
  void showInApp(RemoteMessage message) => _toast.show(message);

  /// Subscribe to FirebaseMessaging.onMessage once.
  void startForegroundToasts() => _toast.start();

  void dispose() {
    _toast.stop();
    _platform.dispose();
  }
}

/// App-scoped facade instance. Holds no auth state and no role — it only
// mediates token registration and one toast, so a singleton is safe here.
final NotificationService notificationService = NotificationService();
