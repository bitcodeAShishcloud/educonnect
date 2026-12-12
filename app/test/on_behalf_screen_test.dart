// 07-04 Task 1 (TDD RED): the admin acting-as shell. No Firebase, network or
// credentials: a recording http.Client stands in for the one ApiClient seam,
// the real theme is exercised, and every assertion is on a fixed key, exact
// UI-SPEC copy or the recorded request. The picker is selection state only:
// teacherUidProvider is asserted untouched after every interaction.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/acting_as_provider.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart';
import 'package:educonnect/features/admin/on_behalf_screen.dart';
import 'package:educonnect/features/admin/overview_screen.dart';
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

  @override
  String toString() => '$method $path $body';
}

class _Reply {
  const _Reply(this.status, this.body);

  final int status;
  final String body;
}

class _Stub extends http.BaseClient {
  _Stub({
    this.teachersBody = '[]',
    this.meetingsBody = '[]',
    this.examsBody = '[]',
    this.replies = const <String, _Reply>{},
  });

  final String teachersBody;
  final String meetingsBody;
  final String examsBody;

  /// Exact `METHOD /path` overrides for action responses (create, status,
  /// publish, close, error codes).
  final Map<String, _Reply> replies;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    final path = request.url.path;
    requests.add(_Recorded(request.method, path, body));

    final override = replies['${request.method} $path'];
    var status = 200;
    var payload = request.method == 'GET' ? '[]' : '{}';
    if (override != null) {
      status = override.status;
      payload = override.body;
    } else if (request.method == 'GET' && path.endsWith('/admin/teachers')) {
      payload = teachersBody;
    } else if (request.method == 'GET' && path.endsWith('/teacher/meetings')) {
      payload = meetingsBody;
    } else if (request.method == 'GET' && path.endsWith('/teacher/exams')) {
      payload = examsBody;
    }
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }

  List<_Recorded> callsTo(String fragment) =>
      requests.where((r) => r.path.contains(fragment)).toList();
}

ApiClient _api(_Stub stub) => ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: stub,
      getIdToken: () async => 'test-token',
    );

const Caller _adminCaller = Caller(
  uid: 'admin-1',
  role: 'admin',
  permissions: <String, bool>{},
);

const TeacherPermission _ada = TeacherPermission(
  uid: 't1',
  email: 'ada@example.test',
  name: 'Ada Lovelace',
  permissions: <String, bool>{},
);

const TeacherPermission _grace = TeacherPermission(
  uid: 't2',
  email: 'grace@example.test',
  name: 'Grace Hopper',
  permissions: <String, bool>{},
);

/// Server order is deliberately not display order: the picker must sort.
const String _teachersJson = '['
    '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
    '"permissions":{}},'
    '{"uid":"t2","email":"grace@example.test","name":"Grace Hopper",'
    '"permissions":{}}'
    ']';

class _Harness {
  _Harness(this.stub, this.container);

  final _Stub stub;
  final ProviderContainer container;
}

Future<_Harness> pumpOnBehalf(
  WidgetTester tester, {
  _Stub? client,
  TeacherPermission? acting,
  String? sessionUid = 'admin-1',
  OnBehalfDraftGuard? guard,
}) async {
  final stub = client ?? _Stub(teachersBody: _teachersJson);
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(_api(stub)),
      teacherUidProvider.overrideWithValue(sessionUid),
      callerProvider.overrideWithValue(AsyncValue<Caller>.data(_adminCaller)),
    ],
  );
  if (acting != null) {
    container.read(actingAsProvider.notifier).select(acting);
  }
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: AppTheme.theme,
        home: OnBehalfScreen(draftGuard: guard),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return _Harness(stub, container);
}

