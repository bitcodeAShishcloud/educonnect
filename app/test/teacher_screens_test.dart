// 04-06 Task 1 (TDD RED): teacher roster ownership, meeting scheduling with a
// server-only room name, and the Start class status PATCH that fires the second
// push. No Firebase, network or credentials — providers and the http client are
// injected with fakes.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/permissions/permission_keys.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/dashboard/teacher_dashboard.dart';
import 'package:educonnect/features/teacher/meetings_screen.dart';
import 'package:educonnect/features/teacher/roster_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _Recorded {
  _Recorded(this.method, this.path, this.body);

  final String method;
  final String path;
  final String? body;
}

class _StubClient extends http.BaseClient {
  _StubClient({
    this.getStatus = 200,
    this.getBody = '[]',
    this.postStatus = 200,
    this.postBody = '{}',
    this.patchStatus = 200,
    this.patchBody = '{}',
  });

  final int getStatus;
  final String getBody;
  final int postStatus;
  final String postBody;
  final int patchStatus;
  final String patchBody;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));

    var status = 200;
    var payload = '[]';
    if (request.method == 'GET') {
      status = getStatus;
      payload = getBody;
    } else if (request.method == 'POST') {
      status = postStatus;
      payload = postBody;
    } else if (request.method == 'PATCH') {
      status = patchStatus;
      payload = patchBody;
    }
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

const Caller _grantedCaller = Caller(
  uid: 't1',
  role: 'teacher',
  permissions: <String, bool>{
    PermissionKeys.scheduleClasses: true,
    PermissionKeys.createExams: true,
  },
);

