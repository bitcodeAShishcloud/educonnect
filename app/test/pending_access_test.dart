// 13-04: pending-access screen states, the pure AuthGate decision, one-shot
// bootstrap, retry/copy/sign-out, and the one-shot link confirmation listener.
// A stub http client and a fake refresh action replace Firebase and the network.

import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/auth_gate.dart';
import 'package:educonnect/core/auth/google_auth.dart';
import 'package:educonnect/core/auth/token_refresh_hook.dart';
import 'package:educonnect/core/routing/adaptive_shell.dart' show kSignOutConfirmationCopy;
import 'package:educonnect/features/auth/pending_access_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _StubClient extends http.BaseClient {
  _StubClient({
    this.status = 200,
    this.body = '{"uid":"u1","role":null,"provisioned":false}',
    this.throwError = false,
  });

  int status;
  String body;
  bool throwError;
  Completer<void>? gate;
  final List<http.Request> requests = <http.Request>[];

  int get bootstrapCalls =>
      requests.where((r) => r.url.path.endsWith('/auth/bootstrap')).length;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    requests.add(request as http.Request);
    final pendingGate = gate;
    if (pendingGate != null) await pendingGate.future;
    if (throwError) throw http.ClientException('network down');
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(body)]),
      status,
      request: request,
    );
  }
}

class _Counter {
  int value = 0;

  Future<void> call() async {
    value += 1;
  }
}

({ProviderContainer container, _StubClient client, _Counter refresh}) harness({
  _StubClient? client,
}) {
  final stub = client ?? _StubClient();
  final refresh = _Counter();
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(
        ApiClient(
          baseUrl: 'http://localhost:5001',
          httpClient: stub,
          getIdToken: () async => 'test-token',
        ),
      ),
      tokenRefreshHandlerProvider.overrideWithValue(refresh.call),
    ],
  );
  addTearDown(container.dispose);
  return (container: container, client: stub, refresh: refresh);
}

