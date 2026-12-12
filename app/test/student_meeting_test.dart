// 04-10 Task 1 (TDD RED): authorized in-app Jitsi join. No Firebase, network,
// platform SDK or credentials — the HTTP client, join loader and platform are
// all injected. Every assertion below targets the planned behavior surface.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/auth/auth_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/dashboard/student_dashboard.dart';
import 'package:educonnect/features/student/home_screen.dart';
import 'package:educonnect/features/student/meeting_screen.dart';
import 'package:educonnect/features/video/jitsi_meeting_room.dart';
import 'package:educonnect/shared/widgets/permission_note.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

const String _room = 'ec-ServerGeneratedRoomSecret';
const String _url = 'https://meet.jit.si/ec-ServerGeneratedRoomSecret';

class _RecordingClient extends http.BaseClient {
  _RecordingClient(this.payload, {this.status = 200});

  final String payload;
  final int status;
  String? lastMethod;
  String? lastPath;
  String? lastBody;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    lastMethod = request.method;
    lastPath = request.url.path;
    lastBody = (request as http.Request).body;
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

ApiClient _apiClient(_RecordingClient client) => ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: client,
      getIdToken: () async => 'test-token',
    );

Future<void> _pumpMeeting(
  WidgetTester tester, {
  MeetingJoinLoader? loader,
  _RecordingClient? client,
  bool settle = true,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.theme,
      home: Scaffold(
        body: MeetingScreen(
          meetingId: 'm1',
          apiClient: _apiClient(client ?? _RecordingClient('{}')),
          loader: loader,
          platformOverride: TargetPlatform.linux,
          urlLauncher: (_) async => true,
        ),
      ),
    ),
  );
  // A never-completing loader keeps the overlay open; pump a single frame.
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
}

