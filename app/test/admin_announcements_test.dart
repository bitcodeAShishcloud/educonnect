// 10-04 admin announcements surface. No Firebase, network or credentials: a
// recording http.Client stands in for the one ApiClient seam, the real theme
// and shared ErrorBanner are exercised, and every assertion is on a fixed key,
// exact UI-SPEC copy or the recorded request.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart';
import 'package:educonnect/features/admin/announcements_screen.dart';
import 'package:educonnect/features/admin/overview_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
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
    this.historyPages,
    this.historyMoreStatus,
    this.historyMoreBody,
    this.sendStatus = 200,
    this.sendBody = kSendOkJson,
    this.usersGate,
    this.classesGate,
    this.estimateGate,
    this.historyGate,
    this.historyMoreGate,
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

  /// Successive history pages (the last one repeats once exhausted).
  final List<String>? historyPages;

  /// Status/body used only for a cursor page, to prove the load-more failure.
  final int? historyMoreStatus;
  final String? historyMoreBody;

  final int sendStatus;
  final String sendBody;

  /// When set, the matching request waits for the test to complete it.
  final Completer<void>? usersGate;
  final Completer<void>? classesGate;
  final Completer<void>? estimateGate;
  final Completer<void>? historyGate;
  final Completer<void>? historyMoreGate;
  final Completer<void>? sendGate;

  int _historyCalls = 0;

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
      final isMore = request.url.query.contains('cursor=');
      if (historyGate != null) await historyGate!.future;
      if (isMore && historyMoreGate != null) await historyMoreGate!.future;
      final status =
          isMore ? (historyMoreStatus ?? historyStatus) : historyStatus;
      String payload;
      if (isMore && historyMoreBody != null) {
        payload = historyMoreBody!;
      } else if (historyPages != null) {
        payload = historyPages![
            _historyCalls.clamp(0, historyPages!.length - 1)];
      } else {
        payload = historyBody;
      }
      _historyCalls++;
      return _response(request, status, payload);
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

const String _emptyPage =
    '{"items":[],"has_more":false,"next_cursor":null}';

const String kTwoUsersJson = '{"items":['
    '{"uid":"u2","email":"bob@example.test","role":"student","name":"Bob"},'
    '{"uid":"u1","email":"ada@example.test","role":"teacher","name":"Ada"}'
    '],"has_more":false,"next_cursor":null}';

const String kClassesJson = '{"items":['
    '{"class_id":"c2","batch_name":"Batch B","teacher_id":"t2",'
    '"student_ids":[],"archived_at":"2026-01-01T00:00:00.000Z"},'
    '{"class_id":"c1","batch_name":"Batch A","teacher_id":"t1",'
    '"student_ids":["s1"]}'
    '],"has_more":false,"next_cursor":null}';

const String kEmptyHistoryJson =
    '{"announcements":[],"has_more":false,"next_cursor":null}';

const String kSendOkJson =
    '{"announcement_id":"a1","audience":"user","recipient_count":3,'
    '"duplicate":false}';

const String kForbiddenJson =
    '{"error":{"code":"FORBIDDEN","message":"Forbidden"}}';
const String kServerErrorJson =
    '{"error":{"code":"INTERNAL","message":"BOOM secret"}}';
const String kRateLimitJson =
    '{"error":{"code":"RATE_LIMITED","message":"Too many"}}';
const String kInvalidJson =
    '{"error":{"code":"INVALID_ANNOUNCEMENT","message":"bad announcement"}}';
const String kAudienceGoneJson =
    '{"error":{"code":"AUDIENCE_NOT_FOUND","message":"gone"}}';
const String kTokenStaleJson =
    '{"error":{"code":"TOKEN_STALE","message":"stale token"}}';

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
  await tester.ensureVisible(find.byKey(const Key('announcement-audience')));
  await tester.pumpAndSettle();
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
  await tester.ensureVisible(find.byKey(const Key('announcement-user-picker')));
  await tester.pumpAndSettle();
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

String historyEntryJson({
  required String id,
  String body = 'A plain announcement',
  String audience = 'user',
  String? classId,
  String? recipientUid = 'u1',
  int count = 3,
  String? label = 'a@b.test',
  String? email = 'admin@x.test',
  String createdAt = '2026-12-01T10:00:00.000Z',
}) {
  return jsonEncode(<String, Object?>{
    'id': id,
    'body': body,
    'audience': audience,
    'class_id': classId,
    'recipient_uid': recipientUid,
    'recipient_count': count,
    'created_by': 'admin-uid',
    'created_by_email': email,
    'audience_label': label,
    'created_at': createdAt,
  });
}

