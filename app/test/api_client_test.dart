// 04-01 tracer: proves the one authenticated API path end-to-end without a
// network, Firebase login or credentials. A fake http.Client inspects the
// outgoing request; the real ApiClient and adminDashboardProvider parse it.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/overview_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _FakeClient extends http.BaseClient {
  _FakeClient(this._handler);

  final http.Response Function(http.BaseRequest request) _handler;
  http.Request? lastRequest;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    // http.Client.get always sends a concrete Request, which exposes `body`.
    lastRequest = request as http.Request;
    final response = _handler(request);
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(response.body)]),
      response.statusCode,
      headers: response.headers,
      request: request,
    );
  }
}

void main() {
  test('GET targets /api/, carries the bearer token and sends no body', () async {
    final fake = _FakeClient(
      (_) => http.Response('{"users":1,"meetings":2,"exams":3}', 200),
    );
    final client = ApiClient(
      baseUrl: 'http://localhost:5001/',
      httpClient: fake,
      getIdToken: () async => 'test-token',
    );

    final body = await client.getJson('admin/dashboard');

    expect(body, isA<Map>());
    expect(fake.lastRequest!.method, 'GET');
    expect(
      fake.lastRequest!.url.toString(),
      'http://localhost:5001/api/admin/dashboard',
    );
    expect(fake.lastRequest!.headers['Authorization'], 'Bearer test-token');
    expect(fake.lastRequest!.body, isEmpty);
  });

  test('non-2xx envelope becomes a typed ApiException', () async {
    final fake = _FakeClient(
      (_) => http.Response(
        jsonEncode(<String, Object>{
          'error': <String, String>{
            'code': 'FORBIDDEN',
            'message': 'Insufficient role',
          },
        }),
        403,
      ),
    );
    final client = ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: fake,
      getIdToken: () async => 'test-token',
    );

    expect(
      () => client.getJson('admin/dashboard'),
      throwsA(
        isA<ApiException>()
            .having((e) => e.statusCode, 'statusCode', 403)
            .having((e) => e.code, 'code', 'FORBIDDEN')
            .having((e) => e.message, 'message', 'Insufficient role'),
      ),
    );
  });

  test(
    'error envelope details map is parsed and existing fields are preserved',
    () async {
      final fake = _FakeClient(
        (_) => http.Response(
          jsonEncode(<String, Object>{
            'error': <String, Object>{
              'code': 'USER_EXISTS',
              'message': 'm',
              'details': <String, Object>{'uid': 'u1'},
            },
          }),
          409,
        ),
      );
      final client = ApiClient(
        baseUrl: 'http://localhost:5001',
        httpClient: fake,
        getIdToken: () async => 'test-token',
      );

      expect(
        () => client.postJson(
          'admin/users',
          <String, dynamic>{'email': 'new@example.test', 'role': 'teacher'},
          allowed: const <String>{'role'},
        ),
        throwsA(
          isA<ApiException>()
              .having((e) => e.statusCode, 'statusCode', 409)
              .having((e) => e.code, 'code', 'USER_EXISTS')
              .having((e) => e.message, 'message', 'm')
              .having((e) => e.details['uid'], "details['uid']", 'u1'),
        ),
      );
    },
  );

  test('error envelope without details exposes an empty details map', () async {
    final fake = _FakeClient(
      (_) => http.Response(
        jsonEncode(<String, Object>{
          'error': <String, String>{
            'code': 'FORBIDDEN',
            'message': 'Insufficient role',
          },
        }),
        403,
      ),
    );
    final client = ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: fake,
      getIdToken: () async => 'test-token',
    );

    expect(
      () => client.getJson('admin/dashboard'),
      throwsA(isA<ApiException>().having((e) => e.details, 'details', isEmpty)),
    );
  });

  test(
    'non-map error details is ignored and exposes an empty details map',
    () async {
      final fake = _FakeClient(
        (_) => http.Response(
          jsonEncode(<String, Object>{
            'error': <String, Object>{
              'code': 'LAST_ADMIN',
              'message': 'Cannot remove the last admin',
              'details': <String>['u1'],
            },
          }),
          409,
        ),
      );
      final client = ApiClient(
        baseUrl: 'http://localhost:5001',
        httpClient: fake,
        getIdToken: () async => 'test-token',
      );

      expect(
        () => client.postJson(
          'auth/claims',
          <String, dynamic>{'uid': 'u1', 'role': 'admin'},
          allowed: const <String>{'uid', 'role'},
        ),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'LAST_ADMIN')
              .having((e) => e.details, 'details', isEmpty),
        ),
      );
    },
  );

  test(
    'details parsing leaves statusCode, code and message unchanged',
    () async {
      final fake = _FakeClient(
        (_) => http.Response(
          jsonEncode(<String, Object>{
            'error': <String, Object>{
              'code': 'INTERNAL',
              'message': 'boom',
              'details': <String, Object>{'uid': 'u9'},
            },
          }),
          500,
        ),
      );
      final client = ApiClient(
        baseUrl: 'http://localhost:5001',
        httpClient: fake,
        getIdToken: () async => 'test-token',
      );

      expect(
        () => client.getJson('admin/users'),
        throwsA(
          isA<ApiException>()
              .having((e) => e.statusCode, 'statusCode', 500)
              .having((e) => e.code, 'code', 'INTERNAL')
              .having((e) => e.message, 'message', 'boom')
              .having((e) => e.details['uid'], "details['uid']", 'u9'),
        ),
      );
    },
  );

  test('missing token throws before any request is made', () async {
    final fake = _FakeClient((_) => http.Response('{}', 200));
    final client = ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: fake,
      getIdToken: () async => null,
    );

    expect(
      () => client.getJson('admin/dashboard'),
      throwsA(
        isA<ApiException>().having((e) => e.code, 'code', 'UNAUTHENTICATED'),
      ),
    );
    expect(fake.lastRequest, isNull);
  });

  test('body authority guard rejects role/uid/marks/timestamp/answer key', () {
    for (final key in const <String>[
      'role',
      'uid',
      'marks',
      'timestamp',
      'answer_key',
    ]) {
      expect(
        () => assertNoAuthorityFields(<String, dynamic>{key: 'x'}),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'CLIENT_AUTHORITY_FIELD'),
        ),
        reason: '$key must never be sent as client authority',
      );
    }
    expect(
      () => assertNoAuthorityFields(<String, dynamic>{'title': 'allowed'}),
      returnsNormally,
    );
  });

  testWidgets('Overview renders exactly three labeled numeric cards, zero included',
      (tester) async {
    final fake = _FakeClient(
      (_) => http.Response('{"users":12,"meetings":0,"exams":7}', 200),
    );
    final apiClient = ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: fake,
      getIdToken: () async => 'test-token',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(apiClient)],
        child: MaterialApp(theme: AppTheme.theme, home: const OverviewScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Total users'), findsOneWidget);
    expect(find.text('Total meetings'), findsOneWidget);
    expect(find.text('Total exams'), findsOneWidget);
    expect(find.text('12'), findsOneWidget);
    expect(find.text('0'), findsOneWidget);
    expect(find.text('7'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('failed fetch shows canonical copy with a Retry action',
      (tester) async {
    var calls = 0;
    final fake = _FakeClient((_) {
      calls++;
      return http.Response(
        jsonEncode(<String, Object>{
          'error': <String, String>{
            'code': 'FORBIDDEN',
            'message': 'Insufficient role',
          },
        }),
        403,
      );
    });
    final apiClient = ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: fake,
      getIdToken: () async => 'test-token',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(apiClient)],
        child: MaterialApp(theme: AppTheme.theme, home: const OverviewScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text(kAdminDashboardErrorCopy), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);
    expect(find.text('Total users'), findsNothing);
    expect(calls, 1);

    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(calls, 2);
    expect(find.text(kAdminDashboardErrorCopy), findsOneWidget);
  });

  // WR-04: the provider watched the base URL but discarded it, so an override
  // could never reach the shared client.
  test('apiClientProvider forwards an apiBaseUrlProvider override', () {
    final container = ProviderContainer(
      overrides: [
        apiBaseUrlProvider.overrideWithValue('http://override.local:9999'),
      ],
    );
    addTearDown(container.dispose);
    expect(
      container.read(apiClientProvider).baseUrl,
      'http://override.local:9999',
    );
  });

  test('apiClientProvider keeps the build-time default without an override', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    expect(container.read(apiClientProvider).baseUrl, 'http://localhost:5001');
  });
}
