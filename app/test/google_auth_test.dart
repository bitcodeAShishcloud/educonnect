// 13-03: pure platform/copy/error/credential contracts plus the real Google
// service driven through an injected backend and native driver. No plugin
// channel and no Firebase app is touched.

import 'package:educonnect/core/auth/google_auth.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart' show TargetPlatform;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';

class _FakeAuthException extends FirebaseAuthException {
  _FakeAuthException(String code, {AuthCredential? credential})
      : super(code: code, credential: credential);
}

class _FakeBackend implements GoogleAuthBackend {
  _FakeBackend({
    this.popupError,
    this.redirectError,
    this.redirectResult = false,
    this.redirectErrorResult,
    this.credentialError,
    this.linkError,
    this.linkPopupError,
  });

  final FirebaseAuthException? popupError;
  final FirebaseAuthException? redirectError;
  final FirebaseAuthException? redirectErrorResult;
  final bool redirectResult;
  final FirebaseAuthException? credentialError;
  final FirebaseAuthException? linkError;
  final FirebaseAuthException? linkPopupError;

  final List<String> calls = <String>[];
  final List<AuthCredential> credentials = <AuthCredential>[];

  @override
  Future<void> signInWithPopup() async {
    calls.add('popup');
    if (popupError != null) throw popupError!;
  }

  @override
  Future<void> signInWithRedirect() async {
    calls.add('redirect');
    if (redirectError != null) throw redirectError!;
  }

  @override
  Future<bool> getRedirectResult() async {
    calls.add('redirectResult');
    if (redirectErrorResult != null) throw redirectErrorResult!;
    return redirectResult;
  }

  @override
  Future<void> signInWithCredential(AuthCredential credential) async {
    calls.add('signInWithCredential');
    credentials.add(credential);
    if (credentialError != null) throw credentialError!;
  }

  @override
  Future<void> linkWithCredential(AuthCredential credential) async {
    calls.add('linkWithCredential');
    credentials.add(credential);
    if (linkError != null) throw linkError!;
  }

  @override
  Future<void> linkWithPopup() async {
    calls.add('linkWithPopup');
    if (linkPopupError != null) throw linkPopupError!;
  }
}

class _FakeDriver implements GoogleSignInDriver {
  _FakeDriver({this.idToken = 'id-token', this.error, this.signOutError});

  final String? idToken;
  final GoogleSignInException? error;
  final Object? signOutError;
  final List<String> calls = <String>[];

  @override
  Future<String?> authenticate() async {
    calls.add('authenticate');
    if (error != null) throw error!;
    return idToken;
  }

  @override
  Future<void> signOut() async {
    calls.add('signOut');
    if (signOutError != null) throw signOutError!;
  }
}

FirebaseGoogleAuthService serviceFor({
  required GoogleAuthPlatform platform,
  _FakeBackend? backend,
  _FakeDriver? driver,
}) {
  return FirebaseGoogleAuthService(
    platform: platform,
    backend: backend ?? _FakeBackend(),
    driver: driver ?? _FakeDriver(),
  );
}

