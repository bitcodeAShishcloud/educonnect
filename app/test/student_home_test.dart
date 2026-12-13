// 04-09 Task 1 (TDD RED): student home section sourcing, per-section
// empty/loading/error states, answer-free exam metadata and dashboard wiring.
// No Firebase, network or credentials — the source seam and uid are injected.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/dashboard/student_dashboard.dart';
import 'package:educonnect/features/student/home_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _RecordingClient extends http.BaseClient {
  _RecordingClient(this.payload);

  final String payload;
  final int status = 200;
  String? lastPath;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    lastPath = request.url.path;
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

class _FakeSource implements StudentHomeSource {
  _FakeSource({
    this.classes = const <StudentClassInfo>[],
    this.meetings = const <StudentMeetingInfo>[],
    this.products = const <StudentProductInfo>[],
    this.exams = const <StudentExamInfo>[],
    this.failClasses = false,
    this.pending = false,
  });

  final List<StudentClassInfo> classes;
  final List<StudentMeetingInfo> meetings;
  final List<StudentProductInfo> products;
  final List<StudentExamInfo> exams;
  final bool failClasses;
  final bool pending;

  final List<String> reads = <String>[];
  int classesCalls = 0;

  @override
  Future<List<StudentClassInfo>> readClasses(String uid) async {
    reads.add('classes:$uid');
    classesCalls++;
    if (pending) return Completer<List<StudentClassInfo>>().future;
    if (failClasses && classesCalls == 1) throw StateError('boom');
    return classes;
  }

  @override
  Future<List<StudentMeetingInfo>> readMeetings(String uid) async {
    reads.add('meetings:$uid');
    return meetings;
  }

  @override
  Future<List<StudentProductInfo>> readProducts(String uid) async {
    reads.add('products:$uid');
    return products;
  }

  @override
  Future<List<StudentExamInfo>> readExams() async {
    reads.add('exams');
    return exams;
  }
}

Future<void> pumpHome(
  WidgetTester tester, {
  StudentHomeSource? source,
  Widget? child,
  bool settle = true,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        studentUidProvider.overrideWithValue('s1'),
        studentHomeSourceProvider.overrideWithValue(
          source ?? _FakeSource(),
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: Scaffold(body: child ?? const StudentHomeScreen()),
      ),
    ),
  );
  // A pending section keeps an indeterminate LinearProgressIndicator animating,
  // so pumpAndSettle never settles; the loading test pumps a single frame.
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
}

