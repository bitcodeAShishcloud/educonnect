// Foreground claims-refresh observer (AUTH-03, D-04, T-03-06).
//
// Custom claims live inside the Firebase ID token, not in the Auth profile.
// When an admin changes a role, the client's cached token still carries the old
// claim. Phase 2 has no metadata-refresh channel, so the client drives the
// propagation itself: on every OS resume it forces a fresh ID token through the
// single `refreshRole` seam, which invalidates `roleProvider` so AuthGate
// re-routes without a sign-out (Pitfall 1, research Pattern 2, assumption A2).
//
// Phase 6 adds the permission projection: `users/{uid}.permissions` lives in
// Firestore, not in the token, so the resume observer also invalidates
// `callerProvider` to pick up a grant or revoke (T-06-11).
//
// Trust rules enforced here:
//   * only AppLifecycleState.resumed is a trigger — no polling, no timer;
//   * the observer never ends the session and never persists a decoded role;
//   * the role itself is re-decoded by auth_providers.dart from the forced
//     token, so no stale value survives a refresh.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../permissions/caller_provider.dart';
import 'token_refresh_hook.dart';

/// Mount above [AuthGate] (see main.dart) so the observer lives for the whole
/// app lifetime, including the signed-out state.
class ClaimsRefreshObserver extends ConsumerStatefulWidget {
  const ClaimsRefreshObserver({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<ClaimsRefreshObserver> createState() =>
      _ClaimsRefreshObserverState();
}

class _ClaimsRefreshObserverState extends ConsumerState<ClaimsRefreshObserver>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Only a return to the foreground triggers the forced refresh. Every other
    // lifecycle transition is intentionally a no-op.
    if (state != AppLifecycleState.resumed) return;

    // The handler provider is the one force-refresh seam from plan 03-01: it
    // calls getIdToken(true) and invalidates roleProvider. Fire-and-forget is
    // safe — the provider rebuild is driven by Riverpod, not by this callback.
    // If a second resume arrives while one is in flight, the last completed
    // refresh wins (assumption A-AUTH-03).
    ref.read(tokenRefreshHandlerProvider)();
    // Permissions are not claims: a resume must re-read the server projection
    // so a grant or revoke is visible without a restart.
    ref.invalidate(callerProvider);
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
