// 04-09 Task 2 (TDD RED): server-offset countdown, deterministic per-student
// shuffle, debounced owner-scoped draft autosave, zero auto-submit and the
// immediate server-graded result. No Firebase, network or credentials.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/student/exam_attempt_screen.dart';
import 'package:educonnect/features/student/result_screen.dart';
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

class _AttemptClient extends http.BaseClient {
  _AttemptClient({
    Map<String, dynamic>? exam,
    this.examStatus = 200,
    this.examError,
    this.draftStatus = 200,
    this.submitStatus = 200,
    this.submitError,
    Map<String, dynamic>? submit,
  })  : examPayload = jsonEncode(exam ?? <String, dynamic>{
          'examId': 'e1',
          'title': 'Algebra',
          'start_time': 1000000,
          'duration_minutes': 1,
          'total_marks': 10,
          'serverTime': 1000000,
          'questions': <dynamic>[
            <String, dynamic>{
              'id': 'q1',
              'question_text': 'Two plus two?',
              'options': <String>['3', '4'],
              'marks': 5,
            },
            <String, dynamic>{
              'id': 'q2',
              'question_text': 'Three plus three?',
              'options': <String>['5', '6'],
              'marks': 5,
            },
          ],
        }),
        submitPayload = jsonEncode(submit ?? <String, dynamic>{
          'exam_id': 'e1',
          'student_id': 's1',
          'marks_obtained': 10,
          'auto_submitted': false,
        });

  final String examPayload;
  final int examStatus;
  final String? examError;
  int draftStatus;
  final int submitStatus;
  final String? submitError;
  final String submitPayload;
  final List<_Recorded> requests = <_Recorded>[];
  int examCalls = 0;
  int draftCalls = 0;

  /// Mutable so a reconnect can return a fresh serverTime for offset resync.
  int serverTime = 1000000;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    final path = request.url.path;
    requests.add(_Recorded(request.method, path, body));
    var status = 200;
    var payload = '{}';
    if (path == '/api/student/exams/e1' && request.method == 'GET') {
      examCalls++;
      status = examStatus;
      if (examStatus == 200) {
        final decoded = jsonDecode(examPayload) as Map<String, dynamic>;
        decoded['serverTime'] = serverTime;
        payload = jsonEncode(decoded);
      } else {
        payload = jsonEncode(<String, dynamic>{
              'error': <String, dynamic>{
                'code': examError ?? 'INTERNAL',
                'message': 'boom',
              },
            });
      }
    } else if (path == '/api/exams/draft') {
      draftCalls++;
      status = draftStatus;
      payload = status == 200
          ? '{}'
          : jsonEncode(<String, dynamic>{
              'error': <String, dynamic>{'code': 'INTERNAL', 'message': 'boom'},
            });
    } else if (path == '/api/exams/submit') {
      status = submitStatus;
      if (status == 200) {
        // Mirror the server: the hint is copied only after the window check.
        final decoded = jsonDecode(submitPayload) as Map<String, dynamic>;
        final hint = jsonDecode(body ?? '{}') as Map<String, dynamic>;
        decoded['auto_submitted'] = hint['autoSubmitted'] == true;
        payload = jsonEncode(decoded);
      } else {
        payload = jsonEncode(<String, dynamic>{
          'error': <String, dynamic>{
            'code': submitError ?? 'OUTSIDE_WINDOW',
            'message': 'Outside exam window',
          },
        });
      }
    }
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

ExamAttemptController makeController(
  _AttemptClient stub, {
  required int Function() now,
  Duration debounce = const Duration(milliseconds: 100),
  Future<Map<String, int>> Function(String, String)? draftReader,
}) {
  return ExamAttemptController(
    apiClient: ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: stub,
      getIdToken: () async => 'test-token',
    ),
    examId: 'e1',
    uid: 's1',
    now: now,
    debounce: debounce,
    draftReader: draftReader,
  );
}