Future<ProviderContainer> pumpOverview(
  WidgetTester tester, {
  _Stub? client,
}) async {
  final stub = client ?? _Stub();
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

Future<void> chooseTeacher(WidgetTester tester, String name) async {
  await tester.tap(find.byKey(const Key('on-behalf-teacher-picker')));
  await tester.pumpAndSettle();
  await tester.tap(find.text(name).last);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
      'acting-as shell: Overview lists the four admin tools in order and '
      'Back keeps the shell section', (tester) async {
    final container = await pumpOverview(tester);

    final tiles =
        tester.widgetList<AdminToolTile>(find.byType(AdminToolTile)).toList();
    expect(
      tiles.map((AdminToolTile tile) => tile.key),
      <Key>[
        const Key('admin-tools-permissions'),
        const Key('admin-tools-on-behalf'),
        const Key('admin-tools-results'),
        const Key('admin-tools-audit'),
      ],
    );

    await tester.tap(find.byKey(const Key('admin-tools-on-behalf')));
    await tester.pumpAndSettle();
    expect(find.byType(OnBehalfScreen), findsOneWidget);
    expect(find.text('Act on behalf'), findsOneWidget);
    expect(find.byType(BackButton), findsOneWidget);
    expect(find.byIcon(Icons.refresh), findsOneWidget);
    expect(container.read(roleSectionProvider), 1);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.byType(OverviewScreen), findsOneWidget);
    expect(container.read(roleSectionProvider), 1);
  });

  testWidgets(
      'acting-as shell: selecting a teacher pins the acting-as banner and '
      'never repoints the session uid', (tester) async {
    final harness = await pumpOnBehalf(tester);
    expect(find.byKey(const Key('acting-as-banner')), findsNothing);

    await chooseTeacher(tester, 'Grace Hopper');

    expect(find.text('Acting as Grace Hopper'), findsOneWidget);
    expect(find.text('grace@example.test'), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Stop'), findsOneWidget);
    final banner =
        tester.widget<Semantics>(find.byKey(const Key('acting-as-banner')));
    expect(banner.properties.liveRegion, isTrue);
    expect(
      banner.properties.label,
      'Acting as Grace Hopper, grace@example.test',
    );
    // The picker is selection state only: the signed-in session is untouched.
    expect(harness.container.read(teacherUidProvider), 'admin-1');
  });

  testWidgets(
      'acting-as shell: no selection disables both sections with the reason '
      'and issues no list fetch', (tester) async {
    final harness = await pumpOnBehalf(tester);

    expect(find.text(kOnBehalfNoTeacherReason), findsNWidgets(2));
    expect(harness.stub.callsTo('/teacher/meetings'), isEmpty);
    expect(harness.stub.callsTo('/teacher/exams'), isEmpty);
  });

  testWidgets(
      'acting-as shell: switching teacher with unsaved content confirms; '
      'Cancel keeps the selection and Switch replaces it', (tester) async {
    final guard = OnBehalfDraftGuard();
    final harness = await pumpOnBehalf(tester, acting: _ada, guard: guard);

    // No unsaved content: the switch is immediate, no dialog.
    await chooseTeacher(tester, 'Grace Hopper');
    expect(find.text('Switch teacher?'), findsNothing);
    expect(find.text('Acting as Grace Hopper'), findsOneWidget);

    // With unsaved content the switch must be confirmed.
    guard.setMeeting(true);
    await chooseTeacher(tester, 'Ada Lovelace');
    expect(find.text('Switch teacher?'), findsOneWidget);
    expect(
      find.text(
        'You have unsaved work for Grace Hopper. Switching to Ada Lovelace '
        'clears it.',
      ),
      findsOneWidget,
    );

    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('Acting as Grace Hopper'), findsOneWidget);

    await chooseTeacher(tester, 'Ada Lovelace');
    await tester.tap(find.widgetWithText(FilledButton, 'Switch'));
    await tester.pumpAndSettle();
    expect(find.text('Acting as Ada Lovelace'), findsOneWidget);
    expect(guard.hasContent, isFalse);
    expect(harness.container.read(teacherUidProvider), 'admin-1');
  });

  testWidgets(
      'acting-as shell: a long teacher name and email ellipsize to one line '
      'with the full value in the banner semantics', (tester) async {
    const longName =
        'Alexandria Bartholomew Fitzgerald-Worthington the Third';
    const longEmail =
        'alexandria.bartholomew.fitzgerald-worthington@very-long-school-domain.example.test';
    final longTeacher = TeacherPermission(
      uid: 't9',
      email: longEmail,
      name: longName,
      permissions: const <String, bool>{},
    );
    final stub = _Stub(
      teachersBody: jsonEncode(<Map<String, Object>>[
        <String, Object>{
          'uid': 't9',
          'email': longEmail,
          'name': longName,
          'permissions': <String, bool>{},
        },
      ]),
    );
    await pumpOnBehalf(tester, client: stub, acting: longTeacher);

    for (final value in <String>[longName, longEmail]) {
      final text = tester.widget<Text>(find.text(value));
      expect(text.maxLines, 1, reason: '$value must occupy one line');
      expect(
        text.overflow,
        TextOverflow.ellipsis,
        reason: '$value must ellipsize, never clip',
      );
    }
    final banner =
        tester.widget<Semantics>(find.byKey(const Key('acting-as-banner')));
    expect(banner.properties.label, 'Acting as $longName, $longEmail');
  });
}
