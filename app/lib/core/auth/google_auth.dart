// One platform-branched Google sign-in surface (GOOGLE-01/04, 13-CONTEXT).
//
// Web signs in through the Firebase Auth Google provider (popup, with a
// redirect fallback when the popup is blocked); Android/iOS/macOS use the
// native `google_sign_in` SDK and exchange its ID token for a Firebase
// credential; Linux/Windows render no Google control at all. Widgets depend on
// this file, never on `google_sign_in` directly, so the web build can never
// reach the native authenticate() call.
//
// The client never decides a role or navigates after sign-in: AuthGate reacts
// to the Firebase auth stream, and first-time provisioning is the server's
// POST /auth/bootstrap decision. A conflict holds only the pending Google
// credential in memory so the existing-method sign-in can link it to the same
// uid afterwards.

import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';

// --- Fixed UI copy (13-UI-SPEC Copywriting Contract) ------------------------

const String kGoogleSignInErrorCopy =
    "We couldn't sign you in with Google. Check your connection and try again.";
const String kGoogleConflictCopy =
    "An account already exists for this email. Sign in with your existing method and we'll link Google to it.";
const String kGoogleUnverifiedCopy =
    "Your Google email isn't verified. Verify it with Google, then try again.";
const String kBootstrapErrorCopy =
    "We couldn't finish setting up your account. Check your connection and try again.";
const String kGoogleLinkSuccessCopy =
    'Google is now linked to your account. You can use Continue with Google next time.';
const String kGoogleLinkFailedCopy =
    "You're signed in, but we couldn't link Google. You can try linking it from your Account screen.";
const String kGoogleLinkedCopy = 'Google is now linked to your account.';
const String kGoogleLinkGenericErrorCopy =
    "We couldn't link Google. Check your connection and try again.";
const String kGoogleLinkRecentLoginCopy =
    'For security, sign out and sign in again, then link Google.';
const String kGoogleCredentialInUseCopy =
    'That Google account is already linked to another EduConnect account.';
const String kGoogleSignInNoteDesktop =
    "Google sign-in isn't available on this device. Use your email and password, or sign in with Google on the web or mobile app.";
const String kGoogleSignInNoteAccount =
    "Google sign-in isn't available on this device. Use email and password, or link Google on the web or mobile app.";

// --- Platform matrix --------------------------------------------------------

enum GoogleAuthPlatform { web, native, unsupported }

/// `kIsWeb` wins over the host OS: a web build on a Linux host is still web.
/// Only Android/iOS/macOS have a native Google SDK; Linux/Windows get honest
/// email/password copy instead of a broken button.
GoogleAuthPlatform googleAuthPlatformFor({
  required bool isWeb,
  required TargetPlatform platform,
}) {
  if (isWeb) return GoogleAuthPlatform.web;
  switch (platform) {
    case TargetPlatform.android:
    case TargetPlatform.iOS:
    case TargetPlatform.macOS:
      return GoogleAuthPlatform.native;
    case TargetPlatform.linux:
    case TargetPlatform.windows:
    case TargetPlatform.fuchsia:
      return GoogleAuthPlatform.unsupported;
  }
}

// --- Pure error classification ---------------------------------------------

enum GoogleSignInErrorKind { cancelled, redirect, conflict, recentLogin, generic }

enum GoogleLinkErrorKind { success, cancelled, inUse, recentLogin, generic }

/// Firebase Auth error codes are unprefixed (`account-exists-with-different-credential`).
GoogleSignInErrorKind classifyGoogleSignInCode(String code) {
  switch (code) {
    case 'popup-closed-by-user':
    case 'cancelled-popup-request':
    case 'web-context-cancelled':
      return GoogleSignInErrorKind.cancelled;
    case 'popup-blocked':
      return GoogleSignInErrorKind.redirect;
    case 'account-exists-with-different-credential':
    case 'credential-already-in-use':
    case 'email-already-exists':
      return GoogleSignInErrorKind.conflict;
    case 'requires-recent-login':
      return GoogleSignInErrorKind.recentLogin;
    default:
      return GoogleSignInErrorKind.generic;
  }
}

GoogleLinkErrorKind classifyGoogleLinkCode(String code) {
  switch (code) {
    case 'credential-already-in-use':
    case 'email-already-exists':
      return GoogleLinkErrorKind.inUse;
    case 'requires-recent-login':
      return GoogleLinkErrorKind.recentLogin;
    case 'provider-already-linked':
      return GoogleLinkErrorKind.success;
    case 'popup-closed-by-user':
    case 'cancelled-popup-request':
    case 'web-context-cancelled':
      return GoogleLinkErrorKind.cancelled;
    default:
      return GoogleLinkErrorKind.generic;
  }
}

// --- Outcomes ---------------------------------------------------------------

