// Auth state and role resolution (AUTH-01/02/03, D-01).
// The client decodes a signed Firebase claim and renders UX. It NEVER decides
// what a role may do — Firestore Rules and requireRole() remain the authority.
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../notifications/announcement_topic.dart';
import 'google_auth.dart';

/// Verbatim allow-list from functions/src/middleware.js:10.
/// No fourth role value is introduced on the client.
const Set<String> allowedRoles = <String>{'admin', 'teacher', 'student'};

/// The Firebase auth stream. `null` means signed out; an error/unknown state is
/// handled by AuthGate as `unknown`, never as a privileged branch.
final StreamProvider<User?> authStateProvider = StreamProvider<User?>((ref) {
  return FirebaseAuth.instance.authStateChanges();
});

/// Single UI-facing logout path (AUTH-01, NOTIF-02).
///
/// Signing out here emits the null user on [authStateProvider]; `AuthGate`'s
/// listener reacts to that transition and calls
/// `notificationService.unregister(previousUid)`, which removes exactly the
/// remembered FCM token. The shell therefore must go through this seam rather
/// than clearing local state itself — the token removal is auth-event-driven.
Future<void> signOut() async {
  // Leave the everyone topic while the session (and its ID token) is still
  // valid — on Web the unsubscribe rides the authenticated subscribe route,
  // so it must precede FirebaseAuth sign-out (10-03, Pitfall 1). The helper
  // never throws, so sign-out always proceeds.
  await syncAnnouncementTopic(subscribe: false);
  await FirebaseAuth.instance.signOut();
  // Best-effort local Google session clear on native; a no-op on web/desktop
  // and it never throws, so EduConnect sign-out always succeeds.
  await clearGoogleSession();
}

/// Last successfully decoded role, retained across provider invalidations so a
/// transient token-read failure cannot strand a signed-in user with no role.
/// UX only: Firestore Rules and requireRole() still authorize from the signed
/// claim, so a cached client role never grants access (WR-03).
String? _lastResolvedRole;

/// Resolve the role claim from the cached ID-token result. The ONLY forced
/// network refresh is in refreshRole(); a second forced fetch here made an
/// offline/transient failure drop a validly signed-in user to no role (WR-03).
/// Unknown/missing/non-string claims fail closed to `null`; a transient read
/// failure keeps the last validly decoded role instead of hanging in pending.
Future<String?> _resolveRole() async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) {
    _lastResolvedRole = null;
    return null;
  }
  try {
    final result = await user.getIdTokenResult(); // cached, non-forced
    final Object? claim = result.claims?['role'];
    if (claim is String && allowedRoles.contains(claim)) {
      _lastResolvedRole = claim;
      return claim;
    }
    // The read succeeded: honour the signed claim even when it carries no role.
    _lastResolvedRole = null;
    return null;
  } on Object {
    // Transient failure: keep the last valid role rather than dropping to a
    // perpetual pending state. Authorization stays server-enforced.
    return _lastResolvedRole;
  }
}

/// Rebuildable role state. Watches auth so a sign-out drops the role, and
/// re-resolves from the cached token on every rebuild; refreshRole() is the
/// only forced-refresh trigger.
final FutureProvider<String?> roleProvider = FutureProvider<String?>((ref) {
  ref.watch(authStateProvider);
  return _resolveRole();
});

/// Single refresh seam for plan 03-02: a foreground observer and the
/// `tokenRefreshRequired: true` response hook both call this method.
/// Forces `getIdToken(true)` exactly once, then invalidates the role provider
/// so the gate re-routes with no manual sign-out. The role is never cached to
/// disk; `_resolveRole()` reads the now-current cached token.
///
/// In-flight rule (A-AUTH-03): every call invalidates after its own forced
/// fetch resolves, so the last refresh to COMPLETE determines the final role.
/// A failed refresh still invalidates, which re-decodes the current cached
/// token rather than leaving an obsolete privileged value on screen (WR-03).
Future<void> refreshRole(Ref ref) async {
  final user = FirebaseAuth.instance.currentUser;
  if (user != null) {
    try {
      await user.getIdToken(true); // force refresh of the signed claim
    } on Object {
      // Still invalidate: a failed refresh must leave a stale privileged role.
    }
  }
  ref.invalidate(roleProvider);
}