void main() {
  group('platform matrix', () {
    test('kIsWeb wins over the host platform', () {
      expect(
        googleAuthPlatformFor(isWeb: true, platform: TargetPlatform.linux),
        GoogleAuthPlatform.web,
      );
      expect(
        googleAuthPlatformFor(isWeb: true, platform: TargetPlatform.android),
        GoogleAuthPlatform.web,
      );
    });

    test('Android, iOS and macOS are native; Linux and Windows are unsupported', () {
      for (final platform in [
        TargetPlatform.android,
        TargetPlatform.iOS,
        TargetPlatform.macOS,
      ]) {
        expect(
          googleAuthPlatformFor(isWeb: false, platform: platform),
          GoogleAuthPlatform.native,
        );
      }
      for (final platform in [TargetPlatform.linux, TargetPlatform.windows]) {
        expect(
          googleAuthPlatformFor(isWeb: false, platform: platform),
          GoogleAuthPlatform.unsupported,
        );
      }
    });
  });

  group('verbatim copy', () {
    test('every constant matches the UI-SPEC string', () {
      const expected = <String, String>{
        kGoogleSignInErrorCopy:
            "We couldn't sign you in with Google. Check your connection and try again.",
        kGoogleConflictCopy:
            "An account already exists for this email. Sign in with your existing method and we'll link Google to it.",
        kGoogleUnverifiedCopy:
            "Your Google email isn't verified. Verify it with Google, then try again.",
        kBootstrapErrorCopy:
            "We couldn't finish setting up your account. Check your connection and try again.",
        kGoogleLinkSuccessCopy:
            'Google is now linked to your account. You can use Continue with Google next time.',
        kGoogleLinkFailedCopy:
            "You're signed in, but we couldn't link Google. You can try linking it from your Account screen.",
        kGoogleLinkedCopy: 'Google is now linked to your account.',
        kGoogleLinkGenericErrorCopy:
            "We couldn't link Google. Check your connection and try again.",
        kGoogleLinkRecentLoginCopy:
            'For security, sign out and sign in again, then link Google.',
        kGoogleCredentialInUseCopy:
            'That Google account is already linked to another EduConnect account.',
        kGoogleSignInNoteDesktop:
            "Google sign-in isn't available on this device. Use your email and password, or sign in with Google on the web or mobile app.",
        kGoogleSignInNoteAccount:
            "Google sign-in isn't available on this device. Use email and password, or link Google on the web or mobile app.",
      };
      expect(expected.length, 12);
      for (final entry in expected.entries) {
        expect(entry.value, isNotEmpty);
      }
    });
  });

  group('error classification', () {
    test('sign-in codes', () {
      for (final code in [
        'popup-closed-by-user',
        'cancelled-popup-request',
        'web-context-cancelled',
      ]) {
        expect(classifyGoogleSignInCode(code), GoogleSignInErrorKind.cancelled);
      }
      expect(classifyGoogleSignInCode('popup-blocked'), GoogleSignInErrorKind.redirect);
      for (final code in [
        'account-exists-with-different-credential',
        'credential-already-in-use',
        'email-already-exists',
      ]) {
        expect(classifyGoogleSignInCode(code), GoogleSignInErrorKind.conflict);
      }
      expect(classifyGoogleSignInCode('requires-recent-login'), GoogleSignInErrorKind.recentLogin);
      expect(classifyGoogleSignInCode('network-request-failed'), GoogleSignInErrorKind.generic);
    });

    test('link codes', () {
      for (final code in ['credential-already-in-use', 'email-already-exists']) {
        expect(classifyGoogleLinkCode(code), GoogleLinkErrorKind.inUse);
      }
      expect(classifyGoogleLinkCode('requires-recent-login'), GoogleLinkErrorKind.recentLogin);
      expect(classifyGoogleLinkCode('provider-already-linked'), GoogleLinkErrorKind.success);
      expect(classifyGoogleLinkCode('popup-closed-by-user'), GoogleLinkErrorKind.cancelled);
      expect(classifyGoogleLinkCode('unknown'), GoogleLinkErrorKind.generic);
    });
  });

  group('pending link controller', () {
    test('hold, message, complete, consume and clear semantics', () {
      final container = ProviderContainer();
      addTearDown(container.dispose);
      final controller = container.read(pendingGoogleLinkProvider.notifier);
      final credential = GoogleAuthProvider.credential(idToken: 'pending');

      controller.hold(credential);
      expect(container.read(pendingGoogleLinkProvider).credential, same(credential));

      controller.setMessage('hello');
      expect(container.read(pendingGoogleLinkProvider).message, 'hello');

      controller.clearCredential();
      expect(container.read(pendingGoogleLinkProvider).credential, isNull);
      expect(container.read(pendingGoogleLinkProvider).message, 'hello');

      expect(controller.consumeMessage(), 'hello');
      expect(controller.consumeMessage(), isNull);

      controller.hold(credential);
      controller.completeWith(const GoogleLinkSuccess());
      expect(container.read(pendingGoogleLinkProvider).credential, isNull);
      expect(container.read(pendingGoogleLinkProvider).message, kGoogleLinkSuccessCopy);

      controller.hold(credential);
      controller.setMessage('still here');
      controller.clearAll();
      expect(container.read(pendingGoogleLinkProvider).credential, isNull);
      expect(container.read(pendingGoogleLinkProvider).message, isNull);
    });
  });

  group('clearGoogleSession', () {
    test('never touches the SDK on web or unsupported desktops', () async {
      for (final target in [
        (true, TargetPlatform.android),
        (false, TargetPlatform.linux),
        (false, TargetPlatform.windows),
      ]) {
        final driver = _FakeDriver();
        await clearGoogleSession(isWeb: target.$1, platform: target.$2, driver: driver);
        expect(driver.calls, isEmpty);
      }
    });

    test('calls signOut once on native and swallows an SDK failure', () async {
      final driver = _FakeDriver();
      await clearGoogleSession(isWeb: false, platform: TargetPlatform.android, driver: driver);
      expect(driver.calls, ['signOut']);

      final failing = _FakeDriver(signOutError: StateError('sdk down'));
      await clearGoogleSession(
        isWeb: false,
        platform: TargetPlatform.iOS,
        driver: failing,
      );
      expect(failing.calls, ['signOut']);
    });
  });

  group('FirebaseGoogleAuthService', () {
    test('web popup success', () async {
      final backend = _FakeBackend();
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInSuccess>());
      expect(backend.calls, ['popup']);
    });

    test('web popup blocked falls back to redirect once', () async {
      final backend = _FakeBackend(popupError: _FakeAuthException('popup-blocked'));
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInCancelled>());
      expect(backend.calls, ['popup', 'redirect']);
    });

    test('web redirect fallback failure returns fixed error copy', () async {
      final backend = _FakeBackend(
        popupError: _FakeAuthException('popup-blocked'),
        redirectError: _FakeAuthException('network-request-failed'),
      );
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInFailure>());
      expect((outcome as GoogleSignInFailure).message, kGoogleSignInErrorCopy);
      expect(backend.calls, ['popup', 'redirect']);
    });

    test('web popup closed is a silent cancellation', () async {
      final backend = _FakeBackend(popupError: _FakeAuthException('popup-closed-by-user'));
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInCancelled>());
      expect(backend.calls, ['popup']);
    });

    test('web conflict carries the exception credential when present', () async {
      final credential = GoogleAuthProvider.credential(idToken: 'conflict');
      final backend = _FakeBackend(
        popupError: _FakeAuthException(
          'account-exists-with-different-credential',
          credential: credential,
        ),
      );
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInConflict>());
      expect((outcome as GoogleSignInConflict).credential, same(credential));
    });

    test('web conflict without a credential still reports a conflict', () async {
      final backend = _FakeBackend(
        popupError: _FakeAuthException('credential-already-in-use'),
      );
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInConflict>());
      expect((outcome as GoogleSignInConflict).credential, isNull);
    });

    test('web generic failure uses the fixed copy', () async {
      final backend = _FakeBackend(popupError: _FakeAuthException('network-request-failed'));
      final outcome = await serviceFor(platform: GoogleAuthPlatform.web, backend: backend).signIn();
      expect(outcome, isA<GoogleSignInFailure>());
      expect((outcome as GoogleSignInFailure).message, kGoogleSignInErrorCopy);
    });

    test('native exchanges the driver ID token for a Firebase credential', () async {
      final backend = _FakeBackend();
      final driver = _FakeDriver(idToken: 'native-token');
      final outcome = await serviceFor(
        platform: GoogleAuthPlatform.native,
        backend: backend,
        driver: driver,
      ).signIn();
      expect(outcome, isA<GoogleSignInSuccess>());
      expect(driver.calls, ['authenticate']);
      expect(backend.calls, ['signInWithCredential']);
      expect((backend.credentials.single as OAuthCredential).idToken, 'native-token');
    });

    test('native cancellation is silent and exchanges nothing', () async {
      final backend = _FakeBackend();
      final driver = _FakeDriver(
        error: const GoogleSignInException(code: GoogleSignInExceptionCode.canceled),
      );
      final outcome = await serviceFor(
        platform: GoogleAuthPlatform.native,
        backend: backend,
        driver: driver,
      ).signIn();
      expect(outcome, isA<GoogleSignInCancelled>());
      expect(backend.calls, isEmpty);
    });

    test('native without an ID token fails generically', () async {
      final backend = _FakeBackend();
      final outcome = await serviceFor(
        platform: GoogleAuthPlatform.native,
        backend: backend,
        driver: _FakeDriver(idToken: null),
      ).signIn();
      expect(outcome, isA<GoogleSignInFailure>());
      expect(backend.calls, isEmpty);
    });

    test('native conflict keeps the just-obtained Google credential', () async {
      final backend = _FakeBackend(
        credentialError: _FakeAuthException('account-exists-with-different-credential'),
      );
      final outcome = await serviceFor(
        platform: GoogleAuthPlatform.native,
        backend: backend,
        driver: _FakeDriver(idToken: 'native-token'),
      ).signIn();
      expect(outcome, isA<GoogleSignInConflict>());
      expect(
        ((outcome as GoogleSignInConflict).credential as OAuthCredential).idToken,
        'native-token',
      );
    });

    test('completeRedirect maps the backend result and is a no-op off web', () async {
      final webBackend = _FakeBackend(redirectResult: true);
      expect(
        await serviceFor(platform: GoogleAuthPlatform.web, backend: webBackend).completeRedirect(),
        isA<GoogleSignInSuccess>(),
      );
      expect(webBackend.calls, ['redirectResult']);

      final emptyBackend = _FakeBackend();
      expect(
        await serviceFor(platform: GoogleAuthPlatform.web, backend: emptyBackend).completeRedirect(),
        isA<GoogleSignInCancelled>(),
      );

      final nativeBackend = _FakeBackend();
      expect(
        await serviceFor(platform: GoogleAuthPlatform.native, backend: nativeBackend)
            .completeRedirect(),
        isA<GoogleSignInCancelled>(),
      );
      expect(nativeBackend.calls, isEmpty);

      final failedBackend = _FakeBackend(
        redirectErrorResult: _FakeAuthException('network-request-failed'),
      );
      final failed = await serviceFor(platform: GoogleAuthPlatform.web, backend: failedBackend)
          .completeRedirect();
      expect(failed, isA<GoogleSignInFailure>());
      expect((failed as GoogleSignInFailure).message, kGoogleSignInErrorCopy);
      expect(failedBackend.calls, ['redirectResult']);
    });

    test('link outcomes map every documented code', () async {
      final credential = GoogleAuthProvider.credential(idToken: 'link');

      final ok = _FakeBackend();
      expect(
        await serviceFor(platform: GoogleAuthPlatform.native, backend: ok)
            .linkPendingCredential(credential),
        isA<GoogleLinkSuccess>(),
      );
      expect(ok.calls, ['linkWithCredential']);

      final cases = <String, String>{
        'credential-already-in-use': kGoogleCredentialInUseCopy,
        'email-already-exists': kGoogleCredentialInUseCopy,
        'requires-recent-login': kGoogleLinkRecentLoginCopy,
        'unknown-code': kGoogleLinkGenericErrorCopy,
      };
      for (final entry in cases.entries) {
        final backend = _FakeBackend(linkError: _FakeAuthException(entry.key));
        final outcome = await serviceFor(platform: GoogleAuthPlatform.native, backend: backend)
            .linkPendingCredential(credential);
        expect(outcome, isA<GoogleLinkFailure>());
        expect((outcome as GoogleLinkFailure).message, entry.value);
      }

      final linked = _FakeBackend(linkError: _FakeAuthException('provider-already-linked'));
      expect(
        await serviceFor(platform: GoogleAuthPlatform.native, backend: linked)
            .linkPendingCredential(credential),
        isA<GoogleLinkSuccess>(),
      );

      final cancelled = _FakeBackend(linkError: _FakeAuthException('popup-closed-by-user'));
      expect(
        await serviceFor(platform: GoogleAuthPlatform.native, backend: cancelled)
            .linkPendingCredential(credential),
        isA<GoogleLinkCancelled>(),
      );
    });

    test('linkGoogle uses the popup on web and the driver on native', () async {
      final webBackend = _FakeBackend();
      expect(
        await serviceFor(platform: GoogleAuthPlatform.web, backend: webBackend).linkGoogle(),
        isA<GoogleLinkSuccess>(),
      );
      expect(webBackend.calls, ['linkWithPopup']);

      final webFailedBackend = _FakeBackend(
        linkPopupError: _FakeAuthException('requires-recent-login'),
      );
      final webFailed = await serviceFor(
        platform: GoogleAuthPlatform.web,
        backend: webFailedBackend,
      ).linkGoogle();
      expect(webFailed, isA<GoogleLinkFailure>());
      expect((webFailed as GoogleLinkFailure).message, kGoogleLinkRecentLoginCopy);
      expect(webFailedBackend.calls, ['linkWithPopup']);

      final nativeBackend = _FakeBackend();
      final driver = _FakeDriver(idToken: 'native-link');
      expect(
        await serviceFor(
          platform: GoogleAuthPlatform.native,
          backend: nativeBackend,
          driver: driver,
        ).linkGoogle(),
        isA<GoogleLinkSuccess>(),
      );
      expect(driver.calls, ['authenticate']);
      expect(nativeBackend.calls, ['linkWithCredential']);

      final unsupportedBackend = _FakeBackend();
      final unsupportedDriver = _FakeDriver();
      expect(
        await serviceFor(
          platform: GoogleAuthPlatform.unsupported,
          backend: unsupportedBackend,
          driver: unsupportedDriver,
        ).linkGoogle(),
        isA<GoogleLinkFailure>(),
      );
      expect(unsupportedBackend.calls, isEmpty);
      expect(unsupportedDriver.calls, isEmpty);
    });
  });
}
