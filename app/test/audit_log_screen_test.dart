// 06-04 Task 2 (TDD RED): filterable paginated audit log screen.
// No Firebase, network or credentials: a recording http.Client stands in for
// the one ApiClient seam; the real theme, ErrorBanner and semantics tree are
// exercised; every assertion is on exact copy, a fixed key, a recorded query or
// the composed accessibility label.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart';
import 'package:educonnect/features/admin/audit_log_screen.dart';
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
  final Uri query;
  final String? body;

  @override
  String toString() => '$method $path?${query.query} $body';
}

Map<String, dynamic> _entry({
  required String id,
  String action = 'permission.update',
  String actor = 'ada@example.test',
  String target = 't1',
  String outcome = 'success',
  String createdAt = '2026-12-12T15:05:00.000Z',
  Map<String, dynamic>? summary,
  String? onBehalfOf,
}) {
  return <String, dynamic>{
    'id': id,
    'actor_uid': 'u-$id',
    'actor_label': actor,
    'actor_role': 'admin',
    'action': action,
    'target_type': 'user',
    'target_id': target,
    'on_behalf_of': onBehalfOf,
    'summary': summary ??
        <String, dynamic>{
          'changed': <String, dynamic>{
            'scheduleClasses': <String, dynamic>{'from': false, 'to': true},
          },
        },
    'outcome': outcome,
    'created_at': createdAt,
  };
}

String _page(
  List<Map<String, dynamic>> entries, {
  bool hasMore = false,
  String? nextCursor,
}) {
  return jsonEncode(<String, dynamic>{
    'entries': entries,
    'has_more': hasMore,
    'next_cursor': nextCursor,
  });
}

class _AuditStub extends http.BaseClient {
  _AuditStub({
    String? firstBody,
    String? secondBody,
    this.status = 200,
    this.firstGate,
    this.secondGate,
  })  : firstBody = firstBody ??
            _page(
              <Map<String, dynamic>>[
                _entry(id: 'a1'),
                _entry(
                  id: 'a2',
                  action: 'role.change',
                  actor: 'grace@example.test',
                  target: 't2',
                  outcome: 'failure',
                  createdAt: '2026-12-12T14:00:00.000Z',
                  summary: <String, dynamic>{'role': 'teacher'},
                ),
              ],
              hasMore: true,
              nextCursor: 'cursor-1',
            ),
        secondBody = secondBody ?? _page(<Map<String, dynamic>>[
          _entry(
            id: 'a3',
            action: 'class.create',
            createdAt: '2026-12-12T13:00:00.000Z',
          ),
        ]);

