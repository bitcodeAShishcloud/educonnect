// 10-04 admin announcements surface. No Firebase, network or credentials: a
// recording http.Client stands in for the one ApiClient seam, the real theme
// and shared ErrorBanner are exercised, and every assertion is on a fixed key,
// exact UI-SPEC copy or the recorded request.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/announcements_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
    this.usersBody = kTwoUsersJson,
    this.usersStatus = 200,
    this.classesBody = kClassesJson,
    this.classesStatus = 200,
    this.estimateBody = '{"recipient_count":7}',
    this.estimateStatus = 200,
    this.historyBody = kEmptyHistoryJson,
    this.historyStatus = 200,
    this.sendStatus = 200,
    this.sendBody = kSendOkJson,
    this.usersGate,
    this.classesGate,
    this.estimateGate,
    this.historyGate,
    this.sendGate,
  });

  final String usersBody;
  final int usersStatus;
  final String classesBody;
  final int classesStatus;
  final String estimateBody;
  final int estimateStatus;
  final String historyBody;
  final int historyStatus;
  final int sendStatus;
  final String sendBody;

  /// When set, the matching request waits for the test to complete it.
  final Completer<void>? usersGate;
  final Completer<void>? classesGate;
  final Completer<void>? estimateGate;
  final Completer<void>? historyGate;
  final Completer<void>? sendGate;

  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(
      _Recorded(request.method, request.url.path, request.url.query, body),
    );
    final path = request.url.path;
    if (request.method == 'GET' && path.endsWith('/admin/users')) {
      if (usersGate != null) await usersGate!.future;
      return _response(request, usersStatus, usersBody);
    }
    if (request.method == 'GET' && path.endsWith('/admin/classes')) {
      if (classesGate != null) await classesGate!.future;
      return _response(request, classesStatus, classesBody);
    }
    if (request.method == 'GET' &&
        path.endsWith('/admin/announcements/estimate')) {
      if (estimateGate != null) await estimateGate!.future;
      return _response(request, estimateStatus, estimateBody);
    }
    if (request.method == 'GET' && path.endsWith('/admin/announcements')) {
      if (historyGate != null) await historyGate!.future;
      return _response(request, historyStatus, historyBody);
    }
    if (request.method == 'POST' && path.endsWith('/admin/announcements')) {
      if (sendGate != null) await sendGate!.future;
      return _response(request, sendStatus, sendBody);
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

const String kTwoUsersJson = '['
    '{"uid":"u2","email":"bob@example.test","role":"student","name":"Bob"},'
    '{"uid":"u1","email":"ada@example.test","role":"teacher","name":"Ada"}'
    ']';

const String kClassesJson = '['
    '{"class_id":"c2","batch_name":"Batch B","teacher_id":"t2",'
    '"student_ids":[],"archived_at":"2026-01-01T00:00:00.000Z"},'
    '{"class_id":"c1","batch_name":"Batch A","teacher_id":"t1",'
    '"student_ids":["s1"]}'
    ']';

const String kEmptyHistoryJson =
    '{"announcements":[],"has_more":false,"next_cursor":null}';

const String kSendOkJson =
    '{"announcement_id":"a1","audience":"user","recipient_count":3,'
    '"duplicate":false}';

const String kForbiddenJson =
    '{"error":{"code":"FORBIDDEN","message":"Forbidden"}}';
const String kServerErrorJson =
    '{"error":{"code":"INTERNAL","message":"BOOM secret"}}';

ApiClient _api(_StubClient stub) => ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: stub,
      getIdToken: () async => 'test-token',
    );

Future<_StubClient> pumpAnnouncements(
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
        home: const AnnouncementsScreen(),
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

FilledButton _sendButton(WidgetTester tester) =>
    tester.widget<FilledButton>(find.byKey(const Key('announcement-send')));

Future<void> _chooseAudience(
  WidgetTester tester,
  String label, {
  bool settle = true,
}) async {
  await tester.tap(find.byKey(const Key('announcement-audience')));
  await tester.pumpAndSettle();
  await tester.tap(find.text(label).last);
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    // A loading indicator animates forever; advance the route transition only.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
  }
}

Future<void> _chooseUser(
  WidgetTester tester,
  String email, {
  bool settle = true,
}) async {
  await tester.tap(find.byKey(const Key('announcement-user-picker')));
  await tester.pumpAndSettle();
  await tester.tap(find.text(email).last);
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
  }
}

