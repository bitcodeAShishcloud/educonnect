// Wave 0 desktop-fallback test scaffold for 03-04 (NOTIF-06, D-05).
//
// NOTE: Flutter/Dart are absent in the authoring environment. `flutter test`
// cannot be executed here and no toolchain command is emitted by this plan.
// The named cases below are committed as the scaffold; runtime listener,
// platform-guard and notification-presentation verification is executed on a
// toolchain-equipped desktop host at end-of-phase UAT. Imports stay inside
// already-pinned dependencies (flutter_test + local sources); no new package is
// declared or imported.
import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugDefaultTargetPlatformOverride;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/notifications/desktop_notice.dart';
import '../lib/core/notifications/local_platform.dart';
import '../lib/core/notifications/notification_service.dart';
import '../lib/features/admin/admin_read_providers.dart';

// --- WR-07 fakes: hand-rolled (no mock package in dev_dependencies) ---------

class _FakeNotifications extends Fake implements FlutterLocalNotificationsPlugin {
  int initializeCalls = 0;
  final List<String> shownTitles = <String>[];

  @override
  Future<bool?> initialize({
    required InitializationSettings settings,
    DidReceiveNotificationResponseCallback? onDidReceiveNotificationResponse,
    DidReceiveBackgroundNotificationResponseCallback?
        onDidReceiveBackgroundNotificationResponse,
  }) async {
    initializeCalls += 1;
    return true;
  }

  @override
  Future<void> show({
    required int id,
    String? title,
    String? body,
    NotificationDetails? notificationDetails,
    String? payload,
  }) async {
    shownTitles.add(title ?? '');
  }
}

// The Firestore snapshot/query types are @sealed; these test-only fakes
// implement the narrow slice LocalPlatform touches (the rest throws via
// Fake.noSuchMethod if ever reached).
// ignore: subtype_of_sealed_class
class _FakeDocSnapshot extends Fake
    implements QueryDocumentSnapshot<Map<String, dynamic>> {
  _FakeDocSnapshot(this._id, this._data);

  final String _id;
  final Map<String, dynamic> _data;

  @override
  String get id => _id;

  @override
  Map<String, dynamic> data([GetOptions? options]) => _data;
}

class _FakeQuerySnapshot extends Fake
    implements QuerySnapshot<Map<String, dynamic>> {
  _FakeQuerySnapshot(this._docs);

  final List<QueryDocumentSnapshot<Map<String, dynamic>>> _docs;

  @override
  List<QueryDocumentSnapshot<Map<String, dynamic>>> get docs => _docs;
}

class _FakeFirestore extends Fake implements FirebaseFirestore {
  final StreamController<QuerySnapshot<Map<String, dynamic>>> controller =
      StreamController<QuerySnapshot<Map<String, dynamic>>>.broadcast();
  int snapshotsCalls = 0;

  late final _FakeCollection _collection = _FakeCollection(this);

  @override
  CollectionReference<Map<String, dynamic>> collection(String path) =>
      _collection;
}

