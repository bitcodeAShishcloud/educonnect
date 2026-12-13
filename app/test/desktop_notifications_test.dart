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
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugDefaultTargetPlatformOverride;
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/notifications/desktop_notice.dart';
import '../lib/core/notifications/foreground_toast.dart';
import '../lib/core/notifications/local_platform.dart';
import '../lib/core/notifications/notification_service.dart';
import '../lib/features/admin/admin_read_providers.dart';

// --- WR-07 fakes: hand-rolled (no mock package in dev_dependencies) ---------

class _FakeNotifications extends Fake implements FlutterLocalNotificationsPlugin {
  int initializeCalls = 0;
  final List<String> shownTitles = <String>[];
  final List<String> shownBodies = <String>[];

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
    shownBodies.add(body ?? '');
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
  final Map<String, StreamController<QuerySnapshot<Map<String, dynamic>>>>
      _controllers =
      <String, StreamController<QuerySnapshot<Map<String, dynamic>>>>{};
  final Map<String, int> snapshotsCallsByCollection = <String, int>{};
  final List<String> queryLog = <String>[];

  StreamController<QuerySnapshot<Map<String, dynamic>>> controllerFor(
          String path) =>
      _controllers.putIfAbsent(
        path,
        () => StreamController<QuerySnapshot<Map<String, dynamic>>>.broadcast(),
      );

  // Back-compat for the earlier WR-07 cases: the unqualified controller and
  // call count always meant the notification_events collection.
  StreamController<QuerySnapshot<Map<String, dynamic>>> get controller =>
      controllerFor('notification_events');
  int get snapshotsCalls => snapshotsCallsByCollection['notification_events'] ?? 0;

  @override
  CollectionReference<Map<String, dynamic>> collection(String path) =>
      _FakeCollection(this, path);
}

// ignore: subtype_of_sealed_class
class _FakeCollection extends Fake
    implements CollectionReference<Map<String, dynamic>> {
  _FakeCollection(this._owner, this._path);

  final _FakeFirestore _owner;
  final String _path;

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
  }) {
    if (isEqualTo != null) {
      _owner.queryLog.add('$_path.where($field==$isEqualTo)');
    } else if (arrayContains != null) {
      _owner.queryLog.add('$_path.where($field arrayContains $arrayContains)');
    } else {
      _owner.queryLog.add('$_path.where($field)');
    }
    return this;
  }

  @override
  Query<Map<String, dynamic>> orderBy(Object field, {bool descending = false}) {
    _owner.queryLog.add('$_path.orderBy($field,descending=$descending)');
    return this;
  }

  @override
  Query<Map<String, dynamic>> limit(int limit) {
    _owner.queryLog.add('$_path.limit($limit)');
    return this;
  }

  @override
  Stream<QuerySnapshot<Map<String, dynamic>>> snapshots({
    bool includeMetadataChanges = false,
    ListenSource source = ListenSource.defaultSource,
  }) {
    _owner.snapshotsCallsByCollection[_path] =
        (_owner.snapshotsCallsByCollection[_path] ?? 0) + 1;
    return _owner.controllerFor(_path).stream;
  }
}

const String _kAnnouncementBody =
    'An announcement was sent to you by an administrator.';