void main() {
  group('composer and estimate', () {
    testWidgets(
        'the pushed screen has the title, a BackButton and a Refresh action',
        (tester) async {
      final stub = await pumpAnnouncements(tester);

      expect(find.text('Announcements'), findsOneWidget);
      expect(find.byType(BackButton), findsOneWidget);
      final refresh = tester.widget<IconButton>(
        find.byKey(const Key('announcements-refresh')),
      );
      expect(refresh.tooltip, 'Refresh');
      await tester.tap(find.byKey(const Key('announcements-refresh')));
      await tester.pumpAndSettle();
      expect(
        stub.requests
            .where(
                (r) => r.method == 'GET' && r.path.endsWith('/admin/users'))
            .length,
        greaterThanOrEqualTo(2),
      );
    });

    testWidgets('the message field carries the documented limits and copy',
        (tester) async {
      await pumpAnnouncements(tester);

      final field = tester.widget<TextField>(
        find.byKey(const Key('announcement-message')),
      );
      expect(field.minLines, 3);
      expect(field.maxLines, 6);
      expect(field.maxLength, 500);
      expect(field.maxLengthEnforcement, MaxLengthEnforcement.none);
      expect(field.textCapitalization, TextCapitalization.sentences);
      expect(find.text('Message'), findsOneWidget);
      expect(find.text('Plain text only. 500 characters max.'), findsOneWidget);
      expect(find.text('Compose announcement'), findsOneWidget);
    });

    testWidgets(
        '501 characters are retained, the counter turns destructive and '
        'Send is disabled', (tester) async {
      await pumpAnnouncements(tester);
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'a' * 501,
      );
      await tester.pump();

      final field = tester.widget<TextField>(
        find.byKey(const Key('announcement-message')),
      );
      expect(field.controller?.text.length, 501);
      final counter = tester.widget<Text>(
        find.byKey(const Key('announcement-counter')),
      );
      expect(counter.data, '501/500');
      expect(counter.style?.color, AppTheme.destructive);
      expect(find.text('Keep it to 500 characters or fewer.'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets('a whitespace-only message shows the inline reason',
        (tester) async {
      await pumpAnnouncements(tester);
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        '   ',
      );
      await tester.pump();

      expect(find.text('Write a message before sending.'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets(
        'the audience defaults to One user and swaps the target surface',
        (tester) async {
      await pumpAnnouncements(tester);

      expect(find.byKey(const Key('announcement-user-picker')), findsOneWidget);
      expect(find.byKey(const Key('announcement-class-picker')), findsNothing);

      await _chooseAudience(tester, 'One class');
      expect(find.byKey(const Key('announcement-user-picker')), findsNothing);
      expect(find.byKey(const Key('announcement-class-picker')), findsOneWidget);
      expect(find.text('Everyone in this class receives it.'), findsOneWidget);

      await _chooseAudience(tester, 'Everyone');
      expect(find.byKey(const Key('announcement-user-picker')), findsNothing);
      expect(find.byKey(const Key('announcement-class-picker')), findsNothing);
      expect(
        find.text(
          'Every student and teacher receives this. Admins are excluded and '
          'can read the history here instead.',
        ),
        findsOneWidget,
      );
    });

    testWidgets(
        'the user picker lists every account sorted by email and shows the '
        'role helper', (tester) async {
      await pumpAnnouncements(tester);

      await tester.tap(find.byKey(const Key('announcement-user-picker')));
      await tester.pumpAndSettle();
      final items = tester
          .widgetList<DropdownMenuItem<String>>(
            find.byType(DropdownMenuItem<String>),
          )
          .map((item) => (item.child as Text).data)
          .toList();
      expect(items, <String>['ada@example.test', 'bob@example.test']);
      await tester.tap(find.text('ada@example.test').last);
      await tester.pumpAndSettle();

      expect(find.text('Role: teacher'), findsOneWidget);
    });

    testWidgets(
        'the class picker lists only non-archived classes sorted by batch name',
        (tester) async {
      await pumpAnnouncements(tester);
      await _chooseAudience(tester, 'One class');

      await tester.tap(find.byKey(const Key('announcement-class-picker')));
      await tester.pumpAndSettle();
      final items = tester
          .widgetList<DropdownMenuItem<String>>(
            find.byType(DropdownMenuItem<String>),
          )
          .map((item) => (item.child as Text).data)
          .toList();
      expect(items, <String>['Batch A']);
      expect(find.text('Batch B'), findsNothing);
    });

    testWidgets(
        'a loading user list disables the picker with a 16dp indicator and '
        'disables Send', (tester) async {
      final gate = Completer<void>();
      await pumpAnnouncements(
        tester,
        client: _StubClient(usersGate: gate),
        settle: false,
      );

      final picker = tester.widget<DropdownButtonFormField<String>>(
        find.byKey(const Key('announcement-user-picker')),
      );
      expect(picker.onChanged, isNull);
      final indicator =
          find.byKey(const Key('announcement-user-picker-loading'));
      expect(indicator, findsOneWidget);
      expect(tester.getSize(indicator), const Size(16, 16));
      expect(_sendButton(tester).onPressed, isNull);

      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets(
        'a user-list failure renders the banner with Retry and disables Send',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          usersBody: kServerErrorJson,
          usersStatus: 500,
        ),
      );

      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets('an empty user list renders the documented empty state',
        (tester) async {
      await pumpAnnouncements(tester, client: _StubClient(usersBody: '[]'));

      expect(find.text('No users yet'), findsOneWidget);
      expect(
        find.text('User accounts will appear here once an admin creates them.'),
        findsOneWidget,
      );
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets(
        'a loading class list disables the picker with a 16dp indicator and '
        'disables Send', (tester) async {
      final gate = Completer<void>();
      await pumpAnnouncements(
        tester,
        client: _StubClient(classesGate: gate),
      );
      await _chooseAudience(tester, 'One class', settle: false);

      final picker = tester.widget<DropdownButtonFormField<String>>(
        find.byKey(const Key('announcement-class-picker')),
      );
      expect(picker.onChanged, isNull);
      final indicator =
          find.byKey(const Key('announcement-class-picker-loading'));
      expect(indicator, findsOneWidget);
      expect(tester.getSize(indicator), const Size(16, 16));
      expect(_sendButton(tester).onPressed, isNull);

      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets('an empty class list renders the documented empty state',
        (tester) async {
      await pumpAnnouncements(tester, client: _StubClient(classesBody: '[]'));
      await _chooseAudience(tester, 'One class');

      expect(find.text('No active classes yet'), findsOneWidget);
      expect(find.text('Create a class before sending to one.'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets(
        'the estimate is the server value for the exact target query even '
        'when it exceeds the loaded user list', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await _chooseUser(tester, 'ada@example.test');

      final estimateRequests = stub.requests
          .where((r) =>
              r.method == 'GET' &&
              r.path.endsWith('/admin/announcements/estimate'))
          .toList();
      expect(estimateRequests, hasLength(1));
      expect(estimateRequests.single.query, 'audience=user&uid=u1');

      final display = tester.widget<Text>(
        find.byKey(const Key('announcement-estimate')),
      );
      expect(display.data, '7');
      expect(find.text('Estimated recipients'), findsOneWidget);
      expect(
        find.text('The server recomputes this when you send.'),
        findsOneWidget,
      );
    });

    testWidgets('estimate loading shows the indicator and the loading copy',
        (tester) async {
      final gate = Completer<void>();
      await pumpAnnouncements(
        tester,
        client: _StubClient(estimateGate: gate),
      );
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello',
      );
      await _chooseUser(tester, 'ada@example.test', settle: false);

      expect(find.text('Estimating recipients…'), findsOneWidget);
      expect(
        find.byKey(const Key('announcement-estimate-loading')),
        findsOneWidget,
      );
      expect(tester.getSize(
        find.byKey(const Key('announcement-estimate-loading')),
      ), const Size(16, 16));
      expect(_sendButton(tester).onPressed, isNull);
      expect(find.text('Wait for the recipient estimate.'), findsOneWidget);

      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets(
        'an estimate failure shows the copy with Retry and disables Send',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          estimateBody: kServerErrorJson,
          estimateStatus: 500,
        ),
      );
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello',
      );
      await _chooseUser(tester, 'ada@example.test');

      expect(
        find.text(
          "We couldn't estimate recipients. Check your connection and try again.",
        ),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-estimate-retry')),
        findsOneWidget,
      );
      expect(_sendButton(tester).onPressed, isNull);
      expect(find.text('Retry the recipient estimate.'), findsOneWidget);
    });

    testWidgets(
        'a 403 estimate renders the fail-closed copy, no count and disables '
        'Send', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          estimateBody: kForbiddenJson,
          estimateStatus: 403,
        ),
      );
      await _chooseUser(tester, 'ada@example.test');

      expect(find.text("You don't have access to this."), findsOneWidget);
      expect(find.byKey(const Key('announcement-estimate')), findsNothing);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets('a zero estimate renders 0 plus the zero caption',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(estimateBody: '{"recipient_count":0}'),
      );
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello',
      );
      await _chooseUser(tester, 'ada@example.test');

      final display = tester.widget<Text>(
        find.byKey(const Key('announcement-estimate')),
      );
      expect(display.data, '0');
      expect(
        find.text('This audience has no members right now.'),
        findsOneWidget,
      );
      expect(find.text('This audience has no members.'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });
  });
}