  final String firstBody;
  final String secondBody;
  final int status;
  final Completer<void>? firstGate;
  final Completer<void>? secondGate;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(
      _Recorded(request.method, request.url.path, request.url, body),
    );
    if (!request.url.path.endsWith('/admin/audit')) {
      return _response(request, 200, '{}');
    }
    final cursor = request.url.queryParameters['cursor'];
    if (cursor == null) {
      if (firstGate != null) await firstGate!.future;
      return _response(request, status, firstBody);
    }
    if (secondGate != null) await secondGate!.future;
    return _response(request, 200, secondBody);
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

const String kForbiddenJson =
    '{"error":{"code":"FORBIDDEN","message":"Forbidden"}}';
const String kAuditErrorJson =
    '{"error":{"code":"INTERNAL","message":"boom"}}';

void _setSize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Future<_AuditStub> pumpAudit(
  WidgetTester tester, {
  _AuditStub? client,
  AuditDatePicker? datePicker,
  bool settle = true,
}) async {
  final stub = client ?? _AuditStub();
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
        home: AuditLogScreen(datePicker: datePicker),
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

AuditDatePicker _dateQueue(List<DateTime> dates) {
  return (BuildContext context, DateTime initialDate) async {
    return dates.removeAt(0);
  };
}

void main() {
  test('timestamp formatter renders the UI-SPEC pattern for local time', () {
    // An already-local DateTime is unchanged by toLocal(), so this asserts the
    // exact pattern independently of the machine timezone.
    expect(
      formatAuditTimestamp(DateTime(2026, 12, 12, 15, 5)),
      'Dec 12, 2026 · 3:05 PM',
    );
    expect(
      formatAuditTimestamp(DateTime(2026, 1, 2, 0, 7)),
      'Jan 2, 2026 · 12:07 AM',
    );
  });

  test('summary formatter flattens the whitelisted projection safely', () {
    expect(
      formatAuditSummary(<String, dynamic>{
        'changed': <String, dynamic>{
          'scheduleClasses': <String, dynamic>{'from': false, 'to': true},
        },
      }),
      'changed.scheduleClasses.from: false, changed.scheduleClasses.to: true',
    );
    expect(formatAuditSummary(null), 'No details');
  });

  test('summary formatter skips excluded top-level keys only', () {
    expect(
      formatAuditSummary(
        <String, dynamic>{'on_behalf_of': 't1', 'status': 'closed'},
        exclude: const <String>{'on_behalf_of'},
      ),
      'status: closed',
    );
    expect(
      formatAuditSummary(
        <String, dynamic>{'on_behalf_of': 't1'},
        exclude: const <String>{'on_behalf_of'},
      ),
      'No details',
    );
    // Only the top level is excluded: a nested same-named key still renders.
    expect(
      formatAuditSummary(
        <String, dynamic>{
          'changed': <String, dynamic>{'on_behalf_of': 'x'},
        },
        exclude: const <String>{'on_behalf_of'},
      ),
      'changed.on_behalf_of: x',
    );
  });

  test('AuditActionCodes mirrors every Node AUDIT_ACTIONS value', () {
    const phase7 = <String>[
      'meeting.create',
      'meeting.status',
      'exam.create',
      'exam.publish',
      'exam.close',
    ];
    for (final code in phase7) {
      expect(AuditActionCodes.all, contains(code));
    }
    // Drift guard: the Node constants are the source of truth.
    final source = File(
      '../functions/src/constants/auditActions.js',
    ).readAsStringSync();
    final nodeCodes = RegExp("'([a-z]+\\.[a-z_]+)'")
        .allMatches(source)
        .map((match) => match.group(1)!)
        .toSet();
    expect(nodeCodes, isNotEmpty);
    for (final code in nodeCodes) {
      expect(AuditActionCodes.all, contains(code),
          reason: 'Dart mirror is missing $code');
    }
  });

  testWidgets('first page loading renders a centered 40dp indicator',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final gate = Completer<void>();
    await pumpAudit(
      tester,
      client: _AuditStub(firstGate: gate),
      settle: false,
    );

    final indicator = find.byType(CircularProgressIndicator);
    expect(indicator, findsOneWidget);
    expect(tester.getSize(indicator), const Size(40, 40));

    gate.complete();
    await tester.pumpAndSettle();
  });

  testWidgets(
      'the first page renders newest first with the caption, header and '
      'formatted fields', (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpAudit(tester);

    expect(find.text('Showing 2 entries'), findsOneWidget);
    // Table header at >=600dp (scoped: the filter panel also labels Actor etc).
    final header = find.byKey(const Key('audit-table-header'));
    for (final label in <String>[
      'When',
      'Actor',
      'Action',
      'Target',
      'Outcome',
    ]) {
      expect(
        find.descendant(of: header, matching: find.text(label)),
        findsOneWidget,
      );
    }
    final created = DateTime.parse('2026-12-12T15:05:00.000Z');
    expect(find.text(formatAuditTimestamp(created)), findsOneWidget);
    expect(
      find.text(
        'changed.scheduleClasses.from: false, changed.scheduleClasses.to: true',
      ),
      findsOneWidget,
    );
    // Newest first: the a1 row sits above the a2 row.
    final top1 = tester.getTopLeft(find.byKey(const Key('audit-entry-a1')));
    final top2 = tester.getTopLeft(find.byKey(const Key('audit-entry-a2')));
    expect(top1.dy, lessThan(top2.dy));
  });

  testWidgets(
      'filters are staged and applied on Apply filters with the exact query',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpAudit(
      tester,
      datePicker: _dateQueue(<DateTime>[
        DateTime(2026, 12, 1),
        DateTime(2026, 12, 10),
      ]),
    );

    await tester.enterText(
      find.byKey(const Key('audit-filter-actor')),
      'ada@example.test',
    );
    await tester.tap(find.byKey(const Key('audit-filter-action')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('permission.update').last);
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('audit-filter-target')),
      't1',
    );
    await tester.tap(find.byKey(const Key('audit-filter-from')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('audit-filter-to')));
    await tester.pumpAndSettle();

    // Nothing is sent until Apply filters is pressed.
    expect(
      stub.requests.where((r) => r.query.queryParameters.containsKey('actor')),
      isEmpty,
    );

    await tester.tap(find.byKey(const Key('audit-apply-filters')));
    await tester.pumpAndSettle();

    final applied = stub.requests.last;
    expect(applied.method, 'GET');
    final params = applied.query.queryParameters;
    expect(params['limit'], '25');
    expect(params['actor'], 'ada@example.test');
    expect(params['action'], 'permission.update');
    expect(params['target'], 't1');
    // WR-02: date bounds are instants with an explicit UTC offset (a `Z`
    // suffix), never offset-less wall-clock strings the server would parse in
    // its own timezone. Parsing back must land on the selected local day.
    final fromParam = DateTime.parse(params['from']!);
    expect(fromParam.isUtc, isTrue,
        reason: 'the from bound must carry a timezone offset');
    expect(fromParam.toLocal(), DateTime(2026, 12, 1));
    final toParam = DateTime.parse(params['to']!);
    expect(toParam.isUtc, isTrue,
        reason: 'the to bound must carry a timezone offset');
    expect(toParam.toLocal(), DateTime(2026, 12, 10, 23, 59, 59, 999));
  });

  testWidgets(
      'From after To shows the destructive inline copy and disables Apply',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpAudit(
      tester,
      datePicker: _dateQueue(<DateTime>[
        DateTime(2026, 12, 10),
        DateTime(2026, 12, 1),
      ]),
    );

    await tester.tap(find.byKey(const Key('audit-filter-from')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('audit-filter-to')));
    await tester.pumpAndSettle();

    expect(find.text(kInvalidAuditRangeCopy), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(
              find.byKey(const Key('audit-apply-filters')))
          .onPressed,
      isNull,
    );
  });

  testWidgets(
      'Clear filters is hidden until a filter is set and clears both states',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpAudit(tester);

    expect(find.byKey(const Key('audit-clear-filters')), findsNothing);
    await tester.enterText(
      find.byKey(const Key('audit-filter-actor')),
      'grace@example.test',
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('audit-clear-filters')), findsOneWidget);

    await tester.tap(find.byKey(const Key('audit-apply-filters')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('audit-clear-filters')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('audit-clear-filters')), findsNothing);
    expect(
      tester
          .widget<TextField>(find.byKey(const Key('audit-filter-actor')))
          .controller!
          .text,
      isEmpty,
    );
    // Clearing applies the unfiltered query again.
    expect(
      stub.requests.last.query.queryParameters,
      <String, String>{'limit': '25'},
    );
  });

  testWidgets(
      'Load more appends the cursor page and disappears at has_more false',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpAudit(tester);

    expect(find.byKey(const Key('audit-load-more')), findsOneWidget);
    expect(find.text('Showing 2 entries'), findsOneWidget);

    await tester.tap(find.byKey(const Key('audit-load-more')));
    await tester.pumpAndSettle();

    final paged = stub.requests.where(
      (r) => r.query.queryParameters.containsKey('cursor'),
    );
    expect(paged, hasLength(1));
    expect(paged.single.query.queryParameters['cursor'], 'cursor-1');
    expect(find.byKey(const Key('audit-entry-a3')), findsOneWidget);
    expect(find.text('Showing 3 entries'), findsOneWidget);
    expect(find.byKey(const Key('audit-load-more')), findsNothing);
  });

  testWidgets('Load more shows an inline 40dp indicator while loading',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final gate = Completer<void>();
    await pumpAudit(tester, client: _AuditStub(secondGate: gate));

    await tester.tap(find.byKey(const Key('audit-load-more')));
    await tester.pump();

    expect(find.byKey(const Key('audit-load-more')), findsNothing);
    final indicator = find.byKey(const Key('audit-loading-more'));
    expect(indicator, findsOneWidget);
    expect(tester.getSize(indicator), const Size(40, 40));

    gate.complete();
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('audit-loading-more')), findsNothing);
  });

  testWidgets(
      'narrow layout renders stacked cards with labelled fields and a '
      'wrapping summary', (tester) async {
    _setSize(tester, const Size(400, 1500));
    await pumpAudit(tester);

    expect(find.text('When'), findsNothing, reason: 'no table header');
    for (final label in <String>[
      'When:',
      'Actor:',
      'Action:',
      'Target:',
      'Outcome:',
    ]) {
      expect(find.text(label), findsWidgets);
    }
    // The summary is its own wrapping Text, never clamped.
    final summary = tester.widget<Text>(
      find.text(
        'changed.scheduleClasses.from: false, changed.scheduleClasses.to: true',
      ),
    );
    expect(summary.maxLines, isNull);
    expect(summary.overflow, isNot(TextOverflow.ellipsis));
  });

  for (final width in <double>[400, 1100]) {
    testWidgets(
        'long actor and target values ellipsize per cell at '
        '${width.toInt()}dp with the full value in tooltip and semantics',
        (tester) async {
      _setSize(tester, Size(width, 1500));
      final handle = tester.ensureSemantics();
      const longActor =
          'alexandria.bartholomew.fitzgerald-worthington@very-long-school-domain.example.test';
      const longTarget =
          'class-identifier-that-is-far-too-long-for-any-audit-table-cell-000123456789';
      await pumpAudit(
        tester,
        client: _AuditStub(
          firstBody: _page(<Map<String, dynamic>>[
            _entry(id: 'long1', actor: longActor, target: longTarget),
          ]),
        ),
      );

      // The full value stays reachable through the cell tooltip.
      expect(find.byTooltip(longActor), findsOneWidget);
      expect(find.byTooltip(longTarget), findsOneWidget);

      for (final value in <String>[longActor, longTarget]) {
        final text = tester.widget<Text>(find.text(value));
        expect(text.maxLines, 1, reason: '$value must occupy one line');
        expect(
          text.overflow,
          TextOverflow.ellipsis,
          reason: '$value must ellipsize, never clip',
        );
        expect(
          tester
              .renderObject<RenderParagraph>(find.text(value))
              .didExceedMaxLines,
          isTrue,
          reason: '$value must actually overflow its cell',
        );
      }

      // The composed entry label carries the untruncated values.
      final node = tester.getSemantics(
        find.byKey(const Key('audit-entry-long1')),
      );
      expect(node.label, contains(longActor));
      expect(node.label, contains(longTarget));
      handle.dispose();
    });
  }

  testWidgets('each entry is one composed Semantics label', (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final handle = tester.ensureSemantics();
    await pumpAudit(tester);

    final created = DateTime.parse('2026-12-12T15:05:00.000Z');
    final expected =
        'permission.update by ada@example.test on t1, Success, '
        '${formatAuditTimestamp(created)}: '
        'changed.scheduleClasses.from: false, changed.scheduleClasses.to: true';
    final node =
        tester.getSemantics(find.byKey(const Key('audit-entry-a1')));
    expect(node.label, expected);
    handle.dispose();
  });

  testWidgets('an attributed entry renders exactly one on-behalf chip and the '
      'summary never repeats the key', (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final handle = tester.ensureSemantics();
    await pumpAudit(
      tester,
      client: _AuditStub(
        firstBody: _page(<Map<String, dynamic>>[
          _entry(
            id: 'ob1',
            action: 'exam.close',
            target: 'exam-9',
            onBehalfOf: 't1',
            summary: <String, dynamic>{
              'on_behalf_of': 't1',
              'status': 'closed',
            },
          ),
        ]),
      ),
    );

    expect(find.byKey(const Key('audit-on-behalf-ob1')), findsOneWidget);
    expect(find.text('On behalf of t1'), findsOneWidget);
    // The key is excluded from the flattened summary line.
    expect(find.textContaining('on_behalf_of'), findsNothing);
    expect(find.text('status: closed'), findsOneWidget);

    final node = tester.getSemantics(find.byKey(const Key('audit-entry-ob1')));
    expect(node.label, contains('on behalf of t1'));
    expect('on behalf of t1'.allMatches(node.label).length, 1);
    handle.dispose();
  });

  testWidgets('an unattributed entry renders no on-behalf chip',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpAudit(tester);

    expect(find.byKey(const Key('audit-on-behalf-a1')), findsNothing);
    expect(find.textContaining('On behalf of'), findsNothing);
  });

  testWidgets('no filters renders the no-entries empty state',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpAudit(
      tester,
      client: _AuditStub(firstBody: _page(const <Map<String, dynamic>>[])),
    );

    expect(find.text('Nothing here yet'), findsOneWidget);
    expect(
      find.text(
        "Privileged admin actions will appear here once they're performed.",
      ),
      findsOneWidget,
    );
  });

  testWidgets(
      'active filters with no matches render the no-match copy and a Clear action',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpAudit(
      tester,
      client: _AuditStub(firstBody: _page(const <Map<String, dynamic>>[])),
    );

    await tester.enterText(
      find.byKey(const Key('audit-filter-actor')),
      'nobody@example.test',
    );
    await tester.tap(find.byKey(const Key('audit-apply-filters')));
    await tester.pumpAndSettle();

    expect(
      find.text(
        'No audit entries match these filters. Try clearing filters or '
        'widening the date range.',
      ),
      findsOneWidget,
    );
    expect(find.text('Clear filters'), findsWidgets);
  });

  testWidgets('load failure renders the canonical banner with Retry',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    final stub = await pumpAudit(
      tester,
      client: _AuditStub(firstBody: kAuditErrorJson, status: 500),
    );

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Retry'));
    await tester.pumpAndSettle();
    expect(
      stub.requests
          .where((r) => r.path.endsWith('/admin/audit'))
          .length,
      2,
    );
  });

  testWidgets('a 403 renders the fail-closed copy with zero entries',
      (tester) async {
    _setSize(tester, const Size(1100, 1500));
    await pumpAudit(
      tester,
      client: _AuditStub(firstBody: kForbiddenJson, status: 403),
    );

    expect(find.text("You don't have access to this."), findsOneWidget);
    expect(find.byKey(const Key('audit-entry-a1')), findsNothing);
    expect(find.byKey(const Key('audit-filter-actor')), findsNothing);
  });
}
