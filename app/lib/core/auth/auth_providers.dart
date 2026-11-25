// Auth state and role resolution (AUTH-01/02/03, D-01).
// The client decodes a signed Firebase claim and renders UX. It NEVER decides
// what a role may do — Firestore Rules and requireRole() remain the authority.
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Verbatim allow-list from functions/src/middleware.js:10.
/// No fourth role value is introduced on the client.
const Set<String> allowedRoles = <String>{'admin', 'teacher', 'student'};

/// The Firebase auth stream. `null` means signed out; an error/unknown state is
/// handled by AuthGate as `unknown`, never as a privileged branch.
final StreamProvider<User?> authStateProvider = StreamProvider<User?>((ref) {
  return FirebaseAuth.instance.authStateChanges();
});

/// Resolve the role claim from a forced ID-token result.
/// Unknown/missing/non-string claims fail closed to `null` (no role).
Future<String?> _resolveRole() async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) return null;
  try {
    final result = await user.getIdTokenResult(true); // forced refresh
    final Object? claim = result.claims?['role'];
    if (claim is String && allowedRoles.contains(claim)) return claim;
  } on Object {
    // A token/claim failure must never fabricate a privileged role.
    return null;
  }
  return null;
}

/// Rebuildable role state. Watches auth so a sign-out drops the role, and
/// re-resolves with a forced refresh on every rebuild.
final FutureProvider<String?> roleProvider = FutureProvider<String?>((ref) {
  ref.watch(authStateProvider);
  return _resolveRole();
});

/// Single refresh seam for plan 03-02: a foreground observer and the
/// `tokenRefreshRequired: true` response hook both call this method.
/// Forces `getIdToken(true)`, then invalidates the role provider so the gate
/// re-routes with no manual sign-out. The role is never cached to disk.
///
/// In-flight rule (A-AUTH-03): every call invalidates after its own forced
/// fetch resolves, so the last refresh to COMPLETE determines the final role;
/// no decoded value is retained between refreshes. A failed refresh still
/// invalidates, which re-decodes from the current (possibly rolled-back) token
/// rather than leaving a stale privileged value on screen.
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