Future<void> pumpPending(
  WidgetTester tester,
  ProviderContainer container, {
  String? email = 'user@example.test',
  String? uid = 'uid-1',
  Future<void> Function()? onSignOut,
}) async {
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        home: PendingAccessScreen(email: email, uid: uid, onSignOut: onSignOut),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('authSurfaceFor', () {
    test('maps every gate state', () {
      expect(
        authSurfaceFor(authLoading: true, signedIn: false, roleLoading: false, role: null),
        AuthSurface.loading,
      );
      expect(
        authSurfaceFor(authLoading: false, signedIn: false, roleLoading: false, role: null),
        AuthSurface.signIn,
      );
      expect(
        authSurfaceFor(authLoading: false, signedIn: true, roleLoading: true, role: null),
        AuthSurface.loading,
      );
      expect(
        authSurfaceFor(authLoading: false, signedIn: true, roleLoading: false, role: null),
        AuthSurface.pendingAccess,
      );
      expect(
        authSurfaceFor(authLoading: false, signedIn: true, roleLoading: false, role: 'student'),
        AuthSurface.dashboard,
      );
    });
  });

  testWidgets('renders heading, body, email, uid and both actions', (tester) async {
    final h = harness();
    await pumpPending(tester, h.container);

    expect(find.byKey(const Key('pending-access-screen')), findsOneWidget);
    expect(find.text(kPendingHeading), findsOneWidget);
    expect(find.text(kPendingBody), findsOneWidget);
    expect(find.text('user@example.test'), findsOneWidget);
    expect(find.text('uid-1'), findsOneWidget);
    expect(find.byKey(const Key('pending-access-check-again')), findsOneWidget);
    expect(find.byKey(const Key('pending-access-sign-out')), findsOneWidget);
  });

  testWidgets('missing email and uid fall back to Not available without hiding actions',
      (tester) async {
    final h = harness();
    await pumpPending(tester, h.container, email: null, uid: null);

    expect(find.text(kPendingNotAvailable), findsNWidgets(2));
    expect(find.byKey(const Key('pending-access-check-again')), findsOneWidget);
    expect(find.byKey(const Key('pending-access-sign-out')), findsOneWidget);
    expect(
      tester.widget<IconButton>(find.byKey(const Key('pending-access-copy-uid'))).onPressed,
      isNull,
    );
  });

  testWidgets('runs exactly one automatic bootstrap per mount', (tester) async {
    final h = harness();
    await pumpPending(tester, h.container);

    expect(h.client.bootstrapCalls, 1);
    await tester.pump();
    expect(h.client.bootstrapCalls, 1);
  });

  testWidgets('a still-pending result shows the status and refreshed the token once',
      (tester) async {
    final h = harness();
    await pumpPending(tester, h.container);

    expect(find.text(kPendingStillCopy), findsOneWidget);
    expect(h.refresh.value, 1);
    expect(find.byType(ErrorBanner), findsNothing);
  });

  testWidgets('409 USER_EXISTS shows the conflict copy', (tester) async {
    final h = harness(
      client: _StubClient(
        status: 409,
        body: '{"error":{"code":"USER_EXISTS","message":"exists"}}',
      ),
    );
    await pumpPending(tester, h.container);
    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kGoogleConflictCopy);
    expect(h.refresh.value, 0);
  });

  testWidgets('403 EMAIL_NOT_VERIFIED shows the unverified copy', (tester) async {
    final h = harness(
      client: _StubClient(
        status: 403,
        body: '{"error":{"code":"EMAIL_NOT_VERIFIED","message":"unverified"}}',
      ),
    );
    await pumpPending(tester, h.container);
    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kGoogleUnverifiedCopy);
  });

  testWidgets('a 5xx shows the bootstrap-failure copy', (tester) async {
    final h = harness(
      client: _StubClient(
        status: 500,
        body: '{"error":{"code":"INTERNAL","message":"boom"}}',
      ),
    );
    await pumpPending(tester, h.container);
    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kBootstrapErrorCopy);
  });

  testWidgets('a network failure shows the check-error copy', (tester) async {
    final h = harness(client: _StubClient(throwError: true));
    await pumpPending(tester, h.container);
    expect(
      tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message,
      kPendingCheckErrorCopy,
    );
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('pending-access-check-again')))
          .onPressed,
      isNotNull,
    );
  });

  testWidgets('Check again retries, disables itself while running and keeps sign out enabled',
      (tester) async {
    final h = harness();
    await pumpPending(tester, h.container);
    final gate = Completer<void>();
    h.client.gate = gate;

    await tester.tap(find.byKey(const Key('pending-access-check-again')));
    await tester.pump();

    expect(h.client.bootstrapCalls, 2);
    expect(
      tester
          .widget<FilledButton>(find.byKey(const Key('pending-access-check-again')))
          .onPressed,
      isNull,
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    gate.complete();
    await tester.pumpAndSettle();
    expect(h.refresh.value, 2);
  });

  testWidgets('Sign out confirms through the shared dialog', (tester) async {
    var calls = 0;
    final h = harness();
    await pumpPending(tester, h.container, onSignOut: () async {
      calls += 1;
    });

    await tester.tap(find.byKey(const Key('pending-access-sign-out')));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text(kSignOutConfirmationCopy), findsOneWidget);

    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();
    expect(calls, 0);

    await tester.tap(find.byKey(const Key('pending-access-sign-out')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    expect(calls, 1);
  });

  testWidgets('copy UID writes the uid and confirms', (tester) async {
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String?;
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null),
    );

    final h = harness();
    await pumpPending(tester, h.container);
    await tester.tap(find.byKey(const Key('pending-access-copy-uid')));
    await tester.pump();

    expect(copied, 'uid-1');
    expect(find.text(kPendingCopiedCopy), findsOneWidget);
  });

  testWidgets('short viewports scroll instead of overflowing', (tester) async {
    tester.view.physicalSize = const Size(320, 480);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final h = harness();
    await pumpPending(tester, h.container);

    expect(tester.takeException(), isNull);
    expect(find.byType(SingleChildScrollView), findsOneWidget);
    expect(find.byKey(const Key('pending-access-check-again')), findsOneWidget);
  });

  testWidgets('the link confirmation shows once and is consumed', (tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(
          home: Scaffold(body: GoogleLinkMessageListener(child: SizedBox())),
        ),
      ),
    );

    container.read(pendingGoogleLinkProvider.notifier).setMessage('hello');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('hello'), findsOneWidget);
    expect(container.read(pendingGoogleLinkProvider).message, isNull);
    await tester.pumpAndSettle();
  });
}
