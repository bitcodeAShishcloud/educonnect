// Single notification facade (NOTIF-01/02/05/06, Pattern 3).
//
// Feature code and AuthGate depend only on this stable surface. The facade
// resolves a platform implementation internally: mobile/Web delegate to
// PushPlatform (FCM, unchanged from 03-03); Linux/Windows/macOS delegate to
// LocalPlatform (Firestore listener + local notification, D-05). No token, key
// or credential is ever held or committed by the facade itself, and no FCM API
// is reached on desktop (T-03-15).
import 'dart:developer' as developer;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart' show kIsWeb;

import 'announcement_topic.dart';
import 'foreground_toast.dart';
import 'local_platform.dart';
import 'push_platform.dart';

class NotificationService {
  NotificationService({
    PushPlatform? platform,
    ForegroundToast? toast,
    LocalPlatform? local,
    Future<void> Function({required bool subscribe})? resyncTopic,
  })  : _platform = desktopFallbackSupported ? null : (platform ?? PushPlatform()),
        _local = desktopFallbackSupported ? (local ?? LocalPlatform()) : null,
        _toast = toast ?? ForegroundToast(),
        _resyncTopic = resyncTopic ?? _defaultResyncTopic {
    // Token registration/rotation re-runs topic membership for the last role
    // decision: subscriptions do not migrate with a rotated token, and on Web
    // the route acts on the tokens stored at that moment (CR-01).
    _platform?.onTokenChanged = handleTokenChanged;
    // Subscribe to onMessage as soon as the facade is first used (after
    // Firebase init). Guarded so no FCM API is touched on desktop — that branch
    // is owned by LocalPlatform. `start()` is idempotent.
    if (pushSupportedOnPlatform) _toast.start();
  }

  final PushPlatform? _platform;
  final LocalPlatform? _local;
  final ForegroundToast _toast;
  final Future<void> Function({required bool subscribe}) _resyncTopic;

  /// Last role decision from AuthGate; drives subscribe vs unsubscribe when a
  /// token appears or rotates. Defaults false (leave the topic) until resolved.
  bool _announcementsEnabled = false;

  static Future<void> _defaultResyncTopic({required bool subscribe}) =>
      syncAnnouncementTopic(subscribe: subscribe);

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
  /// never receives the everyone surface. No-op off desktop. The same flag
  /// decides subscribe vs unsubscribe when a token appears or rotates.
  void setAnnouncementsEnabled(bool enabled) {
    _announcementsEnabled = enabled;
    _local?.setAnnouncementsEnabled(enabled);
  }

  /// Re-run everyone-topic membership after a token is registered or rotated
  /// (CR-01). The role decision is the last [setAnnouncementsEnabled] value;
  /// on Web the server re-checks the caller's role and manages only the
  /// caller's stored tokens, so an admin request is an unsubscribe.
  Future<void> handleTokenChanged() async {
    if (!pushSupportedOnPlatform) return;
    try {
      await _resyncTopic(subscribe: _announcementsEnabled);
    } on Object catch (error, stackTrace) {
      // Graceful degradation (A-10-09): delivery falls back to event-based
      // routing (class/user) or the desktop listener (all). Auth never breaks.
      developer.log(
        'announcement topic sync failed',
        name: 'educonnect.announcements',
        error: error,
        stackTrace: stackTrace,
      );
    }
  }

  /// Role-change sync. On Web it is skipped until this device holds a token:
  /// the subscribe route can only act on stored tokens, and registration /
  /// rotation re-runs the sync itself. Native targets act immediately (their
  /// role gate lives in [_announcementsEnabled]).
  Future<void> syncTopicMembership({bool? web}) async {
    if (!pushSupportedOnPlatform) return;
    if ((web ?? kIsWeb) && !await (_platform?.hasToken() ?? false)) return;
    await handleTokenChanged();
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
