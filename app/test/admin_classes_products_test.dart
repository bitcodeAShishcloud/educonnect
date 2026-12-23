// 04-03 Task 2 (TDD RED), reworked for Phase 9 (09-03 Task 1): the Classes
// screen anatomy from 09-UI-SPEC. The superseded row controls (inline teacher
// dropdown, comma-separated student field, combined Assign, red delete icon)
// are gone; each override is a dialog with verbatim copy and a server-confirmed
// reload. No Firebase, network or credentials — a recording http.Client is
// injected and serves both admin/classes and admin/users.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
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

  @override
  String toString() => '$method $path $body';
}

const String _emptyPage =
    '{"items":[],"has_more":false,"next_cursor":null}';

String _page(Object items, {bool hasMore = false, String? nextCursor}) {
  return jsonEncode(<String, dynamic>{
    'items': items,
    'has_more': hasMore,
    'next_cursor': nextCursor,
  });
}

class _StubClient extends http.BaseClient {
  _StubClient({
    this.listBody = _emptyPage,
    this.listStatus = 200,
    this.usersBody = _emptyPage,
  });

  final String listBody;
  final int listStatus;
  final String usersBody;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));

    final path = request.url.path;
    var status = 200;
    var payload = '{}';
    if (request.method == 'GET' && path.endsWith('/admin/classes')) {
      status = listStatus;
      payload = listBody;
    } else if (request.method == 'GET' && path.endsWith('/admin/users')) {
      payload = usersBody;
    }
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

Future<void> tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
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