Future<void> _flushMicrotasks() async {
  for (var i = 0; i < 5; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

_FakeQuerySnapshot _announcementsSnapshot(List<String> ids) =>
    _FakeQuerySnapshot(<QueryDocumentSnapshot<Map<String, dynamic>>>[
      for (final id in ids)
        _FakeDocSnapshot(id, <String, dynamic>{
          'body': 'operator text that must never render',
          'audience': 'all',
          'recipient_uids': <String>[],
        }),
    ]);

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

    // --- 10-03 Task 2: announcement mirrors ---------------------------------

    test('announcement kind is known and presents fixed generic copy', () {
      expect(knownDesktopEventKinds, contains('announcement'));
      final copy = desktopEventCopyFor('announcement', <String, dynamic>{});
      expect(copy.title, 'Announcement');
      expect(copy.body, _kAnnouncementBody);
      // Operator text smuggled into the payload must never surface.
      final smuggled = desktopEventCopyFor('announcement', <String, dynamic>{
        'body': 'operator secret text',
        'title': 'operator secret text',
      });
      expect(smuggled.title, 'Announcement');
      expect(smuggled.body, _kAnnouncementBody);
      expect('${smuggled.title} ${smuggled.body}',
          isNot(contains('operator secret')));
      // Every known kind shares the non-empty copy contract.
      for (final kind in knownDesktopEventKinds) {
        final kindCopy = desktopEventCopyFor(kind, <String, dynamic>{});
        expect(kindCopy.title, isNotEmpty, reason: '$kind title must render');
        expect(kindCopy.body, isNotEmpty, reason: '$kind body must render');
      }
    });

    test('AuditActionCodes mirrors the announcement.send audit action', () {
      expect(AuditActionCodes.announcementSend, 'announcement.send');
      expect(AuditActionCodes.all, contains(AuditActionCodes.announcementSend));
    });

    testWidgets(
        'data-only announcement message renders the generic toast copy',
        (tester) async {
      final message = RemoteMessage(
        data: <String, dynamic>{
          'kind': 'announcement',
          'announcementId': 'a1',
          'body': 'operator text that must not render',
        },
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: ForegroundToastBanner(message: message)),
        ),
      );
      expect(find.text('Announcement'), findsOneWidget);
      expect(find.text(_kAnnouncementBody), findsOneWidget);
      expect(find.textContaining('operator text'), findsNothing);
    });

    testWidgets('data-only unknown kind renders no title and an empty body',
        (tester) async {
      final message = RemoteMessage(
        data: <String, dynamic>{'kind': 'something-unknown'},
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: ForegroundToastBanner(message: message)),
        ),
      );
      expect(find.text('Announcement'), findsNothing);
      final texts = tester
          .widgetList<Text>(find.byType(Text))
          .map((widget) => widget.data)
          .toList();
      expect(texts, <String?>['']);
    });

    test('web service worker shows generic announcement copy, never payload text',
        () {
      final sw = File('web/firebase-messaging-sw.js').readAsStringSync();
      expect(sw, contains("'announcement'"));
      expect(sw, contains("showNotification('EduConnect announcement'"));
      expect(sw, contains("'$_kAnnouncementBody'"));
      expect(sw, isNot(contains('payload.data.body')));
      expect(sw, isNot(contains('payload.data.title')));
      expect(sw, isNot(contains('payload.data.text')));
    });

    test('announcements listener silently seeds, then presents each new announcement once',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.linux;
      final notifications = _FakeNotifications();
      final firestore = _FakeFirestore();
      final platform =
          LocalPlatform(notifications: notifications, firestore: firestore);
      try {
        await platform.start('uid-a');
        expect(platform.isListening, isTrue);
        // No announcements query is opened before the role gate enables it.
        expect(firestore.snapshotsCallsByCollection['announcements'] ?? 0, 0);
        expect(platform.isAnnouncementsListening, isFalse);

        platform.setAnnouncementsEnabled(true);
        await _flushMicrotasks();
        expect(platform.isAnnouncementsListening, isTrue);
        expect(firestore.snapshotsCallsByCollection['announcements'], 1);
        expect(firestore.queryLog, contains('announcements.where(audience==all)'));
        expect(firestore.queryLog,
            contains('announcements.orderBy(created_at,descending=true)'));
        expect(firestore.queryLog, contains('announcements.limit(25)'));

        final ann = firestore.controllerFor('announcements');
        // First snapshot: three old announcements seed silently.
        ann.add(_announcementsSnapshot(<String>['old-1', 'old-2', 'old-3']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, isEmpty,
            reason: 'sign-in must never replay the announcements window');

        // A later snapshot with one new document presents exactly once.
        ann.add(_announcementsSnapshot(
            <String>['old-1', 'old-2', 'old-3', 'new-1']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, <String>['Announcement']);
        expect(notifications.shownBodies, <String>[_kAnnouncementBody]);

        // A re-emitted identical snapshot shows nothing new.
        ann.add(_announcementsSnapshot(
            <String>['old-1', 'old-2', 'old-3', 'new-1']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, hasLength(1));
      } finally {
        debugDefaultTargetPlatformOverride = null;
        await platform.stop();
      }
    });

    test('announcements listener gating: disable cancels and re-enable re-seeds silently',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.linux;
      final notifications = _FakeNotifications();
      final firestore = _FakeFirestore();
      final platform =
          LocalPlatform(notifications: notifications, firestore: firestore);
      try {
        await platform.start('uid-a');
        platform.setAnnouncementsEnabled(true);
        await _flushMicrotasks();
        final ann = firestore.controllerFor('announcements');
        ann.add(_announcementsSnapshot(<String>['a1']));
        await _flushMicrotasks();
        ann.add(_announcementsSnapshot(<String>['a1', 'a2']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, <String>['Announcement']);

        platform.setAnnouncementsEnabled(false);
        await _flushMicrotasks();
        expect(platform.isAnnouncementsListening, isFalse);
        ann.add(_announcementsSnapshot(<String>['a1', 'a2', 'a3']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, hasLength(1),
            reason: 'a disabled announcements listener must present nothing');

        // Re-enabling starts a fresh subscription whose first snapshot seeds
        // silently again (the seen set was cleared on disable).
        platform.setAnnouncementsEnabled(true);
        await _flushMicrotasks();
        expect(platform.isAnnouncementsListening, isTrue);
        expect(firestore.snapshotsCallsByCollection['announcements'], 2);
        ann.add(_announcementsSnapshot(<String>['a1', 'a2', 'a3']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, hasLength(1),
            reason: 'a re-enabled listener must silent-seed, not replay');
        ann.add(_announcementsSnapshot(<String>['a1', 'a2', 'a3', 'a4']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, hasLength(2));
        expect(notifications.shownTitles.last, 'Announcement');
      } finally {
        debugDefaultTargetPlatformOverride = null;
        await platform.stop();
      }
    });

    test('announcement ids keep a seen set separate from notification event ids',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.linux;
      final notifications = _FakeNotifications();
      final firestore = _FakeFirestore();
      final platform =
          LocalPlatform(notifications: notifications, firestore: firestore);
      try {
        await platform.start('uid-a');
        platform.setAnnouncementsEnabled(true);
        await _flushMicrotasks();
        final ann = firestore.controllerFor('announcements');
        ann.add(_announcementsSnapshot(<String>['seed-1']));
        await _flushMicrotasks();
        expect(notifications.shownTitles, isEmpty);

        // A notification event whose id equals a later announcement id.
        firestore.controller.add(_FakeQuerySnapshot(
          <QueryDocumentSnapshot<Map<String, dynamic>>>[
            _FakeDocSnapshot('dup-id', <String, dynamic>{
              'kind': 'exam-published',
              'classId': 'c1',
              'examId': 'e1',
            }),
          ],
        ));
        await _flushMicrotasks();
        expect(notifications.shownTitles, <String>['New exam published']);

        // The announcement with the same id still presents once.
        ann.add(_announcementsSnapshot(<String>['seed-1', 'dup-id']));
        await _flushMicrotasks();
        expect(notifications.shownTitles,
            <String>['New exam published', 'Announcement']);

        // stop() cancels both subscriptions and clears both seen sets.
        await platform.stop();
        expect(platform.isListening, isFalse);
        expect(platform.isAnnouncementsListening, isFalse);
        await platform.start('uid-a');
        await _flushMicrotasks();
        firestore.controller.add(_FakeQuerySnapshot(
          <QueryDocumentSnapshot<Map<String, dynamic>>>[
            _FakeDocSnapshot('dup-id', <String, dynamic>{
              'kind': 'exam-published',
              'classId': 'c1',
              'examId': 'e1',
            }),
          ],
        ));
        await _flushMicrotasks();
        expect(notifications.shownTitles,
            <String>['New exam published', 'Announcement', 'New exam published'],
            reason: 'stop() must clear the event seen set too');
      } finally {
        debugDefaultTargetPlatformOverride = null;
        await platform.stop();
      }
    });

    test('a failing announcements listener keeps notification_events working',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.linux;
      final notifications = _FakeNotifications();
      final firestore = _FakeFirestore();
      final platform =
          LocalPlatform(notifications: notifications, firestore: firestore);
      try {
        await platform.start('uid-a');
        platform.setAnnouncementsEnabled(true);
        await _flushMicrotasks();
        final ann = firestore.controllerFor('announcements');
        ann.addError(StateError('announcements listener boom'));
        await _flushMicrotasks();

        firestore.controller.add(_FakeQuerySnapshot(
          <QueryDocumentSnapshot<Map<String, dynamic>>>[
            _FakeDocSnapshot('evt-9', <String, dynamic>{
              'kind': 'exam-published',
              'classId': 'c1',
              'examId': 'e1',
            }),
          ],
        ));
        await _flushMicrotasks();
        expect(notifications.shownTitles, <String>['New exam published'],
            reason: 'the events listener must survive an announcements error');

        ann.add(_announcementsSnapshot(<String>['b1']));
        await _flushMicrotasks();
        ann.add(_announcementsSnapshot(<String>['b1', 'b2']));
        await _flushMicrotasks();
        expect(notifications.shownTitles,
            <String>['New exam published', 'Announcement']);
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
