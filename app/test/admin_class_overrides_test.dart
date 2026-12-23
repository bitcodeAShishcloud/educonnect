// 09-03 Task 3 (TDD): the complete Phase 9 override state matrix from
// 09-UI-SPEC UI Considerations — picker empty/loading/error, failure retention,
// 404 clearing, the repeat-archive flip, zero-one-many captions, in-flight
// locking, active-before-archived ordering and fail-closed 403.
//
// No Firebase, network or credentials: a route-aware recording http.Client is
// injected, with configurable per-route status/body and an optional Completer
// gate for in-flight assertions.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart'
    show kAdminLoadErrorCopy;
import 'package:educonnect/features/admin/classes_screen.dart';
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

class _StubResponse {
  _StubResponse({this.status = 200, this.body = '{}', this.gate});

  final int status;
  final String body;
  final Completer<void>? gate;
}

const String _emptyPage =
    '{"items":[],"has_more":false,"next_cursor":null}';

class _StubClient extends http.BaseClient {
  _StubClient({this.classesBody = _emptyPage, this.usersBody = _emptyPage});

  String classesBody;
  String usersBody;
  int classesStatus = 200;
  int usersStatus = 200;
  Completer<void>? usersGate;

  final Map<String, _StubResponse> _overrides = <String, _StubResponse>{};

  /// Next-page responses keyed by the request's `cursor` query parameter.
  final Map<String, _StubResponse> cursorResponses =
      <String, _StubResponse>{};
  final List<_Recorded> requests = <_Recorded>[];
  final List<Map<String, String>> queries = <Map<String, String>>[];

  /// Configure one exact route (`METHOD /api/path`) with a status, body and
  /// optional delay gate.
  void respond(
    String method,
    String path, {
    int status = 200,
    String body = '{}',
    Completer<void>? gate,
  }) {
    _overrides['$method $path'] =
        _StubResponse(status: status, body: body, gate: gate);
  }

  int count(String method, String path) => requests
      .where((r) => r.method == method && r.path == path)
      .length;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    final path = request.url.path;
    final query = request.url.queryParameters;
    requests.add(_Recorded(request.method, path, body));
    queries.add(query);

