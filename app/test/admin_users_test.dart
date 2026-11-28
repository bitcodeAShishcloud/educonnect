// 04-03 Task 1 (TDD RED): admin account CRUD with claims-based role changes.
// No Firebase, network or credentials — a recording http.Client stands in for
// the one ApiClient seam, and the real error/empty widgets are exercised.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/token_refresh_hook.dart';
import 'package:educonnect/core/theme/app_theme.dart';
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

class _StubClient extends http.BaseClient {
  _StubClient({
    this.listBody = '[]',
    this.listStatus = 200,
    this.claimsBody = '{}',
  });

  final String listBody;
  final int listStatus;
  final String claimsBody;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));

    final isList =
        request.method == 'GET' && request.url.path.endsWith('/admin/users');
    final isClaims =
        request.method == 'POST' && request.url.path.endsWith('/auth/claims');
    final status = isList ? listStatus : 200;
    final payload = isList ? listBody : isClaims ? claimsBody : '{}';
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

void main() {
  final oneUser =
      '[{"uid":"u1","email":"ada@example.test","name":"Ada Lovelace","role":"student","assigned_products":[]}]';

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

    await tester.tap(find.byKey(const Key('delete-u1')));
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
}
