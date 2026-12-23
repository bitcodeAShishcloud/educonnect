// 07-04 Task 1 (TDD RED): the admin acting-as shell. No Firebase, network or
// credentials: a recording http.Client stands in for the one ApiClient seam,
// the real theme is exercised, and every assertion is on a fixed key, exact
// UI-SPEC copy or the recorded request. The picker is selection state only:
// teacherUidProvider is asserted untouched after every interaction.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/acting_as_provider.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart';
import 'package:educonnect/features/admin/all_results_screen.dart';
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

const String _emptyPage =
    '{"items":[],"has_more":false,"next_cursor":null}';

class _Stub extends http.BaseClient {
  _Stub({
    this.teachersBody = _emptyPage,
    this.meetingsBody = '[]',
    this.examsBody = '[]',
    this.replies = const <String, _Reply>{},
    this.meetingsGate,
    Map<String, _Reply>? cursorReplies,
  }) : cursorReplies = cursorReplies ?? <String, _Reply>{};

  final String teachersBody;
  final String meetingsBody;
  final String examsBody;

  /// Exact `METHOD /path` overrides for action responses (create, status,
  /// publish, close, error codes).
  final Map<String, _Reply> replies;

  /// Next-page teacher responses keyed by the `cursor` query parameter.
  final Map<String, _Reply> cursorReplies;

  /// When [holdMeetings] is true a meetings GET waits for this gate, so a
  /// switch can be observed mid-load.
  final Completer<void>? meetingsGate;
  bool holdMeetings = false;
  final List<_Recorded> requests = <_Recorded>[];
  final List<Map<String, String>> queries = <Map<String, String>>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    final path = request.url.path;
    final query = request.url.queryParameters;
    requests.add(_Recorded(request.method, path, body));
    queries.add(query);

    if (request.method == 'GET' &&
        path.endsWith('/teacher/meetings') &&
        holdMeetings &&
        meetingsGate != null) {
      await meetingsGate!.future;
    }