Future<void> pumpAttempt(
  WidgetTester tester,
  ExamAttemptController controller,
) async {
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp(
        theme: AppTheme.theme,
        home: Scaffold(
          body: ExamAttemptScreen(examId: 'e1', controller: controller),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  test('offset is serverTime minus device clock and resyncs on every fetch',
      () async {
    int deviceNow = 1000000;
    final stub = _AttemptClient();
    final controller = makeController(stub, now: () => deviceNow);

    await controller.load();
    expect(controller.offsetMillis, 0);
    expect(serverOffsetMillis(serverTime: 15000, deviceNow: 10000), 5000);

    // A reconnect re-fetches and recomputes the offset from fresh serverTime.
    deviceNow = 1040000;
    stub.serverTime = 1080000;
    await controller.load();
    expect(stub.examCalls, 2);
    expect(controller.offsetMillis, 40000);
  });

  test('remaining uses the offset-corrected clock, never the bare device clock',
      () {
    const int start = 1000000;
    const int end = start + 60000; // duration_minutes = 1
    const int offset = 5000;
    final honest = remainingMillis(
      startTimeMillis: start,
      durationMinutes: 1,
      offsetMillis: offset,
      deviceNow: 1040000,
    );
    expect(honest, end - 1045000);

    // A tampered device clock that drifts +5000 is cancelled by the -5000
    // offset: the remaining time is identical (T-04-16).
    final tampered = remainingMillis(
      startTimeMillis: start,
      durationMinutes: 1,
      offsetMillis: -5000,
      deviceNow: 1045000 + 5000,
    );
    expect(tampered, honest);
    expect(kServerGraceMillis, 60000);
    expect(formatCountdown(15000), '00:15');
  });

  test('shuffle is deterministic per student and answers key by question id',
      () async {
    final stub = _AttemptClient();
    final controller = makeController(
      stub,
      now: () => 1000000,
      draftReader: (examId, uid) async => <String, int>{},
    );
    await controller.load();

    final first = controller.questions.map((q) => q.id).toList();
    expect(shuffleQuestions(controller.questions, 'e1', 's1').map((q) => q.id),
        first);
    expect(shuffleQuestions(controller.questions, 'e1', 's1').map((q) => q.id),
        first);

    controller.answer('q2', 1);
    expect(controller.answers.containsKey('q2'), isTrue);
    expect(controller.answers['q2'], 1);
    expect(controller.answers.containsKey('1'), isFalse);
  });

  testWidgets('zero shows Times up, submits a hint-only body and grades now',
      (tester) async {
    int deviceNow = 1000000;
    final stub = _AttemptClient();
    final controller = makeController(
      stub,
      now: () => deviceNow,
      draftReader: (examId, uid) async => <String, int>{},
    );
    await pumpAttempt(tester, controller);
    controller.answer('q1', 1);
    controller.answer('q2', 1);

    deviceNow = 1060001; // past start + duration
    await controller.tick();
    await tester.pump();
    // The overlay is visible for a beat before the hint-only auto-submit.
    expect(find.text(kTimesUpCopy), findsOneWidget);
    await tester.pump(
      ExamAttemptController.autoSubmitDelay + const Duration(milliseconds: 50),
    );
    await tester.pumpAndSettle();
    final submits = stub.requests
        .where((r) => r.method == 'POST' && r.path == '/api/exams/submit')
        .toList();
    expect(submits, hasLength(1));
    final sent = jsonDecode(submits.single.body!) as Map<String, dynamic>;
    expect(sent.keys.toSet(), <String>{'examId', 'answers', 'autoSubmitted'});
    expect(sent['autoSubmitted'], isTrue);
    expect(sent.containsKey('marks'), isFalse);
    expect(sent.containsKey('role'), isFalse);

    expect(find.byType(ResultScreen), findsOneWidget);
    expect(find.text(kAutoSubmittedChip), findsOneWidget);
  });

  testWidgets('OUTSIDE_WINDOW renders the specific unavailable copy',
      (tester) async {
    final stub = _AttemptClient(examStatus: 422, examError: 'OUTSIDE_WINDOW');
    final controller = makeController(stub, now: () => 1000000);
    await pumpAttempt(tester, controller);

    expect(find.textContaining("This exam isn't available right now"),
        findsOneWidget);
    expect(find.byKey(const Key('attempt-loading')), findsNothing);
  });

  testWidgets('autosave runs Saving to All answers saved and retries offline',
      (tester) async {
    final stub = _AttemptClient(draftStatus: 500);
    final controller = makeController(
      stub,
      now: () => 1000000,
      debounce: Duration.zero,
      draftReader: (examId, uid) async => <String, int>{},
    );
    await pumpAttempt(tester, controller);

    controller.answer('q1', 0);
    await tester.pumpAndSettle();
    expect(find.text(kOfflineSaveCopy), findsOneWidget);

    // Reconnect re-fetches (resync) and retries the failed draft write.
    stub.draftStatus = 200;
    await controller.reconnect();
    await tester.pumpAndSettle();
    expect(stub.draftCalls, 2);
    expect(find.text(kAllSavedCopy), findsOneWidget);
  });

  testWidgets('result shows server marks with answer labels and no answer key',
      (tester) async {
    final result = ExamResult(
      examId: 'e1',
      marksObtained: 5,
      totalMarks: 10,
      answers: const <String, int>{'q1': 1},
      autoSubmitted: false,
    );
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: AppTheme.theme,
          home: Scaffold(
            body: ResultScreen(
              result: result,
              questions: const <StudentAttemptQuestion>[
                StudentAttemptQuestion(
                  id: 'q1',
                  questionText: 'Two plus two?',
                  options: <String>['3', '4'],
                  marks: 5,
                ),
              ],
            ),
          ),
        ),
      ),
    );

    expect(find.text('Marks obtained: 5 / 10'), findsOneWidget);
    expect(find.textContaining('Your answer'), findsWidgets);
    expect(find.textContaining('Correct answer'), findsWidgets);
    final check = tester.widget<Icon>(
      find.byKey(const Key('grade-check')),
    );
    expect(check.color, const Color(0xFF0D47A1));
    expect(find.byKey(const Key('correct-outline')), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('already-submitted response renders the exact unavailable copy',
      (tester) async {
    final stub = _AttemptClient(
      submitStatus: 422,
      submitError: 'ALREADY_SUBMITTED',
    );
    final controller = makeController(
      stub,
      now: () => 1000000,
      draftReader: (examId, uid) async => <String, int>{},
    );
    await pumpAttempt(tester, controller);
    await controller.submit();
    await tester.pumpAndSettle();

    expect(find.text(kAlreadySubmittedCopy), findsOneWidget);
    expect(find.byKey(const Key('submit-exam')), findsNothing);
  });

  testWidgets('unanswered submit uses a neutral Submit anyway confirmation',
      (tester) async {
    final stub = _AttemptClient();
    final controller = makeController(
      stub,
      now: () => 1000000,
      draftReader: (examId, uid) async => <String, int>{},
    );
    await pumpAttempt(tester, controller);

    await tester.tap(find.byKey(const Key('submit-exam')));
    await tester.pumpAndSettle();
    expect(
      find.text('You have 2 unanswered questions. Submit anyway?'),
      findsOneWidget,
    );
    // Both actions are plain TextButtons: no destructive/accent confirmation.
    expect(find.widgetWithText(TextButton, kSubmitAnywayLabel), findsOneWidget);
    expect(find.widgetWithText(TextButton, kDiscardLabel), findsOneWidget);
    expect(find.widgetWithText(FilledButton, kSubmitAnywayLabel), findsNothing);

    await tester.tap(find.widgetWithText(TextButton, kSubmitAnywayLabel));
    await tester.pumpAndSettle();
    expect(
      stub.requests
          .where((r) => r.method == 'POST' && r.path == '/api/exams/submit'),
      hasLength(1),
    );
  });
}