void main() {
  test('exam metadata reads the student route and whitelists out answer keys',
      () async {
    final httpClient = _RecordingClient(
      jsonEncode(<dynamic>[
        <String, dynamic>{
          'examId': 'e1',
          'classId': 'c1',
          'title': 'Algebra',
          'start_time': 1800000000000,
          'duration_minutes': 30,
          'total_marks': 10,
          'status': 'published',
          // A malicious/enriched server payload must not survive the projection.
          'questions': <dynamic>[
            <String, dynamic>{'correct_option_index': 1},
          ],
          'correct_option_index': 1,
        },
      ]),
    );
    final source = FirestoreStudentHomeSource(
      apiClient: ApiClient(
        baseUrl: 'http://localhost:5001',
        httpClient: httpClient,
        getIdToken: () async => 'test-token',
      ),
    );

    final exams = await source.readExams();

    expect(httpClient.lastPath, '/api/student/exams');
    expect(exams, hasLength(1));
    expect(exams.single.examId, 'e1');
    final encoded = jsonEncode(exams.map((e) => e.toJson()).toList());
    expect(encoded.contains('correct'), isFalse);
    expect(encoded.contains('questions'), isFalse);
    expect(encoded.contains('answer'), isFalse);
  });

  testWidgets('all four sections render their own heading and empty copy',
      (tester) async {
    await pumpHome(tester);

    for (final label in const <String>[
      kStudentClassesHeading,
      kStudentMeetingsHeading,
      kStudentProductsHeading,
      kStudentExamsHeading,
    ]) {
      expect(find.text(label), findsOneWidget, reason: '$label heading');
    }
    for (final entry in <MapEntry<String, String>>[
      MapEntry<String, String>('classes', kStudentClassesEmptyBody),
      MapEntry<String, String>('meetings', kStudentMeetingsEmptyBody),
      MapEntry<String, String>('products', kStudentProductsEmptyBody),
      MapEntry<String, String>('exams', kStudentExamsEmptyBody),
    ]) {
      final empty = tester.widget<Text>(
        find.byKey(Key('home-empty-${entry.key}')),
      );
      expect(empty.data, entry.value, reason: '${entry.key} empty copy');
    }
    // No answer-key string is ever rendered in the home surface.
    expect(find.textContaining('correct_option_index'), findsNothing);
  });

  testWidgets('classes, meetings and products read the client-visible stores',
      (tester) async {
    final source = _FakeSource(
      classes: <StudentClassInfo>[
        StudentClassInfo(id: 'c1', name: 'Maths 8A', teacherName: 'Ms Ada'),
      ],
      meetings: <StudentMeetingInfo>[
        StudentMeetingInfo(id: 'm1', title: 'Algebra live', status: 'scheduled'),
      ],
      products: <StudentProductInfo>[
        StudentProductInfo(id: 'p1', name: 'Algebra course'),
      ],
    );
    await pumpHome(tester, source: source);

    expect(source.reads, contains('classes:s1'));
    expect(source.reads, contains('meetings:s1'));
    expect(source.reads, contains('products:s1'));
    expect(source.reads, contains('exams'));
    expect(find.text('Maths 8A'), findsOneWidget);
    expect(find.text('Algebra live'), findsOneWidget);
    expect(find.text('Algebra course'), findsOneWidget);
    // Meetings keeps the Plan 10 placeholder CTA.
    expect(find.widgetWithText(FilledButton, kJoinClassLabel), findsOneWidget);
  });

  testWidgets('a cancelled meeting renders no Join button and a cancelled chip',
      (tester) async {
    await pumpHome(
      tester,
      source: _FakeSource(
        meetings: <StudentMeetingInfo>[
          StudentMeetingInfo(id: 'm1', title: 'Algebra live', status: 'scheduled'),
          StudentMeetingInfo(id: 'm2', title: 'Geometry live', status: 'cancelled'),
        ],
      ),
    );

    // Scheduled still offers Join; cancelled never does (server status only).
    expect(find.byKey(const Key('join-meeting-m1')), findsOneWidget);
    expect(find.byKey(const Key('join-meeting-m2')), findsNothing);
    expect(find.text('cancelled'), findsWidgets);
    expect(find.text('Geometry live'), findsOneWidget);
  });

  test('the class projection parses archived_at defensively', () {
    final archived = StudentClassInfo.fromMap(<String, dynamic>{
      'class_id': 'c9',
      'batch_name': 'Archived batch',
      'teacher_id': 't1',
      'archived_at': '2026-12-12T10:00:00.000Z',
    });
    expect(archived.isArchived, isTrue);
    final active = StudentClassInfo.fromMap(<String, dynamic>{
      'class_id': 'c1',
      'batch_name': 'Active batch',
      'teacher_id': 't1',
    });
    expect(active.isArchived, isFalse);
  });

  testWidgets(
      'an archived class shows the Archived chip and read-only reason with no '
      'join or start action', (tester) async {
    await pumpHome(
      tester,
      source: _FakeSource(
        classes: <StudentClassInfo>[
          StudentClassInfo(id: 'c1', name: 'Maths 8A', teacherName: 'Ms Ada'),
          StudentClassInfo(
            id: 'c9',
            name: 'Archived batch',
            teacherName: 'Ms Ada',
            archivedAt: DateTime.utc(2026, 12, 12),
          ),
        ],
      ),
    );

    expect(find.text('Maths 8A'), findsOneWidget);
    expect(find.text('Archived batch'), findsOneWidget);
    expect(find.text('Archived'), findsOneWidget);
    expect(find.text(kArchivedClassReason), findsOneWidget);
    // No class row carries a join/start action; the archived one adds none.
    expect(find.byKey(const Key('join-meeting-c9')), findsNothing);
    expect(find.byKey(const Key('start-exam-c9')), findsNothing);
  });

  testWidgets('a pending section shows its skeleton until data arrives',
      (tester) async {
    final source = _FakeSource(pending: true);
    await pumpHome(tester, source: source, settle: false);
    // pumpAndSettle stops on the pending future; the skeleton stays visible.
    expect(find.byKey(const Key('home-skeleton-classes')), findsOneWidget);
    // Independent sections: exams already settled while classes stayed pending.
    expect(find.byKey(const Key('home-empty-exams')), findsOneWidget);
  });

  testWidgets('a failed section shows canonical error copy with Retry',
      (tester) async {
    final source = _FakeSource(
      failClasses: true,
      classes: <StudentClassInfo>[
        StudentClassInfo(id: 'c2', name: 'Recovered class', teacherName: ''),
      ],
    );
    await pumpHome(tester, source: source);

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kStudentHomeErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);

    await tester.tap(find.widgetWithText(TextButton, 'Retry'));
    await tester.pumpAndSettle();
    expect(find.text('Recovered class'), findsOneWidget);
    expect(find.byType(ErrorBanner), findsNothing);
  });

  testWidgets('Start Exam fires with the exam id without exposing a key',
      (tester) async {
    String? started;
    await pumpHome(
      tester,
      source: _FakeSource(
        exams: <StudentExamInfo>[
          StudentExamInfo(
            examId: 'e9',
            title: 'Published exam',
            startTimeMillis: 1800000000000,
            durationMinutes: 30,
            totalMarks: 10,
            status: 'published',
          ),
        ],
      ),
      child: StudentHomeScreen(onStartExam: (examId) => started = examId),
    );

    await tester.tap(find.widgetWithText(FilledButton, kStartExamLabel));
    await tester.pumpAndSettle();
    expect(started, 'e9');
    expect(find.textContaining('correct'), findsNothing);
  });

  testWidgets('dashboard routes every student section to the home surface',
      (tester) async {
    // 04-10 replaced the Meetings placeholder with the Join Class CTA, so all
    // three destinations now reach the one home surface.
    for (final section in <int>[0, 1, 2]) {
      await pumpHome(
        tester,
        child: StudentDashboard(sectionOverride: section),
      );
      expect(find.byType(StudentHomeScreen), findsOneWidget,
          reason: 'section $section must reach the home surface');
    }
  });
}