void main() {
  final usersBody = _page(<dynamic>[
    <String, dynamic>{
      'uid': 't1',
      'email': 'teacher1@example.test',
      'role': 'teacher',
    },
    <String, dynamic>{
      'uid': 't2',
      'email': 'teacher2@example.test',
      'role': 'teacher',
    },
    <String, dynamic>{
      'uid': 's1',
      'email': 'student1@example.test',
      'role': 'student',
    },
    <String, dynamic>{
      'uid': 's2',
      'email': 'student2@example.test',
      'role': 'student',
    },
  ]);
  final assignedClass = _page(<dynamic>[
    <String, dynamic>{
      'class_id': 'c1',
      'batch_name': 'Batch A',
      'teacher_id': 't1',
      'student_ids': <String>['s1'],
    },
  ]);
  final unassignedClass = _page(<dynamic>[
    <String, dynamic>{
      'class_id': 'c2',
      'batch_name': 'Batch B',
      'teacher_id': '',
      'student_ids': <String>[],
    },
  ]);
  final mixedClasses = _page(<dynamic>[
    <String, dynamic>{
      'class_id': 'c1',
      'batch_name': 'Batch A',
      'teacher_id': 't1',
      'student_ids': <String>['s1'],
    },
    <String, dynamic>{
      'class_id': 'c3',
      'batch_name': 'Batch C',
      'teacher_id': 't1',
      'student_ids': <String>['s1'],
      'archived_at': '2026-12-12T10:00:00.000Z',
    },
  ]);

  testWidgets('empty class list renders the Admin-classes empty copy and Create Class',
      (tester) async {
    await pumpClasses(tester);

    expect(find.text(kAdminClassesEmptyBody), findsOneWidget);
    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Create Class'), findsWidgets);
  });

  testWidgets('class load failure renders canonical error copy with Retry', (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(
        listBody: '{"error":{"code":"INTERNAL","message":"boom"}}',
        listStatus: 500,
      ),
    );

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminClassesErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
  });

  testWidgets('a class without a teacher or students shows the Unassigned chip',
      (tester) async {
    await pumpClasses(tester, client: _StubClient(listBody: unassignedClass));

    expect(find.text(kUnassignedLabel), findsWidgets);
    expect(find.text('Batch B'), findsOneWidget);
    // A teacherless class keeps reassignment available.
    expect(find.byKey(const Key('class-reassign-c2')), findsOneWidget);
  });

  testWidgets('create posts the locked class schema and refuses an empty class id',
      (tester) async {
    final stub = await pumpClasses(tester);

    await tester.tap(find.widgetWithText(FilledButton, 'Create Class').first);
    await tester.pumpAndSettle();
    expect(find.text(kInvalidClassIdCopy), findsOneWidget);
    expect(
      stub.requests.where((r) => r.method == 'POST' && r.path == '/api/admin/classes'),
      isEmpty,
    );

    await tester.enterText(find.byKey(const Key('create-class-id')), 'c9');
    await tester.enterText(find.byKey(const Key('create-batch-name')), 'Batch C');
    await tester.enterText(find.byKey(const Key('create-teacher-id')), 't9');
    await tester.enterText(find.byKey(const Key('create-student-ids')), 's1, s2');
    await tester.tap(find.widgetWithText(FilledButton, 'Create Class').first);
    await tester.pumpAndSettle();

    final created = stub.requests.where(
      (r) => r.method == 'POST' && r.path == '/api/admin/classes',
    );
    expect(created, hasLength(1));
    final body = jsonDecode(created.single.body!) as Map<String, dynamic>;
    expect(body['class_id'], 'c9');
    expect(body['batch_name'], 'Batch C');
    expect(body['teacher_id'], 't9');
    expect(body['student_ids'], <String>['s1', 's2']);
    expect(body.containsKey('created_at'), isFalse, reason: 'server owns the timestamp');
  });

  testWidgets(
      'an active card renders the status chip, resolved teacher, roster count and '
      'the override actions', (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass, usersBody: usersBody),
    );

    expect(find.text('Batch A'), findsOneWidget);
    final status = find.byKey(const Key('class-status-c1'));
    expect(status, findsOneWidget);
    expect(find.descendant(of: status, matching: find.text('Active')), findsOneWidget);
    expect(find.text('teacher1@example.test'), findsWidgets);
    expect(find.text('1 student'), findsOneWidget);
    expect(find.text('student1@example.test'), findsOneWidget);
    expect(find.byKey(const Key('class-reassign-c1')), findsOneWidget);
    expect(find.byKey(const Key('class-add-student-c1')), findsOneWidget);
    expect(find.byKey(const Key('class-archive-c1')), findsOneWidget);
    expect(find.byKey(const Key('class-remove-student-c1-s1')), findsOneWidget);
    // The superseded row controls are gone.
    expect(find.byKey(const Key('teacher-c1')), findsNothing);
    expect(find.byKey(const Key('students-c1')), findsNothing);
    expect(find.byKey(const Key('assign-c1')), findsNothing);
    expect(find.byKey(const Key('delete-c1')), findsNothing);
  });

  testWidgets('a zero-student roster renders the empty heading/body and keeps Add student',
      (tester) async {
    await pumpClasses(tester, client: _StubClient(listBody: unassignedClass));

    expect(find.text(kRosterEmptyHeading), findsOneWidget);
    expect(find.text(kRosterEmptyBody), findsOneWidget);
    expect(find.byKey(const Key('class-add-student-c2')), findsOneWidget);
    expect(find.text('0 students'), findsOneWidget);
  });

  testWidgets('archived cards render last with the Archived chip, reason line and no controls',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: mixedClasses, usersBody: usersBody),
    );

    expect(find.byKey(const Key('class-status-c1')), findsOneWidget);
    final archivedStatus = find.byKey(const Key('class-status-c3'));
    expect(archivedStatus, findsOneWidget);
    expect(
      find.descendant(of: archivedStatus, matching: find.text('Archived')),
      findsOneWidget,
    );
    expect(find.text(kArchivedClassReason), findsOneWidget);
    expect(find.byKey(const Key('class-reassign-c3')), findsNothing);
    expect(find.byKey(const Key('class-add-student-c3')), findsNothing);
    expect(find.byKey(const Key('class-archive-c3')), findsNothing);
    expect(find.byKey(const Key('class-remove-student-c3-s1')), findsNothing);
    // Ordering: the active card is above the archived one.
    expect(
      tester.getTopLeft(find.text('Batch A')).dy,
      lessThan(tester.getTopLeft(find.text('Batch C')).dy),
    );
  });

  testWidgets('the reassign dialog states the ownership policy and the disabled reason',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass, usersBody: usersBody),
    );

    await tapVisible(tester, find.byKey(const Key('class-reassign-c1')));

    expect(find.text('Reassign teacher'), findsWidgets);
    expect(find.text(kOwnershipPolicyCopy), findsOneWidget);
    expect(find.text(kReassignDisabledReason), findsOneWidget);
    await tester.tap(find.byKey(const Key('reassign-teacher-picker-c1')));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('reassign-option-t2')),
      findsOneWidget,
      reason: 'other teacher accounts are offered',
    );
    expect(
      find.byKey(const Key('reassign-option-t1')),
      findsNothing,
      reason: 'the current teacher is excluded from the picker',
    );
    expect(find.byKey(const Key('reassign-dialog-confirm')), findsOneWidget);
  });

  testWidgets('the add-student dialog renders its helper and the disabled reason',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass, usersBody: usersBody),
    );

    await tapVisible(tester, find.byKey(const Key('class-add-student-c1')));

    expect(find.text(kAddStudentHelper), findsOneWidget);
    expect(find.text(kAddDisabledReason), findsOneWidget);
    await tester.tap(find.byKey(const Key('add-student-picker-c1')));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('add-option-s2')),
      findsOneWidget,
      reason: 'unenrolled student accounts are offered',
    );
    expect(
      find.byKey(const Key('add-option-s1')),
      findsNothing,
      reason: 'already-enrolled students are excluded',
    );
    expect(find.byKey(const Key('add-student-dialog-confirm')), findsOneWidget);
  });

  testWidgets('the remove dialog names the student and class with the consequence copy',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass, usersBody: usersBody),
    );

    await tapVisible(
      tester,
      find.byKey(const Key('class-remove-student-c1-s1')),
    );

    expect(
      find.text(removeStudentDialogBody('student1@example.test', 'Batch A')),
      findsOneWidget,
    );
    final confirm =
        tester.widget<FilledButton>(find.byKey(const Key('remove-student-dialog-confirm')));
    expect(
      confirm.style?.backgroundColor?.resolve(<WidgetState>{}),
      kDestructiveColor,
    );
  });

  testWidgets('the archive dialog names the class with the consequence copy',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass, usersBody: usersBody),
    );

    await tapVisible(tester, find.byKey(const Key('class-archive-c1')));

    expect(find.text(archiveClassDialogBody('Batch A')), findsOneWidget);
    final confirm =
        tester.widget<FilledButton>(find.byKey(const Key('archive-dialog-confirm')));
    expect(
      confirm.style?.backgroundColor?.resolve(<WidgetState>{}),
      kDestructiveColor,
    );
    final cancel = tester.widget<TextButton>(
      find.widgetWithText(TextButton, 'Cancel'),
    );
    expect(
      cancel.style?.backgroundColor?.resolve(<WidgetState>{}),
      isNot(kDestructiveColor),
    );
  });
}
