// 06-03 Tasks 2-3 (TDD): accessible disabled actions for blocked teachers.
//
// A blocked control must expose the reason three ways (visible reason line,
// Tooltip message and a Semantics label with enabled=false), and a typed 403
// must render the fixed client copy, keep the entered values and invalidate
// the cached caller. No Firebase, network or credentials: the ApiClient,
// caller and list providers are injected with fakes.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/permissions/permission_keys.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/teacher/exam_builder_screen.dart';
import 'package:educonnect/features/teacher/meetings_screen.dart';
import 'package:educonnect/features/teacher/roster_screen.dart'
    show teacherUidProvider;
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
  _StubClient({this.postStatus = 200, this.postBody = '{}'});

  final int postStatus;
  final String postBody;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));
    var status = 200;
    var payload = '[]';
    if (request.method == 'POST') {
      status = postStatus;
      payload = postBody;
    }
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

const Caller _blockedCaller = Caller(
  uid: 't1',
  role: 'teacher',
  permissions: <String, bool>{},
);

const Caller _grantedCaller = Caller(
  uid: 't1',
  role: 'teacher',
  permissions: <String, bool>{
    PermissionKeys.scheduleClasses: true,
    PermissionKeys.createExams: true,
  },
);

final TeacherMeeting _meeting = TeacherMeeting(
  meetingId: 'm1',
  classId: 'c1',
  title: 'Algebra',
  scheduledTime: 1800000000000,
  roomName: 'ec-secret-room',
  joinUrl: 'https://meet.jit.si/ec-secret-room',
  status: 'scheduled',
);