sealed class GoogleSignInOutcome {
  const GoogleSignInOutcome();
}

class GoogleSignInSuccess extends GoogleSignInOutcome {
  const GoogleSignInSuccess();
}

class GoogleSignInCancelled extends GoogleSignInOutcome {
  const GoogleSignInCancelled();
}

class GoogleSignInConflict extends GoogleSignInOutcome {
  const GoogleSignInConflict(this.credential);

  /// Null when the SDK refused without a recoverable credential: the copy is
  /// still shown, but only the Account link path can finish the job.
  final AuthCredential? credential;
}

class GoogleSignInFailure extends GoogleSignInOutcome {
  const GoogleSignInFailure(this.message);

  final String message;
}

sealed class GoogleLinkOutcome {
  const GoogleLinkOutcome();
}

class GoogleLinkSuccess extends GoogleLinkOutcome {
  const GoogleLinkSuccess();
}

class GoogleLinkCancelled extends GoogleLinkOutcome {
  const GoogleLinkCancelled();
}

class GoogleLinkFailure extends GoogleLinkOutcome {
  const GoogleLinkFailure(this.message);

  final String message;
}

// --- Pending conflict credential (memory only) ------------------------------

@immutable
class PendingGoogleLink {
  const PendingGoogleLink({this.credential, this.message});

  final AuthCredential? credential;
  final String? message;
}

/// Holds the Google credential across the existing-method sign-in. It is
/// deliberately not persisted: sign-out and app restart drop it.
class PendingGoogleLinkController extends Notifier<PendingGoogleLink> {
  @override
  PendingGoogleLink build() => const PendingGoogleLink();

  void hold(AuthCredential credential) {
    state = PendingGoogleLink(credential: credential, message: state.message);
  }

  void setMessage(String message) {
    state = PendingGoogleLink(credential: state.credential, message: message);
  }

  /// One link attempt finished: keep the outcome message, drop the credential.
  void completeWith(GoogleLinkOutcome outcome) {
    final String? message = switch (outcome) {
      GoogleLinkSuccess() => kGoogleLinkSuccessCopy,
      GoogleLinkFailure(:final message) => message,
      GoogleLinkCancelled() => null,
    };
    state = PendingGoogleLink(message: message);
  }

  String? consumeMessage() {
    final message = state.message;
    if (message != null) {
      state = PendingGoogleLink(credential: state.credential);
    }
    return message;
  }

  /// Keeps an unconsumed message (the post-link case).
  void clearCredential() {
    state = PendingGoogleLink(message: state.message);
  }

  /// Drops both (sign-out / account switch / restart).
  void clearAll() {
    state = const PendingGoogleLink();
  }

  void clear() {
    state = const PendingGoogleLink();
  }
}

final NotifierProvider<PendingGoogleLinkController, PendingGoogleLink>
    pendingGoogleLinkProvider =
    NotifierProvider<PendingGoogleLinkController, PendingGoogleLink>(
  PendingGoogleLinkController.new,
);

// --- Native driver ----------------------------------------------------------

abstract class GoogleSignInDriver {
  /// Returns the Google ID token, or null when the SDK provides none.
  Future<String?> authenticate();

  Future<void> signOut();
}

class NativeGoogleSignInDriver implements GoogleSignInDriver {
  /// The Web OAuth client id is required on Android to mint a Firebase-
  /// compatible ID token; iOS/macOS read their client from the plist.
  static const String _serverClientId =
      String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');

  static Future<void>? _initialized;

  @override
  Future<String?> authenticate() async {
    final googleSignIn = GoogleSignIn.instance;
    try {
      await (_initialized ??= googleSignIn.initialize(
        serverClientId: _serverClientId.isEmpty ? null : _serverClientId,
      ));
    } catch (_) {
      // A failed initialize must not poison every later attempt.
      _initialized = null;
      rethrow;
    }
    final account = await googleSignIn.authenticate();
    return account.authentication.idToken;
  }

  @override
  Future<void> signOut() => GoogleSignIn.instance.signOut();
}

// --- Firebase backend seam (injectable for tests) ---------------------------

abstract class GoogleAuthBackend {
  Future<void> signInWithPopup();
  Future<void> signInWithRedirect();
  Future<bool> getRedirectResult();
  Future<void> signInWithCredential(AuthCredential credential);
  Future<void> linkWithCredential(AuthCredential credential);
  Future<void> linkWithPopup();
}

class FirebaseGoogleAuthBackend implements GoogleAuthBackend {
  FirebaseGoogleAuthBackend(this._auth);

  final FirebaseAuth _auth;

  @override
  Future<void> signInWithPopup() async {
    await _auth.signInWithPopup(GoogleAuthProvider());
  }

  @override
  Future<void> signInWithRedirect() => _auth.signInWithRedirect(GoogleAuthProvider());

