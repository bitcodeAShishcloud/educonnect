// 04-07 Task 1 (TDD RED): exam builder completeness/publish gating,
// answer-key containment, create/publish request shapes and draft retention.
// No Firebase, network or credentials — the ApiClient and uid are injected.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/permissions/permission_keys.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/dashboard/teacher_dashboard.dart';
import 'package:educonnect/features/teacher/exam_builder_screen.dart';
import 'package:educonnect/features/teacher/results_screen.dart';
import 'package:educonnect/features/teacher/roster_screen.dart' show teacherUidProvider;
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

class _ExamStubClient extends http.BaseClient {
  _ExamStubClient({
    this.exams = '[]',
    this.createStatus = 200,
    this.createBody = '{}',
    this.publishStatus = 200,
    this.publishBody = '{}',
    this.submissionsStatus = 200,
    this.submissionsBody = '[]',
  });

  final String exams;
  final int createStatus;
  final String createBody;
  final int publishStatus;
  final String publishBody;
  final int submissionsStatus;
  final String submissionsBody;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    final path = request.url.path;
    requests.add(_Recorded(request.method, path, body));

    var status = 200;
    var payload = '[]';
    if (path == '/api/teacher/exams') {
      if (request.method == 'GET') {
        payload = exams;
      } else {
        status = createStatus;
        payload = createBody;
      }
    } else if (path.endsWith('/publish')) {
      status = publishStatus;
      payload = publishBody;
    } else if (path.endsWith('/submissions')) {
      status = submissionsStatus;
      payload = submissionsBody;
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

Future<_ExamStubClient> pumpExams(
  WidgetTester tester,
  Widget child, {
  _ExamStubClient? client,
  String uid = 't1',
  int section = 1,
}) async {
  final stub = client ?? _ExamStubClient();
  await tester.pumpWidget(
    ProviderScope(
      // Fresh container per pump so overrides are not reused across pumps.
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

Future<void> tapKey(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> fillCompleteExam(WidgetTester tester) async {
  await tester.enterText(find.byKey(const Key('exam-title')), 'Algebra MCQ');
  await tester.enterText(find.byKey(const Key('exam-class-id')), 'c1');
  await tester.enterText(find.byKey(const Key('exam-duration')), '30');
  await tester.enterText(find.byKey(const Key('question-text-0')), '2 + 2 = ?');
  await tester.enterText(find.byKey(const Key('option-0-0')), '3');
  await tester.enterText(find.byKey(const Key('option-0-1')), '4');
  await tester.enterText(find.byKey(const Key('answer-0')), '2');
  await tester.enterText(find.byKey(const Key('marks-0')), '5');
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('publish stays disabled until every question is complete and shows X of Y',
      (tester) async {
    await pumpExams(tester, const ExamBuilderScreen());

    expect(find.byKey(const Key('completeness')), findsOneWidget);
    expect(find.text('0 of 1 questions complete'), findsOneWidget);
    final publish = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Publish Exam'),
    );
    expect(publish.onPressed, isNull);
    expect(find.text(kExamPublishDisabledReason), findsOneWidget);

    await fillCompleteExam(tester);

    expect(find.text('1 of 1 questions complete'), findsOneWidget);
    final enabled = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Publish Exam'),
    );
    expect(enabled.onPressed, isNotNull);
  });

  testWidgets('missing marks keeps publish disabled even with text, options and answer',
      (tester) async {
    await pumpExams(tester, const ExamBuilderScreen());
    await tester.enterText(find.byKey(const Key('question-text-0')), '2 + 2 = ?');
    await tester.enterText(find.byKey(const Key('option-0-0')), '3');
    await tester.enterText(find.byKey(const Key('option-0-1')), '4');
    await tester.enterText(find.byKey(const Key('answer-0')), '2');
    await tester.pumpAndSettle();

    expect(find.text('0 of 1 questions complete'), findsOneWidget);
    final publish = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Publish Exam'),
    );
    expect(publish.onPressed, isNull);
  });

  testWidgets('create posts a whitelisted body and discards the answer-key response',
      (tester) async {
    final stub = _ExamStubClient(
      createBody: jsonEncode(<String, dynamic>{
        'exam_id': 'e1',
        'title': 'Algebra MCQ',
        'questions': <dynamic>[
          <String, dynamic>{'correct_option_index': 1, 'question_text': '2 + 2 = ?'},
        ],
      }),
    );
    await pumpExams(tester, const ExamBuilderScreen(), client: stub);
    await fillCompleteExam(tester);

    await tapKey(tester, find.byKey(const Key('create-exam')));

    final creates = stub.requests
        .where((r) => r.method == 'POST' && r.path == '/api/teacher/exams')
        .toList();
    expect(creates, hasLength(1));
    final sent = jsonDecode(creates.single.body!) as Map<String, dynamic>;
    expect(sent['title'], 'Algebra MCQ');
    expect(sent.containsKey('teacher_id'), isFalse);
    expect(sent.containsKey('status'), isFalse);
    expect(sent.containsKey('marks'), isFalse);
    // The answer-key-bearing response was reduced to the id: no editor remains.
    expect(find.byKey(const Key('answer-0')), findsNothing);

    await tapKey(tester, find.byKey(const Key('publish-e1')));
    final publishes = stub.requests
        .where(
          (r) =>
              r.method == 'POST' && r.path == '/api/teacher/exams/e1/publish',
        )
        .toList();
    expect(publishes, hasLength(1));
  });

  test('answer-free snapshot never carries an answer or correct field', () {
    final draft = TeacherExamDraft(
      title: 'Algebra MCQ',
      classId: 'c1',
      questions: <BuilderQuestion>[
        BuilderQuestion(
          text: '2 + 2 = ?',
          options: const <String>['3', '4'],
          answerIndex: 1,
          marksText: '5',
        ),
      ],
    );
    final encoded = jsonEncode(draft.answerFreeSnapshot());
    expect(encoded.contains('correct'), isFalse);
    expect(encoded.contains('answer'), isFalse);
    expect(encoded.contains('2 + 2 = ?'), isTrue);
  });

  test('a question is incomplete when its selected option is empty', () {
    const valid = BuilderQuestion(
      text: '2 + 2 = ?',
      options: <String>['3', '4'],
      answerIndex: 1,
      marksText: '5',
    );
    expect(valid.isComplete, isTrue);

    const emptySelected = BuilderQuestion(
      text: '2 + 2 = ?',
      options: <String>['3', '4', ''],
      answerIndex: 2,
      marksText: '5',
    );
    expect(emptySelected.isComplete, isFalse);
  });

  testWidgets('failed create keeps the draft and shows canonical error with Retry',
      (tester) async {
    final stub = _ExamStubClient(
      createStatus: 500,
      createBody: jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{'code': 'INTERNAL', 'message': 'boom'},
      }),
    );
    await pumpExams(tester, const ExamBuilderScreen(), client: stub);
    await fillCompleteExam(tester);

    await tapKey(tester, find.byKey(const Key('create-exam')));

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kTeacherExamsErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
    final titleField = tester.widget<TextField>(find.byKey(const Key('exam-title')));
    expect(titleField.controller!.text, 'Algebra MCQ');
    final answerField = tester.widget<TextField>(find.byKey(const Key('answer-0')));
    expect(answerField.controller!.text, '2');
  });

  testWidgets('failed publish keeps the draft and shows canonical error with Retry',
      (tester) async {
    final stub = _ExamStubClient(
      createBody: jsonEncode(<String, dynamic>{'exam_id': 'e1'}),
      publishStatus: 500,
      publishBody: jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{'code': 'INTERNAL', 'message': 'boom'},
      }),
    );
    await pumpExams(tester, const ExamBuilderScreen(), client: stub);
    await fillCompleteExam(tester);
    await tapKey(tester, find.byKey(const Key('create-exam')));
    expect(find.byKey(const Key('draft-card')), findsOneWidget);

    await tapKey(tester, find.byKey(const Key('publish-e1')));

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kTeacherExamsErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
    // The draft survives a failed publish; no answer editor is reintroduced.
    expect(find.byKey(const Key('draft-card')), findsOneWidget);
    expect(find.byKey(const Key('answer-0')), findsNothing);
  });

  testWidgets('teacher dashboard routes the Exams section to the builder',
      (tester) async {
    await pumpExams(tester, const TeacherDashboard(), section: 1);

    expect(find.byType(ExamBuilderScreen), findsOneWidget);
    expect(find.byKey(const Key('completeness')), findsOneWidget);
  });

  // ---- Task 2: read-only, ownership-scoped results -----------------------

  const String publishedExams =
      '[{"examId":"e1","classId":"c1","title":"Algebra MCQ",'
      '"start_time":1800000000000,"duration_minutes":30,'
      '"total_marks":10,"status":"published"}]';

  Future<void> openResults(WidgetTester tester, _ExamStubClient stub) async {
    await pumpExams(
      tester,
      const ExamBuilderScreen(),
      client: stub,
    );
    await tapKey(tester, find.byKey(const Key('view-results-e1')));
  }

  testWidgets('results rows are read-only and show student, marks, time and auto chip',
      (tester) async {
    final stub = _ExamStubClient(
      exams: publishedExams,
      submissionsBody: jsonEncode(<dynamic>[
        <String, dynamic>{
          'submission_id': 'e1_s1',
          'student_id': 's1',
          'marks_obtained': 8,
          'submitted_at': 1800000005000,
          'auto_submitted': true,
        },
      ]),
    );
    await openResults(tester, stub);

    expect(find.byType(ResultsScreen), findsOneWidget);
    expect(find.byKey(const Key('submission-row')), findsOneWidget);
    expect(find.text('Student: s1'), findsOneWidget);
    expect(find.text('Marks obtained: 8'), findsOneWidget);
    expect(find.textContaining('Submitted:'), findsOneWidget);
    expect(find.text('Auto-submitted'), findsOneWidget);

    // No control can edit a submission or a mark (T-04-30).
    expect(find.byType(TextField), findsNothing);
    expect(find.byType(TextFormField), findsNothing);
    expect(find.byType(Checkbox), findsNothing);
    expect(find.byType(Switch), findsNothing);
    expect(find.byType(DropdownButton), findsNothing);
  });

  testWidgets('empty results render the results empty copy with its CTA',
      (tester) async {
    await openResults(tester, _ExamStubClient(exams: publishedExams));

    expect(find.text(kTeacherResultsEmptyBody), findsOneWidget);
    expect(find.widgetWithText(TextButton, kTeacherResultsCta), findsOneWidget);
    expect(find.byKey(const Key('submission-row')), findsNothing);
  });

  testWidgets('results load failure renders canonical error copy with Retry',
      (tester) async {
    final stub = _ExamStubClient(
      exams: publishedExams,
      submissionsStatus: 500,
      submissionsBody: jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{'code': 'INTERNAL', 'message': 'boom'},
      }),
    );
    await openResults(tester, stub);

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kTeacherResultsErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
    expect(find.byKey(const Key('submission-row')), findsNothing);
  });

  testWidgets('a 403 renders no submissions from another teacher',
      (tester) async {
    final stub = _ExamStubClient(
      exams: publishedExams,
      submissionsStatus: 403,
      submissionsBody: jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{'code': 'FORBIDDEN', 'message': 'forbidden'},
      }),
    );
    await openResults(tester, stub);

    expect(find.text(kForbiddenCopy), findsOneWidget);
    expect(find.byKey(const Key('submission-row')), findsNothing);
    expect(find.textContaining('s9'), findsNothing);
    expect(find.textContaining('Marks obtained'), findsNothing);
  });
}
