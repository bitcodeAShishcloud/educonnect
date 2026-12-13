// Single notification facade (NOTIF-01/02/05/06, Pattern 3).
//
// Feature code and AuthGate depend only on this stable surface. The facade
// resolves a platform implementation internally: mobile/Web delegate to
// PushPlatform (FCM, unchanged from 03-03); Linux/Windows/macOS delegate to
// LocalPlatform (Firestore listener + local notification, D-05). No token, key
// or credential is ever held or committed by the facade itself, and no FCM API
// is reached on desktop (T-03-15).
import 'package:firebase_messaging/firebase_messaging.dart';

import 'foreground_toast.dart';
import 'local_platform.dart';
import 'push_platform.dart';

class NotificationService {
  NotificationService({
    PushPlatform? platform,
    ForegroundToast? toast,
    LocalPlatform? local,
  })  : _platform = desktopFallbackSupported ? null : (platform ?? PushPlatform()),
        _local = desktopFallbackSupported ? (local ?? LocalPlatform()) : null,
        _toast = toast ?? ForegroundToast() {
    // Subscribe to onMessage as soon as the facade is first used (after
    // Firebase init). Guarded so no FCM API is touched on desktop — that branch
    // is owned by LocalPlatform. `start()` is idempotent.
    if (pushSupportedOnPlatform) _toast.start();
  }

  final PushPlatform? _platform;
  final LocalPlatform? _local;
  final ForegroundToast _toast;

  /// False on desktop: no native push capability, so no permission control is
  /// shown there. True on mobile/Web as in 03-03 (unchanged).
  bool get isSupported => pushSupportedOnPlatform;

  /// True when this target uses the honest Firestore-listener fallback.
  bool get isDesktopFallback => _local != null;

  /// Register this device's token for [uid] on mobile/Web (Web VAPID, native
  /// mobile token). On desktop it starts the event listener instead and returns
  /// false because no FCM token exists. `true` from the push branch means a
  /// token was obtained and written; `false` covers denial, a missing VAPID key
  /// and unsupported platforms (Rule 2, Task 3).
  Future<bool> register(String uid) async {
    if (_local != null) {
      await _local.start(uid);
      return false;
    }
    return await _platform!.register(uid) != null;
  }

  /// Start only the desktop event listener for [uid] on sign-in / account
  /// switch. Desktop needs no permission gesture, so this is safe from the auth
  /// transition. On mobile/Web this is a no-op — FCM permission is requested
  /// ONLY from the dedicated EnableNotificationsButton gesture (WR-01,
  /// A-RESEARCH-A7 / T-03-09). No token or credential is touched here.
  Future<void> startDesktopListener(String uid) async {
    await _local?.start(uid);
  }

  /// Role gate for the desktop global-announcements listener (10-03,
  /// A-10-05): enabled only for student/teacher roles so an admin desktop
  /// never receives the everyone surface. No-op off desktop.
  void setAnnouncementsEnabled(bool enabled) {
    _local?.setAnnouncementsEnabled(enabled);
  }

  /// Remove the exact presenting token for [uid] on mobile/Web; never clear the
  /// whole array. On desktop, stop the listener and drop dedupe state so a
  /// signed-out or switched account cannot keep receiving events.
  Future<void> unregister(String uid) async {
    if (_local != null) {
      await _local.stop();
      return;
    }
    await _platform!.unregister(uid);
  }

  /// Hand a foreground message to the single-slot plain-text toast presenter.
  /// No RemoteMessage can arrive on desktop, so the call is a no-op there.
  void showInApp(RemoteMessage message) {
    if (pushSupportedOnPlatform) _toast.show(message);
  }

  /// Subscribe to FirebaseMessaging.onMessage once (idempotent; also called
  /// from the constructor). Desktop never opens this subscription.
  void startForegroundToasts() {
    if (pushSupportedOnPlatform) _toast.start();
  }

  /// Set (or clear) the on-screen presenter for the single foreground toast.
  /// The dashboard attaches a ScaffoldMessenger presenter; there is exactly
  /// one subscription, so a new message replaces the current snack bar.
  void setPresenter(void Function(RemoteMessage message)? presenter) =>
      _toast.onShow = presenter;

  void dispose() {
    _toast.stop();
    _platform?.dispose();
    // Fire-and-forget is safe here: the listener subscription is cancelled by
    // stop(); dispose is called during teardown, not as an awaitable contract.
    _local?.stop();
  }
}

/// App-scoped facade instance. Holds no auth state and no role — it only
// mediates token registration and one toast, so a singleton is safe here.
final NotificationService notificationService = NotificationService();