  @override
  Future<bool> getRedirectResult() async {
    final result = await _auth.getRedirectResult();
    return result.user != null;
  }

  @override
  Future<void> signInWithCredential(AuthCredential credential) async {
    await _auth.signInWithCredential(credential);
  }

  @override
  Future<void> linkWithCredential(AuthCredential credential) async {
    await _auth.currentUser!.linkWithCredential(credential);
  }

  @override
  Future<void> linkWithPopup() async {
    await _auth.currentUser!.linkWithPopup(GoogleAuthProvider());
  }
}

// --- Service ----------------------------------------------------------------

abstract class GoogleAuthService {
  GoogleAuthPlatform get platform;

  Future<GoogleSignInOutcome> signIn();

  /// Consumes a pending web redirect result. A no-op outside Web.
  Future<GoogleSignInOutcome> completeRedirect();

  Future<GoogleLinkOutcome> linkPendingCredential(AuthCredential credential);

  Future<GoogleLinkOutcome> linkGoogle();
}

class FirebaseGoogleAuthService implements GoogleAuthService {
  FirebaseGoogleAuthService({
    GoogleAuthBackend? backend,
    GoogleSignInDriver? driver,
    GoogleAuthPlatform? platform,
  })  : _backend = backend ?? FirebaseGoogleAuthBackend(FirebaseAuth.instance),
        _driver = driver ?? NativeGoogleSignInDriver(),
        platform = platform ?? GoogleAuthPlatform.unsupported;

  final GoogleAuthBackend _backend;
  final GoogleSignInDriver _driver;

  @override
  final GoogleAuthPlatform platform;

  @override
  Future<GoogleSignInOutcome> signIn() {
    switch (platform) {
      case GoogleAuthPlatform.web:
        return _signInWeb();
      case GoogleAuthPlatform.native:
        return _signInNative();
      case GoogleAuthPlatform.unsupported:
        return Future<GoogleSignInOutcome>.value(
          const GoogleSignInFailure(kGoogleSignInErrorCopy),
        );
    }
  }

  Future<GoogleSignInOutcome> _signInWeb() async {
    try {
      await _backend.signInWithPopup();
      return const GoogleSignInSuccess();
    } on FirebaseAuthException catch (error) {
      switch (classifyGoogleSignInCode(error.code)) {
        case GoogleSignInErrorKind.cancelled:
          return const GoogleSignInCancelled();
        case GoogleSignInErrorKind.redirect:
          try {
            await _backend.signInWithRedirect();
          } on FirebaseAuthException {
            return const GoogleSignInFailure(kGoogleSignInErrorCopy);
          }
          // The page navigates away; nothing else to show here.
          return const GoogleSignInCancelled();
        case GoogleSignInErrorKind.conflict:
          return GoogleSignInConflict(error.credential);
        case GoogleSignInErrorKind.recentLogin:
        case GoogleSignInErrorKind.generic:
          return const GoogleSignInFailure(kGoogleSignInErrorCopy);
      }
    }
  }

  Future<GoogleSignInOutcome> _signInNative() async {
    final String? idToken;
    try {
      idToken = await _driver.authenticate();
    } on GoogleSignInException catch (error) {
      if (error.code == GoogleSignInExceptionCode.canceled ||
          error.code == GoogleSignInExceptionCode.interrupted) {
        return const GoogleSignInCancelled();
      }
      return const GoogleSignInFailure(kGoogleSignInErrorCopy);
    }
    if (idToken == null || idToken.isEmpty) {
      return const GoogleSignInFailure(kGoogleSignInErrorCopy);
    }
    final credential = GoogleAuthProvider.credential(idToken: idToken);
    try {
      await _backend.signInWithCredential(credential);
      return const GoogleSignInSuccess();
    } on FirebaseAuthException catch (error) {
      // The native SDK can omit exception.credential; the just-obtained
      // Google credential is the reliable pending credential.
      return _mapSignInException(error, fallbackCredential: credential);
    }
  }

  GoogleSignInOutcome _mapSignInException(
    FirebaseAuthException error, {
    AuthCredential? fallbackCredential,
  }) {
    switch (classifyGoogleSignInCode(error.code)) {
      case GoogleSignInErrorKind.cancelled:
        return const GoogleSignInCancelled();
      case GoogleSignInErrorKind.redirect:
        return const GoogleSignInFailure(kGoogleSignInErrorCopy);
      case GoogleSignInErrorKind.conflict:
        return GoogleSignInConflict(error.credential ?? fallbackCredential);
      case GoogleSignInErrorKind.recentLogin:
      case GoogleSignInErrorKind.generic:
        return const GoogleSignInFailure(kGoogleSignInErrorCopy);
    }
  }