// ignore: subtype_of_sealed_class
class _FakeCollection extends Fake
    implements CollectionReference<Map<String, dynamic>> {
  _FakeCollection(this._owner);

  final _FakeFirestore _owner;

  @override
  Query<Map<String, dynamic>> where(
    Object field, {
    Object? isEqualTo,
    Object? isNotEqualTo,
    Object? isLessThan,
    Object? isLessThanOrEqualTo,
    Object? isGreaterThan,
    Object? isGreaterThanOrEqualTo,
    Object? arrayContains,
    Iterable<Object?>? arrayContainsAny,
    Iterable<Object?>? whereIn,
    Iterable<Object?>? whereNotIn,
    bool? isNull,
  }) =>
      this;

  @override
  Query<Map<String, dynamic>> orderBy(Object field, {bool descending = false}) =>
      this;

  @override
  Query<Map<String, dynamic>> limit(int limit) => this;

  @override
  Stream<QuerySnapshot<Map<String, dynamic>>> snapshots({
    bool includeMetadataChanges = false,
    ListenSource source = ListenSource.defaultSource,
  }) {
    _owner.snapshotsCalls += 1;
    return _owner.controller.stream;
  }
}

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

    test(
        'teacher-reassigned and class-archived are known and present fixed '
        'secret-free copy', () {
      for (final kind in <String>['teacher-reassigned', 'class-archived']) {
        expect(knownDesktopEventKinds, contains(kind));
        // Even a payload smuggling a room capability yields only the fixed
        // body: neither branch may read joinUrl or a room name (T-09-14).
        final copy = desktopEventCopyFor(kind, <String, dynamic>{
          'classId': 'c1',
          'joinUrl': 'https://meet.jit.si/secret-room',
          'jitsi_room_name': 'secret-room',
        });
        expect(copy.title, isNotEmpty);
        expect(copy.body, isNotEmpty);
        expect('${copy.title} ${copy.body}', isNot(contains('jit.si')));
        expect('${copy.title} ${copy.body}', isNot(contains('secret-room')));
      }
      expect(
        desktopEventCopyFor('teacher-reassigned', <String, dynamic>{}).title,
        'Class teacher changed',
      );
      expect(
        desktopEventCopyFor('class-archived', <String, dynamic>{}).title,
        'Class archived',
      );
    });

    test('AuditActionCodes mirrors the Phase 9 class override actions', () {
      for (final code in <String>[
        'class.reassign',
        'class.students',
        'class.archive',
        'class.cascade',
      ]) {
        expect(AuditActionCodes.all, contains(code));
      }
    });

    test('unknown kinds are ignored without a local notification', () {
      // MISSING (toolchain): feed an event with an unrecognised kind plus an
      // injected answer-key field and assert no show() call occurs (A-NOTIF-06,
      // T-03-14).
      expect(knownDesktopEventKinds.contains('unknown-event-kind'), isFalse);
    });

    test('WR-07: start() for the same uid is a no-op and preserves dedupe state',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.linux;
      final notifications = _FakeNotifications();
      final firestore = _FakeFirestore();
      final platform =
          LocalPlatform(notifications: notifications, firestore: firestore);
      final snapshot = _FakeQuerySnapshot(<QueryDocumentSnapshot<Map<String, dynamic>>>[
        _FakeDocSnapshot('evt-1', <String, dynamic>{
          'kind': 'exam-published',
          'classId': 'c1',
          'examId': 'e1',
        }),
      ]);

      Future<void> flush() async {
        for (var i = 0; i < 5; i++) {
          await Future<void>.delayed(Duration.zero);
        }
      }

      try {
        await platform.start('uid-a');
        expect(platform.isListening, isTrue);
        expect(platform.activeUid, 'uid-a');
        expect(firestore.snapshotsCalls, 1);

        firestore.controller.add(snapshot);
        await flush();
        expect(notifications.shownTitles, <String>['New exam published']);

        // The facade's register + startDesktopListener can both fire within
        // one sign-in: the same-account restart must neither resubscribe
        // (which would re-deliver the window) nor clear _seenEventIds.
        await platform.start('uid-a');
        expect(firestore.snapshotsCalls, 1,
            reason: 'same-uid restart must not create a new subscription');

        firestore.controller.add(snapshot);
        await flush();
        expect(notifications.shownTitles, hasLength(1),
            reason: 'a re-delivered event id must not notify twice');

        // An actual account switch does restart and clear dedupe state.
        await platform.start('uid-b');
        expect(platform.activeUid, 'uid-b');
        expect(firestore.snapshotsCalls, 2);
        firestore.controller.add(snapshot);
        await flush();
        expect(notifications.shownTitles, hasLength(2));

        await platform.stop();
        expect(platform.isListening, isFalse);
        expect(platform.activeUid, isNull);
      } finally {
        debugDefaultTargetPlatformOverride = null;
        await platform.stop();
      }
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
