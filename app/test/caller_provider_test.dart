// 06-03 Task 1 (TDD): caller state from /auth/me, default-deny permissions,
// the TOKEN_STALE one-refresh/one-retry contract, 403 invalidation and the
// resume invalidation. No Firebase, network or credentials: the ApiClient
// seam, the forced-refresh action and the http client are injected with fakes.
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/claims_refresh_observer.dart';
import 'package:educonnect/core/auth/token_refresh_hook.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/permissions/permission_keys.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

/// Test-only hook that exposes a provider-side [Ref] to the invalidation
/// helper without giving the helper a widget dependency.
final Provider<Ref> _testRefProvider = Provider<Ref>((ref) => ref);

class _StubClient extends http.BaseClient {
  _StubClient(this.responses);

  /// Responses are consumed in request order; the last one repeats.
  final List<http.Response> responses;
  final List<http.Request> requests = <http.Request>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    requests.add(request as http.Request);
    final index = requests.length - 1;
    final response =
        responses[index < responses.length ? index : responses.length - 1];
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(response.body)]),
      response.statusCode,
      request: request,
    );
  }
}

http.Response _json(int status, Map<String, dynamic> body) =>
    http.Response(jsonEncode(body), status);

http.Response _stale() => _json(401, <String, dynamic>{
      'error': <String, dynamic>{'code': 'TOKEN_STALE', 'message': 'stale'},
    });

http.Response _me(Map<String, dynamic> permissions) =>
    _json(200, <String, dynamic>{
      'uid': 't1',
      'role': 'teacher',
      'permissions': permissions,
    });

const Caller _grantedCaller = Caller(
  uid: 't1',
  role: 'teacher',
  permissions: <String, bool>{
    PermissionKeys.scheduleClasses: true,
    PermissionKeys.createExams: true,
  },
);

const Caller _revokedCaller = Caller(
  uid: 't1',
  role: 'teacher',
  permissions: <String, bool>{},
);

