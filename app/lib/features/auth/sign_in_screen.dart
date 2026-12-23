// Email/password + Google sign-in (AUTH-01, D-06, T-03-01, GOOGLE-01/04).
// Credentials go straight to FirebaseAuth and are never stored, logged, or
// pre-filled. Failure renders fixed UI-SPEC copy only — no SDK payload.
// Google is optional per platform: Web/Android/iOS/macOS get the button,
// Linux/Windows get an honest email/password note. A Google account conflict
// keeps only the pending credential in memory so the existing-method sign-in
// can link Google to the same uid afterwards.
import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/auth_providers.dart';
import '../../core/auth/google_auth.dart';
import '../../shared/widgets/error_banner.dart';

/// The email/password call as one injectable seam so the conflict-link flow can
/// be widget-tested without a Firebase app.
final Provider<Future<void> Function(String email, String password)>
    emailPasswordSignInProvider =
    Provider<Future<void> Function(String email, String password)>(
  (ref) => (email, password) =>
      FirebaseAuth.instance.signInWithEmailAndPassword(email: email, password: password),
);

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final TextEditingController _email = TextEditingController();
  final TextEditingController _password = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // Popup-blocked sign-ins come back through a redirect: consume the result
    // once on the first Web build. Off Web the service is a no-op, but skip the
    // call entirely so no Google SDK object is touched.
    if (ref.read(googleAuthPlatformProvider) == GoogleAuthPlatform.web) {
      unawaited(_completeRedirect());
    }
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  void _applySignInOutcome(
    GoogleSignInOutcome outcome,
    PendingGoogleLinkController pending,
  ) {
    switch (outcome) {
      case GoogleSignInSuccess():
      case GoogleSignInCancelled():
        // AuthGate reacts to the auth stream; a cancellation is a normal no-op.
        break;
      case GoogleSignInConflict(:final credential):
        if (credential != null) pending.hold(credential);
        setState(() => _error = kGoogleConflictCopy);
      case GoogleSignInFailure(:final message):
        setState(() => _error = message);
    }
  }

  Future<void> _completeRedirect() async {
    final service = ref.read(googleAuthServiceProvider);
    final pending = ref.read(pendingGoogleLinkProvider.notifier);
    try {
      final outcome = await service.completeRedirect();
      if (!mounted) return;
      _applySignInOutcome(outcome, pending);
    } on Object {
      // The service maps SDK failures to fixed outcomes; never crash sign-in.
    }
  }

  Future<void> _signIn() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _error = null;
    });
    // Capture every dependency before awaiting: AuthGate may unmount this
    // screen as soon as the sign-in succeeds.
    final signIn = ref.read(emailPasswordSignInProvider);
    final service = ref.read(googleAuthServiceProvider);
    final pending = ref.read(pendingGoogleLinkProvider.notifier);
    try {
      await signIn(_email.text.trim(), _password.text);
      final credential = ref.read(pendingGoogleLinkProvider).credential;
      if (credential != null) {
        final outcome = await service.linkPendingCredential(credential);
        pending.completeWith(outcome);
      }
    } on Object {
      // Invalid credentials and network failures share one non-leaking copy.
      // A held Google credential survives so a retry can still link it.
      if (mounted) setState(() => _error = kSignInErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _googleSignIn() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _error = null;
    });
    final service = ref.read(googleAuthServiceProvider);
    final pending = ref.read(pendingGoogleLinkProvider.notifier);
    try {
      final outcome = await service.signIn();
      if (!mounted) return;
      _applySignInOutcome(outcome, pending);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final authPending = ref.watch(authStateProvider).isLoading;
    final pending = authPending || _submitting;
    final platform = ref.watch(googleAuthPlatformProvider);

    return Scaffold(
      backgroundColor: const Color(0xFFFFFFFF),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 400),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                const Text(
                  'EduConnect',
                  style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w600,
                    height: 1.2,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 48),
                TextField(
                  key: const Key('sign-in-email'),
                  controller: _email,
                  enabled: !pending,
                  keyboardType: TextInputType.emailAddress,
                  maxLines: 1,
                  decoration: const InputDecoration(
                    labelText: 'Email',
                    filled: true,
                    fillColor: Color(0xFFE8F0FE),
                    border: OutlineInputBorder(),
                    focusedBorder: OutlineInputBorder(
                      borderSide: BorderSide(color: Color(0xFF0D47A1)),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                TextField(
                  key: const Key('sign-in-password'),
                  controller: _password,
                  enabled: !pending,
                  obscureText: true,
                  maxLines: 1,
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    filled: true,
                    fillColor: Color(0xFFE8F0FE),
                    border: OutlineInputBorder(),
                    focusedBorder: OutlineInputBorder(
                      borderSide: BorderSide(color: Color(0xFF0D47A1)),
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                // Inline banner ABOVE the form actions, plain text only.
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: ErrorBanner(message: _error),
                  ),
                if (pending)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 16),
                    child: Center(
                      child: SizedBox(
                        width: 40,
                        height: 40,
                        child: CircularProgressIndicator(),
                      ),
                    ),
                  ),
                SizedBox(
                  height: 48,
                  child: FilledButton(
                    key: const Key('sign-in-submit'),
                    onPressed: pending ? null : _signIn,
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF0D47A1),
                      disabledBackgroundColor: const Color(0xFFE8F0FE),
                    ),
                    child: const Text(
                      'Sign In',
                      style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                if (platform == GoogleAuthPlatform.unsupported)
                  const Text(
                    kGoogleSignInNoteDesktop,
                    key: Key('sign-in-google-note'),
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
                  )
                else
                  SizedBox(
                    height: 48,
                    child: OutlinedButton(
                      key: const Key('sign-in-google'),
                      onPressed: pending ? null : _googleSignIn,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF0D47A1),
                        side: const BorderSide(color: Color(0xFF0D47A1)),
                      ),
                      child: const Text(
                        'Continue with Google',
                        style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
