// 13-03: Sign In Google control, platform note, pending states and the
// conflict -> existing-method sign-in -> link handoff. A fake GoogleAuthService
// and a fake email sign-in keep this free of Firebase and plugin channels.

import 'dart:async';

import 'package:educonnect/core/auth/auth_providers.dart';
import 'package:educonnect/core/auth/google_auth.dart';
import 'package:educonnect/features/auth/sign_in_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeGoogleAuthService implements GoogleAuthService {
  _FakeGoogleAuthService({
    this.platform = GoogleAuthPlatform.native,
    this.signInOutcome = const GoogleSignInSuccess(),
    this.redirectOutcome = const GoogleSignInCancelled(),
    this.linkOutcome = const GoogleLinkSuccess(),
  });

  @override
  final GoogleAuthPlatform platform;

  GoogleSignInOutcome signInOutcome;
  GoogleSignInOutcome redirectOutcome;
  GoogleLinkOutcome linkOutcome;
  Completer<GoogleSignInOutcome>? signInGate;

  int signInCalls = 0;
  int redirectCalls = 0;
  final List<AuthCredential> linked = <AuthCredential>[];

  @override
  Future<GoogleSignInOutcome> signIn() {
    signInCalls += 1;
    final gate = signInGate;
    if (gate != null) return gate.future;
    return Future<GoogleSignInOutcome>.value(signInOutcome);
  }

  @override
  Future<GoogleSignInOutcome> completeRedirect() async {
    redirectCalls += 1;
    return redirectOutcome;
  }

  @override
  Future<GoogleLinkOutcome> linkPendingCredential(AuthCredential credential) async {
    linked.add(credential);
    return linkOutcome;
  }

  @override
  Future<GoogleLinkOutcome> linkGoogle() async => linkOutcome;
}

Future<({_FakeGoogleAuthService service, ProviderContainer container})> pumpSignIn(
  WidgetTester tester, {
  GoogleAuthPlatform platform = GoogleAuthPlatform.native,
  _FakeGoogleAuthService? service,
  Future<void> Function(String email, String password)? emailSignIn,
}) async {
  final fake = service ?? _FakeGoogleAuthService(platform: platform);
  final container = ProviderContainer(
    overrides: [
      googleAuthPlatformProvider.overrideWithValue(platform),
      googleAuthServiceProvider.overrideWithValue(fake),
      emailPasswordSignInProvider.overrideWithValue(emailSignIn ?? (email, password) async {}),
      authStateProvider.overrideWith((ref) => Stream<User?>.value(null)),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: const MaterialApp(home: SignInScreen()),
    ),
  );
  await tester.pumpAndSettle();
  return (service: fake, container: container);
}

