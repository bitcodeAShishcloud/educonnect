// 13-05: Account screen states, provider rows and the Link Google action.
// callerProvider, the platform and the Google service are overridden; no
// Firebase app, plugin channel or network is touched.

import 'dart:async';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/auth/google_auth.dart';
import 'package:educonnect/core/permissions/caller.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/features/auth/account_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeGoogleAuthService implements GoogleAuthService {
  _FakeGoogleAuthService({
    this.platform = GoogleAuthPlatform.native,
    this.outcome = const GoogleLinkSuccess(),
  });

  @override
  final GoogleAuthPlatform platform;

  GoogleLinkOutcome outcome;
  Completer<GoogleLinkOutcome>? gate;
  int linkCalls = 0;

  @override
  Future<GoogleSignInOutcome> signIn() async => const GoogleSignInCancelled();

  @override
  Future<GoogleSignInOutcome> completeRedirect() async => const GoogleSignInCancelled();

  @override
  Future<GoogleLinkOutcome> linkPendingCredential(AuthCredential credential) async =>
      outcome;

  @override
  Future<GoogleLinkOutcome> linkGoogle() {
    linkCalls += 1;
    final pendingGate = gate;
    if (pendingGate != null) return pendingGate.future;
    return Future<GoogleLinkOutcome>.value(outcome);
  }
}

class _Harness {
  _Harness(this.container, this._fetchCount);

  final ProviderContainer container;
  int _fetchCount;

  int get fetches => _fetchCount;

  void countFetch() => _fetchCount += 1;
}

_Harness harness({
  Caller? caller,
  Object? error,
  Completer<Caller>? loading,
  GoogleAuthPlatform platform = GoogleAuthPlatform.native,
  _FakeGoogleAuthService? service,
  String? fallbackEmail,
}) {
  late final _Harness result;
  var fetches = 0;
  final container = ProviderContainer(
    overrides: [
      callerProvider.overrideWith((ref) async {
        fetches += 1;
        result.countFetch();
        if (loading != null) return loading.future;
        if (error != null) throw error;
        return caller!;
      }),
      googleAuthPlatformProvider.overrideWithValue(platform),
      googleAuthServiceProvider.overrideWithValue(
        service ?? _FakeGoogleAuthService(platform: platform),
      ),
      accountFallbackEmailProvider.overrideWithValue(fallbackEmail),
    ],
  );
  addTearDown(container.dispose);
  result = _Harness(container, fetches);
  return result;
}

Future<void> pumpAccount(WidgetTester tester, ProviderContainer container) async {
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: const MaterialApp(home: AccountScreen()),
    ),
  );
  await tester.pumpAndSettle();
}

const Caller _passwordCaller = Caller(
  uid: 'u1',
  role: 'teacher',
  permissions: <String, bool>{},
  email: 'teacher@example.test',
  providers: <String>['password'],
);

