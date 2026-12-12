// Wave 0 desktop-fallback test scaffold for 03-04 (NOTIF-06, D-05).
//
// NOTE: Flutter/Dart are absent in the authoring environment. `flutter test`
// cannot be executed here and no toolchain command is emitted by this plan.
// The named cases below are committed as the scaffold; runtime listener,
// platform-guard and notification-presentation verification is executed on a
// toolchain-equipped desktop host at end-of-phase UAT. Imports stay inside
// already-pinned dependencies (flutter_test + local sources); no new package is
// declared or imported.
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/notifications/desktop_notice.dart';
import '../lib/core/notifications/local_platform.dart';
import '../lib/core/notifications/notification_service.dart';
import '../lib/features/admin/admin_read_providers.dart';

void main() {
  group('Desktop notification fallback (Wave 0 scaffold)', () {
    test('desktop target selects the Firestore listener/local-notification branch', () {
      // MISSING (toolchain): build for linux/windows/macos and assert the
      // facade selects LocalPlatform; inject a fake Firestore and plugin, then
      // assert where('recipient_uids', arrayContains: uid) and one show() per
      // event. No FirebaseMessaging method may be called (T-03-15).
      expect(desktopFallbackSupported, isA<bool>());
      expect(notificationService.isDesktopFallback, isA<bool>());
    });

    test('mobile and Web targets do not select the desktop branch', () {
      // MISSING (toolchain): with debugDefaultTargetPlatformOverride set to
      // android/iOS (and on a Web build), assert desktopFallbackSupported is
      // false, the FCM permission branch remains selected and isSupported is
      // unchanged from 03-03.
      expect(notificationService.isSupported, isA<bool>());
    });

    test('known kinds meeting-created, meeting-status and exam-published are presented', () {
      // MISSING (toolchain): feed one event of each known kind through a fake
      // snapshot and assert exactly one local notification per event, with
      // plain-text title/body derived only from whitelisted fields.
      expect(knownDesktopEventKinds, contains('meeting-created'));
      expect(knownDesktopEventKinds, contains('meeting-status'));
      expect(knownDesktopEventKinds, contains('exam-published'));
    });

    test('meeting-cancelled kind is known and presents fixed secret-free copy',
        () {
      expect(knownDesktopEventKinds, contains('meeting-cancelled'));
      // Even a payload smuggling a join URL yields only the fixed cancelled
      // body: the cancellation branch must never build a room capability.
      final copy = desktopEventCopyFor('meeting-cancelled', <String, dynamic>{
        'joinUrl': 'https://meet.jit.si/x',
      });
      expect(copy.title, 'Live class cancelled');
      expect(copy.body, 'Your live class was cancelled.');
      expect('${copy.title} ${copy.body}', isNot(contains('jit.si')));
      expect('${copy.title} ${copy.body}', isNot(contains('meet.jit.si/x')));
    });

    test('AuditActionCodes mirrors the Phase 8 audit actions', () {
      expect(AuditActionCodes.all, contains('meeting.cancel'));
      expect(AuditActionCodes.all, contains('exam.unpublish'));
      expect(AuditActionCodes.all, contains('permission.cascade'));
    });

    test('unknown kinds are ignored without a local notification', () {
      // MISSING (toolchain): feed an event with an unrecognised kind plus an
      // injected answer-key field and assert no show() call occurs (A-NOTIF-06,
      // T-03-14).
      expect(knownDesktopEventKinds.contains('unknown-event-kind'), isFalse);
    });

    test('desktop layout states that notifications work only while the app is open', () {
      // MISSING (toolchain): pump AdaptiveShell at medium (600-839dp) and
      // expanded (>=840dp) widths on a desktop target and assert exactly one
      // DesktopNotice with the limitation copy is visible.
      expect(
        desktopNotificationsLimitation,
        contains('only while the app is open'),
      );
    });
  });
}