    final override = _overrides['${request.method} $path'];
    if (override != null) {
      if (override.gate != null) await override.gate!.future;
      return _response(request, override.status, override.body);
    }
    final cursor = query['cursor'];
    final cursorOverride = cursor == null ? null : cursorResponses[cursor];
    if (cursorOverride != null) {
      if (cursorOverride.gate != null) await cursorOverride.gate!.future;
      return _response(
        request,
        cursorOverride.status,
        cursorOverride.body,
      );
    }
    if (request.method == 'GET' && path.endsWith('/admin/classes')) {
      return _response(request, classesStatus, classesBody);
    }
    if (request.method == 'GET' && path.endsWith('/admin/users')) {
      if (usersGate != null) await usersGate!.future;
      return _response(request, usersStatus, usersBody);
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

const String _errorEnvelope =
    '{"error":{"code":"INTERNAL","message":"boom"}}';
const String _targetNotFoundEnvelope =
    '{"error":{"code":"TARGET_NOT_FOUND","message":"user not found"}}';

String _usersJson({
  List<String> teachers = const <String>['t1', 't2'],
  List<String> students = const <String>['s1', 's2', 's3'],
}) {
  return jsonEncode(<String, dynamic>{
    'items': <dynamic>[
      for (final uid in teachers)
        <String, dynamic>{
          'uid': uid,
          'email': '$uid@example.test',
          'role': 'teacher',
        },
      for (final uid in students)
        <String, dynamic>{
          'uid': uid,
          'email': '$uid@example.test',
          'role': 'student',
        },
    ],
    'has_more': false,
    'next_cursor': null,
  });
}

Map<String, dynamic> _classRow({
  String id = 'c1',
  String batch = 'Batch A',
  String teacher = 't1',
  List<String> students = const <String>['s1'],
  String? archivedAt,
}) {
  return <String, dynamic>{
    'class_id': id,
    'batch_name': batch,
    'teacher_id': teacher,
    'student_ids': students,
    if (archivedAt != null) 'archived_at': archivedAt,
  };
}

String _classesJson(
  List<Map<String, dynamic>> rows, {
  bool hasMore = false,
  String? nextCursor,
}) {
  return jsonEncode(<String, dynamic>{
    'items': rows,
    'has_more': hasMore,
    'next_cursor': nextCursor,
  });
}

Future<_StubClient> pumpClasses(
  WidgetTester tester, {
  _StubClient? client,
}) async {
  final stub = client ?? _StubClient();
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
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: Scaffold(body: ClassesScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return stub;
}

Future<void> tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> selectOption(
  WidgetTester tester,
  String pickerKey,
  String label,
) async {
  await tester.tap(find.byKey(Key(pickerKey)));
  await tester.pumpAndSettle();
  await tester.tap(find.text(label).last);
  await tester.pumpAndSettle();
}

void main() {
  test('Phase 9 copy constants match the approved UI-SPEC verbatim', () {
    expect(
      kOwnershipPolicyCopy,
      "The current teacher's scheduled meetings will be cancelled, "
      'unpublished exams will transfer to the new teacher, and students with '
      'an exam already in progress can still finish it. The current teacher '
      'will lose all access to this class. The change is recorded in the audit '
      'log.',
    );
    expect(
      kArchivedClassReason,
      'This class is archived and read-only. Its meetings are cancelled and '
      'its exams are closed; existing submissions and results stay readable.',
    );
    expect(kReassignDisabledReason, 'Choose a teacher to take over this class.');
    expect(kAddDisabledReason, 'Choose a student to add to this class.');
    expect(
      kAddStudentHelper,
      "Added students can join this class's meetings and start its published exams.",
    );
    expect(
      archiveClassDialogBody('Batch A'),
      "Archive Batch A? Its scheduled meetings will be cancelled and its "
      'exams will be closed. Existing submissions and results stay readable. '
      'Teachers and students will lose access to this class, and this '
      "can't be undone from this screen.",
    );
    expect(
      removeStudentDialogBody('s@example.test', 'Batch A'),
      'Remove s@example.test from Batch A? They will lose access to this '
      'class. If they have an exam attempt in progress, they can still finish '
      'and be graded until its deadline. Their recorded results stay visible '
      'to teachers and admins.',
    );
  });

  testWidgets(
      'reassign picker is empty when no other teacher exists (confirm disabled)',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(
        classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
        usersBody: _usersJson(
          teachers: <String>['t1'],
          students: <String>['s1'],
        ),
      ),
    );

    await tapVisible(tester, find.byKey(const Key('class-reassign-c1')));

    expect(find.text(kNoOtherTeachersHeading), findsOneWidget);
    expect(find.text(kNoOtherTeachersBody), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('reassign-dialog-confirm')))
          .onPressed,
      isNull,
    );
  });

  testWidgets(
      'add picker is empty when every student is enrolled (confirm disabled)',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(
        classesBody: _classesJson(<Map<String, dynamic>>[
          _classRow(students: <String>['s1', 's2']),
        ]),
        usersBody: _usersJson(
          teachers: <String>['t1'],
          students: <String>['s1', 's2'],
        ),
      ),
    );

    await tapVisible(tester, find.byKey(const Key('class-add-student-c1')));

    expect(find.text(kNoMoreStudentsHeading), findsOneWidget);
    expect(find.text(kNoMoreStudentsBody), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('add-student-dialog-confirm')))
          .onPressed,
      isNull,
    );
  });

  testWidgets(
      'picker shows an inline indicator and a disabled confirm while choices load',
      (tester) async {
    final gate = Completer<void>();
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    )..usersGate = gate;
    await pumpClasses(tester, client: stub);

    // The inline 16dp indicator animates forever while the choices load, so
    // this test pumps fixed frames instead of settling.
    await tester.ensureVisible(find.byKey(const Key('class-reassign-c1')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('class-reassign-c1')));
    await tester.pump(const Duration(milliseconds: 300));

    expect(
      find.descendant(
        of: find.byKey(const Key('reassign-teacher-picker-c1')),
        matching: find.byType(CircularProgressIndicator),
      ),
      findsOneWidget,
    );
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('reassign-dialog-confirm')))
          .onPressed,
      isNull,
    );

    gate.complete();
    await tester.pumpAndSettle();
    expect(find.text(kNoOtherTeachersHeading), findsNothing);
  });

  testWidgets(
      'picker load failure shows the dialog banner and Retry reloads the choices',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    )..usersStatus = 500;
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-reassign-c1')));
    final dialog = find.byType(AlertDialog);
    expect(
      find.descendant(of: dialog, matching: find.byType(ErrorBanner)),
      findsOneWidget,
    );

    stub.usersStatus = 200;
    final retry = find.widgetWithText(TextButton, 'Retry');
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();

    expect(
      find.descendant(of: dialog, matching: find.byType(ErrorBanner)),
      findsNothing,
    );
    await tester.tap(find.byKey(const Key('reassign-teacher-picker-c1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('reassign-option-t2')), findsOneWidget);
  });

  testWidgets(
      'a failed reassign keeps the dialog, the selection and the old teacher',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'POST',
      '/api/admin/classes/c1/reassign',
      status: 500,
      body: _errorEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-reassign-c1')));
    await selectOption(tester, 'reassign-teacher-picker-c1', 't2@example.test');
    await tester.tap(find.byKey(const Key('reassign-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text(kAdminActionErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
    // Selection retained and confirm still available.
    expect(find.text('t2@example.test'), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('reassign-dialog-confirm')))
          .onPressed,
      isNotNull,
    );
    // No reload ran: the card was never optimistically mutated.
    expect(stub.count('GET', '/api/admin/classes'), 1);
  });

  testWidgets(
      'a failed add keeps the dialog, the selection and the roster',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'PATCH',
      '/api/admin/classes/c1',
      status: 500,
      body: _errorEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-add-student-c1')));
    await selectOption(tester, 'add-student-picker-c1', 's2@example.test');
    await tester.tap(find.byKey(const Key('add-student-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text(kAdminActionErrorCopy), findsOneWidget);
    expect(find.text('s2@example.test'), findsOneWidget);
    expect(stub.count('GET', '/api/admin/classes'), 1);
  });

  testWidgets(
      'a failed remove shows the list banner and Retry re-runs exactly that PATCH',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'PATCH',
      '/api/admin/classes/c1',
      status: 500,
      body: _errorEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(
      tester,
      find.byKey(const Key('class-remove-student-c1-s1')),
    );
    await tester.tap(find.byKey(const Key('remove-student-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsNothing);
    expect(find.text(kAdminActionErrorCopy), findsOneWidget);
    expect(find.text('s1@example.test'), findsOneWidget,
        reason: 'the roster is unchanged until the server confirms');
    final patches = stub.count('PATCH', '/api/admin/classes/c1');
    expect(patches, 1);

    stub.respond('PATCH', '/api/admin/classes/c1');
    final retry = find.widgetWithText(TextButton, 'Retry');
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(stub.count('PATCH', '/api/admin/classes/c1'), patches + 1);
  });

  testWidgets(
      'a failed archive shows the list banner and Retry re-runs exactly that POST',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'POST',
      '/api/admin/classes/c1/archive',
      status: 500,
      body: _errorEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-archive-c1')));
    await tester.tap(find.byKey(const Key('archive-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.text(kAdminActionErrorCopy), findsOneWidget);
    // The card stays active with its controls restored.
    expect(find.byKey(const Key('class-archive-c1')), findsOneWidget);
    expect(stub.count('POST', '/api/admin/classes/c1/archive'), 1);

    stub.respond('POST', '/api/admin/classes/c1/archive');
    final retry = find.widgetWithText(TextButton, 'Retry');
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(stub.count('POST', '/api/admin/classes/c1/archive'), 2);
  });

  testWidgets(
      'a reassign 404 shows the teacher-gone copy, clears the selection and disables confirm',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'POST',
      '/api/admin/classes/c1/reassign',
      status: 404,
      body: _targetNotFoundEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-reassign-c1')));
    await selectOption(tester, 'reassign-teacher-picker-c1', 't2@example.test');
    await tester.tap(find.byKey(const Key('reassign-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.text(kTeacherGoneCopy), findsOneWidget);
    expect(find.text('t2@example.test'), findsNothing,
        reason: 'the vanished selection is cleared');
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('reassign-dialog-confirm')))
          .onPressed,
      isNull,
    );
  });

  testWidgets(
      'an add 404 shows the student-gone copy, clears the selection and disables confirm',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'PATCH',
      '/api/admin/classes/c1',
      status: 404,
      body: _targetNotFoundEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-add-student-c1')));
    await selectOption(tester, 'add-student-picker-c1', 's2@example.test');
    await tester.tap(find.byKey(const Key('add-student-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.text(kStudentGoneCopy), findsOneWidget);
    expect(find.text('s2@example.test'), findsNothing);
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('add-student-dialog-confirm')))
          .onPressed,
      isNull,
    );
  });

  testWidgets(
      'a repeat archive flips the card to archived with no banner and no snackbar',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond(
      'POST',
      '/api/admin/classes/c1/archive',
      body: jsonEncode(<String, dynamic>{
        'class_id': 'c1',
        'archived': true,
        'claimed': false,
        'meetings_cancelled': 0,
        'exams_closed': 0,
      }),
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-archive-c1')));
    // The server list already reflects the archive marker on reload.
    stub.classesBody = _classesJson(<Map<String, dynamic>>[
      _classRow(archivedAt: '2026-12-12T10:00:00.000Z'),
    ]);
    await tester.tap(find.byKey(const Key('archive-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.text('Archived'), findsOneWidget);
    expect(find.text(kArchivedClassReason), findsOneWidget);
    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.byType(SnackBar), findsNothing);
    expect(find.byKey(const Key('class-archive-c1')), findsNothing);
  });

  testWidgets('the roster caption reads 1 student then N students',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(
        classesBody: _classesJson(<Map<String, dynamic>>[
          _classRow(id: 'c1', batch: 'One', students: <String>['s1']),
          _classRow(id: 'c2', batch: 'Two', students: <String>['s1', 's2']),
        ]),
        usersBody: _usersJson(),
      ),
    );

    expect(find.text('1 student'), findsOneWidget);
    expect(find.text('2 students'), findsOneWidget);
  });

  testWidgets(
      'an unassigned class keeps Reassign teacher with the Unassigned helper',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(
        classesBody: _classesJson(<Map<String, dynamic>>[
          _classRow(teacher: '', students: <String>[]),
        ]),
        usersBody: _usersJson(students: <String>[]),
      ),
    );

    expect(find.text(kUnassignedLabel), findsOneWidget);
    await tapVisible(tester, find.byKey(const Key('class-reassign-c1')));
    expect(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.text(kUnassignedLabel),
      ),
      findsOneWidget,
    );
    expect(find.byKey(const Key('reassign-dialog-confirm')), findsOneWidget);
  });

  testWidgets(
      'a delayed archive allows exactly one request under a double tap and locks every control',
      (tester) async {
    final gate = Completer<void>();
    final stub = _StubClient(
      classesBody: _classesJson(<Map<String, dynamic>>[_classRow()]),
      usersBody: _usersJson(),
    );
    stub.respond('POST', '/api/admin/classes/c1/archive', gate: gate);
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('class-archive-c1')));
    final confirm = find.byKey(const Key('archive-dialog-confirm'));
    // Same-frame double tap: the second tap must be a no-op.
    await tester.tap(confirm);
    await tester.tap(confirm, warnIfMissed: false);
    await tester.pump();

    expect(stub.count('POST', '/api/admin/classes/c1/archive'), 1);
    for (final key in <String>[
      'class-archive-c1',
      'class-reassign-c1',
      'class-add-student-c1',
      'class-remove-student-c1-s1',
    ]) {
      expect(
        tester.widget<TextButton>(find.byKey(Key(key))).onPressed,
        isNull,
        reason: '$key must be locked while a save is in flight',
      );
    }
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Create Class').first,
          )
          .onPressed,
      isNull,
    );

    // Another card action cannot start a second flow.
    await tester.tap(find.byKey(const Key('class-reassign-c1')),
        warnIfMissed: false);
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('reassign-teacher-picker-c1')), findsNothing);

    stub.classesBody = _classesJson(<Map<String, dynamic>>[
      _classRow(archivedAt: '2026-12-12T10:00:00.000Z'),
    ]);
    gate.complete();
    await tester.pumpAndSettle();
    expect(find.text('Archived'), findsOneWidget);
  });

  testWidgets(
      'active cards render before archived cards preserving server order',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(
        classesBody: _classesJson(<Map<String, dynamic>>[
          _classRow(id: 'c1', batch: 'Active A'),
          _classRow(
            id: 'c2',
            batch: 'Archived B',
            archivedAt: '2026-12-12T10:00:00.000Z',
          ),
          _classRow(id: 'c3', batch: 'Active C'),
        ]),
        usersBody: _usersJson(),
      ),
    );

    final yA = tester.getTopLeft(find.text('Active A')).dy;
    final yB = tester.getTopLeft(find.text('Archived B')).dy;
    final yC = tester.getTopLeft(find.text('Active C')).dy;
    expect(yA, lessThan(yC));
    expect(yC, lessThan(yB));
  });

  testWidgets('a 403 on load fails closed with the access copy and no cards',
      (tester) async {
    final stub = _StubClient(
      classesBody: '{"error":{"code":"FORBIDDEN","message":"Forbidden"}}',
      usersBody: _usersJson(),
    )..classesStatus = 403;
    await pumpClasses(tester, client: stub);

    expect(find.text("You don't have access to this."), findsOneWidget);
    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.byKey(const Key('class-status-c1')), findsNothing);
  });

  testWidgets(
      'load more appends the next cursor page, dedupes class ids and preserves '
      'active-before-archived ordering across pages', (tester) async {
    final gate = Completer<void>();
    final stub = _StubClient(
      classesBody: _classesJson(
        <Map<String, dynamic>>[
          _classRow(id: 'c1', batch: 'Active A'),
          _classRow(
            id: 'c2',
            batch: 'Archived B',
            archivedAt: '2026-12-12T10:00:00.000Z',
          ),
        ],
        hasMore: true,
        nextCursor: 'cur1',
      ),
      usersBody: _usersJson(),
    );
    stub.cursorResponses['cur1'] = _StubResponse(
      body: _classesJson(<Map<String, dynamic>>[
        _classRow(id: 'c1', batch: 'Active A'),
        _classRow(id: 'c4', batch: 'Active D'),
        _classRow(
          id: 'c5',
          batch: 'Archived E',
          archivedAt: '2026-12-13T10:00:00.000Z',
        ),
      ]),
      gate: gate,
    );
    await pumpClasses(tester, client: stub);

    expect(stub.queries.first['limit'], '25');
    expect(find.byKey(const Key('admin-classes-load-more')), findsOneWidget);

    await tester.ensureVisible(
      find.byKey(const Key('admin-classes-load-more')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('admin-classes-load-more')));
    await tester.pump();

    final loading = find.byKey(const Key('admin-classes-loading-more'));
    expect(loading, findsOneWidget);
    expect(tester.getSize(loading), const Size(40, 40));
    expect(find.byKey(const Key('admin-classes-load-more')), findsNothing);

    gate.complete();
    await tester.pumpAndSettle();

    expect(stub.queries.last['cursor'], 'cur1');
    expect(stub.queries.last['limit'], '25');
    expect(find.byKey(const Key('class-status-c1')), findsOneWidget);
    expect(find.text('Active A'), findsOneWidget);
    expect(find.text('Active D'), findsOneWidget);
    expect(find.text('Archived B'), findsOneWidget);
    expect(find.text('Archived E'), findsOneWidget);
    expect(find.byKey(const Key('admin-classes-load-more')), findsNothing);

    final yA = tester.getTopLeft(find.text('Active A')).dy;
    final yD = tester.getTopLeft(find.text('Active D')).dy;
    final yB = tester.getTopLeft(find.text('Archived B')).dy;
    final yE = tester.getTopLeft(find.text('Archived E')).dy;
    expect(yA, lessThan(yD));
    expect(yD, lessThan(yB));
    expect(yB, lessThan(yE));
  });

  testWidgets(
      'a next-page failure keeps loaded cards and Retry fetches the same cursor',
      (tester) async {
    final stub = _StubClient(
      classesBody: _classesJson(
        <Map<String, dynamic>>[_classRow(id: 'c1', batch: 'Active A')],
        hasMore: true,
        nextCursor: 'cur1',
      ),
      usersBody: _usersJson(),
    );
    stub.cursorResponses['cur1'] = _StubResponse(
      status: 500,
      body: _errorEnvelope,
    );
    await pumpClasses(tester, client: stub);

    await tapVisible(tester, find.byKey(const Key('admin-classes-load-more')));

    expect(find.text('Active A'), findsOneWidget);
    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
    expect(find.byKey(const Key('admin-classes-load-more')), findsOneWidget);
    final retry = find.byKey(const Key('admin-classes-load-more-retry'));
    expect(retry, findsOneWidget);

    stub.cursorResponses['cur1'] = _StubResponse(
      body: _classesJson(<Map<String, dynamic>>[
        _classRow(id: 'c2', batch: 'Active B'),
      ]),
    );
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();

    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.text('Active A'), findsOneWidget);
    expect(find.text('Active B'), findsOneWidget);
    expect(find.byKey(const Key('admin-classes-load-more')), findsNothing);
    expect(stub.queries.last['cursor'], 'cur1');
  });
}
