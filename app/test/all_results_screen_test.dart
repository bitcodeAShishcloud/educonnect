// 07-03 Task 1 (TDD RED): the admin All results aggregation, staged filters,
// chunked pagination and fail-closed states. No Firebase, network or
// credentials: a recording http.Client stands in for the one ApiClient seam;
// every assertion is on a fixed key, exact copy, a rendered row or the paths
// the client actually requested.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart'
    show kAdminLoadErrorCopy;
import 'package:educonnect/features/admin/all_results_providers.dart';
import 'package:educonnect/features/admin/all_results_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _Recorded {
  _Recorded(this.method, this.path, this.query);

  final String method;
  final String path;
  final String query;

  @override
  String toString() => '$method $path?$query';
}

Map<String, dynamic> _exam({
  required String id,
  required String classId,
  required String title,
  String teacherId = 't1',
  String status = 'published',
}) {
  return <String, dynamic>{
    'examId': id,
    'classId': classId,
    'teacherId': teacherId,
    'title': title,
    'start_time': 0,
    'duration_minutes': 30,
    'total_marks': 10,
    'status': status,
  };
}

Map<String, dynamic> _submission({
  required String id,
  required String examId,
  required String studentId,
  int marks = 5,
  bool auto = false,
  Object submittedAt = 1700000000000,
}) {
  return <String, dynamic>{
    'submission_id': id,
    'exam_id': examId,
    'student_id': studentId,
    'answers': <String, dynamic>{},
    'marks_obtained': marks,
    'auto_submitted': auto,
    'submitted_at': submittedAt,
  };
}

class _ResultsStub extends http.BaseClient {
  _ResultsStub({
    this.exams,
    this.classes = const <Map<String, dynamic>>[],
    this.submissionsByExam = const <String, List<Map<String, dynamic>>>{},
    this.examsStatus = 200,
    this.firstGate,
  });

  final List<Map<String, dynamic>>? exams;
  final List<Map<String, dynamic>> classes;
  final Map<String, List<Map<String, dynamic>>> submissionsByExam;
  final int examsStatus;
  final Completer<void>? firstGate;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    requests.add(_Recorded(request.method, request.url.path, request.url.query));
    final path = request.url.path;
    if (path.endsWith('/teacher/exams')) {
      if (firstGate != null) await firstGate!.future;
      if (examsStatus != 200) {
        return _response(
          request,
          examsStatus,
          '{"error":{"code":"FORBIDDEN","message":"Forbidden"}}',
        );
      }
      return _response(request, 200, jsonEncode(exams ?? const <Object>[]));
    }
    final submissions = RegExp(r'/teacher/exams/([^/]+)/submissions$').firstMatch(path);
    if (submissions != null) {
      final examId = submissions.group(1)!;
      return _response(
        request,
        200,
        jsonEncode(submissionsByExam[examId] ?? const <Object>[]),
      );
    }
    if (path.endsWith('/admin/classes')) {
      return _response(
        request,
        200,
        jsonEncode(<String, dynamic>{
          'items': classes,
          'has_more': false,
          'next_cursor': null,
        }),
      );
    }
    return _response(request, 200, '{}');
  }

  http.StreamedResponse _response(
    http.BaseRequest request,
    int status,
    String payload,
  ) {
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

_ResultsStub _defaultStub() {
  return _ResultsStub(
    exams: <Map<String, dynamic>>[
      _exam(id: 'e1', classId: 'c1', title: 'Algebra Quiz', teacherId: 't1'),
      _exam(id: 'e2', classId: 'c2', title: 'Biology Test', teacherId: 't2'),
    ],
    classes: <Map<String, dynamic>>[
      <String, dynamic>{
        'class_id': 'c1',
        'batch_name': 'Class One',
        'teacher_id': 't1',
        'student_ids': <String>[],
      },
      <String, dynamic>{
        'class_id': 'c2',
        'batch_name': 'Class Two',
        'teacher_id': 't2',
        'student_ids': <String>[],
      },
    ],
    submissionsByExam: <String, List<Map<String, dynamic>>>{
      'e1': <Map<String, dynamic>>[
        _submission(
          id: 's1',
          examId: 'e1',
          studentId: 'stu1',
          marks: 7,
          submittedAt: <String, dynamic>{'_seconds': 1700000300, '_nanoseconds': 0},
        ),
        _submission(
          id: 's2',
          examId: 'e1',
          studentId: 'stu2',
          marks: 5,
          auto: true,
          submittedAt: 1700000200000,
        ),
        _submission(
          id: 's3',
          examId: 'e1',
          studentId: 'stu3',
          marks: 3,
          submittedAt: 1700000100000,
        ),
      ],
      'e2': <Map<String, dynamic>>[
        _submission(
          id: 's4',
          examId: 'e2',
          studentId: 'stu4',
          marks: 9,
          submittedAt: 1699999900000,
        ),
      ],
    },
  );
}

void _setSize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Future<_ResultsStub> pumpResults(
  WidgetTester tester, {
  _ResultsStub? client,
  String? initialExamId,
  bool settle = true,
}) async {
  final stub = client ?? _defaultStub();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(
          ApiClient(
            baseUrl: 'http://localhost:5001',
            httpClient: stub,
            getIdToken: () async => 'test-token',
          ),
        ),
        callerProvider.overrideWith(
          (Ref ref) async => const Caller(
            uid: 'a1',
            role: 'admin',
            permissions: <String, bool>{},
          ),
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: AllResultsScreen(initialExamId: initialExamId),
      ),
    ),
  );
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
  return stub;
}