Future<_StubClient> _pumpGated(
  WidgetTester tester,
  Widget child, {
  required Caller caller,
  _StubClient? client,
  List<TeacherMeeting> meetings = const <TeacherMeeting>[],
  void Function()? onCallerBuild,
}) async {
  final stub = client ?? _StubClient();
  await tester.pumpWidget(
    ProviderScope(
      // Fresh container per pump so overrides are never reused.
      key: UniqueKey(),
      overrides: [
        apiClientProvider.overrideWithValue(
          ApiClient(
            baseUrl: 'http://localhost:5001',
            httpClient: stub,
            getIdToken: () async => 'test-token',
          ),
        ),
        teacherUidProvider.overrideWithValue('t1'),
        teacherMeetingsProvider.overrideWithValue(AsyncValue.data(meetings)),
        callerProvider.overrideWith((ref) async {
          onCallerBuild?.call();
          return caller;
        }),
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

/// The nearest Semantics ancestor carrying [label], i.e. the gating wrapper.
Semantics _gatingSemantics(WidgetTester tester, Key control, String label) {
  final finder = find.ancestor(
    of: find.byKey(control),
    matching: find.byWidgetPredicate(
      (widget) => widget is Semantics && widget.properties.label == label,
    ),
  );
  expect(finder, findsOneWidget);
  return tester.widget<Semantics>(finder);
}

void main() {
  group('meetings', () {
    testWidgets(
        'blocked teacher sees Schedule Meeting disabled with the reason as text, tooltip and semantics',
        (tester) async {
      await _pumpGated(tester, const MeetingsScreen(), caller: _blockedCaller);

      final button = tester.widget<FilledButton>(
        find.byKey(const Key('schedule-meeting')),
      );
      expect(button.onPressed, isNull);
      expect(find.text(kSchedulePermissionReason), findsOneWidget);
      expect(find.byTooltip(kSchedulePermissionReason), findsOneWidget);
      final semantics = _gatingSemantics(
        tester,
        const Key('schedule-meeting'),
        kSchedulePermissionReason,
      );
      expect(semantics.properties.enabled, isFalse);
    });

    testWidgets(
        'blocked teacher cannot start a meeting but can always end a live class',
        (tester) async {
      await _pumpGated(
        tester,
        const MeetingsScreen(),
        caller: _blockedCaller,
        meetings: <TeacherMeeting>[_meeting],
      );

      final start = tester.widget<FilledButton>(
        find.byKey(const Key('start-m1')),
      );
      expect(start.onPressed, isNull);
      final end = tester.widget<TextButton>(find.byKey(const Key('end-m1')));
      expect(end.onPressed, isNotNull);

      final semantics = _gatingSemantics(
        tester,
        const Key('start-m1'),
        kSchedulePermissionReason,
      );
      expect(semantics.properties.enabled, isFalse);
    });

    testWidgets('granted teacher can schedule once the form is valid',
        (tester) async {
      await _pumpGated(tester, const MeetingsScreen(), caller: _grantedCaller);

      await tester.enterText(find.byKey(const Key('meeting-title')), 'Geometry');
      await tester.enterText(find.byKey(const Key('meeting-class-id')), 'c1');
      await tester.pumpAndSettle();

      final button = tester.widget<FilledButton>(
        find.byKey(const Key('schedule-meeting')),
      );
      expect(button.onPressed, isNotNull);
      expect(find.text(kSchedulePermissionReason), findsNothing);
    });

    testWidgets(
        'a 403 shows fixed copy, keeps the form and invalidates the caller',
        (tester) async {
      var callerBuilds = 0;
      final stub = _StubClient(
        postStatus: 403,
        postBody: jsonEncode(<String, dynamic>{
          'error': <String, dynamic>{
            'code': 'PERMISSION_REQUIRED',
            'message': 'server says scheduleClasses is missing',
          },
        }),
      );
      await _pumpGated(
        tester,
        const MeetingsScreen(),
        caller: _grantedCaller,
        client: stub,
        onCallerBuild: () => callerBuilds++,
      );
      expect(callerBuilds, 1);

      await tester.enterText(find.byKey(const Key('meeting-title')), 'Geometry');
      await tester.enterText(find.byKey(const Key('meeting-class-id')), 'c1');
      await tester.ensureVisible(find.byKey(const Key('schedule-meeting')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('schedule-meeting')));
      await tester.pumpAndSettle();

      expect(find.text(kPermissionDeniedActionCopy), findsOneWidget);
      expect(find.textContaining('server says'), findsNothing);
      final title = tester.widget<TextField>(
        find.byKey(const Key('meeting-title')),
      );
      expect(title.controller!.text, 'Geometry');
      expect(callerBuilds, 2);
    });
  });

  group('exams', () {
    Future<void> fillCompleteExam(WidgetTester tester) async {
      await tester.enterText(find.byKey(const Key('exam-title')), 'Algebra MCQ');
      await tester.enterText(find.byKey(const Key('exam-class-id')), 'c1');
      await tester.enterText(find.byKey(const Key('question-text-0')), '2 + 2 = ?');
      await tester.enterText(find.byKey(const Key('option-0-0')), '3');
      await tester.enterText(find.byKey(const Key('option-0-1')), '4');
      await tester.enterText(find.byKey(const Key('answer-0')), '2');
      await tester.enterText(find.byKey(const Key('marks-0')), '5');
      await tester.pumpAndSettle();
    }

    testWidgets(
        'blocked teacher sees Create Exam and Publish Exam disabled with the reason',
        (tester) async {
      await _pumpGated(tester, const ExamBuilderScreen(), caller: _blockedCaller);
      // Complete the questions first: the permission alone must still block.
      await fillCompleteExam(tester);

      final create = tester.widget<FilledButton>(
        find.byKey(const Key('create-exam')),
      );
      final publish = tester.widget<FilledButton>(
        find.byKey(const Key('publish-exam')),
      );
      expect(create.onPressed, isNull);
      expect(publish.onPressed, isNull);

      expect(find.text(kExamPermissionReason), findsNWidgets(2));
      expect(find.byTooltip(kExamPermissionReason), findsNWidgets(2));
      expect(
        _gatingSemantics(tester, const Key('create-exam'), kExamPermissionReason)
            .properties
            .enabled,
        isFalse,
      );
      expect(
        _gatingSemantics(
          tester,
          const Key('publish-exam'),
          kExamPermissionReason,
        ).properties.enabled,
        isFalse,
      );
    });

    testWidgets('granted teacher keeps the existing completeness gate',
        (tester) async {
      await _pumpGated(tester, const ExamBuilderScreen(), caller: _grantedCaller);

      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('create-exam')))
            .onPressed,
        isNull,
      );
      expect(find.text(kExamPermissionReason), findsNothing);

      await fillCompleteExam(tester);

      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('create-exam')))
            .onPressed,
        isNotNull,
      );
      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('publish-exam')))
            .onPressed,
        isNotNull,
      );
    });

    testWidgets('a 403 from create shows fixed copy and invalidates the caller',
        (tester) async {
      var callerBuilds = 0;
      final stub = _StubClient(
        postStatus: 403,
        postBody: jsonEncode(<String, dynamic>{
          'error': <String, dynamic>{
            'code': 'PERMISSION_REQUIRED',
            'message': 'server says createExams is missing',
          },
        }),
      );
      await _pumpGated(
        tester,
        const ExamBuilderScreen(),
        caller: _grantedCaller,
        client: stub,
        onCallerBuild: () => callerBuilds++,
      );
      expect(callerBuilds, 1);
      await fillCompleteExam(tester);

      await tester.ensureVisible(find.byKey(const Key('create-exam')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('create-exam')));
      await tester.pumpAndSettle();

      expect(find.text(kPermissionDeniedActionCopy), findsOneWidget);
      expect(find.textContaining('server says'), findsNothing);
      final title = tester.widget<TextField>(
        find.byKey(const Key('exam-title')),
      );
      expect(title.controller!.text, 'Algebra MCQ');
      expect(callerBuilds, 2);
    });
  });
}
