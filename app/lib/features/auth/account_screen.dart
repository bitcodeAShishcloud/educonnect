// Account surface (GOOGLE-05, 13-UI-SPEC).
//
// Shows the signed-in identity: email, role, linked sign-in methods and a Link
// Google action on supported platforms. Data comes from GET /api/auth/me
// through callerProvider (the same fresh-read projection permissions use);
// linking invalidates that read. Everything here is display-only: the server
// remains the authority for role and permissions.
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/google_auth.dart';
import '../../core/permissions/caller.dart';
import '../../core/permissions/caller_provider.dart';
import '../../shared/widgets/error_banner.dart';

const String kAccountLoadErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kAccountEmailLabel = 'Email';
const String kAccountRoleLabel = 'Role';
const String kAccountSignInMethodsLabel = 'Sign-in methods';
const String kAccountPasswordProvider = 'Email and password';
const String kAccountGoogleProvider = 'Google';
const String kAccountLinkedStatus = 'Linked';
const String kAccountNotLinkedStatus = 'Not linked';
const String kAccountNotAvailable = 'Not available';
const String kAccountLinkLabel = 'Link Google';

/// Signed-in user's email as the last-resort display fallback. Overridden in
/// widget tests; production reads the Firebase user.
final Provider<String?> accountFallbackEmailProvider = Provider<String?>(
  (ref) => FirebaseAuth.instance.currentUser?.email,
);

class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  bool _linking = false;
  String? _message;
  String? _error;

  @override
  void initState() {
    super.initState();
    // The UI-SPEC fetches on entry: never show a stale cached provider list.
    // No dependency is read here, so invalidating is safe in initState.
    ref.invalidate(callerProvider);
  }

  Future<void> _linkGoogle() async {
    setState(() {
      _linking = true;
      _message = null;
      _error = null;
    });
    final service = ref.read(googleAuthServiceProvider);
    try {
      final outcome = await service.linkGoogle();
      if (!mounted) return;
      switch (outcome) {
        case GoogleLinkSuccess():
          ref.invalidate(callerProvider);
          setState(() => _message = kGoogleLinkedCopy);
        case GoogleLinkCancelled():
          // Cancellation is a no-op: no banner, no state change.
          break;
        case GoogleLinkFailure(:final message):
          setState(() => _error = message);
      }
    } finally {
      if (mounted) setState(() => _linking = false);
    }
  }

  Widget _label(String text) {
    return Text(
      text,
      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
    );
  }

  Widget _value(String text, Key key) {
    return Tooltip(
      message: text,
      child: Text(
        text,
        key: key,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
      ),
    );
  }

  Widget _providerRow({
    required Key key,
    required String name,
    required bool linked,
  }) {
    return Container(
      key: key,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFFFFFFF),
        border: Border.all(color: const Color(0xFFE8F0FE)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(
              name,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: const Color(0xFFE8F0FE),
              borderRadius: BorderRadius.circular(999),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(
                  linked ? Icons.check_circle_outline : Icons.link_off,
                  size: 18,
                  color: Colors.black87,
                ),
                const SizedBox(width: 4),
                Text(
                  linked ? kAccountLinkedStatus : kAccountNotLinkedStatus,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: Colors.black87,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _content(Caller caller) {
    // Lazy fallback read: a caller with an email never touches FirebaseAuth.
    final email = caller.email?.isNotEmpty == true
        ? caller.email!
        : (ref.watch(accountFallbackEmailProvider) ?? kAccountNotAvailable);
    final googleLinked = caller.providers.contains('google.com');
    final passwordLinked = caller.providers.contains('password');
    final platform = ref.watch(googleAuthPlatformProvider);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 600),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              _label(kAccountEmailLabel),
              const SizedBox(height: 8),
              _value(email, const Key('account-email')),
              const SizedBox(height: 16),
              _label(kAccountRoleLabel),
              const SizedBox(height: 8),
              Text(
                caller.role,
                key: const Key('account-role'),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
              ),
              const SizedBox(height: 24),
              _label(kAccountSignInMethodsLabel),
              const SizedBox(height: 16),
              _providerRow(
                key: const Key('account-provider-password'),
                name: kAccountPasswordProvider,
                linked: passwordLinked,
              ),
              const SizedBox(height: 16),
              _providerRow(
                key: const Key('account-provider-google'),
                name: kAccountGoogleProvider,
                linked: googleLinked,
              ),
              const SizedBox(height: 16),
              if (_error != null) ...<Widget>[
                ErrorBanner(message: _error),
                const SizedBox(height: 16),
              ],
              if (_message != null) ...<Widget>[
                Semantics(
                  liveRegion: true,
                  child: Text(
                    _message!,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w400,
                      height: 1.5,
                    ),
                  ),
                ),
                const SizedBox(height: 16),
              ],
              if (platform == GoogleAuthPlatform.unsupported)
                Text(
                  kGoogleSignInNoteAccount,
                  key: const Key('account-link-google-note'),
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
                )
              else if (!googleLinked)
                SizedBox(
                  height: 48,
                  child: FilledButton(
                    key: const Key('account-link-google'),
                    onPressed: _linking ? null : _linkGoogle,
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF0D47A1),
                    ),
                    child: _linking
                        ? const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: <Widget>[
                              SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              ),
                              SizedBox(width: 8),
                              Text(
                                kAccountLinkLabel,
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          )
                        : const Text(
                            kAccountLinkLabel,
                            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                          ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final caller = ref.watch(callerProvider);
    return Scaffold(
      key: const Key('account-screen'),
      backgroundColor: const Color(0xFFFFFFFF),
      appBar: AppBar(title: const Text('Account')),
      body: caller.when(
        loading: () => const Center(
          child: SizedBox(width: 40, height: 40, child: CircularProgressIndicator()),
        ),
        error: (error, stack) => SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const ErrorBanner(message: kAccountLoadErrorCopy),
              TextButton(
                key: const Key('account-load-retry'),
                onPressed: () => ref.invalidate(callerProvider),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: _content,
      ),
    );
  }
}