void main() {
  testWidgets('loading renders the 40dp indicator inside the screen shell', (tester) async {
    final loading = Completer<Caller>();
    final h = harness(loading: loading);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: h.container,
        child: const MaterialApp(home: AccountScreen()),
      ),
    );
    await tester.pump();
    expect(find.byKey(const Key('account-screen')), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    loading.complete(_passwordCaller);
    await tester.pumpAndSettle();
  });

  testWidgets('load failure shows the fixed copy and Retry refetches', (tester) async {
    final h = harness(
      error: const ApiException(statusCode: 500, code: 'INTERNAL', message: 'boom'),
    );
    await pumpAccount(tester, h.container);

    expect(find.text(kAccountLoadErrorCopy), findsOneWidget);
    final before = h.fetches;
    await tester.tap(find.byKey(const Key('account-load-retry')));
    await tester.pumpAndSettle();
    expect(h.fetches, before + 1);
  });

  testWidgets('populated renders email, role and both provider rows', (tester) async {
    final h = harness(caller: _passwordCaller);
    await pumpAccount(tester, h.container);

    expect(find.text('teacher@example.test'), findsOneWidget);
    expect(find.text('teacher'), findsOneWidget);
    expect(find.byKey(const Key('account-provider-password')), findsOneWidget);
    expect(find.byKey(const Key('account-provider-google')), findsOneWidget);
    expect(find.text(kAccountPasswordProvider), findsOneWidget);
    expect(find.text(kAccountGoogleProvider), findsOneWidget);
    expect(find.text(kAccountLinkedStatus), findsOneWidget); // password only
    expect(find.text(kAccountNotLinkedStatus), findsOneWidget); // google
    expect(find.byKey(const Key('account-link-google')), findsOneWidget);
  });

  testWidgets('a linked Google provider hides the Link action', (tester) async {
    final h = harness(
      caller: const Caller(
        uid: 'u1',
        role: 'student',
        permissions: <String, bool>{},
        email: 'student@example.test',
        providers: <String>['password', 'google.com'],
      ),
    );
    await pumpAccount(tester, h.container);
    expect(find.text(kAccountLinkedStatus), findsNWidgets(2));
    expect(find.byKey(const Key('account-link-google')), findsNothing);
  });

  testWidgets('Linux/Windows replaces the Link action with the honest note', (tester) async {
    final h = harness(caller: _passwordCaller, platform: GoogleAuthPlatform.unsupported);
    await pumpAccount(tester, h.container);
    expect(find.byKey(const Key('account-link-google')), findsNothing);
    expect(find.text(kGoogleSignInNoteAccount), findsOneWidget);
  });

  testWidgets('a successful link shows the confirmation and refetches', (tester) async {
    final h = harness(caller: _passwordCaller);
    await pumpAccount(tester, h.container);
    final before = h.fetches;

    await tester.tap(find.byKey(const Key('account-link-google')));
    await tester.pumpAndSettle();

    expect(find.text(kGoogleLinkedCopy), findsOneWidget);
    expect(h.fetches, before + 1);
  });

  testWidgets('link failures render the mapped fixed copy', (tester) async {
    final cases = <GoogleLinkOutcome, String>{
      const GoogleLinkFailure(kGoogleLinkRecentLoginCopy): kGoogleLinkRecentLoginCopy,
      const GoogleLinkFailure(kGoogleCredentialInUseCopy): kGoogleCredentialInUseCopy,
      const GoogleLinkFailure(kGoogleLinkGenericErrorCopy): kGoogleLinkGenericErrorCopy,
    };
    for (final entry in cases.entries) {
      final service = _FakeGoogleAuthService(outcome: entry.key);
      final h = harness(caller: _passwordCaller, service: service);
      await pumpAccount(tester, h.container);
      await tester.tap(find.byKey(const Key('account-link-google')));
      await tester.pumpAndSettle();
      expect(find.text(entry.value), findsOneWidget);
    }
  });

  testWidgets('a cancelled link is a no-op', (tester) async {
    final service = _FakeGoogleAuthService(outcome: const GoogleLinkCancelled());
    final h = harness(caller: _passwordCaller, service: service);
    await pumpAccount(tester, h.container);
    await tester.tap(find.byKey(const Key('account-link-google')));
    await tester.pumpAndSettle();
    expect(find.text(kGoogleLinkedCopy), findsNothing);
    expect(find.byType(ErrorBanner), findsNothing);
  });

  testWidgets('linking disables the button until it resolves', (tester) async {
    final service = _FakeGoogleAuthService()..gate = Completer<GoogleLinkOutcome>();
    final h = harness(caller: _passwordCaller, service: service);
    await pumpAccount(tester, h.container);

    await tester.tap(find.byKey(const Key('account-link-google')));
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byKey(const Key('account-link-google'))).onPressed,
      isNull,
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    service.gate!.complete(const GoogleLinkSuccess());
    await tester.pumpAndSettle();
  });

  testWidgets('missing email falls back to the signed-in email then Not available',
      (tester) async {
    final h = harness(
      caller: const Caller(uid: 'u1', role: 'student', permissions: <String, bool>{}),
      fallbackEmail: 'fallback@example.test',
    );
    await pumpAccount(tester, h.container);
    expect(find.text('fallback@example.test'), findsOneWidget);

    final noFallback = harness(
      caller: const Caller(uid: 'u1', role: 'student', permissions: <String, bool>{}),
    );
    await pumpAccount(tester, noFallback.container);
    expect(find.text(kAccountNotAvailable), findsOneWidget);
  });

  testWidgets('opening the screen forces a fresh caller read', (tester) async {
    final h = harness(caller: _passwordCaller);
    await h.container.read(callerProvider.future);
    expect(h.fetches, 1);

    await pumpAccount(tester, h.container);
    expect(h.fetches, 2, reason: 'initState must invalidate the cached caller read');
  });

  testWidgets('narrow widths scroll without overflowing', (tester) async {
    tester.view.physicalSize = const Size(320, 480);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final h = harness(caller: _passwordCaller);
    await pumpAccount(tester, h.container);

    expect(tester.takeException(), isNull);
    expect(find.byType(SingleChildScrollView), findsOneWidget);
  });
}