  @override
  Future<GoogleSignInOutcome> completeRedirect() async {
    if (platform != GoogleAuthPlatform.web) {
      return const GoogleSignInCancelled();
    }
    try {
      final signedIn = await _backend.getRedirectResult();
      return signedIn ? const GoogleSignInSuccess() : const GoogleSignInCancelled();
    } on FirebaseAuthException catch (error) {
      return _mapSignInException(error);
    }
  }

  @override
  Future<GoogleLinkOutcome> linkPendingCredential(AuthCredential credential) async {
    if (platform == GoogleAuthPlatform.unsupported) {
      return const GoogleLinkFailure(kGoogleLinkGenericErrorCopy);
    }
    try {
      await _backend.linkWithCredential(credential);
      return const GoogleLinkSuccess();
    } on FirebaseAuthException catch (error) {
      return _mapLinkException(error);
    }
  }

  @override
  Future<GoogleLinkOutcome> linkGoogle() async {
    switch (platform) {
      case GoogleAuthPlatform.web:
        try {
          await _backend.linkWithPopup();
          return const GoogleLinkSuccess();
        } on FirebaseAuthException catch (error) {
          return _mapLinkException(error);
        }
      case GoogleAuthPlatform.native:
        final String? idToken;
        try {
          idToken = await _driver.authenticate();
        } on GoogleSignInException catch (error) {
          if (error.code == GoogleSignInExceptionCode.canceled ||
              error.code == GoogleSignInExceptionCode.interrupted) {
            return const GoogleLinkCancelled();
          }
          return const GoogleLinkFailure(kGoogleLinkGenericErrorCopy);
        }
        if (idToken == null || idToken.isEmpty) {
          return const GoogleLinkFailure(kGoogleLinkGenericErrorCopy);
        }
        return linkPendingCredential(GoogleAuthProvider.credential(idToken: idToken));
      case GoogleAuthPlatform.unsupported:
        return const GoogleLinkFailure(kGoogleLinkGenericErrorCopy);
    }
  }

  GoogleLinkOutcome _mapLinkException(FirebaseAuthException error) {
    switch (classifyGoogleLinkCode(error.code)) {
      case GoogleLinkErrorKind.success:
        return const GoogleLinkSuccess();
      case GoogleLinkErrorKind.cancelled:
        return const GoogleLinkCancelled();
      case GoogleLinkErrorKind.inUse:
        return const GoogleLinkFailure(kGoogleCredentialInUseCopy);
      case GoogleLinkErrorKind.recentLogin:
        return const GoogleLinkFailure(kGoogleLinkRecentLoginCopy);
      case GoogleLinkErrorKind.generic:
        return const GoogleLinkFailure(kGoogleLinkGenericErrorCopy);
    }
  }
}

// --- Providers --------------------------------------------------------------

final Provider<GoogleAuthPlatform> googleAuthPlatformProvider =
    Provider<GoogleAuthPlatform>(
  (ref) => googleAuthPlatformFor(isWeb: kIsWeb, platform: defaultTargetPlatform),
);

final Provider<GoogleAuthService> googleAuthServiceProvider =
    Provider<GoogleAuthService>(
  (ref) => FirebaseGoogleAuthService(
    platform: ref.watch(googleAuthPlatformProvider),
  ),
);

// --- Sign-out cleanup -------------------------------------------------------

/// Best-effort local Google session clear after Firebase sign-out. Web and the
/// unsupported desktop targets never touch the Google SDK.
Future<void> clearGoogleSession({
  bool? isWeb,
  TargetPlatform? platform,
  GoogleSignInDriver? driver,
}) async {
  final web = isWeb ?? kIsWeb;
  final target = platform ?? defaultTargetPlatform;
  if (web ||
      target == TargetPlatform.linux ||
      target == TargetPlatform.windows ||
      target == TargetPlatform.fuchsia) {
    return;
  }
  try {
    await (driver ?? NativeGoogleSignInDriver()).signOut();
  } catch (_) {
    // Sign-out of EduConnect must never fail because Google's SDK did.
  }
}

// --- One-shot link confirmation --------------------------------------------

/// Shows the pending link message once, then clears it. Mounted above the
/// routed surface so the confirmation appears on the dashboard after the
/// existing-method sign-in has already swapped the screen.
class GoogleLinkMessageListener extends ConsumerWidget {
  const GoogleLinkMessageListener({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.listen<PendingGoogleLink>(pendingGoogleLinkProvider, (previous, next) {
      final message = next.message;
      if (message == null) return;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!context.mounted) return;
        ScaffoldMessenger.maybeOf(context)
            ?.showSnackBar(SnackBar(content: Text(message)));
        ref.read(pendingGoogleLinkProvider.notifier).consumeMessage();
      });
    });
    return child;
  }
}