    final override = replies['${request.method} $path'];
    var status = 200;
    var payload = request.method == 'GET' ? '[]' : '{}';
    if (override != null) {
      status = override.status;
      payload = override.body;
    } else if (request.method == 'GET' && path.endsWith('/admin/teachers')) {
      final cursorReply = cursorReplies[query['cursor']];
      if (cursorReply != null) {
        status = cursorReply.status;
        payload = cursorReply.body;
      } else {
        payload = teachersBody;
      }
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
const String _teachersJson = '{"items":['
    '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
    '"permissions":{}},'
    '{"uid":"t2","email":"grace@example.test","name":"Grace Hopper",'
    '"permissions":{}}'
    '],"has_more":false,"next_cursor":null}';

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
      'acting-as shell: Overview lists the five admin tools in order and '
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
        const Key('admin-tools-announcements'),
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

    final bannerFinder = find.byKey(const Key('acting-as-banner'));
    expect(
      find.descendant(
        of: bannerFinder,
        matching: find.text('Acting as Grace Hopper'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: bannerFinder,
        matching: find.text('grace@example.test'),
      ),
      findsOneWidget,
    );
    expect(find.widgetWithText(TextButton, 'Stop'), findsOneWidget);
    final banner = tester.widget<Semantics>(bannerFinder);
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
    expect(harness.container.read(actingAsProvider)?.uid, _grace.uid);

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
      teachersBody: jsonEncode(<String, dynamic>{
        'items': <Map<String, Object>>[
          <String, Object>{
            'uid': 't9',
            'email': longEmail,
            'name': longName,
            'permissions': <String, bool>{},
          },
        ],
        'has_more': false,
        'next_cursor': null,
      }),
    );
    await pumpOnBehalf(tester, client: stub, acting: longTeacher);

    final bannerFinder = find.byKey(const Key('acting-as-banner'));
    for (final value in <String>['Acting as $longName', longEmail]) {
      final text = tester.widget<Text>(
        find.descendant(of: bannerFinder, matching: find.text(value)),
      );
      expect(text.maxLines, 1, reason: '$value must occupy one line');
      expect(
        text.overflow,
        TextOverflow.ellipsis,
        reason: '$value must ellipsize, never clip',
      );
    }
    final banner = tester.widget<Semantics>(bannerFinder);
    expect(banner.properties.label, 'Acting as $longName, $longEmail');
  });

  testWidgets(
      'acting-as shell: Load more appends the next teacher page deduped and '
      'the new teacher is selectable', (tester) async {
    const firstPage = '{"items":['
        '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
        '"permissions":{}}'
        '],"has_more":true,"next_cursor":"cur1"}';
    const secondPage = '{"items":['
        '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
        '"permissions":{}},'
        '{"uid":"t3","email":"linus@example.test","name":"Linus Torvalds",'
        '"permissions":{}}'
        '],"has_more":false,"next_cursor":null}';
    final stub = _Stub(
      teachersBody: firstPage,
      cursorReplies: <String, _Reply>{
        'cur1': const _Reply(200, secondPage),
      },
    );
    final harness = await pumpOnBehalf(tester, client: stub);

    expect(
      stub.queries.firstWhere((q) => q.containsKey('limit'))['limit'],
      '25',
    );
    final loadMore = find.byKey(const Key('on-behalf-teachers-load-more'));
    expect(loadMore, findsOneWidget);
    expect(
      find.descendant(of: loadMore, matching: find.text('Load more')),
      findsOneWidget,
    );

    await tester.ensureVisible(loadMore);
    await tester.pumpAndSettle();
    await tester.tap(loadMore);
    await tester.pumpAndSettle();

    final teacherQueries = stub.queries
        .where((q) => q['cursor'] != null || q['limit'] != null)
        .toList();
    expect(teacherQueries.last['cursor'], 'cur1');
    expect(teacherQueries.last['limit'], '25');
    expect(find.byKey(const Key('on-behalf-teachers-load-more')), findsNothing);

    await chooseTeacher(tester, 'Linus Torvalds');
    expect(find.text('Acting as Linus Torvalds'), findsOneWidget);
    // The duplicate t1 row across pages is not rendered twice.
    await tester.tap(find.byKey(const Key('on-behalf-teacher-picker')));
    await tester.pumpAndSettle();
    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('Linus Torvalds'), findsWidgets);
    expect(harness.container.read(teacherUidProvider), 'admin-1');
  });

  testWidgets(
      'acting-as shell: a next-page failure keeps loaded teachers and Retry '
      'fetches the same cursor', (tester) async {
    const firstPage = '{"items":['
        '{"uid":"t1","email":"ada@example.test","name":"Ada Lovelace",'
        '"permissions":{}}'
        '],"has_more":true,"next_cursor":"cur1"}';
    const secondPage = '{"items":['
        '{"uid":"t3","email":"linus@example.test","name":"Linus Torvalds",'
        '"permissions":{}}'
        '],"has_more":false,"next_cursor":null}';
    final stub = _Stub(
      teachersBody: firstPage,
      cursorReplies: <String, _Reply>{
        'cur1': const _Reply(
          500,
          '{"error":{"code":"INTERNAL","message":"boom"}}',
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub);

    final loadMore = find.byKey(const Key('on-behalf-teachers-load-more'));
    await tester.ensureVisible(loadMore);
    await tester.pumpAndSettle();
    await tester.tap(loadMore);
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('on-behalf-teacher-picker')), findsOneWidget);
    expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
    final retry = find.byKey(const Key('on-behalf-teachers-more-retry'));
    expect(retry, findsOneWidget);

    stub.cursorReplies['cur1'] = const _Reply(200, secondPage);
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();

    expect(find.text(kAdminLoadErrorCopy), findsNothing);
    expect(find.byKey(const Key('on-behalf-teachers-load-more')), findsNothing);
    await chooseTeacher(tester, 'Linus Torvalds');
    expect(find.text('Acting as Linus Torvalds'), findsOneWidget);
  });

  // ---- Task 2: meetings ---------------------------------------------------

  const String meetingsJson = '['
      '{"meeting_id":"m1","class_id":"c1","title":"Algebra",'
      '"scheduled_time":1800000000000,"jitsi_room_name":"","join_url":"",'
      '"status":"scheduled","teacher_id":"t1"},'
      '{"meeting_id":"m2","class_id":"c2","title":"Geometry",'
      '"scheduled_time":1800000000000,"jitsi_room_name":"","join_url":"",'
      '"status":"ongoing","teacher_id":"t2"}'
      ']';

  testWidgets(
      'meetings: only the selected teacher rows render and every request '
      'carries the target', (tester) async {
    final stub = _Stub(teachersBody: _teachersJson, meetingsBody: meetingsJson);
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    expect(find.text('Algebra'), findsOneWidget);
    expect(find.text('Geometry'), findsNothing);

    await tester.enterText(
      find.byKey(const Key('on-behalf-meeting-title')),
      'Trigonometry',
    );
    await tester.enterText(
      find.byKey(const Key('on-behalf-meeting-class')),
      'c1',
    );
    await tester.enterText(
      find.byKey(const Key('on-behalf-meeting-time')),
      '1800000000000',
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('on-behalf-schedule')));
    await tester.tap(find.byKey(const Key('on-behalf-schedule')));
    await tester.pumpAndSettle();

    final schedules = stub.requests
        .where((r) =>
            r.method == 'POST' && r.path == '/api/admin/on-behalf/meetings')
        .toList();
    expect(schedules, hasLength(1));
    final scheduleBody = jsonDecode(schedules.single.body!) as Map<String, dynamic>;
    expect(scheduleBody['teacher_id'], 't1');
    expect(scheduleBody['class_id'], 'c1');
    expect(scheduleBody['title'], 'Trigonometry');
    expect(scheduleBody.values, isNot(contains('admin-1')));

    await tester.ensureVisible(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();
    final starts = stub.requests
        .where((r) => r.method == 'PATCH' && r.path.contains('/m1/status'))
        .toList();
    expect(starts, hasLength(1));
    expect(
      jsonDecode(starts.single.body!),
      <String, dynamic>{'status': 'ongoing', 'teacher_id': 't1'},
    );
    expect(find.text('live'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('on-behalf-end-m1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-end-m1')));
    await tester.pumpAndSettle();
    final end = stub.requests.lastWhere(
      (r) => r.method == 'PATCH' && r.path.contains('/m1/status'),
    );
    expect(
      jsonDecode(end.body!),
      <String, dynamic>{'status': 'ended', 'teacher_id': 't1'},
    );
    expect(find.text('ended'), findsOneWidget);
  });

  testWidgets(
      'meetings: an admin with an empty permission map can start and end a '
      'teacher meeting', (tester) async {
    final stub = _Stub(teachersBody: _teachersJson, meetingsBody: meetingsJson);
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    // Both the caller and the target carry empty maps (A-06).
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('on-behalf-start-m1')))
          .onPressed,
      isNotNull,
    );
    expect(
      tester
          .widget<TextButton>(find.byKey(const Key('on-behalf-end-m1')))
          .onPressed,
      isNotNull,
    );
  });

  testWidgets(
      'meetings: a 409 mismatch renders the fixed copy and refreshes the list',
      (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: meetingsJson,
      replies: <String, _Reply>{
        'PATCH /api/admin/on-behalf/meetings/m1/status': const _Reply(
          409,
          '{"error":{"code":"TARGET_MISMATCH","message":"server text"}}',
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);
    final before = stub.callsTo('/teacher/meetings').length;

    await tester.ensureVisible(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();

    expect(find.text(kOnBehalfActionErrorCopy), findsOneWidget);
    expect(find.textContaining('server text'), findsNothing);
    expect(stub.callsTo('/teacher/meetings').length, before + 1);
  });

  testWidgets(
      'meetings: a TARGET_NOT_FOUND 404 clears the selection with the '
      'teacher-gone copy', (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: meetingsJson,
      replies: <String, _Reply>{
        'PATCH /api/admin/on-behalf/meetings/m1/status': const _Reply(
          404,
          '{"error":{"code":"TARGET_NOT_FOUND","message":"missing"}}',
        ),
      },
    );
    final harness = await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.ensureVisible(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();

    expect(find.text(kOnBehalfTeacherGoneCopy), findsOneWidget);
    expect(find.byKey(const Key('acting-as-banner')), findsNothing);
    expect(harness.container.read(actingAsProvider), isNull);
    expect(find.text(kOnBehalfNoTeacherReason), findsNWidgets(2));
  });

  testWidgets(
      'meetings: a missing meeting 404 keeps the selection and shows the '
      'item-gone copy', (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: meetingsJson,
      replies: <String, _Reply>{
        'PATCH /api/admin/on-behalf/meetings/m1/status': const _Reply(
          404,
          '{"error":{"code":"NOT_FOUND","message":"missing"}}',
        ),
      },
    );
    final harness = await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.ensureVisible(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-start-m1')));
    await tester.pumpAndSettle();

    expect(find.text(kOnBehalfItemGoneCopy), findsOneWidget);
    expect(find.text(kOnBehalfTeacherGoneCopy), findsNothing);
    expect(find.byKey(const Key('acting-as-banner')), findsOneWidget);
    expect(harness.container.read(actingAsProvider)?.uid, _ada.uid);
    // The failed action stays retryable.
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
  });

  testWidgets(
      'meetings: switching teachers never shows the previous rows while '
      'loading', (tester) async {
    final gate = Completer<void>();
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: meetingsJson,
      meetingsGate: gate,
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);
    expect(find.text('Algebra'), findsOneWidget);

    stub.holdMeetings = true;
    await tester.tap(find.byKey(const Key('on-behalf-teacher-picker')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Grace Hopper').last);
    await tester.pump();

    expect(find.text('Algebra'), findsNothing);
    expect(find.byType(CircularProgressIndicator), findsWidgets);

    gate.complete();
    await tester.pumpAndSettle();
    expect(find.text('Geometry'), findsOneWidget);
  });

  testWidgets(
      'meetings: a created meeting that the refetched list also contains '
      'renders once', (tester) async {
    const String createdMeetingJson = '{"meeting_id":"m3","class_id":"c1",'
        '"title":"Trigonometry","scheduled_time":1800000000000,'
        '"jitsi_room_name":"","join_url":"","status":"scheduled",'
        '"teacher_id":"t1"}';
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: '['
          '{"meeting_id":"m1","class_id":"c1","title":"Algebra",'
          '"scheduled_time":1800000000000,"jitsi_room_name":"","join_url":"",'
          '"status":"scheduled","teacher_id":"t1"},'
          '{"meeting_id":"m3","class_id":"c1","title":"Trigonometry",'
          '"scheduled_time":1800000000000,"jitsi_room_name":"","join_url":"",'
          '"status":"scheduled","teacher_id":"t1"}'
          ']',
      replies: <String, _Reply>{
        'POST /api/admin/on-behalf/meetings': const _Reply(
          200,
          createdMeetingJson,
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.enterText(
      find.byKey(const Key('on-behalf-meeting-title')),
      'Trigonometry',
    );
    await tester.enterText(
      find.byKey(const Key('on-behalf-meeting-class')),
      'c1',
    );
    await tester.enterText(
      find.byKey(const Key('on-behalf-meeting-time')),
      '1800000000000',
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('on-behalf-schedule')));
    await tester.tap(find.byKey(const Key('on-behalf-schedule')));
    await tester.pumpAndSettle();

    // The local create echo and the invalidated list both hold m3.
    expect(find.byKey(const Key('on-behalf-start-m3')), findsOneWidget);
  });

  // ---- Task 3: exams ------------------------------------------------------

  const String examsJson = '['
      '{"examId":"e1","classId":"c1","title":"Algebra MCQ",'
      '"start_time":1800000000000,"duration_minutes":30,"total_marks":10,'
      '"status":"draft","teacherId":"t1"},'
      '{"examId":"e2","classId":"c2","title":"Geometry MCQ",'
      '"start_time":1800000000000,"duration_minutes":45,"total_marks":20,'
      '"status":"published","teacherId":"t2"},'
      '{"examId":"e3","classId":"c1","title":"History MCQ",'
      '"start_time":1800000000000,"duration_minutes":20,"total_marks":10,'
      '"status":"published","teacherId":"t1"}'
      ']';

  Future<void> fillOnBehalfExam(WidgetTester tester) async {
    await tester.enterText(
      find.byKey(const Key('on-behalf-exam-title')),
      'New Exam',
    );
    await tester.enterText(
      find.byKey(const Key('on-behalf-exam-class')),
      'c1',
    );
    await tester.enterText(
      find.byKey(const Key('on-behalf-exam-duration')),
      '30',
    );
    await tester.enterText(
      find.byKey(const Key('question-text-0')),
      '2 + 2 = ?',
    );
    await tester.enterText(find.byKey(const Key('option-0-0')), '3');
    await tester.enterText(find.byKey(const Key('option-0-1')), '4');
    await tester.enterText(find.byKey(const Key('answer-0')), '2');
    await tester.enterText(find.byKey(const Key('marks-0')), '5');
    await tester.pumpAndSettle();
  }

  testWidgets(
      'exams: only the selected teacher exams render and create/publish send '
      'the target', (tester) async {
    final stub = _Stub(teachersBody: _teachersJson, examsBody: examsJson);
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    expect(find.text('Algebra MCQ'), findsOneWidget);
    expect(find.text('Geometry MCQ'), findsNothing);
    expect(find.text('History MCQ'), findsOneWidget);

    await fillOnBehalfExam(tester);
    await tester.ensureVisible(find.byKey(const Key('on-behalf-create-exam')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-create-exam')));
    await tester.pumpAndSettle();

    final creates = stub.requests
        .where((r) =>
            r.method == 'POST' && r.path == '/api/admin/on-behalf/exams')
        .toList();
    expect(creates, hasLength(1));
    final createBody =
        jsonDecode(creates.single.body!) as Map<String, dynamic>;
    expect(createBody['teacher_id'], 't1');
    expect(createBody['class_id'], 'c1');
    expect(createBody.values, isNot(contains('admin-1')));

    await tester.ensureVisible(find.byKey(const Key('on-behalf-publish-e1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-publish-e1')));
    await tester.pumpAndSettle();

    final publishes = stub.requests
        .where((r) =>
            r.method == 'POST' &&
            r.path == '/api/admin/on-behalf/exams/e1/publish')
        .toList();
    expect(publishes, hasLength(1));
    expect(
      (jsonDecode(publishes.single.body!) as Map<String, dynamic>)['teacher_id'],
      't1',
    );
  });

  testWidgets(
      'exams: a draft row offers Publish only and a published row offers '
      'Close only', (tester) async {
    final stub = _Stub(teachersBody: _teachersJson, examsBody: examsJson);
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    expect(find.byKey(const Key('on-behalf-publish-e1')), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-close-exam-e1')), findsNothing);
    expect(find.byKey(const Key('on-behalf-close-exam-e3')), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-publish-e3')), findsNothing);
  });

  testWidgets(
      'exams: Close opens the only destructive confirmation and Cancel sends '
      'no request', (tester) async {
    final stub = _Stub(teachersBody: _teachersJson, examsBody: examsJson);
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.ensureVisible(
      find.byKey(const Key('on-behalf-close-exam-e3')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-close-exam-e3')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(
      find.text(
        "Close History MCQ? It will stop accepting new attempts. This can't "
        'be undone from this screen.',
      ),
      findsOneWidget,
    );
    final confirm = tester.widget<FilledButton>(
      find.byKey(const Key('close-exam-dialog-confirm')),
    );
    expect(
      confirm.style?.backgroundColor?.resolve(<WidgetState>{}),
      AppTheme.destructive,
    );
    final destructive = tester
        .widgetList<FilledButton>(find.byType(FilledButton))
        .where((b) =>
            b.style?.backgroundColor?.resolve(<WidgetState>{}) ==
            AppTheme.destructive);
    expect(destructive, hasLength(1));

    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();
    expect(stub.requests.where((r) => r.path.endsWith('/close')), isEmpty);
  });

  testWidgets(
      'exams: a 409 in-window close keeps the published chip and shows the '
      'fixed copy', (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      examsBody: examsJson,
      replies: <String, _Reply>{
        'POST /api/admin/on-behalf/exams/e3/close': const _Reply(
          409,
          '{"error":{"code":"EXAM_WINDOW_ACTIVE","message":"server text"}}',
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.ensureVisible(
      find.byKey(const Key('on-behalf-close-exam-e3')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-close-exam-e3')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('close-exam-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(find.text(kOnBehalfActionErrorCopy), findsOneWidget);
    expect(find.textContaining('server text'), findsNothing);
    expect(find.text('published'), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-close-exam-e3')), findsOneWidget);
  });

  testWidgets(
      'exams: View results opens All results pre-filtered to that exam',
      (tester) async {
    final stub = _Stub(teachersBody: _teachersJson, examsBody: examsJson);
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.ensureVisible(
      find.byKey(const Key('on-behalf-view-results-e3')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-view-results-e3')));
    await tester.pumpAndSettle();

    expect(find.byType(AllResultsScreen), findsOneWidget);
    final dropdown = tester.widget<DropdownButton<String?>>(
      find.byKey(const Key('results-filter-exam')),
    );
    expect(dropdown.value, 'e3');
  });

  // ---- 08-04: cancel / unpublish -------------------------------------------

  testWidgets(
      'cancel: a scheduled meeting confirms, posts with teacher_id and the '
      'chip becomes cancelled with no Start or Cancel button', (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: meetingsJson,
      replies: <String, _Reply>{
        'POST /api/admin/on-behalf/meetings/m1/cancel': const _Reply(
          200,
          '{"meeting_id":"m1","status":"cancelled"}',
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    expect(find.byKey(const Key('on-behalf-cancel-m1')), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('on-behalf-cancel-m1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-cancel-m1')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text('Cancel meeting'), findsWidgets);
    await tester.tap(find.byKey(const Key('cancel-meeting-dialog-confirm')));
    await tester.pumpAndSettle();

    final cancels = stub.requests
        .where((r) =>
            r.method == 'POST' &&
            r.path == '/api/admin/on-behalf/meetings/m1/cancel')
        .toList();
    expect(cancels, hasLength(1));
    expect(
      (jsonDecode(cancels.single.body!) as Map<String, dynamic>)['teacher_id'],
      't1',
    );
    expect(find.text('cancelled'), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-cancel-m1')), findsNothing);
    expect(find.byKey(const Key('on-behalf-start-m1')), findsNothing);
    // WR-06: End is hidden for cancelled too — the server always 409s it.
    expect(find.byKey(const Key('on-behalf-end-m1')), findsNothing);
  });

  testWidgets(
      'cancel: an already cancelled meeting shows no Start or Cancel button',
      (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      meetingsBody: '['
          '{"meeting_id":"m9","class_id":"c1","title":"Cancelled class",'
          '"scheduled_time":1800000000000,"jitsi_room_name":"","join_url":"",'
          '"status":"cancelled","teacher_id":"t1"}'
          ']',
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    expect(find.text('cancelled'), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-cancel-m9')), findsNothing);
    expect(find.byKey(const Key('on-behalf-start-m9')), findsNothing);
    // WR-06: no End button either — a cancelled meeting is terminal.
    expect(find.byKey(const Key('on-behalf-end-m9')), findsNothing);
  });

  testWidgets(
      'unpublish: a published exam confirms, posts with teacher_id and the '
      'chip becomes draft; a draft exam offers no Unpublish', (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      examsBody: examsJson,
      replies: <String, _Reply>{
        'POST /api/admin/on-behalf/exams/e3/unpublish': const _Reply(
          200,
          '{"exam_id":"e3","status":"draft"}',
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    expect(find.byKey(const Key('on-behalf-unpublish-e3')), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-unpublish-e1')), findsNothing);
    await tester.ensureVisible(find.byKey(const Key('on-behalf-unpublish-e3')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-unpublish-e3')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('unpublish-exam-dialog-confirm')));
    await tester.pumpAndSettle();

    final unpublishes = stub.requests
        .where((r) =>
            r.method == 'POST' &&
            r.path == '/api/admin/on-behalf/exams/e3/unpublish')
        .toList();
    expect(unpublishes, hasLength(1));
    expect(
      (jsonDecode(unpublishes.single.body!) as Map<String, dynamic>)['teacher_id'],
      't1',
    );
    // e1 was already draft, so two draft chips render; the unpublished e3 now
    // offers Publish like any draft.
    expect(find.text('draft'), findsNWidgets(2));
    expect(find.byKey(const Key('on-behalf-publish-e3')), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-unpublish-e3')), findsNothing);
  });

  testWidgets(
      'unpublish: a 409 EXAM_HAS_ATTEMPTS shows close-instead copy and keeps '
      'the published chip', (tester) async {
    final stub = _Stub(
      teachersBody: _teachersJson,
      examsBody: examsJson,
      replies: <String, _Reply>{
        'POST /api/admin/on-behalf/exams/e3/unpublish': const _Reply(
          409,
          '{"error":{"code":"EXAM_HAS_ATTEMPTS","message":"server text"}}',
        ),
      },
    );
    await pumpOnBehalf(tester, client: stub, acting: _ada);

    await tester.ensureVisible(find.byKey(const Key('on-behalf-unpublish-e3')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('on-behalf-unpublish-e3')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('unpublish-exam-dialog-confirm')));
    await tester.pumpAndSettle();

    expect(
      find.text(
        'This exam has attempts, so it cannot be unpublished. Close it instead.',
      ),
      findsOneWidget,
    );
    expect(find.textContaining('server text'), findsNothing);
    expect(find.text('published'), findsOneWidget);
    expect(find.byKey(const Key('on-behalf-unpublish-e3')), findsOneWidget);
  });
}