Future<_StubClient> pumpTeacher(
  WidgetTester tester,
  Widget child, {
  String uid = 't1',
  int section = 0,
  List<TeacherClass> classes = const <TeacherClass>[],
  List<TeacherMeeting> meetings = const <TeacherMeeting>[],
  _StubClient? client,
  bool overrideClasses = true,
  String? getBody,
}) async {
  final stub = client ??
      _StubClient(getBody: getBody ?? jsonEncode(<Object?>[]));
  await tester.pumpWidget(
    ProviderScope(
      // A fresh container per pump: Riverpod otherwise preserves overrides
      // from the first scope when the tree shape is unchanged.
      key: UniqueKey(),
      overrides: [
        apiClientProvider.overrideWithValue(
          ApiClient(
            baseUrl: 'http://localhost:5001',
            httpClient: stub,
            getIdToken: () async => 'test-token',
          ),
        ),
        teacherUidProvider.overrideWithValue(uid),
        if (overrideClasses)
          teacherClassesProvider.overrideWithValue(AsyncValue.data(classes)),
        teacherMeetingsProvider.overrideWithValue(AsyncValue.data(meetings)),
        callerProvider.overrideWithValue(AsyncValue.data(_grantedCaller)),
        roleSectionProvider.overrideWith((ref) => section),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: Scaffold(body: child),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return stub;
}

final TeacherClass ownedClass = TeacherClass(
  classId: 'c1',
  batchName: 'Batch A',
  teacherId: 't1',
  studentIds: <String>['s1', 's2'],
);

final TeacherClass otherClass = TeacherClass(
  classId: 'c2',
  batchName: 'Batch B',
  teacherId: 't2',
  studentIds: <String>['s3'],
);

final TeacherMeeting scheduledMeeting = TeacherMeeting(
  meetingId: 'm1',
  classId: 'c1',
  title: 'Algebra',
  scheduledTime: 1800000000000,
  roomName: 'ec-secret-room',
  joinUrl: 'https://meet.jit.si/ec-secret-room',
  status: 'scheduled',
);

ProviderContainer _classesContainer(
  _StubClient stub, {
  String? uid = 't1',
}) {
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(
        ApiClient(
          baseUrl: 'http://localhost:5001',
          httpClient: stub,
          getIdToken: () async => 'test-token',
        ),
      ),
      teacherUidProvider.overrideWithValue(uid),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('statusChipLabel maps cancelled to cancelled, never the scheduled default',
      () {
    expect(statusChipLabel('cancelled'), 'cancelled');
    expect(statusChipLabel('scheduled'), 'scheduled');
    expect(statusChipLabel('ongoing'), 'live');
    expect(statusChipLabel('ended'), 'ended');
  });

  testWidgets('roster lists only classes owned by the signed-in teacher',
      (tester) async {
    await pumpTeacher(
      tester,
      const RosterScreen(),
      classes: <TeacherClass>[ownedClass, otherClass],
    );

    expect(find.text('Batch A'), findsOneWidget);
    expect(find.text('Batch B'), findsNothing);
    expect(find.textContaining('s1'), findsWidgets);
  });

  test('TeacherClass parses archived_at defensively', () {
    final archived = TeacherClass.fromJson(<String, dynamic>{
      'class_id': 'c9',
      'batch_name': 'Archived batch',
      'teacher_id': 't1',
      'student_ids': <String>['s1'],
      'archived_at': '2026-12-12T10:00:00.000Z',
    });
    expect(archived.isArchived, isTrue);
    final active = TeacherClass.fromJson(<String, dynamic>{
      'class_id': 'c1',
      'batch_name': 'Active batch',
      'teacher_id': 't1',
    });
    expect(active.isArchived, isFalse);
  });

  testWidgets(
      'an archived class shows the Archived chip and read-only reason with no '
      'live action', (tester) async {
    final archived = TeacherClass(
      classId: 'c9',
      batchName: 'Archived batch',
      teacherId: 't1',
      studentIds: <String>['s1'],
      archivedAt: DateTime.utc(2026, 12, 12),
    );
    await pumpTeacher(
      tester,
      const RosterScreen(),
      classes: <TeacherClass>[ownedClass, archived],
    );

    expect(find.text('Batch A'), findsOneWidget);
    expect(find.text('Archived batch'), findsOneWidget);
    expect(find.text('Archived'), findsOneWidget);
    expect(find.text(kArchivedClassReason), findsOneWidget);
    // The archived class offers no schedule/join/start affordance.
    expect(find.byType(FilledButton), findsNothing);
    expect(find.byType(TextButton), findsNothing);
  });

  test('teacherClassesProvider fetches GET teacher/classes and parses the bare array',
      () async {
    final stub = _StubClient(
      getBody: jsonEncode(<Object?>[
        <String, dynamic>{
          'class_id': 'c1',
          'batch_name': 'Batch A',
          'teacher_id': 't1',
          'student_ids': <String>['s1', 's2'],
          'archived_at': null,
        },
        <String, dynamic>{
          'class_id': 'c9',
          'batch_name': 'Archived batch',
          'teacher_id': 't1',
          'student_ids': <String>[],
          'archived_at': <String, dynamic>{
            '_seconds': 1797069600,
            '_nanoseconds': 0,
          },
        },
      ]),
    );
    final container = _classesContainer(stub);
    final classes = await container.read(teacherClassesProvider.future);

    expect(classes, hasLength(2));
    expect(classes[0].classId, 'c1');
    expect(classes[0].batchName, 'Batch A');
    expect(classes[0].teacherId, 't1');
    expect(classes[0].studentIds, <String>['s1', 's2']);
    expect(classes[0].isArchived, isFalse);
    expect(classes[1].isArchived, isTrue);
    expect(
      stub.requests
          .where((r) => r.method == 'GET' && r.path == '/api/teacher/classes'),
      hasLength(1),
    );
  });

  test('teacherClassesProvider returns [] without a request when uid is missing',
      () async {
    for (final uid in <String?>[null, '']) {
      final stub = _StubClient(getBody: '[]');
      final container = _classesContainer(stub, uid: uid);
      final classes = await container.read(teacherClassesProvider.future);
      expect(classes, isEmpty);
      expect(stub.requests, isEmpty, reason: 'no request for uid=$uid');
    }
  });

  test('teacherClassesProvider maps malformed bodies to ApiException INVALID_RESPONSE',
      () async {
    for (final body in <String>[
      '{"classes":[]}',
      '["not-a-map"]',
      '[{"class_id":42}]',
      '{not-json',
    ]) {
      final stub = _StubClient(getBody: body);
      final container = _classesContainer(stub);
      await expectLater(
        container.read(teacherClassesProvider.future),
        throwsA(
          isA<ApiException>()
              .having((e) => e.statusCode, 'statusCode', 502)
              .having((e) => e.code, 'code', 'INVALID_RESPONSE'),
        ),
        reason: 'body: $body',
      );
    }
  });

  test('teacherClassesProvider does not auto-retry a malformed response',
      () async {
    final stub = _StubClient(getBody: '{"classes":[]}');
    final container = _classesContainer(stub);
    final subscription = container.listen(teacherClassesProvider, (_, __) {});
    addTearDown(subscription.close);
    await expectLater(
      container.read(teacherClassesProvider.future),
      throwsA(isA<ApiException>()),
    );
    await Future<void>.delayed(const Duration(milliseconds: 350));
    expect(
      stub.requests
          .where((r) => r.method == 'GET' && r.path == '/api/teacher/classes'),
      hasLength(1),
    );
  });

  testWidgets(
      'roster loads classes from GET teacher/classes through the real provider',
      (tester) async {
    final stub = await pumpTeacher(
      tester,
      const RosterScreen(),
      overrideClasses: false,
      getBody: jsonEncode(<Object?>[
        <String, dynamic>{
          'class_id': 'c1',
          'batch_name': 'Batch A',
          'teacher_id': 't1',
          'student_ids': <String>['s1', 's2'],
          'archived_at': null,
        },
        <String, dynamic>{
          'class_id': 'c2',
          'batch_name': 'Batch B',
          'teacher_id': 't2',
          'student_ids': <String>['s3'],
        },
      ]),
    );

    expect(find.text('Batch A'), findsOneWidget);
    expect(find.text('Batch B'), findsNothing);
    expect(
      stub.requests
          .where((r) => r.method == 'GET' && r.path == '/api/teacher/classes'),
      hasLength(1),
    );
  });

  testWidgets('roster error shows canonical copy and Retry re-requests once',
      (tester) async {
    final stub = _StubClient(
      getStatus: 500,
      getBody: jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{'code': 'INTERNAL', 'message': 'boom'},
      }),
    );
    await pumpTeacher(
      tester,
      const RosterScreen(),
      client: stub,
      overrideClasses: false,
    );
    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kTeacherRosterErrorCopy), findsOneWidget);
    final retry = find.widgetWithText(TextButton, 'Retry');
    expect(retry, findsOneWidget);
    expect(
      stub.requests
          .where((r) => r.method == 'GET' && r.path == '/api/teacher/classes'),
      hasLength(1),
    );

    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(
      stub.requests
          .where((r) => r.method == 'GET' && r.path == '/api/teacher/classes'),
      hasLength(2),
    );
  });

  testWidgets('empty roster renders the teacher-specific empty copy',
      (tester) async {
    await pumpTeacher(tester, const RosterScreen());

    expect(find.text(kTeacherRosterEmptyBody), findsOneWidget);
  });

  testWidgets('empty title or class disables Schedule Meeting with a reason',
      (tester) async {
    await pumpTeacher(tester, const MeetingsScreen(), classes: <TeacherClass>[ownedClass]);

    final button = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Schedule Meeting'),
    );
    expect(button.onPressed, isNull);
    expect(find.text(kScheduleDisabledReason), findsOneWidget);
  });

  testWidgets('WR-06: a cancelled meeting offers no End button, a scheduled one does',
      (tester) async {
    const cancelledMeeting = TeacherMeeting(
      meetingId: 'm9',
      classId: 'c1',
      title: 'Cancelled Algebra',
      scheduledTime: 1800000000000,
      roomName: '',
      joinUrl: '',
      status: 'cancelled',
    );
    await pumpTeacher(
      tester,
      const MeetingsScreen(),
      meetings: <TeacherMeeting>[scheduledMeeting, cancelledMeeting],
    );

    expect(find.text('cancelled'), findsOneWidget);
    expect(find.byKey(const Key('end-m9')), findsNothing,
        reason: 'the server always refuses a transition out of cancelled');
    expect(find.byKey(const Key('end-m1')), findsOneWidget);
  });

  testWidgets('schedule posts only allowed fields and renders the server room name',
      (tester) async {
    final stub = _StubClient(
      postBody: jsonEncode(<String, dynamic>{
        'meeting_id': 'm2',
        'class_id': 'c1',
        'title': 'Geometry',
        'scheduled_time': 1800000000000,
        'jitsi_room_name': 'ec-new-room',
        'join_url': 'https://meet.jit.si/ec-new-room',
        'status': 'scheduled',
      }),
    );
    await pumpTeacher(tester, const MeetingsScreen(), client: stub);

    await tester.enterText(find.byKey(const Key('meeting-title')), 'Geometry');
    await tester.enterText(find.byKey(const Key('meeting-class-id')), 'c1');
    await tester.ensureVisible(find.byKey(const Key('schedule-meeting')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('schedule-meeting')));
    await tester.pumpAndSettle();

    final posts = stub.requests
        .where((r) => r.method == 'POST' && r.path == '/api/teacher/meetings')
        .toList();
    expect(posts, hasLength(1));
    final body = jsonDecode(posts.single.body!) as Map<String, dynamic>;
    final keys = body.keys.toList()..sort();
    expect(keys, <String>['class_id', 'scheduled_time', 'title']);
    expect(keys.where((k) => k.toLowerCase().contains('room')), isEmpty);
    expect(find.text('Room: ec-new-room'), findsOneWidget);
  });

  testWidgets('Start class PATCHes ongoing and renders the live chip',
      (tester) async {
    final stub = _StubClient(
      patchBody: jsonEncode(<String, dynamic>{'meeting_id': 'm1', 'status': 'ongoing'}),
    );
    await pumpTeacher(
      tester,
      const MeetingsScreen(),
      meetings: <TeacherMeeting>[scheduledMeeting],
      client: stub,
    );

    await tester.tap(find.byKey(const Key('start-m1')));
    await tester.pumpAndSettle();

    final patches = stub.requests
        .where(
          (r) =>
              r.method == 'PATCH' &&
              r.path == '/api/teacher/meetings/m1/status',
        )
        .toList();
    expect(patches, hasLength(1));
    final body = jsonDecode(patches.single.body!) as Map<String, dynamic>;
    expect(body, <String, dynamic>{'status': 'ongoing'});
    expect(find.text('live'), findsOneWidget);
  });

  testWidgets('schedule failure keeps the draft and shows canonical error + Retry',
      (tester) async {
    final stub = _StubClient(
      postStatus: 500,
      postBody: jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{'code': 'INTERNAL', 'message': 'boom'},
      }),
    );
    await pumpTeacher(tester, const MeetingsScreen(), client: stub);

    await tester.enterText(find.byKey(const Key('meeting-title')), 'Draft title');
    await tester.enterText(find.byKey(const Key('meeting-class-id')), 'c1');
    await tester.ensureVisible(find.byKey(const Key('schedule-meeting')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('schedule-meeting')));
    await tester.pumpAndSettle();

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kTeacherMeetingsErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
    final titleField = tester.widget<TextField>(find.byKey(const Key('meeting-title')));
    expect(titleField.controller!.text, 'Draft title');
  });

  testWidgets(
      'a failed status change retries the status PATCH, never a new meeting',
      (tester) async {
    final stub = _StubClient(patchStatus: 500);
    await pumpTeacher(
      tester,
      const MeetingsScreen(),
      meetings: <TeacherMeeting>[scheduledMeeting],
      client: stub,
    );

    await tester.tap(find.byKey(const Key('start-m1')));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);

    await tester.tap(find.widgetWithText(TextButton, 'Retry'));
    await tester.pumpAndSettle();

    final patches = stub.requests
        .where(
          (r) =>
              r.method == 'PATCH' &&
              r.path == '/api/teacher/meetings/m1/status',
        )
        .toList();
    expect(patches, hasLength(2), reason: 'Retry must repeat the failed PATCH');
    expect(
      stub.requests.where((r) => r.method == 'POST'),
      isEmpty,
      reason: 'Retry must never schedule a duplicate meeting',
    );
  });

  testWidgets('teacher dashboard switches between meetings, exams and roster',
      (tester) async {
    await pumpTeacher(
      tester,
      const TeacherDashboard(),
      classes: <TeacherClass>[ownedClass],
      meetings: <TeacherMeeting>[scheduledMeeting],
    );
    expect(find.byType(MeetingsScreen), findsOneWidget);
    expect(find.text('Algebra'), findsOneWidget);

    await pumpTeacher(
      tester,
      const TeacherDashboard(),
      section: 2,
      classes: <TeacherClass>[ownedClass],
      meetings: <TeacherMeeting>[scheduledMeeting],
    );
    expect(find.byType(RosterScreen), findsOneWidget);
    expect(find.text('Batch A'), findsOneWidget);

    await pumpTeacher(
      tester,
      const TeacherDashboard(),
      section: 1,
      classes: <TeacherClass>[ownedClass],
      meetings: <TeacherMeeting>[scheduledMeeting],
    );
    expect(find.byType(MeetingsScreen), findsNothing);
    expect(find.byType(RosterScreen), findsNothing);
  });
}