ProviderContainer _container(_StubClient stub, {void Function()? onRefresh}) {
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(
        ApiClient(
          baseUrl: 'http://localhost:5001',
          httpClient: stub,
          getIdToken: () async => 'test-token',
        ),
      ),
      tokenRefreshHandlerProvider.overrideWithValue(() async {
        onRefresh?.call();
      }),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('PermissionKeys mirrors the Node permission set exactly', () {
    expect(
      PermissionKeys.all,
      <String>['scheduleClasses', 'createExams'],
    );
  });

  test('Caller.fromJson keeps only boolean values and defaults to deny', () {
    final caller = Caller.fromJson(<String, dynamic>{
      'uid': 'u1',
      'role': 'teacher',
      'permissions': <String, dynamic>{
        'scheduleClasses': true,
        'createExams': 'true',
        'extra': false,
      },
    });

    expect(caller.uid, 'u1');
    expect(caller.role, 'teacher');
    expect(caller.canScheduleClasses, isTrue);
    expect(caller.canCreateExams, isFalse);
    expect(caller.can('extra'), isFalse);
    expect(caller.can('missing'), isFalse);

    final empty =
        Caller.fromJson(<String, dynamic>{'uid': 'u2', 'role': 'student'});
    expect(empty.canScheduleClasses, isFalse);
    expect(empty.canCreateExams, isFalse);
  });

  test('Caller.fromJson projects email and the allow-listed provider ids', () {
    final caller = Caller.fromJson(<String, dynamic>{
      'uid': 'u1',
      'role': 'teacher',
      'email': 'teacher@example.test',
      'providers': <dynamic>[
        'password',
        'google.com',
        'password',
        'unknown',
        7,
        null,
      ],
    });

    expect(caller.email, 'teacher@example.test');
    expect(caller.providers, <String>['password', 'google.com']);
    expect(
      () => caller.providers.add('password'),
      throwsUnsupportedError,
    );

    final noEmail = Caller.fromJson(<String, dynamic>{
      'uid': 'u2',
      'role': 'student',
      'email': 42,
      'providers': 'password',
    });
    expect(noEmail.email, isNull);
    expect(noEmail.providers, isEmpty);
    expect(noEmail.providers, isA<List<String>>());

    final missing = Caller.fromJson(<String, dynamic>{
      'uid': 'u3',
      'role': 'admin',
    });
    expect(missing.email, isNull);
    expect(missing.providers, isEmpty);
  });

  test('callerProvider reads /auth/me through the bearer seam', () async {
    final stub = _StubClient(<http.Response>[
      _me(<String, dynamic>{'scheduleClasses': true}),
    ]);
    final container = _container(stub);

    final caller = await container.read(callerProvider.future);

    expect(caller.uid, 't1');
    expect(caller.canScheduleClasses, isTrue);
    expect(caller.canCreateExams, isFalse);
    expect(stub.requests.single.url.path, '/api/auth/me');
    expect(stub.requests.single.headers['Authorization'], 'Bearer test-token');
  });

  test('a stale token forces exactly one refresh and one retry', () async {
    var refreshes = 0;
    final stub = _StubClient(<http.Response>[
      _stale(),
      _me(<String, dynamic>{'scheduleClasses': true}),
    ]);
    final container = _container(stub, onRefresh: () => refreshes++);

    final caller = await container.read(callerProvider.future);

    expect(caller.canScheduleClasses, isTrue);
    expect(refreshes, 1);
    expect(stub.requests, hasLength(2));
  });

  test('a second stale response fails closed with the fixed session copy',
      () async {
    var refreshes = 0;
    final stub = _StubClient(<http.Response>[_stale(), _stale()]);
    final container = _container(stub, onRefresh: () => refreshes++);

    await expectLater(
      container.read(callerProvider.future),
      throwsA(
        isA<ApiException>()
            .having((e) => e.code, 'code', 'TOKEN_STALE')
            .having((e) => e.message, 'message', kSessionStaleCopy),
      ),
    );

    expect(refreshes, 1);
    expect(stub.requests, hasLength(2));
  });

  test('a non-stale 401 is never retried', () async {
    var refreshes = 0;
    final stub = _StubClient(<http.Response>[
      _json(401, <String, dynamic>{
        'error': <String, dynamic>{
          'code': 'UNAUTHENTICATED',
          'message': 'Sign in required',
        },
      }),
    ]);
    final container = _container(stub, onRefresh: () => refreshes++);

    await expectLater(
      container.read(callerProvider.future),
      throwsA(isA<ApiException>()),
    );

    expect(refreshes, 0);
    expect(stub.requests, hasLength(1));
  });

  test('a 403 invalidates the caller once and never returns the server message',
      () async {
    var builds = 0;
    final container = ProviderContainer(
      overrides: [
        callerProvider.overrideWith((ref) async {
          builds++;
          return builds == 1 ? _grantedCaller : _revokedCaller;
        }),
      ],
    );
    addTearDown(container.dispose);
    container.listen(callerProvider, (_, __) {});
    await container.read(callerProvider.future);
    expect(builds, 1);

    final ref = container.read(_testRefProvider);
    const serverError = ApiException(
      statusCode: 403,
      code: 'PERMISSION_REQUIRED',
      message: 'server says scheduleClasses is missing',
    );

    final copy = handlePermissionDenied(ref.invalidate, serverError);

    expect(copy, kPermissionDeniedActionCopy);
    expect(copy, isNot(contains('scheduleClasses')));
    await container.read(callerProvider.future);
    expect(builds, 2);

    expect(
      handlePermissionDenied(
        ref.invalidate,
        const ApiException(
          statusCode: 500,
          code: 'INTERNAL',
          message: 'boom',
        ),
      ),
      isNull,
    );
    await container.read(callerProvider.future);
    expect(builds, 2);
  });

  testWidgets('resume refreshes the role once and invalidates callerProvider',
      (tester) async {
    var refreshes = 0;
    var callerBuilds = 0;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          tokenRefreshHandlerProvider.overrideWithValue(() async {
            refreshes++;
          }),
          callerProvider.overrideWith((ref) async {
            callerBuilds++;
            return _grantedCaller;
          }),
        ],
        child: ClaimsRefreshObserver(
          child: Consumer(
            builder: (context, ref, _) {
              ref.watch(callerProvider);
              return const SizedBox.shrink();
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(callerBuilds, 1);

    final state = tester.state(find.byType(ClaimsRefreshObserver));
    (state as WidgetsBindingObserver)
        .didChangeAppLifecycleState(AppLifecycleState.resumed);
    await tester.pumpAndSettle();

    expect(refreshes, 1);
    expect(callerBuilds, 2);
  });
}
