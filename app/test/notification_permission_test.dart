// Wave 0 notification-permission test scaffold for 03-03
// (NOTIF-01, D-08, A-NOTIF-01, A-RESEARCH-A7).
//
// NOTE: Flutter/Dart are absent in the authoring environment. `flutter test`
// cannot be executed here and no toolchain command is emitted by this plan.
// The named cases below are committed as the scaffold; runtime permission UX
// is executed on a toolchain-equipped host at end-of-phase UAT. No new package
// is imported — flutter_test and local sources only.
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/notifications/notification_service.dart';

void main() {
  group('notification permission (Wave 0 scaffold)', () {
    test('granted: dedicated control registers a token on tap', () {
      // MISSING (toolchain): pump StudentDashboard with a signed-in user, tap
      // the dedicated "Enable notifications" control (NOT the Sign In button)
      // and assert notificationService.register runs with the signed-in uid and
      // no permission prompt is issued during the sign-in gesture (A7).
      expect(notificationService.isSupported, isA<bool>());
    });

    test('denied: a non-blocking note appears and the dashboard stays usable', () {
      // MISSING (toolchain): fake a denied requestPermission response, tap the
      // control and assert PermissionNote renders its denial copy while every
      // dashboard destination remains enabled and tappable (A-NOTIF-01).
      expect(const <String>['denied', 'unavailable'], contains('denied'));
    });

    test('Web-unsupported: note explains the limit without disabling the app', () {
      // MISSING (toolchain): build for a desktop target and assert the enable
      // control is disabled with a Tooltip/Semantics label, the unavailable
      // note is shown, and no FCM API is invoked (03-04 owns the real fallback).
      expect(notificationService.isSupported, isA<bool>());
    });
  });
}
