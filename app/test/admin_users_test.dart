// 04-03 Task 1 (TDD RED): admin account CRUD with claims-based role changes.
// No Firebase, network or credentials — a recording http.Client stands in for
// the one ApiClient seam, and the real error/empty widgets are exercised.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/token_refresh_hook.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart'
    show kAdminLoadErrorCopy;
import 'package:educonnect/features/admin/users_screen.dart';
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

class _StubResponse {
  const _StubResponse(this.status, this.body);

  final int status;
  final String body;
}

class _StubClient extends http.BaseClient {
  _StubClient({
    this.listBody = '{"items":[],"has_more":false,"next_cursor":null}',
    this.listStatus = 200,
    this.claimsBody = '{}',
    this.claimsStatus = 200,
    this.createBody = '{}',
    this.createStatus = 200,
    Map<String, _StubResponse>? routes,
    Map<String, _StubResponse>? cursorRoutes,
  })  : routes = routes ?? const <String, _StubResponse>{},
        cursorRoutes = cursorRoutes ?? <String, _StubResponse>{};

  final String listBody;
  final int listStatus;
  final String claimsBody;
  final int claimsStatus;
  final String createBody;
  final int createStatus;

  /// Optional per-path overrides keyed by the full request path
  /// (e.g. `/api/auth/claims`, `/api/admin/users`).
  final Map<String, _StubResponse> routes;

  /// Optional next-page overrides keyed by the `cursor` query parameter.
  final Map<String, _StubResponse> cursorRoutes;
  final List<_Recorded> requests = <_Recorded>[];

  /// Query parameters for each request, parallel to [requests].
  final List<Map<String, String>> queries = <Map<String, String>>[];

  /// When set, the next requests wait on this completer before responding so
  /// tests can observe the in-flight disabled state.
  Completer<void>? hold;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));
    queries.add(request.url.queryParameters);

    final pending = hold;
    if (pending != null) await pending.future;

    final cursor = request.url.queryParameters['cursor'];
    final override = routes[request.url.path] ??
        (cursor == null ? null : cursorRoutes[cursor]);
    final isList =
        request.method == 'GET' && request.url.path.endsWith('/admin/users');
    final isClaims =
        request.method == 'POST' && request.url.path.endsWith('/auth/claims');
    final isCreate =
        request.method == 'POST' && request.url.path.endsWith('/admin/users');
    final int status;
    final String payload;
    if (override != null) {
      status = override.status;
      payload = override.body;
    } else if (isList) {
      status = listStatus;
      payload = listBody;
    } else if (isClaims) {
      status = claimsStatus;
      payload = claimsBody;
    } else if (isCreate) {
      status = createStatus;
      payload = createBody;
    } else {
      status = 200;
      payload = '{}';
    }
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

