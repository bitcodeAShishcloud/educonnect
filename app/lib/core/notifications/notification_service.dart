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
        _toast = toast ?? ForegroundToast() {
    // Subscribe to onMessage as soon as the facade is first used (after
    // Firebase init). Guarded so no FCM API is touched on desktop (03-04 owns
    // that branch). `start()` is idempotent.
    if (pushSupportedOnPlatform) _toast.start();
  }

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

  /// Subscribe to FirebaseMessaging.onMessage once (idempotent; also called
  /// from the constructor).
  void startForegroundToasts() => _toast.start();

  /// Set (or clear) the on-screen presenter for the single foreground toast.
  /// The dashboard attaches a ScaffoldMessenger presenter; there is exactly
  /// one subscription, so a new message replaces the current snack bar.
  void setPresenter(void Function(RemoteMessage message)? presenter) =>
      _toast.onShow = presenter;

  void dispose() {
    _toast.stop();
    _platform.dispose();
  }
}

/// App-scoped facade instance. Holds no auth state and no role — it only
// mediates token registration and one toast, so a singleton is safe here.
final NotificationService notificationService = NotificationService();