void main() {
  test('join GET carries only the meeting id and whitelists the room secret',
      () async {
    final client = _RecordingClient(jsonEncode(<String, dynamic>{
      'meeting_id': 'm1',
      'title': 'Algebra live',
      'jitsi_room_name': _room,
      'join_url': _url,
      // Malicious/enriched server fields must not survive the projection.
      'role': 'admin',
      'uid': 'victim',
      'answer_key': <int>[1],
    }));
    final info = await loadMeetingJoinInfo(_apiClient(client), 'm1');

    expect(client.lastMethod, 'GET');
    expect(client.lastPath, '/api/meetings/m1/join');
    expect(client.lastBody, isEmpty);
    expect(client.lastBody, isNot(contains('role')));
    expect(client.lastBody, isNot(contains('uid')));
    expect(info.roomName, _room);
    expect(info.joinUrl, _url);
    final encoded = jsonEncode(info.toJson());
    expect(encoded, isNot(contains('role')));
    expect(encoded, isNot(contains('uid')));
    expect(encoded, isNot(contains('answer_key')));
  });

  test('a 403 join response raises before any room projection', () async {
    final client = _RecordingClient(
      jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{
          'code': 'FORBIDDEN',
          'message': 'not a member of this meeting',
        },
      }),
      status: 403,
    );

    await expectLater(
      loadMeetingJoinInfo(_apiClient(client), 'm1'),
      throwsA(
        isA<ApiException>().having(
          (error) => error.statusCode,
          'status code',
          403,
        ),
      ),
    );
    expect(client.lastPath, '/api/meetings/m1/join');
  });

  testWidgets('authorized join hands the exact server room and URL to the facade',
      (tester) async {
    await _pumpMeeting(
      tester,
      loader: (id) async {
        expect(id, 'm1');
        return const MeetingJoinInfo(
          roomName: _room,
          joinUrl: _url,
          title: 'Algebra live',
        );
      },
    );

    final room = tester.widget<JitsiMeetingRoom>(find.byType(JitsiMeetingRoom));
    expect(room.roomName, _room);
    expect(room.joinUrl, _url);
    // The bearer secret is never rendered as text or logged to the UI.
    expect(find.text(_room), findsNothing);
    expect(find.text(_url), findsNothing);
    expect(find.text(kJitsiNoRecordingNotice), findsOneWidget);
  });

  testWidgets('a 403 renders fail-closed copy and no room data', (tester) async {
    await _pumpMeeting(
      tester,
      loader: (id) async => throw const ApiException(
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'not a member of this meeting',
      ),
    );

    expect(find.text(kMeetingAccessDeniedCopy), findsOneWidget);
    expect(find.byType(JitsiMeetingRoom), findsNothing);
    expect(find.text(_room), findsNothing);
    expect(find.text(_url), findsNothing);
  });

  testWidgets(
      'a 409 MEETING_CANCELLED renders fixed cancelled copy and no room',
      (tester) async {
    await _pumpMeeting(
      tester,
      loader: (id) async => throw const ApiException(
        statusCode: 409,
        code: 'MEETING_CANCELLED',
        message: 'this live class was cancelled',
      ),
    );

    expect(find.text('This live class was cancelled.'), findsOneWidget);
    expect(find.byType(JitsiMeetingRoom), findsNothing);
    expect(find.text(kMeetingAccessDeniedCopy), findsNothing);
    expect(find.byKey(const Key('meeting-rejoin')), findsNothing);
    expect(find.text(_room), findsNothing);
    expect(find.text(_url), findsNothing);
  });

  testWidgets('a generic join failure still offers Retry', (tester) async {
    await _pumpMeeting(
      tester,
      loader: (id) async => throw const ApiException(
        statusCode: 500,
        code: 'INTERNAL',
        message: 'boom',
      ),
    );

    expect(find.text(kMeetingLoadErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, kMeetingRetryLabel), findsOneWidget);
    expect(find.byType(JitsiMeetingRoom), findsNothing);
  });

  testWidgets('a connecting overlay with Cancel shows while join info loads',
      (tester) async {
    final completer = Completer<MeetingJoinInfo>();
    await _pumpMeeting(tester, loader: (id) => completer.future, settle: false);

    expect(find.byKey(const Key('meeting-connecting-overlay')), findsOneWidget);
    expect(find.text(kJitsiConnectingCopy), findsOneWidget);
    expect(find.text(kMeetingCancelLabel), findsOneWidget);
    expect(find.byType(JitsiMeetingRoom), findsNothing);

    await tester.tap(find.text(kMeetingCancelLabel));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('meeting-connecting-overlay')), findsNothing);
    expect(find.widgetWithText(FilledButton, kJoinClassLabel), findsOneWidget);

    // A cancelled load can never mount a room after it eventually resolves.
    completer.complete(
      const MeetingJoinInfo(roomName: _room, joinUrl: _url, title: 'Live'),
    );
    await tester.pumpAndSettle();
    expect(find.byType(JitsiMeetingRoom), findsNothing);
  });

  // ---- Task 2: Meetings section wiring -----------------------------------

  testWidgets('Meetings section shows upcoming meetings with a Join Class CTA',
      (tester) async {
    await _pumpDashboard(
      tester,
      source: _DashboardSource(
        meetings: <StudentMeetingInfo>[
          const StudentMeetingInfo(
              id: 'm1', title: 'Algebra live', status: 'scheduled'),
          const StudentMeetingInfo(
              id: 'm2', title: 'Geometry live', status: 'scheduled'),
        ],
      ),
    );

    expect(find.text('Algebra live'), findsOneWidget);
    expect(find.text('Geometry live'), findsOneWidget);
    expect(find.byKey(const Key('join-meeting-m1')), findsOneWidget);
    expect(find.byKey(const Key('join-meeting-m2')), findsOneWidget);
    expect(find.byKey(const Key('meetings-join-placeholder')), findsNothing);
    expect(find.byKey(const Key('student-meetings-placeholder')), findsNothing);
  });

  testWidgets('tapping Join Class opens the meeting screen for that meeting id',
      (tester) async {
    final opened = <String>[];
    await _pumpDashboard(
      tester,
      source: _DashboardSource(
        meetings: <StudentMeetingInfo>[
          const StudentMeetingInfo(
              id: 'm2', title: 'Geometry live', status: 'scheduled'),
        ],
      ),
      meetingScreenBuilder: (id) {
        opened.add(id);
        return KeyedSubtree(
          key: Key('meeting-screen-$id'),
          child: Text('opened $id'),
        );
      },
    );

    await tester.tap(find.byKey(const Key('join-meeting-m2')));
    await tester.pumpAndSettle();

    expect(opened, <String>['m2']);
    expect(find.byKey(const Key('meeting-screen-m2')), findsOneWidget);
  });

  test('the default meeting screen factory builds the authorized join surface',
      () {
    final api = _apiClient(_RecordingClient('{}'));
    final widget = StudentDashboard.buildMeetingScreen('m3', api);

    expect(widget, isA<MeetingScreen>());
    expect(widget.meetingId, 'm3');
    expect(widget.apiClient, same(api));
  });

  testWidgets('Classes and Exams still render and notification note stays',
      (tester) async {
    for (final section in <int>[0, 2]) {
      await _pumpDashboard(
        tester,
        section: section,
        source: _DashboardSource(
          classes: <StudentClassInfo>[
            const StudentClassInfo(
                id: 'c1', name: 'Maths 8A', teacherName: 'Ms Ada'),
          ],
          exams: <StudentExamInfo>[
            StudentExamInfo(
              examId: 'e1',
              title: 'Published exam',
              startTimeMillis: 1800000000000,
              durationMinutes: 30,
              totalMarks: 10,
              status: 'published',
            ),
          ],
        ),
      );

      expect(find.byType(StudentHomeScreen), findsOneWidget,
          reason: 'section $section');
      expect(find.text(kStudentClassesHeading), findsOneWidget,
          reason: 'section $section');
      expect(find.text(kStudentExamsHeading), findsOneWidget,
          reason: 'section $section');
      expect(find.byType(PermissionNote), findsOneWidget,
          reason: 'section $section');
    }
  });
}

class _DashboardSource implements StudentHomeSource {
  _DashboardSource({
    this.classes = const <StudentClassInfo>[],
    this.meetings = const <StudentMeetingInfo>[],
    this.exams = const <StudentExamInfo>[],
  });

  final List<StudentClassInfo> classes;
  final List<StudentMeetingInfo> meetings;
  final List<StudentExamInfo> exams;

  @override
  Future<List<StudentClassInfo>> readClasses(String uid) async => classes;

  @override
  Future<List<StudentMeetingInfo>> readMeetings(String uid) async => meetings;

  @override
  Future<List<StudentProductInfo>> readProducts(String uid) async =>
      const <StudentProductInfo>[];

  @override
  Future<List<StudentExamInfo>> readExams() async => exams;
}

Future<void> _pumpDashboard(
  WidgetTester tester, {
  int section = 1,
  StudentHomeSource? source,
  Widget Function(String meetingId)? meetingScreenBuilder,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        studentUidProvider.overrideWithValue('s1'),
        studentHomeSourceProvider.overrideWithValue(
          source ?? _DashboardSource(),
        ),
        authStateProvider.overrideWith((ref) => Stream<User?>.value(null)),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: Scaffold(
          body: StudentDashboard(
            sectionOverride: section,
            meetingScreenBuilder: meetingScreenBuilder,
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}
