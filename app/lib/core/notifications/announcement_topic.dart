// Everyone-topic membership sync (10-03, A-10-09, Pitfall 1).
//
// Flutter Web cannot subscribe to an FCM topic client-side
// (`subscribeToTopic` throws on Web), so the transport branches by platform:
// native targets join/leave the topic directly, Web calls the authenticated
// `POST /api/announcements/subscribe` route (10-02), which manages only the
// caller's own stored tokens server-side. Desktop has no push path at all —
// the announcements listener owns that surface — so this helper is a no-op
// there.
//
// Every failure is logged and swallowed: topic membership is a delivery
// optimization, never an auth dependency. Sign-in and sign-out proceed
// regardless (role exclusion for admins is enforced server-side by the
// subscribe route's fresh profile read; this client call only ever asks to
// subscribe students/teachers).
import 'dart:developer' as developer;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart' show kIsWeb;

import '../api/api_client.dart';
import '../api/api_providers.dart';
import 'push_platform.dart';

/// The FCM topic every student/teacher installation joins for the everyone
/// audience. Mirrors `ANNOUNCEMENTS_TOPIC` in
/// functions/src/constants/announcements.js; a parity test asserts equality.
const String kAnnouncementsTopic = 'announcements-all';

/// Join ([subscribe] true) or leave (false) the everyone topic on this
/// device, through the platform-correct transport. Never throws.
Future<void> syncAnnouncementTopic({
  required bool subscribe,
  ApiClient? api,
  bool? web,
  Future<void> Function(String topic)? nativeSubscribe,
  Future<void> Function(String topic)? nativeUnsubscribe,
}) async {
  if (!pushSupportedOnPlatform) return;
  try {
    if (web ?? kIsWeb) {
      await (api ?? buildDefaultApiClient()).postJson(
        'announcements/subscribe',
        <String, dynamic>{'subscribe': subscribe},
      );
    } else if (subscribe) {
      await (nativeSubscribe ?? FirebaseMessaging.instance.subscribeToTopic)(
        kAnnouncementsTopic,
      );
    } else {
      await (nativeUnsubscribe ??
          FirebaseMessaging.instance.unsubscribeFromTopic)(
        kAnnouncementsTopic,
      );
    }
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