void main() {
  testWidgets('supported platforms render Continue with Google', (tester) async {
    await pumpSignIn(tester);
    expect(find.byKey(const Key('sign-in-google')), findsOneWidget);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.byKey(const Key('sign-in-google-note')), findsNothing);
  });

  testWidgets('Linux/Windows render the honest note instead of a button', (tester) async {
    await pumpSignIn(tester, platform: GoogleAuthPlatform.unsupported);
    expect(find.byKey(const Key('sign-in-google')), findsNothing);
    expect(find.byKey(const Key('sign-in-google-note')), findsOneWidget);
    expect(find.text(kGoogleSignInNoteDesktop), findsOneWidget);
  });

  testWidgets('an in-flight Google sign-in disables fields and both buttons', (tester) async {
    final service = _FakeGoogleAuthService()..signInGate = Completer<GoogleSignInOutcome>();
    await pumpSignIn(tester, service: service);

    await tester.tap(find.byKey(const Key('sign-in-google')));
    await tester.pump();

    expect(tester.widget<TextField>(find.byKey(const Key('sign-in-email'))).enabled, isFalse);
    expect(tester.widget<TextField>(find.byKey(const Key('sign-in-password'))).enabled, isFalse);
    expect(tester.widget<FilledButton>(find.byKey(const Key('sign-in-submit'))).onPressed, isNull);
    expect(tester.widget<OutlinedButton>(find.byKey(const Key('sign-in-google'))).onPressed, isNull);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    service.signInGate!.complete(const GoogleSignInSuccess());
    await tester.pumpAndSettle();
  });

  testWidgets('a conflict holds the credential and shows the fixed copy', (tester) async {
    final credential = GoogleAuthProvider.credential(idToken: 'pending');
    final service = _FakeGoogleAuthService(
      signInOutcome: GoogleSignInConflict(credential),
    );
    final result = await pumpSignIn(tester, service: service);

    await tester.tap(find.byKey(const Key('sign-in-google')));
    await tester.pumpAndSettle();

    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kGoogleConflictCopy);
    expect(result.container.read(pendingGoogleLinkProvider).credential, same(credential));
  });

  testWidgets('a cancelled Google sign-in is silent', (tester) async {
    await pumpSignIn(
      tester,
      service: _FakeGoogleAuthService(signInOutcome: const GoogleSignInCancelled()),
    );
    await tester.tap(find.byKey(const Key('sign-in-google')));
    await tester.pumpAndSettle();
    expect(find.byType(ErrorBanner), findsNothing);
  });

  testWidgets('a generic Google failure shows the fixed copy', (tester) async {
    await pumpSignIn(
      tester,
      service: _FakeGoogleAuthService(
        signInOutcome: const GoogleSignInFailure(kGoogleSignInErrorCopy),
      ),
    );
    await tester.tap(find.byKey(const Key('sign-in-google')));
    await tester.pumpAndSettle();
    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kGoogleSignInErrorCopy);
  });

  testWidgets('email success links the held credential exactly once', (tester) async {
    final credential = GoogleAuthProvider.credential(idToken: 'pending');
    final result = await pumpSignIn(tester);
    result.container.read(pendingGoogleLinkProvider.notifier).hold(credential);

    await tester.enterText(find.byKey(const Key('sign-in-email')), 'user@example.test');
    await tester.enterText(find.byKey(const Key('sign-in-password')), 'secret');
    await tester.tap(find.byKey(const Key('sign-in-submit')));
    await tester.pumpAndSettle();

    expect(result.service.linked, hasLength(1));
    expect(result.service.linked.single, same(credential));
    final pending = result.container.read(pendingGoogleLinkProvider);
    expect(pending.credential, isNull);
    expect(pending.message, kGoogleLinkSuccessCopy);
  });

  testWidgets('a failed email sign-in keeps the held credential', (tester) async {
    final credential = GoogleAuthProvider.credential(idToken: 'pending');
    final result = await pumpSignIn(
      tester,
      emailSignIn: (email, password) async => throw Exception('invalid'),
    );
    result.container.read(pendingGoogleLinkProvider.notifier).hold(credential);

    await tester.enterText(find.byKey(const Key('sign-in-email')), 'user@example.test');
    await tester.enterText(find.byKey(const Key('sign-in-password')), 'wrong');
    await tester.tap(find.byKey(const Key('sign-in-submit')));
    await tester.pumpAndSettle();

    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kSignInErrorCopy);
    expect(result.container.read(pendingGoogleLinkProvider).credential, same(credential));
    expect(result.service.linked, isEmpty);
  });

  testWidgets('a failed link shows the link-failed message', (tester) async {
    final credential = GoogleAuthProvider.credential(idToken: 'pending');
    final result = await pumpSignIn(
      tester,
      service: _FakeGoogleAuthService(
        linkOutcome: const GoogleLinkFailure(kGoogleLinkFailedCopy),
      ),
    );
    result.container.read(pendingGoogleLinkProvider.notifier).hold(credential);

    await tester.enterText(find.byKey(const Key('sign-in-email')), 'user@example.test');
    await tester.enterText(find.byKey(const Key('sign-in-password')), 'secret');
    await tester.tap(find.byKey(const Key('sign-in-submit')));
    await tester.pumpAndSettle();

    expect(result.container.read(pendingGoogleLinkProvider).message, kGoogleLinkFailedCopy);
    expect(result.container.read(pendingGoogleLinkProvider).credential, isNull);
  });

  testWidgets('redirect completion runs once on Web and not on native', (tester) async {
    final web = await pumpSignIn(tester, platform: GoogleAuthPlatform.web);
    expect(web.service.redirectCalls, 1);

    final native = await pumpSignIn(tester, platform: GoogleAuthPlatform.native);
    expect(native.service.redirectCalls, 0);
  });

  testWidgets('a redirect conflict holds the credential and shows the copy', (tester) async {
    final credential = GoogleAuthProvider.credential(idToken: 'redirect');
    final service = _FakeGoogleAuthService(
      platform: GoogleAuthPlatform.web,
      redirectOutcome: GoogleSignInConflict(credential),
    );
    final result = await pumpSignIn(tester, platform: GoogleAuthPlatform.web, service: service);

    expect(tester.widget<ErrorBanner>(find.byType(ErrorBanner)).message, kGoogleConflictCopy);
    expect(result.container.read(pendingGoogleLinkProvider).credential, same(credential));
  });
}
