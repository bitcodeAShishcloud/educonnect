// Terminal no-role state (GOOGLE-03, 13-UI-SPEC).
//
// A signed-in user with a resolved null role lands here instead of an endless
// spinner. The screen can only ASK the server for a role:
//   * one automatic POST /auth/bootstrap attempt per mount,
//   * "Check again" repeats it, forces a fresh ID token and invalidates the
//     role provider (the gate re-routes when a claim appears),
//   * "Sign out" reuses the existing destructive confirmation and signOut().
// It never writes a role or navigates by itself.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../../core/auth/auth_providers.dart';
import '../../core/auth/google_auth.dart';
import '../../core/auth/token_refresh_hook.dart';
import '../../core/routing/adaptive_shell.dart'
    show kSignOutConfirmationCopy, kSignOutLabel;
import '../../shared/widgets/error_banner.dart';

const String kPendingStillCopy =
    'Your role is still pending. Ask an administrator to assign it, then check again.';
const String kPendingCheckErrorCopy =
    "We couldn't check your role. Check your connection and try again.";
const String kPendingNotAvailable = 'Not available';
const String kPendingHeading = 'Access pending';
const String kPendingBody =
    "Your account is signed in, but it doesn't have a role yet. Ask an administrator to assign your role, then check again.";
const String kPendingCopyUidLabel = 'Copy user ID';
const String kPendingCopiedCopy = 'User ID copied.';
const String kPendingUserIdLabel = 'User ID';

class PendingAccessScreen extends ConsumerStatefulWidget {
  const PendingAccessScreen({super.key, this.email, this.uid, this.onSignOut});

  final String? email;
  final String? uid;

  /// Overridable sign-out seam for tests. Defaults to the shared `signOut()`.
  final Future<void> Function()? onSignOut;

  @override
  ConsumerState<PendingAccessScreen> createState() => _PendingAccessScreenState();
}

class _PendingAccessScreenState extends ConsumerState<PendingAccessScreen> {
  bool _checking = false;
  bool _autoRan = false;
  String? _status;
  String? _error;

  @override
  void initState() {
    super.initState();
    // One automatic attempt per mount: a pending user should not have to tap
    // first, but a rebuild must never loop the server.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _autoRan) return;
      _autoRan = true;
      _check();
    });
  }

  Future<void> _check() async {
    final api = ref.read(apiClientProvider);
    final refresh = ref.read(tokenRefreshHandlerProvider);
    setState(() {
      _checking = true;
      _status = null;
      _error = null;
    });
    try {
      try {
        // Body is deliberately empty: the server decides from the Auth record.
        await api.postJson('auth/bootstrap', const <String, dynamic>{});
      } on ApiException catch (error) {
        if (!mounted) return;
        if (error.code == 'USER_EXISTS') {
          setState(() => _error = kGoogleConflictCopy);
        } else if (error.code == 'EMAIL_NOT_VERIFIED') {
          setState(() => _error = kGoogleUnverifiedCopy);
        } else if (error.statusCode >= 500) {
          setState(() => _error = kBootstrapErrorCopy);
        } else {
          setState(() => _error = kPendingCheckErrorCopy);
        }
        return;
      } on Object {
        if (mounted) setState(() => _error = kPendingCheckErrorCopy);
        return;
      }

      try {
        // Forced token refresh + roleProvider invalidation. If a role appears
        // AuthGate replaces this screen; nothing is written client-side.
        await refresh();
      } on Object {
        if (mounted) setState(() => _error = kPendingCheckErrorCopy);
        return;
      }
      if (mounted) setState(() => _status = kPendingStillCopy);
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _copyUid() async {
    final uid = widget.uid;
    if (uid == null || uid.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: uid));
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)
        ?.showSnackBar(const SnackBar(content: Text(kPendingCopiedCopy)));
  }

  Future<void> _confirmSignOut() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text(kSignOutLabel),
        content: const Text(kSignOutConfirmationCopy),
        actions: <Widget>[
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF0D47A1),
              minimumSize: const Size(48, 48),
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text(kSignOutLabel),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await (widget.onSignOut ?? signOut)();
  }

  @override
  Widget build(BuildContext context) {
    final email = widget.email;
    final uid = widget.uid;
    final emailValue = email == null || email.isEmpty ? kPendingNotAvailable : email;
    final uidValue = uid == null || uid.isEmpty ? kPendingNotAvailable : uid;

    return Scaffold(
      backgroundColor: const Color(0xFFFFFFFF),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 400),
            child: Column(
              key: const Key('pending-access-screen'),
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                const Text(
                  kPendingHeading,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, height: 1.3),
                ),
                const SizedBox(height: 16),
                const Text(
                  kPendingBody,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400, height: 1.5),
                ),
                const SizedBox(height: 24),
                Tooltip(
                  message: emailValue,
                  child: Text(
                    emailValue,
                    key: const Key('pending-access-email'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: <Widget>[
                    const Text(
                      kPendingUserIdLabel,
                      style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Tooltip(
                        message: uidValue,
                        child: Text(
                          uidValue,
                          key: const Key('pending-access-uid'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
                        ),
                      ),
                    ),
                    Semantics(
                      label: kPendingCopyUidLabel,
                      button: true,
                      child: IconButton(
                        key: const Key('pending-access-copy-uid'),
                        tooltip: kPendingCopyUidLabel,
                        icon: const Icon(Icons.copy_outlined),
                        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                        onPressed: uid == null || uid.isEmpty ? null : _copyUid,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 24),
                if (_status != null) ...<Widget>[
                  Text(
                    _status!,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400, height: 1.5),
                  ),
                  const SizedBox(height: 16),
                ],
                if (_error != null) ...<Widget>[
                  ErrorBanner(message: _error),
                  const SizedBox(height: 16),
                ],
                if (_checking)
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
                    key: const Key('pending-access-check-again'),
                    onPressed: _checking ? null : _check,
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF0D47A1),
                      disabledBackgroundColor: const Color(0xFFE8F0FE),
                    ),
                    child: const Text(
                      'Check again',
                      style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  height: 48,
                  child: TextButton.icon(
                    key: const Key('pending-access-sign-out'),
                    onPressed: _confirmSignOut,
                    style: TextButton.styleFrom(
                      foregroundColor: const Color(0xFFB3261E),
                    ),
                    icon: const Icon(Icons.logout),
                    label: const Text(
                      kSignOutLabel,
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
