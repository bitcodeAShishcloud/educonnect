// 04-03 Task 2 (TDD RED): class CRUD, membership assignment and the Unassigned
// chip. Product assignment/push belongs to Plan 04 and is intentionally absent.
// No Firebase, network or credentials — a recording http.Client is injected.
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

class _StubClient extends http.BaseClient {
  _StubClient({this.listBody = '[]', this.listStatus = 200});

  final String listBody;
  final int listStatus;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));

    final isList =
        request.method == 'GET' && request.url.path.endsWith('/admin/classes');
    final status = isList ? listStatus : 200;
    final payload = isList ? listBody : '{}';
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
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
  final assignedClass =
      '[{"class_id":"c1","batch_name":"Batch A","teacher_id":"t1","student_ids":["s1"]}]';
  final unassignedClass =
      '[{"class_id":"c2","batch_name":"Batch B","teacher_id":"","student_ids":[]}]';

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

  testWidgets('assignment PATCHes teacher_id and student_ids to admin/classes/:id',
      (tester) async {
    final stub = await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass),
    );

    final teacher = tester.widget<DropdownButton<String>>(
      find.byKey(const Key('teacher-c1')),
    );
    teacher.onChanged!('t2');
    await tester.enterText(find.byKey(const Key('students-c1')), 's1, s4');
    await tester.ensureVisible(find.byKey(const Key('assign-c1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('assign-c1')));
    await tester.pumpAndSettle();

    final patches = stub.requests.where(
      (r) => r.method == 'PATCH' && r.path == '/api/admin/classes/c1',
    );
    expect(patches, hasLength(1));
    final body = jsonDecode(patches.single.body!) as Map<String, dynamic>;
    expect(body['teacher_id'], 't2');
    expect(body['student_ids'], <String>['s1', 's4']);
    expect(body.containsKey('created_at'), isFalse);
  });

  testWidgets('delete class opens a named dialog with destructive Confirm only',
      (tester) async {
    await pumpClasses(
      tester,
      client: _StubClient(listBody: assignedClass),
    );

    await tester.tap(find.byKey(const Key('delete-c1')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.textContaining('Delete Batch A?'), findsOneWidget);
    expect(find.textContaining('lose access'), findsOneWidget);

    final confirm = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Delete'),
    );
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