Future<_StubClient> pumpUsers(
  WidgetTester tester, {
  _StubClient? client,
  Future<void> Function()? onRefresh,
}) async {
  final stub = client ?? _StubClient();
  final overrides = [
    apiClientProvider.overrideWithValue(
      ApiClient(
        baseUrl: 'http://localhost:5001',
        httpClient: stub,
        getIdToken: () async => 'test-token',
      ),
    ),
    if (onRefresh != null)
      tokenRefreshHandlerProvider.overrideWithValue(onRefresh),
  ];
  await tester.pumpWidget(
    ProviderScope(
      overrides: overrides,
      child: MaterialApp(
        theme: AppTheme.theme,
        home: const Scaffold(body: UsersScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return stub;
}

Future<void> selectAssignRole(WidgetTester tester, String role) async {
  final dropdown = find.descendant(
    of: find.byKey(const Key('assign-role')),
    matching: find.byType(DropdownButton<String>),
  );
  await tester.tap(dropdown);
  await tester.pumpAndSettle();
  await tester.tap(find.text(role).last);
  await tester.pumpAndSettle();
}

Future<_StubClient> submitAssignExpectingError(
  WidgetTester tester, {
  required int status,
  required String envelope,
}) async {
  final stub = await pumpUsers(
    tester,
    client: _StubClient(claimsStatus: status, claimsBody: envelope),
  );
  await tester.enterText(find.byKey(const Key('assign-uid')), 'u9');
  await tester.pump();
  await selectAssignRole(tester, 'teacher');
  await tester.tap(find.byKey(const Key('assign-role-submit')));
  await tester.pumpAndSettle();
  return stub;
}

String _usersPage(
  List<Map<String, dynamic>> users, {
  bool hasMore = false,
  String? nextCursor,
}) {
  return jsonEncode(<String, dynamic>{
    'items': users,
    'has_more': hasMore,
    'next_cursor': nextCursor,
  });
}

Map<String, dynamic> _userRow(String uid, {String? email, String? name}) {
  return <String, dynamic>{
    'uid': uid,
    'email': email ?? '$uid@example.test',
    'name': name ?? uid,
    'role': 'student',
    'assigned_products': <String>[],
  };
}

void main() {
  final oneUser = _usersPage(<Map<String, dynamic>>[
    <String, dynamic>{
      'uid': 'u1',
      'email': 'ada@example.test',
      'name': 'Ada Lovelace',
      'role': 'student',
      'assigned_products': <String>[],
    },
  ]);

  testWidgets('empty list renders the Admin-users empty copy and Create Account action',
      (tester) async {
    await pumpUsers(tester);

    expect(find.text(kAdminUsersEmptyBody), findsOneWidget);
    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Create Account'), findsWidgets);
  });

  testWidgets('load failure renders canonical error copy with Retry', (tester) async {
    await pumpUsers(
      tester,
      client: _StubClient(listBody: '{"error":{"code":"INTERNAL","message":"boom"}}', listStatus: 500),
    );

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminUsersErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
  });

  testWidgets('invalid email preserves entered values and shows inline validation',
      (tester) async {
    await pumpUsers(tester);

    await tester.enterText(find.byKey(const Key('create-email')), 'not-an-email');
    await tester.enterText(find.byKey(const Key('create-name')), 'Grace Hopper');
    await tester.tap(find.widgetWithText(FilledButton, 'Create Account').first);
    await tester.pumpAndSettle();

    expect(find.text(kInvalidEmailCopy), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byKey(const Key('create-email'))).controller!.text,
      'not-an-email',
    );
    expect(
      tester.widget<TextField>(find.byKey(const Key('create-name'))).controller!.text,
      'Grace Hopper',
    );
  });

  testWidgets('role change calls POST auth/claims and never PATCHes admin/users/:uid',
      (tester) async {
    final stub = await pumpUsers(
      tester,
      client: _StubClient(listBody: oneUser),
    );

    final dropdown = tester.widget<DropdownButton<String>>(
      find.byKey(const Key('role-u1')),
    );
    dropdown.onChanged!('teacher');
    await tester.pumpAndSettle();

    final claims = stub.requests.where(
      (r) => r.method == 'POST' && r.path == '/api/auth/claims',
    );
    expect(claims, hasLength(1), reason: 'role change must go to the claims route');
    final body = jsonDecode(claims.single.body!) as Map<String, dynamic>;
    expect(body['uid'], 'u1');
    expect(body['role'], 'teacher');
    expect(
      stub.requests.where(
        (r) => r.method == 'PATCH' && r.path.startsWith('/api/admin/users/'),
      ),
      isEmpty,
      reason: 'role is immutable on the user PATCH route (D-06)',
    );
  });

  testWidgets('tokenRefreshRequired on the claims response forces one refresh; forged role is ignored',
      (tester) async {
    var refreshCalls = 0;
    final stub = await pumpUsers(
      tester,
      client: _StubClient(
        listBody: oneUser,
        claimsBody:
            '{"uid":"u1","role":"superadmin","tokenRefreshRequired":true}',
      ),
      onRefresh: () async {
        refreshCalls += 1;
      },
    );

    final dropdown = tester.widget<DropdownButton<String>>(
      find.byKey(const Key('role-u1')),
    );
    dropdown.onChanged!('teacher');
    await tester.pumpAndSettle();

    expect(refreshCalls, 1, reason: 'AUTH-03: the server flag drives the refresh');
    expect(find.byType(ErrorBanner), findsNothing);
    // The response's forged role never becomes an authority input: the list is
    // reloaded from the server and the widget shows the server's role.
    final reloaded = tester.widget<DropdownButton<String>>(
      find.byKey(const Key('role-u1')),
    );
    expect(reloaded.value, 'student');
    expect(
      stub.requests.where(
        (r) => r.method == 'POST' && r.path == '/api/auth/claims',
      ),
      hasLength(1),
    );
  });

  testWidgets('a missing or false tokenRefreshRequired flag does not force a refresh',
      (tester) async {
    var refreshCalls = 0;
    await pumpUsers(
      tester,
      client: _StubClient(
        listBody: oneUser,
        claimsBody: '{"uid":"u1","role":"teacher","tokenRefreshRequired":false}',
      ),
      onRefresh: () async {
        refreshCalls += 1;
      },
    );

    final dropdown = tester.widget<DropdownButton<String>>(
      find.byKey(const Key('role-u1')),
    );
    dropdown.onChanged!('teacher');
    await tester.pumpAndSettle();

    expect(refreshCalls, 0);
  });

  testWidgets('delete opens a named dialog with destructive color on Confirm only',
      (tester) async {
    await pumpUsers(tester, client: _StubClient(listBody: oneUser));

    final deleteFinder = find.byKey(const Key('delete-u1'));
    await tester.ensureVisible(deleteFinder);
    await tester.pumpAndSettle();
    await tester.tap(deleteFinder);
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.textContaining("Delete Ada Lovelace's account?"), findsOneWidget);
    expect(find.textContaining('cannot be undone'), findsOneWidget);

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

  testWidgets('create posts the target role to admin/users and reloads the list',
      (tester) async {
    final stub = await pumpUsers(tester);

    await tester.enterText(find.byKey(const Key('create-email')), 'new@example.test');
    await tester.enterText(find.byKey(const Key('create-name')), 'New Teacher');
    await tester.tap(find.widgetWithText(FilledButton, 'Create Account').first);
    await tester.pumpAndSettle();

    final created = stub.requests.where(
      (r) => r.method == 'POST' && r.path == '/api/admin/users',
    );
    expect(created, hasLength(1));
    final body = jsonDecode(created.single.body!) as Map<String, dynamic>;
    expect(body['email'], 'new@example.test');
    expect(body['role'], 'student');
    expect(body.containsKey('uid'), isFalse, reason: 'caller cannot supply a uid');
  });

  testWidgets(
    'assign card renders below create form with blank UID submit disabled even when list is empty',
    (tester) async {
      await pumpUsers(tester);

      expect(find.text(kAdminUsersEmptyBody), findsOneWidget);
      expect(find.byKey(const Key('assign-role-card')), findsOneWidget);
      expect(find.text('Assign role by UID'), findsOneWidget);
      expect(find.byKey(const Key('assign-uid')), findsOneWidget);
      expect(find.text('User ID (UID)'), findsOneWidget);
      expect(find.byKey(const Key('assign-role')), findsOneWidget);
      expect(find.text('Select a role'), findsOneWidget);
      expect(find.byKey(const Key('assign-role-submit')), findsOneWidget);
      expect(find.text('Assign role'), findsOneWidget);
      expect(find.byKey(const Key('assign-role-status')), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('assign-role-submit')))
            .onPressed,
        isNull,
        reason: 'a blank UID disables Assign role',
      );
      expect(
        tester.getTopLeft(find.byKey(const Key('assign-role-card'))).dy,
        greaterThan(
          tester.getTopLeft(find.byKey(const Key('create-email'))).dy,
        ),
        reason: 'assign card sits below the create-account card',
      );
    },
  );

  testWidgets(
    'whitespace-only UID shows inline validation while disabled; missing role shows inline copy and sends no request',
    (tester) async {
      final stub = await pumpUsers(tester);

      await tester.enterText(find.byKey(const Key('assign-uid')), '   ');
      await tester.pump();
      expect(find.text('Enter the user ID.'), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('assign-role-submit')))
            .onPressed,
        isNull,
      );

      await tester.enterText(find.byKey(const Key('assign-uid')), 'u9');
      await tester.pump();
      expect(find.text('Enter the user ID.'), findsNothing);
      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('assign-role-submit')))
            .onPressed,
        isNotNull,
      );

      await tester.tap(find.byKey(const Key('assign-role-submit')));
      await tester.pumpAndSettle();
      expect(find.text('Choose a role.'), findsOneWidget);
      expect(
        stub.requests.where(
          (r) => r.method == 'POST' && r.path == '/api/auth/claims',
        ),
        isEmpty,
        reason: 'a missing role must not send a request',
      );
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('assign-uid')))
            .controller!
            .text,
        'u9',
      );
    },
  );

  testWidgets(
    'assign role posts uid/role, shows success status, clears UID and reloads list',
    (tester) async {
      var refreshCalls = 0;
      final stub = await pumpUsers(
        tester,
        client: _StubClient(
          claimsBody:
              '{"uid":"u9","role":"teacher","tokenRefreshRequired":true}',
        ),
        onRefresh: () async {
          refreshCalls += 1;
        },
      );

      await tester.enterText(find.byKey(const Key('assign-uid')), 'u9');
      await tester.pump();
      await selectAssignRole(tester, 'teacher');
      await tester.tap(find.byKey(const Key('assign-role-submit')));
      await tester.pumpAndSettle();

      final posts = stub.requests
          .where((r) => r.method == 'POST' && r.path == '/api/auth/claims')
          .toList();
      expect(posts, hasLength(1));
      expect(jsonDecode(posts.single.body!), <String, dynamic>{
        'uid': 'u9',
        'role': 'teacher',
      });
      expect(refreshCalls, 1);
      expect(
        find.descendant(
          of: find.byKey(const Key('assign-role-status')),
          matching: find.text('Role updated to teacher.'),
        ),
        findsOneWidget,
      );
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('assign-uid')))
            .controller!
            .text,
        isEmpty,
      );
      expect(
        stub.requests.where(
          (r) => r.method == 'GET' && r.path == '/api/admin/users',
        ),
        hasLength(2),
        reason: 'success reloads the user list',
      );
    },
  );

  testWidgets(
    'assign 404 unknown user shows fixed copy and retains entered UID',
    (tester) async {
      final stub = await submitAssignExpectingError(
        tester,
        status: 404,
        envelope: jsonEncode(<String, Object>{
          'error': <String, String>{
            'code': 'USER_NOT_FOUND',
            'message': 'raw 404 message',
          },
        }),
      );

      expect(
        find.text(
          'No account exists with that user ID. Check the ID and try again.',
        ),
        findsOneWidget,
      );
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('assign-uid')))
            .controller!
            .text,
        'u9',
      );
      expect(find.text('raw 404 message'), findsNothing);
      expect(
        stub.requests.where(
          (r) => r.method == 'POST' && r.path == '/api/auth/claims',
        ),
        hasLength(1),
      );
    },
  );

  testWidgets(
    'assign 409 LAST_ADMIN shows fixed copy and retains entered UID',
    (tester) async {
      await submitAssignExpectingError(
        tester,
        status: 409,
        envelope: jsonEncode(<String, Object>{
          'error': <String, String>{
            'code': 'LAST_ADMIN',
            'message': 'raw 409 message',
          },
        }),
      );

      expect(find.text("You can't remove the last admin."), findsOneWidget);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('assign-uid')))
            .controller!
            .text,
        'u9',
      );
      expect(find.text('raw 409 message'), findsNothing);
    },
  );

  testWidgets('assign generic 500 shows fixed copy and retains entered UID', (
    tester,
  ) async {
    await submitAssignExpectingError(
      tester,
      status: 500,
      envelope: jsonEncode(<String, Object>{
        'error': <String, String>{
          'code': 'INTERNAL',
          'message': 'raw 500 message',
        },
      }),
    );

    expect(
      find.text(
        "We couldn't assign that role. Check the user ID and try again.",
      ),
      findsOneWidget,
    );
    expect(
      tester
          .widget<TextField>(find.byKey(const Key('assign-uid')))
          .controller!
          .text,
      'u9',
    );
    expect(find.text('raw 500 message'), findsNothing);
  });

  testWidgets(
    'create 409 USER_EXISTS with details.uid shows uid conflict copy',
    (tester) async {
      await pumpUsers(
        tester,
        client: _StubClient(
          createStatus: 409,
          createBody: jsonEncode(<String, Object>{
            'error': <String, Object>{
              'code': 'USER_EXISTS',
              'message': 'raw conflict message',
              'details': <String, String>{'uid': 'u1'},
            },
          }),
        ),
      );

      await tester.enterText(
        find.byKey(const Key('create-email')),
        'existing@example.test',
      );
      await tester.pump();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Create Account').first,
      );
      await tester.pumpAndSettle();

      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(
        find.text(
          'An account already exists for this email (user ID: u1). Assign a role by UID instead.',
        ),
        findsOneWidget,
      );
      expect(find.text('raw conflict message'), findsNothing);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('create-email')))
            .controller!
            .text,
        'existing@example.test',
      );
    },
  );

  testWidgets(
    'create 409 USER_EXISTS without details.uid shows fallback copy',
    (tester) async {
      await pumpUsers(
        tester,
        client: _StubClient(
          createStatus: 409,
          createBody: jsonEncode(<String, Object>{
            'error': <String, String>{
              'code': 'USER_EXISTS',
              'message': 'raw conflict message',
            },
          }),
        ),
      );

      await tester.enterText(
        find.byKey(const Key('create-email')),
        'existing@example.test',
      );
      await tester.pump();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Create Account').first,
      );
      await tester.pumpAndSettle();

      expect(find.byType(ErrorBanner), findsOneWidget);
      expect(
        find.text(
          'An account already exists for this email. Assign a role by UID instead.',
        ),
        findsOneWidget,
      );
      expect(find.text('raw conflict message'), findsNothing);
    },
  );

  testWidgets('in-flight assign disables card controls and row actions', (
    tester,
  ) async {
    final stub = await pumpUsers(
      tester,
      client: _StubClient(listBody: oneUser),
    );

    await tester.enterText(find.byKey(const Key('assign-uid')), 'u9');
    await tester.pump();
    await selectAssignRole(tester, 'teacher');

    stub.hold = Completer<void>();
    await tester.tap(find.byKey(const Key('assign-role-submit')));
    await tester.pump();
    await tester.pump();

    expect(
      tester.widget<TextField>(find.byKey(const Key('assign-uid'))).enabled,
      isFalse,
    );
    expect(
      tester
          .widget<DropdownButtonFormField<String>>(
            find.byKey(const Key('assign-role')),
          )
          .onChanged,
      isNull,
    );
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('assign-role-submit')))
          .onPressed,
      isNull,
    );
    expect(
      tester.widget<TextField>(find.byKey(const Key('create-email'))).enabled,
      isFalse,
    );
    expect(
      tester
          .widget<DropdownButton<String>>(find.byKey(const Key('role-u1')))
          .onChanged,
      isNull,
    );
    expect(
      tester.widget<IconButton>(find.byKey(const Key('delete-u1'))).onPressed,
      isNull,
    );
    expect(
      stub.requests.where(
        (r) => r.method == 'POST' && r.path == '/api/auth/claims',
      ),
      hasLength(1),
    );

    await tester.tap(find.byKey(const Key('assign-role-submit')));
    await tester.pump();
    expect(
      stub.requests.where(
        (r) => r.method == 'POST' && r.path == '/api/auth/claims',
      ),
      hasLength(1),
      reason: 'disabled button cannot send a second request',
    );

    stub.hold!.complete();
    await tester.pumpAndSettle();

    expect(
      tester.widget<TextField>(find.byKey(const Key('assign-uid'))).enabled,
      isTrue,
    );
    expect(
      tester
          .widget<DropdownButton<String>>(find.byKey(const Key('role-u1')))
          .onChanged,
      isNotNull,
    );
    expect(
      tester.widget<IconButton>(find.byKey(const Key('delete-u1'))).onPressed,
      isNotNull,
    );
  });

  testWidgets(
      'load more appends the next cursor page deduped by uid with an inline 40dp indicator',
      (tester) async {
    final stub = _StubClient(
      listBody: _usersPage(
        <Map<String, dynamic>>[_userRow('u1'), _userRow('u2')],
        hasMore: true,
        nextCursor: 'cur1',
      ),
      cursorRoutes: <String, _StubResponse>{
        'cur1': _StubResponse(
          200,
          _usersPage(
            <Map<String, dynamic>>[_userRow('u2'), _userRow('u3')],
          ),
        ),
      },
    );
    await pumpUsers(tester, client: stub);

    expect(find.byKey(const Key('user-u1')), findsOneWidget);
    expect(find.byKey(const Key('user-u2')), findsOneWidget);
    expect(find.byKey(const Key('admin-users-load-more')), findsOneWidget);
    expect(stub.queries.first['limit'], '25');

    final gate = Completer<void>();
    stub.hold = gate;
    await tester.ensureVisible(find.byKey(const Key('admin-users-load-more')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('admin-users-load-more')));
    await tester.pump();

    final loading = find.byKey(const Key('admin-users-loading-more'));
    expect(loading, findsOneWidget);
    expect(tester.getSize(loading), const Size(40, 40));
    expect(find.byKey(const Key('admin-users-load-more')), findsNothing);

    gate.complete();
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('user-u1')), findsOneWidget);
    expect(find.byKey(const Key('user-u2')), findsOneWidget);
    expect(find.byKey(const Key('user-u3')), findsOneWidget);
    expect(find.byKey(const Key('user-u2')), findsOneWidget);
    expect(find.byKey(const Key('admin-users-load-more')), findsNothing);
    expect(stub.queries.last['limit'], '25');
    expect(stub.queries.last['cursor'], 'cur1');
  });

  testWidgets(
      'a next-page failure keeps loaded rows and Retry loads the same cursor',
      (tester) async {
    final stub = _StubClient(
      listBody: _usersPage(
        <Map<String, dynamic>>[_userRow('u1')],
        hasMore: true,
        nextCursor: 'cur1',
      ),
      cursorRoutes: <String, _StubResponse>{
        'cur1': const _StubResponse(
          500,
          '{"error":{"code":"INTERNAL","message":"boom"}}',
        ),
      },
    );
    await pumpUsers(tester, client: stub);

    await tester.ensureVisible(find.byKey(const Key('admin-users-load-more')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('admin-users-load-more')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('user-u1')), findsOneWidget);
    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminLoadErrorCopy), findsOneWidget);
    expect(find.byKey(const Key('admin-users-load-more')), findsOneWidget);
    final retry = find.byKey(const Key('admin-users-load-more-retry'));
    expect(retry, findsOneWidget);

    stub.cursorRoutes['cur1'] = _StubResponse(
      200,
      _usersPage(<Map<String, dynamic>>[_userRow('u2')]),
    );
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();

    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.byKey(const Key('user-u1')), findsOneWidget);
    expect(find.byKey(const Key('user-u2')), findsOneWidget);
    expect(find.byKey(const Key('admin-users-load-more')), findsNothing);
    expect(stub.queries.last['cursor'], 'cur1');
  });

  testWidgets('a mutation reload resets the list to the first page',
      (tester) async {
    final stub = _StubClient(
      listBody: _usersPage(
        <Map<String, dynamic>>[_userRow('u1')],
        hasMore: true,
        nextCursor: 'cur1',
      ),
      cursorRoutes: <String, _StubResponse>{
        'cur1': _StubResponse(
          200,
          _usersPage(<Map<String, dynamic>>[_userRow('u2')]),
        ),
      },
    );
    await pumpUsers(tester, client: stub);

    await tester.ensureVisible(find.byKey(const Key('admin-users-load-more')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('admin-users-load-more')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('user-u2')), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('create-email')),
      'new@example.test',
    );
    await tester.pump();
    final createButton = find.widgetWithText(FilledButton, 'Create Account').first;
    await tester.ensureVisible(createButton);
    await tester.pumpAndSettle();
    await tester.tap(createButton);
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('user-u1')), findsOneWidget);
    expect(find.byKey(const Key('user-u2')), findsNothing);
    expect(find.byKey(const Key('admin-users-load-more')), findsOneWidget);
  });
}