String historyPageJson(
  List<String> entries, {
  bool hasMore = false,
  String? nextCursor,
}) {
  return '{"announcements":[${entries.join(',')}],'
      '"has_more":$hasMore,'
      '"next_cursor":${nextCursor == null ? 'null' : '"$nextCursor"'}}';
}

void _setSize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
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
      await pumpAnnouncements(
        tester,
        client: _StubClient(usersBody: _emptyPage),
      );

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
      await pumpAnnouncements(
        tester,
        client: _StubClient(classesBody: _emptyPage),
      );
      await _chooseAudience(tester, 'One class');

      expect(find.text('No active classes yet'), findsOneWidget);
      expect(find.text('Create a class before sending to one.'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets(
        'picker first-page reads request the envelope with limit=25 and '
        'parse items', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await _chooseAudience(tester, 'One class');

      final userGet = stub.requests.singleWhere(
        (r) => r.method == 'GET' && r.path.endsWith('/admin/users'),
      );
      final classGet = stub.requests.singleWhere(
        (r) => r.method == 'GET' && r.path.endsWith('/admin/classes'),
      );
      expect(
        Uri(query: userGet.query).queryParameters['limit'],
        '25',
      );
      expect(
        Uri(query: classGet.query).queryParameters['limit'],
        '25',
      );

      await _chooseAudience(tester, 'One user');
      await _chooseUser(tester, 'ada@example.test');
      final picker = tester.widget<DropdownButtonFormField<String>>(
        find.byKey(const Key('announcement-user-picker')),
      );
      expect(picker.initialValue, 'u1');
    });

    testWidgets(
        'a bare-list user response is rejected as malformed, never rendered '
        'as the empty state', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(usersBody: '[]'),
      );

      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(find.text('No users yet'), findsNothing);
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

  group('send flow', () {
    Future<void> composeUser(WidgetTester tester) async {
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello class',
      );
      await _chooseUser(tester, 'ada@example.test');
    }

    Future<void> openAndConfirm(WidgetTester tester) async {
      await tester.ensureVisible(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('announcement-send-confirm')));
    }

    List<_Recorded> posts(_StubClient stub) =>
        stub.requests.where((r) => r.method == 'POST').toList();

    testWidgets('the reason line shows exactly one reason in priority order',
        (tester) async {
      await pumpAnnouncements(tester);

      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello',
      );
      await tester.pump();
      expect(find.text('Choose a user to send to.'), findsOneWidget);
      expect(find.text('Choose a class to send to.'), findsNothing);

      await _chooseUser(tester, 'ada@example.test');
      expect(find.text('Choose a user to send to.'), findsNothing);
      expect(_sendButton(tester).onPressed, isNotNull);

      await _chooseAudience(tester, 'One class');
      expect(find.text('Choose a class to send to.'), findsOneWidget);
      expect(find.text('Choose a user to send to.'), findsNothing);
    });

    testWidgets(
        'the confirmation dialog names the audience and estimate and Cancel '
        'sends nothing while keeping every value', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await composeUser(tester);

      await tester.tap(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text('Send announcement?'), findsOneWidget);
      expect(
        find.text(
          'Send to ada@example.test? They will receive it as a push '
          "notification. A sent announcement can't be edited or recalled.",
        ),
        findsOneWidget,
      );

      await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
      await tester.pumpAndSettle();

      expect(posts(stub), isEmpty);
      final field = tester.widget<TextField>(
        find.byKey(const Key('announcement-message')),
      );
      expect(field.controller?.text, 'Hello class');
      expect(find.text('Estimated recipients'), findsOneWidget);
      expect(
        tester
            .widget<Text>(find.byKey(const Key('announcement-estimate')))
            .data,
        '7',
      );
    });

    testWidgets(
        'confirming posts the user target once and the success chip clears '
        'the composer', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      final sent = posts(stub);
      expect(sent, hasLength(1));
      final body = jsonDecode(sent.single.body!) as Map<String, dynamic>;
      expect(body['audience'], 'user');
      expect(body['uid'], 'u1');
      expect(body['body'], 'Hello class');
      expect(body.containsKey('class_id'), isFalse);
      expect(body['request_id'], isA<String>());
      expect((body['request_id'] as String).length, lessThan(129));

      expect(
        find.text('Announcement sent to 3 recipients.'),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-sent-confirmation')),
        findsOneWidget,
      );
      final field = tester.widget<TextField>(
        find.byKey(const Key('announcement-message')),
      );
      expect(field.controller?.text, isEmpty);
    });

    testWidgets('a singular success reads 1 recipient', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          sendBody: '{"announcement_id":"a1","audience":"user",'
              '"recipient_count":1,"duplicate":false}',
        ),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(find.text('Announcement sent to 1 recipient.'), findsOneWidget);
    });

    testWidgets(
        'a committed send whose whole delivery failed shows the warning, '
        'never the success chip', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          sendBody: '{"announcement_id":"a1","audience":"user",'
              '"recipient_count":3,"duplicate":false,"delivery_failed":true}',
        ),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(
        find.byKey(const Key('announcement-sent-confirmation')),
        findsNothing,
      );
      expect(find.text(kAnnouncementDeliveryFailedCopy), findsOneWidget);
      expect(
        find.byKey(const Key('announcement-send-retry')),
        findsNothing,
        reason: 'the announcement is committed; a retry only replays it',
      );
    });

    testWidgets(
        'a class send posts the class target and no uid, and the dialog '
        'names the batch with the estimate', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello class',
      );
      await _chooseAudience(tester, 'One class');
      await tester
          .ensureVisible(find.byKey(const Key('announcement-class-picker')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('announcement-class-picker')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Batch A').last);
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Send to Batch A? About 7 recipients will receive it as a push '
          "notification. A sent announcement can't be edited or recalled.",
        ),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('announcement-send-confirm')));
      await tester.pumpAndSettle();

      final body =
          jsonDecode(posts(stub).single.body!) as Map<String, dynamic>;
      expect(body['audience'], 'class');
      expect(body['class_id'], 'c1');
      expect(body.containsKey('uid'), isFalse);
    });

    testWidgets(
        'the everyone dialog states the admin exclusion and the body carries '
        'only the audience, message and request id', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello everyone',
      );
      await _chooseAudience(tester, 'Everyone');
      expect(
        stub.requests
            .where((r) =>
                r.method == 'GET' &&
                r.path.endsWith('/admin/announcements/estimate'))
            .single
            .query,
        'audience=all',
      );

      await tester.tap(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Send to everyone? About 7 students and teachers will receive it as '
          "a push notification. Admins won't. A sent announcement can't be "
          'edited or recalled.',
        ),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('announcement-send-confirm')));
      await tester.pumpAndSettle();

      final body =
          jsonDecode(posts(stub).single.body!) as Map<String, dynamic>;
      expect(
        body.keys.toSet(),
        <String>{'audience', 'body', 'request_id'},
      );
      expect(body['audience'], 'all');
    });

    testWidgets(
        'in flight the button reads Sending… with a 16dp indicator, every '
        'control is disabled and a second tap posts nothing', (tester) async {
      final gate = Completer<void>();
      final stub = await pumpAnnouncements(
        tester,
        client: _StubClient(sendGate: gate),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pump();

      expect(find.text('Sending…'), findsOneWidget);
      final indicator =
          find.byKey(const Key('announcement-sending-indicator'));
      expect(indicator, findsOneWidget);
      expect(tester.getSize(indicator), const Size(16, 16));
      expect(_sendButton(tester).onPressed, isNull);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('announcement-message')))
            .enabled,
        isFalse,
      );
      expect(
        tester
            .widget<DropdownButtonFormField<String>>(
                find.byKey(const Key('announcement-user-picker')))
            .onChanged,
        isNull,
      );

      await tester.tap(find.byKey(const Key('announcement-send')));
      await tester.pump();
      expect(posts(stub), hasLength(1));

      gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Sending…'), findsNothing);
    });

    testWidgets(
        '429 shows the rate-limit banner and a 60-second countdown that '
        'ticks down with Send disabled', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          sendStatus: 429,
          sendBody: kRateLimitJson,
        ),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pump();

      expect(
        find.byKey(const Key('announcement-rate-limited')),
        findsOneWidget,
      );
      expect(
        find.text(
          "You're sending too quickly. Wait a minute, then try again.",
        ),
        findsOneWidget,
      );
      final countdown =
          find.byKey(const Key('announcement-rate-limit-countdown'));
      expect(
        tester.widget<Text>(countdown).data,
        'Try again in 60s',
      );
      expect(_sendButton(tester).onPressed, isNull);

      await tester.pump(const Duration(seconds: 1));
      expect(
        tester.widget<Text>(countdown).data,
        'Try again in 59s',
      );
      expect(_sendButton(tester).onPressed, isNull);

      await tester.pump(const Duration(seconds: 60));
      expect(countdown, findsNothing);
      expect(_sendButton(tester).onPressed, isNotNull);
    });

    testWidgets('400 renders the fixed validation copy and re-enables Send',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 400, sendBody: kInvalidJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(
        find.text(
          "That announcement wasn't accepted. Check the message and audience, "
          'then try again.',
        ),
        findsOneWidget,
      );
      expect(_sendButton(tester).onPressed, isNotNull);
    });

    testWidgets('403 renders the fail-closed copy', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 403, sendBody: kForbiddenJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(find.text("You don't have access to this."), findsOneWidget);
    });

    testWidgets(
        '404 renders the audience-gone copy, clears the picker and disables '
        'Send', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 404, sendBody: kAudienceGoneJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(
        find.text('That audience no longer exists. Pick another one.'),
        findsOneWidget,
      );
      final picker = tester.widget<DropdownButtonFormField<String>>(
        find.byKey(const Key('announcement-user-picker')),
      );
      expect(picker.initialValue, isNull);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets(
        'a 500 renders the fixed copy with Retry and never the server '
        'message', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 500, sendBody: kServerErrorJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(
        find.text(
          "We couldn't send that. Check your connection and try again.",
        ),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-send-retry')),
        findsOneWidget,
      );
      expect(find.textContaining('BOOM'), findsNothing);
      expect(find.textContaining('secret'), findsNothing);
    });

    testWidgets('TOKEN_STALE renders the fixed session copy', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 401, sendBody: kTokenStaleJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      expect(
        find.text('Your session is out of date. Sign in again.'),
        findsOneWidget,
      );
    });

    testWidgets(
        'Retry re-posts the identical body; editing the message afterwards '
        'starts a new request id', (tester) async {
      final stub = await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 500, sendBody: kServerErrorJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();

      final first = posts(stub).single.body!;
      await tester
          .ensureVisible(find.byKey(const Key('announcement-send-retry')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('announcement-send-retry')));
      await tester.pumpAndSettle();
      final second = posts(stub)[1].body!;
      expect(second, first);
      expect(
        (jsonDecode(second) as Map<String, dynamic>)['request_id'],
        (jsonDecode(first) as Map<String, dynamic>)['request_id'],
      );

      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello again',
      );
      await tester.pump();
      await openAndConfirm(tester);
      await tester.pumpAndSettle();
      final third =
          jsonDecode(posts(stub)[2].body!) as Map<String, dynamic>;
      expect(
        third['request_id'],
        isNot((jsonDecode(first) as Map<String, dynamic>)['request_id']),
      );
    });

    testWidgets(
        'changing the audience after a failed send starts a new request id',
        (tester) async {
      final stub = await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 500, sendBody: kServerErrorJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();
      final first =
          jsonDecode(posts(stub).single.body!) as Map<String, dynamic>;

      await _chooseAudience(tester, 'Everyone');
      await openAndConfirm(tester);
      await tester.pumpAndSettle();
      final second =
          jsonDecode(posts(stub)[1].body!) as Map<String, dynamic>;
      expect(second['audience'], 'all');
      expect(
        second['request_id'],
        isNot(first['request_id']),
        reason: 'a retry after a target change must not replay the old send',
      );
    });

    testWidgets(
        'changing the user target after a failed send starts a new request id',
        (tester) async {
      final stub = await pumpAnnouncements(
        tester,
        client: _StubClient(sendStatus: 500, sendBody: kServerErrorJson),
      );
      await composeUser(tester);
      await openAndConfirm(tester);
      await tester.pumpAndSettle();
      final first =
          jsonDecode(posts(stub).single.body!) as Map<String, dynamic>;

      await _chooseUser(tester, 'bob@example.test');
      await openAndConfirm(tester);
      await tester.pumpAndSettle();
      final second =
          jsonDecode(posts(stub)[1].body!) as Map<String, dynamic>;
      expect(second['uid'], 'u2');
      expect(second['request_id'], isNot(first['request_id']));
    });
  });

  group('history and overview', () {
    testWidgets(
        'the history first load is a centered 40dp indicator with no entry '
        'before data', (tester) async {
      final gate = Completer<void>();
      await pumpAnnouncements(
        tester,
        client: _StubClient(historyGate: gate),
        settle: false,
      );

      final indicator = find.byKey(const Key('announcement-history-loading'));
      expect(indicator, findsOneWidget);
      expect(tester.getSize(indicator), const Size(40, 40));
      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsNothing,
      );

      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets(
        'an entry renders the full message, chip, count, sender and timestamp',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyBody: historyPageJson(<String>[
            historyEntryJson(id: 'a1', body: 'Hello everyone', count: 3),
          ]),
        ),
      );

      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsOneWidget,
      );
      final message = tester.widget<Text>(find.text('Hello everyone'));
      expect(message.maxLines, isNull, reason: 'no clamp on the message');
      expect(find.text('User · a@b.test'), findsOneWidget);
      expect(find.text('3 recipients'), findsOneWidget);
      expect(find.text('Sent by admin@x.test'), findsOneWidget);
      expect(
        find.text(
          formatAuditTimestamp(DateTime.parse('2026-12-01T10:00:00.000Z')),
        ),
        findsOneWidget,
      );
      expect(find.text('Showing 1 announcements'), findsOneWidget);
    });

    testWidgets('a single recipient reads 1 recipient', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyBody: historyPageJson(<String>[
            historyEntryJson(id: 'a1', count: 1),
          ]),
        ),
      );

      expect(find.text('1 recipient'), findsOneWidget);
    });

    testWidgets(
        'an unresolved target falls back to the stored id and the entry is '
        'never hidden', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyBody: historyPageJson(<String>[
            historyEntryJson(id: 'a1', label: null, recipientUid: 'uid-abc'),
          ]),
        ),
      );

      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsOneWidget,
      );
      expect(find.text('User · uid-abc'), findsOneWidget);
    });

    testWidgets(
        'an overlong email in the chip stays one line with an ellipsis and '
        'exposes the full value in tooltip and semantics', (tester) async {
      _setSize(tester, const Size(400, 800));
      const longEmail =
          'alexandria.bartholomew.fitzgerald-worthington@very-long-school-domain.example.test';
      const chipLabel = 'User · $longEmail';
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyBody: historyPageJson(<String>[
            historyEntryJson(id: 'a1', label: longEmail),
          ]),
        ),
      );

      final text = tester.widget<Text>(find.text(chipLabel));
      expect(text.maxLines, 1);
      expect(text.overflow, TextOverflow.ellipsis);
      expect(
        tester.renderObject<RenderParagraph>(find.text(chipLabel)).didExceedMaxLines,
        isTrue,
      );
      expect(find.byTooltip(chipLabel), findsOneWidget);
      expect(
        find.byWidgetPredicate(
          (Widget widget) =>
              widget is Semantics && widget.properties.label == chipLabel,
        ),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsOneWidget,
      );
    });

    testWidgets('empty history keeps the composer and shows the empty state',
        (tester) async {
      await pumpAnnouncements(tester);

      expect(find.text('No announcements yet'), findsOneWidget);
      expect(
        find.text(
          'Announcements you send will appear here with their audience and '
          'recipient count.',
        ),
        findsOneWidget,
      );
      expect(find.byKey(const Key('announcement-message')), findsOneWidget);
    });

    testWidgets(
        'a history failure renders the banner with Retry and no stale '
        'entries', (tester) async {
      final stub = await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyBody: kServerErrorJson,
          historyStatus: 500,
        ),
      );

      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsNothing,
      );
      await tester.ensureVisible(find.widgetWithText(TextButton, 'Retry'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(TextButton, 'Retry'));
      await tester.pumpAndSettle();
      expect(
        stub.requests
            .where((r) =>
                r.method == 'GET' && r.path.endsWith('/admin/announcements'))
            .length,
        2,
      );
    });

    testWidgets('a 403 history renders the fail-closed copy and no message',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyBody: kForbiddenJson,
          historyStatus: 403,
        ),
      );

      expect(find.text("You don't have access to this."), findsOneWidget);
      expect(find.text('A plain announcement'), findsNothing);
    });

    testWidgets(
        'load more appends the next page without duplicating an entry',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyPages: <String>[
            historyPageJson(
              <String>[historyEntryJson(id: 'a1')],
              hasMore: true,
              nextCursor: 'c1',
            ),
            historyPageJson(<String>[
              historyEntryJson(id: 'a1'),
              historyEntryJson(id: 'a2', body: 'Second'),
            ]),
          ],
        ),
      );

      expect(find.text('Showing 1 announcements'), findsOneWidget);
      await tester.ensureVisible(
        find.byKey(const Key('announcement-history-load-more')),
      );
      await tester.tap(find.byKey(const Key('announcement-history-load-more')));
      await tester.pumpAndSettle();

      expect(find.text('Showing 2 announcements'), findsOneWidget);
      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-history-entry-a2')),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-history-load-more')),
        findsNothing,
      );
    });

    testWidgets(
        'load more in flight replaces the button with a 16dp indicator and '
        'keeps the loaded entries', (tester) async {
      final gate = Completer<void>();
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyPages: <String>[
            historyPageJson(
              <String>[historyEntryJson(id: 'a1')],
              hasMore: true,
              nextCursor: 'c1',
            ),
            historyPageJson(<String>[historyEntryJson(id: 'a2')]),
          ],
          historyMoreGate: gate,
        ),
      );

      await tester.ensureVisible(
        find.byKey(const Key('announcement-history-load-more')),
      );
      await tester.tap(find.byKey(const Key('announcement-history-load-more')));
      await tester.pump();

      final indicator =
          find.byKey(const Key('announcement-history-loading-more'));
      expect(indicator, findsOneWidget);
      expect(tester.getSize(indicator), const Size(16, 16));
      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('announcement-history-load-more')),
        findsNothing,
      );

      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets(
        'a load-more failure keeps the loaded entries and offers Retry',
        (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          historyPages: <String>[
            historyPageJson(
              <String>[historyEntryJson(id: 'a1')],
              hasMore: true,
              nextCursor: 'c1',
            ),
          ],
          historyMoreStatus: 500,
          historyMoreBody: kServerErrorJson,
        ),
      );

      await tester.ensureVisible(
        find.byKey(const Key('announcement-history-load-more')),
      );
      await tester.tap(find.byKey(const Key('announcement-history-load-more')));
      await tester.pumpAndSettle();

      expect(
        find.byKey(const Key('announcement-history-entry-a1')),
        findsOneWidget,
      );
      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(
        find.byKey(const Key('announcement-history-more-retry')),
        findsOneWidget,
      );
    });

    testWidgets('a successful send reloads the history', (tester) async {
      final stub = await pumpAnnouncements(tester);
      await tester.enterText(
        find.byKey(const Key('announcement-message')),
        'Hello class',
      );
      await _chooseUser(tester, 'ada@example.test');
      await tester.ensureVisible(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('announcement-send')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('announcement-send-confirm')));
      await tester.pumpAndSettle();

      expect(
        stub.requests
            .where((r) =>
                r.method == 'GET' && r.path.endsWith('/admin/announcements'))
            .length,
        2,
      );
    });

    testWidgets(
        'a class-list failure renders the banner with Retry and disables '
        'Send', (tester) async {
      await pumpAnnouncements(
        tester,
        client: _StubClient(
          classesBody: kServerErrorJson,
          classesStatus: 500,
        ),
      );
      await _chooseAudience(tester, 'One class');

      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(_sendButton(tester).onPressed, isNull);
    });

    testWidgets(
        'the Overview tile sits after the Audit log tile with an 8px gap and '
        'pushes the screen on the root navigator', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            apiClientProvider.overrideWithValue(_api(_StubClient())),
            adminDashboardProvider.overrideWith(
              (ref) async =>
                  const AdminDashboardCounts(users: 1, meetings: 2, exams: 3),
            ),
          ],
          child: MaterialApp(
            theme: AppTheme.theme,
            home: const Scaffold(body: OverviewScreen()),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final tile = tester.widget<AdminToolTile>(
        find.byKey(const Key('admin-tools-announcements')),
      );
      expect(tile.icon, Icons.campaign_outlined);
      expect(tile.title, 'Announcements');
      expect(
        tile.subtitle,
        'Broadcast a plain-text announcement to a user, a class, or everyone.',
      );

      final auditRect =
          tester.getRect(find.byKey(const Key('admin-tools-audit')));
      final announcementsRect = tester.getRect(
        find.byKey(const Key('admin-tools-announcements')),
      );
      expect(announcementsRect.top - auditRect.bottom, 8);

      await tester.ensureVisible(
        find.byKey(const Key('admin-tools-announcements')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('admin-tools-announcements')));
      await tester.pumpAndSettle();
      expect(find.byType(AnnouncementsScreen), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(OverviewScreen), findsOneWidget);
    });
  });
}