Finder _rowKeys() => find.byWidgetPredicate(
      (Widget widget) =>
          widget is Semantics &&
          widget.key is ValueKey<String> &&
          (widget.key! as ValueKey<String>).value.startsWith('results-row-'),
    );

void main() {
  test('AdminResultsFilters equality and hashCode cover classId and examId', () {
    const a = AdminResultsFilters(classId: 'c1');
    const b = AdminResultsFilters(classId: 'c1', examId: null);
    expect(a, b);
    expect(a.hashCode, b.hashCode);
    expect(a == const AdminResultsFilters(classId: 'c2'), isFalse);
    expect(
      const AdminResultsFilters(classId: 'c1', examId: 'e1') ==
          const AdminResultsFilters(classId: 'c1', examId: 'e2'),
      isFalse,
    );
    expect(const AdminResultsFilters(), const AdminResultsFilters());
    expect(const AdminResultsFilters().isActive, isFalse);
    expect(a.isActive, isTrue);
  });

  test('the exam model parses teacherId as a nullable owner', () {
    expect(
      AdminExamSummary.fromJson(
        _exam(id: 'e1', classId: 'c1', title: 'T', teacherId: 't9'),
      ).teacherId,
      't9',
    );
    final withoutOwner = _exam(id: 'e1', classId: 'c1', title: 'T')
      ..remove('teacherId');
    expect(AdminExamSummary.fromJson(withoutOwner).teacherId, '');
  });

  testWidgets('the first page loading renders a centered 40dp indicator',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final gate = Completer<void>();
    await pumpResults(
      tester,
      client: _ResultsStub(firstGate: gate),
      settle: false,
    );

    final indicator = find.byType(CircularProgressIndicator);
    expect(indicator, findsOneWidget);
    expect(tester.getSize(indicator), const Size(40, 40));

    gate.complete();
    await tester.pumpAndSettle();
  });

  testWidgets('the first page renders one row per submission with the teacher '
      'carried from the exam', (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final handle = tester.ensureSemantics();
    await pumpResults(tester);

    expect(find.byKey(const Key('results-row-s1')), findsOneWidget);
    expect(find.byKey(const Key('results-row-s4')), findsOneWidget);
    expect(find.text('Showing 4 results'), findsOneWidget);

    // teacherId comes from the exam metadata, not from the submission.
    expect(
      tester.getSemantics(find.byKey(const Key('results-row-s1'))).label,
      contains('teacher t1'),
    );
    expect(
      tester.getSemantics(find.byKey(const Key('results-row-s4'))).label,
      contains('teacher t2'),
    );

    // Newest first: s1 sits above s4.
    final top1 = tester.getTopLeft(find.byKey(const Key('results-row-s1')));
    final top4 = tester.getTopLeft(find.byKey(const Key('results-row-s4')));
    expect(top1.dy, lessThan(top4.dy));
    handle.dispose();
  });

  testWidgets('a class filter changes rows only after Apply filters',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpResults(tester);

    await tester.tap(find.byKey(const Key('results-filter-class')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Class One').last);
    await tester.pumpAndSettle();

    // Staged only: the rendered rows are unchanged.
    expect(find.byKey(const Key('results-row-s4')), findsOneWidget);

    await tester.tap(find.byKey(const Key('results-apply-filters')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('results-row-s4')), findsNothing);
    for (final id in <String>['s1', 's2', 's3']) {
      expect(find.byKey(Key('results-row-$id')), findsOneWidget);
    }
    expect(find.text('Showing 3 results'), findsOneWidget);
    // e2's submissions were fetched once (the first page) and not again.
    expect(
      stub.requests
          .where((r) => r.path.endsWith('/teacher/exams/e2/submissions'))
          .length,
      1,
    );
  });

  testWidgets('two Load more taps reveal three disjoint chunks without '
      'duplicate row keys', (tester) async {
    _setSize(tester, const Size(1100, 6000));
    const count = 51;
    final submissions = <Map<String, dynamic>>[
      for (var i = 1; i <= count; i++)
        _submission(
          id: 's$i',
          examId: 'e1',
          studentId: 'stu$i',
          submittedAt: 1700000000000 - i * 1000,
        ),
    ];
    await pumpResults(
      tester,
      client: _ResultsStub(
        exams: <Map<String, dynamic>>[
          _exam(id: 'e1', classId: 'c1', title: 'Algebra Quiz'),
        ],
        submissionsByExam: <String, List<Map<String, dynamic>>>{
          'e1': submissions,
        },
      ),
    );

    expect(find.text('Showing 25 results'), findsOneWidget);
    expect(find.byKey(const Key('results-row-s25')), findsOneWidget);
    expect(find.byKey(const Key('results-row-s26')), findsNothing);

    await tester.tap(find.byKey(const Key('results-load-more')));
    await tester.pumpAndSettle();
    expect(find.text('Showing 50 results'), findsOneWidget);
    expect(find.byKey(const Key('results-row-s26')), findsOneWidget);
    expect(find.byKey(const Key('results-row-s51')), findsNothing);

    await tester.tap(find.byKey(const Key('results-load-more')));
    await tester.pumpAndSettle();
    expect(find.text('Showing 51 results'), findsOneWidget);
    expect(find.byKey(const Key('results-load-more')), findsNothing);

    // Every row key renders exactly once across all three chunks.
    for (var i = 1; i <= count; i++) {
      expect(find.byKey(Key('results-row-s$i')), findsOneWidget);
    }
    expect(_rowKeys(), findsNWidgets(count));
  });

  testWidgets('a 403 renders the exact fail-closed copy with zero rows and no '
      'filter panel', (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpResults(
      tester,
      client: _ResultsStub(examsStatus: 403),
    );

    expect(find.text("You don't have access to this."), findsOneWidget);
    expect(_rowKeys(), findsNothing);
    expect(find.byKey(const Key('results-filter-class')), findsNothing);
  });

  testWidgets('a generic load failure renders the canonical banner and Retry',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpResults(
      tester,
      client: _ResultsStub(examsStatus: 500),
    );

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Retry'));
    await tester.pumpAndSettle();
    expect(
      stub.requests.where((r) => r.path.endsWith('/teacher/exams')).length,
      2,
    );
  });

  testWidgets('result rows expose no edit, delete or status control',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpResults(tester);

    final mutating = RegExp(r'edit|delete|status', caseSensitive: false);
    for (final id in <String>['s1', 's2', 's3', 's4']) {
      final row = find.byKey(Key('results-row-$id'));
      expect(row, findsOneWidget);
      for (final type in <Type>[
        TextButton,
        FilledButton,
        OutlinedButton,
        IconButton,
      ]) {
        final controls = find.descendant(of: row, matching: find.byType(type));
        for (final control in tester.widgetList(controls)) {
          final label = control is IconButton
              ? '${control.tooltip ?? ''}'
              : (control is TextButton
                  ? _buttonText(control.child)
                  : '');
          expect(mutating.hasMatch(label), isFalse,
              reason: 'row $id must not expose "$label"');
        }
      }
    }
  });

  for (final width in <double>[400, 1100]) {
    testWidgets(
        'long result values ellipsize to one line with the full value in a '
        'tooltip at ${width.toInt()}dp', (tester) async {
      _setSize(tester, Size(width, 1500));
      const longStudent =
          'student-identifier-that-is-far-too-long-for-any-results-cell-000123456789';
      const longExam =
          'A very long exam title that cannot possibly fit in one table cell';
      await pumpResults(
        tester,
        client: _ResultsStub(
          exams: <Map<String, dynamic>>[
            _exam(id: 'e1', classId: 'c1', title: longExam),
          ],
          submissionsByExam: <String, List<Map<String, dynamic>>>{
            'e1': <Map<String, dynamic>>[
              _submission(id: 's1', examId: 'e1', studentId: longStudent),
            ],
          },
        ),
      );

      for (final value in <String>[longStudent, longExam]) {
        expect(find.byTooltip(value), findsOneWidget);
        final text = tester.widget<Text>(find.text(value));
        expect(text.maxLines, 1, reason: '$value must occupy one line');
        expect(
          text.overflow,
          TextOverflow.ellipsis,
          reason: '$value must ellipsize, never clip',
        );
      }
    });
  }

  testWidgets('AllResultsScreen(initialExamId) pre-applies the exam filter',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpResults(tester, initialExamId: 'e2');

    expect(find.byKey(const Key('results-row-s4')), findsOneWidget);
    expect(find.byKey(const Key('results-row-s1')), findsNothing);
    expect(
      tester
          .widget<DropdownButton<String?>>(
            find.byKey(const Key('results-filter-exam')),
          )
          .value,
      'e2',
    );
    expect(
      stub.requests
          .where((r) => r.path.endsWith('/teacher/exams/e1/submissions')),
      isEmpty,
    );
  });
}

String _buttonText(Widget? child) {
  if (child is Text) return child.data ?? '';
  if (child is Row) {
    return child.children.map(_buttonText).where((t) => t.isNotEmpty).join(' ');
  }
  return '';
}
