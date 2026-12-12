// 06-04 Task 1 (TDD RED): Overview admin-tools tiles and the teacher
// permissions screen. No Firebase, network or credentials: a recording
// http.Client stands in for the one ApiClient seam, the real theme and the
// shared ErrorBanner are exercised, and every assertion is on a fixed key,
// exact UI-SPEC copy or the recorded request.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart';
import 'package:educonnect/features/admin/audit_log_screen.dart';
import 'package:educonnect/features/admin/overview_screen.dart';
import 'package:educonnect/features/admin/permissions_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _Recorded {
  _Recorded(this.method, this.path, this.query, this.body);

  final String method;
  final String path;
  final String query;
  final String? body;

  @override
  String toString() => '$method $path?$query $body';
}

class _StubClient extends http.BaseClient {
  _StubClient({
    this.teachersBody = '[]',
    this.teachersStatus = 200,
    this.patchStatus = 200,
    this.patchBody,
    this.gate,
    this.patchGate,
  });

  final String teachersBody;
  final int teachersStatus;
  final int patchStatus;
  final String? patchBody;

  /// When set, the first GET waits for the test to complete it (loading test).
  final Completer<void>? gate;

  /// When set, the PATCH waits for the test to complete it (in-flight test).
  final Completer<void>? patchGate;

  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(
      _Recorded(request.method, request.url.path, request.url.query, body),
    );
    final path = request.url.path;
    if (request.method == 'GET' && path.endsWith('/admin/teachers')) {
      if (gate != null) await gate!.future;
      return _response(request, teachersStatus, teachersBody);
    }
    if (request.method == 'PATCH' && path.contains('/admin/teachers/')) {
      if (patchGate != null) await patchGate!.future;
      return _response(request, patchStatus, patchBody ?? '{}');
    }
    if (request.method == 'GET' && path.endsWith('/admin/audit')) {
      return _response(
        request,
        200,
        '{"entries":[],"has_more":false,"next_cursor":null}',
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

const String kTwoTeachersJson = '['
    '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
    '"permissions":{"scheduleClasses":true,"createExams":false}},'
    '{"uid":"t2","email":"grace@example.test","name":"Grace Hopper",'
    '"permissions":{}}'
    ']';

const String kOneTeacherJson = '['
    '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
    '"permissions":{"scheduleClasses":false,"createExams":false}}'
    ']';

const String kTeachersErrorJson =
    '{"error":{"code":"INTERNAL","message":"boom"}}';
const String kForbiddenJson =
    '{"error":{"code":"FORBIDDEN","message":"Forbidden"}}';

ApiClient _api(_StubClient stub) => ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: stub,
      getIdToken: () async => 'test-token',
    );

Future<_StubClient> pumpPermissions(
  WidgetTester tester, {
  _StubClient? client,
  bool settle = true,
}) async {
  final stub = client ?? _StubClient();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(_api(stub)),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: const PermissionsScreen(),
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

Future<ProviderContainer> pumpOverview(
  WidgetTester tester, {
  _StubClient? client,
}) async {
  final stub = client ?? _StubClient(teachersBody: kOneTeacherJson);
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(_api(stub)),
      adminDashboardProvider.overrideWith(
        (ref) async =>
            const AdminDashboardCounts(users: 1, meetings: 2, exams: 3),
      ),
    ],
  );
  container.read(roleSectionProvider.notifier).state = 1;
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: AppTheme.theme,
        home: const Scaffold(body: OverviewScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}

void _setSize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Switch _switch(WidgetTester tester, String permission, String uid) {
  return tester.widget<Switch>(
    find.byKey(Key('permission-switch-$permission-$uid')),
  );
}

FilledButton _dialogConfirm(WidgetTester tester) {
  return tester.widget<FilledButton>(
    find.byKey(const Key('permission-dialog-confirm')),
  );
}

Color? _fillOf(WidgetTester tester, FilledButton button) {
  return button.style?.backgroundColor?.resolve(<WidgetState>{});
}

void main() {
  testWidgets(
      'Overview renders both admin-tools tiles and each pushes its screen '
      'without changing the shell section', (tester) async {
    final container = await pumpOverview(tester);

    expect(find.byKey(const Key('admin-tools-permissions')), findsOneWidget);
    expect(find.byKey(const Key('admin-tools-audit')), findsOneWidget);
    expect(find.text('Admin tools'), findsOneWidget);

    await tester.tap(find.byKey(const Key('admin-tools-permissions')));
    await tester.pumpAndSettle();
    expect(find.byType(PermissionsScreen), findsOneWidget);
    expect(container.read(roleSectionProvider), 1);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.byType(OverviewScreen), findsOneWidget);

    await tester.tap(find.byKey(const Key('admin-tools-audit')));
    await tester.pumpAndSettle();
    expect(find.byType(AuditLogScreen), findsOneWidget);
    expect(container.read(roleSectionProvider), 1);
  });

  testWidgets(
      'the Admin tools tile subtitle ellipsizes to one line at phone width '
      'and the pushed screen carries the full capability', (tester) async {
    _setSize(tester, const Size(400, 800));
    await pumpOverview(tester);

    const permissionsSubtitle =
        'Allow or block scheduling and exam creation for each teacher.';
    const auditSubtitle = 'Review every privileged admin action.';

    for (final subtitle in <String>[permissionsSubtitle, auditSubtitle]) {
      final text = tester.widget<Text>(find.text(subtitle));
      expect(text.maxLines, 1, reason: '$subtitle must be one line');
      expect(
        text.overflow,
        TextOverflow.ellipsis,
        reason: '$subtitle must ellipsize, never clip',
      );
    }
    // The longest subtitle actually overflows the phone-width tile.
    expect(
      tester
          .renderObject<RenderParagraph>(find.text(permissionsSubtitle))
          .didExceedMaxLines,
      isTrue,
    );

    // Widen before pushing: the test font (Ahem) makes the permissions switch
    // row wider than a phone, which is unrelated to the subtitle backstop.
    tester.view.physicalSize = const Size(800, 800);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('admin-tools-permissions')));
    await tester.pumpAndSettle();
    expect(find.byType(PermissionsScreen), findsOneWidget);
    // The full description lives on the pushed screen as the two capability
    // labels the tile abbreviates.
    expect(find.text(kScheduleSwitchLabel), findsOneWidget);
    expect(find.text(kExamsSwitchLabel), findsOneWidget);
  });

  testWidgets('rows reflect server state and the caption pluralizes',
      (tester) async {
    await pumpPermissions(
      tester,
      client: _StubClient(teachersBody: kTwoTeachersJson),
    );

    expect(find.text('2 teachers'), findsOneWidget);
    expect(_switch(tester, 'schedule', 't1').value, isTrue);
    expect(_switch(tester, 'exams', 't1').value, isFalse);
    expect(_switch(tester, 'schedule', 't2').value, isFalse);
    expect(_switch(tester, 'exams', 't2').value, isFalse);
    expect(
      find.text(
        'Control what each teacher can do. Changes apply immediately and are recorded in the audit log.',
      ),
      findsOneWidget,
    );

    await pumpPermissions(
      tester,
      client: _StubClient(teachersBody: kOneTeacherJson),
    );
    expect(find.text('1 teacher'), findsOneWidget);
  });

  testWidgets(
      'a long teacher name and email ellipsize to one line with the full '
      'value in the row Semantics label and the confirmation dialog',
      (tester) async {
    // The switch row is wider than a phone under the test font (Ahem glyphs
    // are square), so the row truncation is asserted on the default surface
    // where the name column is Expanded and constrained.
    _setSize(tester, const Size(800, 800));
    const longName =
        'Alexandria Bartholomew Fitzgerald-Worthington the Third';
    const longEmail =
        'alexandria.bartholomew.fitzgerald-worthington@very-long-school-domain.example.test';
    final teachersJson = jsonEncode(<Map<String, Object>>[
      <String, Object>{
        'uid': 't1',
        'email': longEmail,
        'name': longName,
        'permissions': <String, bool>{
          'scheduleClasses': false,
          'createExams': false,
        },
      },
    ]);
    await pumpPermissions(
      tester,
      client: _StubClient(teachersBody: teachersJson),
    );

    for (final value in <String>[longName, longEmail]) {
      final text = tester.widget<Text>(find.text(value));
      expect(text.maxLines, 1, reason: '$value must occupy one line');
      expect(
        text.overflow,
        TextOverflow.ellipsis,
        reason: '$value must ellipsize, never clip',
      );
      expect(
        tester.renderObject<RenderParagraph>(find.text(value)).didExceedMaxLines,
        isTrue,
        reason: '$value must actually overflow the constrained row',
      );
    }
    // The row semantics carry the untruncated values for screen readers.
    expect(
      find.byWidgetPredicate(
        (Widget widget) =>
            widget is Semantics &&
            widget.properties.label == '$longName, $longEmail',
      ),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('permission-switch-schedule-t1')));
    await tester.pumpAndSettle();
    expect(
      find.text('Allow $longName to schedule and start live classes?'),
      findsOneWidget,
    );
  });

  testWidgets('granting schedule opens the Allow dialog and PATCHes one key',
      (tester) async {
    final stub = await pumpPermissions(
      tester,
      client: _StubClient(
        teachersBody: kOneTeacherJson,
        patchBody: '{"scheduleClasses":true,"createExams":false}',
      ),
    );

    await tester.tap(
      find.byKey(const Key('permission-switch-schedule-t1')),
    );
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(
      find.text('Allow Ada Lovelace to schedule and start live classes?'),
      findsOneWidget,
    );
    expect(find.text('Allow'), findsOneWidget);
    expect(_fillOf(tester, _dialogConfirm(tester)), AppTheme.accent);

    await tester.tap(find.byKey(const Key('permission-dialog-confirm')));
    await tester.pumpAndSettle();

    final patches = stub.requests
        .where((r) =>
            r.method == 'PATCH' &&
            r.path == '/api/admin/teachers/t1/permissions')
        .toList();
    expect(patches, hasLength(1));
    expect(
      jsonDecode(patches.single.body!),
      equals(<String, dynamic>{'scheduleClasses': true}),
    );
    expect(_switch(tester, 'schedule', 't1').value, isTrue);
  });

  testWidgets('granting exams PATCHes only createExams', (tester) async {
    final stub = await pumpPermissions(
      tester,
      client: _StubClient(
        teachersBody: kOneTeacherJson,
        patchBody: '{"scheduleClasses":false,"createExams":true}',
      ),
    );

    await tester.tap(find.byKey(const Key('permission-switch-exams-t1')));
    await tester.pumpAndSettle();
    expect(
      find.text('Allow Ada Lovelace to create and publish exams?'),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('permission-dialog-confirm')));
    await tester.pumpAndSettle();

    final patch = stub.requests
        .singleWhere((r) => r.method == 'PATCH');
    expect(
      jsonDecode(patch.body!),
      equals(<String, dynamic>{'createExams': true}),
    );
  });

  testWidgets(
      'revoking schedule uses the exact UI-SPEC copy and a destructive Block',
      (tester) async {
    await pumpPermissions(
      tester,
      client: _StubClient(teachersBody: kTwoTeachersJson),
    );

    await tester.tap(
      find.byKey(const Key('permission-switch-schedule-t1')),
    );
    await tester.pumpAndSettle();

    expect(
      find.text(
        'Block Ada Lovelace from scheduling and starting live classes? '
        'Everything already scheduled stays available.',
      ),
      findsOneWidget,
    );
    expect(find.text('Block'), findsOneWidget);
    expect(_fillOf(tester, _dialogConfirm(tester)), AppTheme.destructive);
  });

  testWidgets('revoking exams uses the exact UI-SPEC copy', (tester) async {
    await pumpPermissions(
      tester,
      client: _StubClient(
        teachersBody:
            '[{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
            '"permissions":{"scheduleClasses":false,"createExams":true}}]',
      ),
    );

    await tester.tap(find.byKey(const Key('permission-switch-exams-t1')));
    await tester.pumpAndSettle();

    expect(
      find.text(
        'Block Ada Lovelace from creating and publishing exams? '
        'Exams already published stay available to students until they close.',
      ),
      findsOneWidget,
    );
    expect(_fillOf(tester, _dialogConfirm(tester)), AppTheme.destructive);
  });

  testWidgets('Cancel leaves the switch unchanged and sends no PATCH',
      (tester) async {
    final stub = await pumpPermissions(
      tester,
      client: _StubClient(teachersBody: kOneTeacherJson),
    );

    await tester.tap(
      find.byKey(const Key('permission-switch-schedule-t1')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();

    expect(_switch(tester, 'schedule', 't1').value, isFalse);
    expect(stub.requests.where((r) => r.method == 'PATCH'), isEmpty);
  });

  testWidgets(
      'a failed save reverts the switch and shows the Dismissable action error',
      (tester) async {
    await pumpPermissions(
      tester,
      client: _StubClient(
        teachersBody: kOneTeacherJson,
        patchStatus: 500,
        patchBody: kTeachersErrorJson,
      ),
    );

    await tester.tap(
      find.byKey(const Key('permission-switch-schedule-t1')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('permission-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(_switch(tester, 'schedule', 't1').value, isFalse,
        reason: 'no optimistic value may survive a failed save');
    expect(find.text(kPermissionSaveErrorCopy), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Dismiss'));
    await tester.pumpAndSettle();
    expect(find.text(kPermissionSaveErrorCopy), findsNothing);
  });

  testWidgets(
      'while the PATCH is in flight both row switches are disabled with a '
      '16dp indicator', (tester) async {
    final gate = Completer<void>();
    await pumpPermissions(
      tester,
      client: _StubClient(teachersBody: kTwoTeachersJson, patchGate: gate),
    );

    await tester.tap(
      find.byKey(const Key('permission-switch-schedule-t2')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('permission-dialog-confirm')));
    await tester.pump();

    expect(
      _switch(tester, 'schedule', 't2').onChanged,
      isNull,
      reason: 'schedule switch disabled while saving',
    );
    expect(
      _switch(tester, 'exams', 't2').onChanged,
      isNull,
      reason: 'exams switch disabled while saving',
    );
    expect(
      _switch(tester, 'schedule', 't1').onChanged,
      isNotNull,
      reason: 'other rows stay interactive',
    );
    final indicator =
        find.byKey(const Key('permission-saving-t2'));
    expect(indicator, findsOneWidget);
    expect(tester.getSize(indicator), const Size(16, 16));

    gate.complete();
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('permission-saving-t2')), findsNothing);
  });

  testWidgets('empty list renders the permissions empty state',
      (tester) async {
    await pumpPermissions(tester);

    expect(find.text('No teachers yet'), findsOneWidget);
    expect(
      find.text(
          'Teacher accounts will appear here once an admin creates them.'),
      findsOneWidget,
    );
    expect(find.byType(Switch), findsNothing);
  });

  testWidgets('loading renders a centered 40dp progress indicator',
      (tester) async {
    final gate = Completer<void>();
    await pumpPermissions(
      tester,
      client: _StubClient(gate: gate),
      settle: false,
    );

    final indicator = find.byType(CircularProgressIndicator);
    expect(indicator, findsOneWidget);
    expect(tester.getSize(indicator), const Size(40, 40));
    expect(find.byType(Switch), findsNothing);

    gate.complete();
    await tester.pumpAndSettle();
  });

  testWidgets('load failure renders the canonical banner with Retry',
      (tester) async {
    final stub = await pumpPermissions(
      tester,
      client: _StubClient(
        teachersBody: kTeachersErrorJson,
        teachersStatus: 500,
      ),
    );

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Retry'));
    await tester.pumpAndSettle();
    expect(
      stub.requests
          .where((r) =>
              r.method == 'GET' && r.path.endsWith('/admin/teachers'))
          .length,
      2,
    );
  });

  testWidgets('a 403 renders the fail-closed copy and zero teacher rows',
      (tester) async {
    await pumpPermissions(
      tester,
      client: _StubClient(
        teachersBody: kForbiddenJson,
        teachersStatus: 403,
      ),
    );

    expect(find.text("You don't have access to this."), findsOneWidget);
    expect(find.byType(Switch), findsNothing);
    expect(find.text('Ada Lovelace'), findsNothing);
  });
}
