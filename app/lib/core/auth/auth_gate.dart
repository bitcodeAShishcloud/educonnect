// Top-level auth gate (AUTH-01/02, D-02).
// Exactly three terminal auth states: unknown, signedOut, signedIn. Role
// resolution pending is folded into the loading state so the 40dp indicator
// covers Firebase bootstrap and claim decoding; a signed-in user whose role is
// RESOLVED to null gets the terminal PendingAccessScreen (never an endless
// spinner). The signed-in branch delegates to RoleRouter.
// Notification lifecycle: desktop starts its event listener on sign-in (no
// permission gesture needed); FCM permission/token registration belongs ONLY to
// the dedicated button. Sign-out removes the exact remembered token/listener.
import 'dart:async' show unawaited;

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/notifications/notification_service.dart';
import '../../core/routing/app_router.dart';
import '../../features/auth/pending_access_screen.dart';
import '../../features/auth/sign_in_screen.dart';
import 'auth_providers.dart';
import 'google_auth.dart';

enum AuthStatus { unknown, signedOut, signedIn }

/// What the gate renders. Pure so the no-role routing is unit-testable
/// without Firebase.
enum AuthSurface { loading, signIn, pendingAccess, dashboard }

AuthSurface authSurfaceFor({
  required bool authLoading,
  required bool signedIn,
  required bool roleLoading,
  required String? role,
}) {
  if (authLoading) return AuthSurface.loading;
  if (!signedIn) return AuthSurface.signIn;
  if (roleLoading) return AuthSurface.loading;
  if (role == null) return AuthSurface.pendingAccess;
  return AuthSurface.dashboard;
}

AuthStatus _statusOf(AsyncValue<User?> auth) {
  if (auth.isLoading || auth.hasError) return AuthStatus.unknown;
  return auth.value == null ? AuthStatus.signedOut : AuthStatus.signedIn;
}

Widget _pending() {
  return const Scaffold(
    body: Center(
      child: SizedBox(
        width: 40,
        height: 40,
        child: CircularProgressIndicator(),
      ),
    ),
  );
}

class AuthGate extends ConsumerWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authStateProvider);
    final role = ref.watch(roleProvider);

    // Token lifecycle follows auth transitions, not UI rebuilds. The exact
    // presenting token is removed on sign-out (and on account switch) using the
    // uid captured from the previous stream value — never by clearing the array
    // (NOTIF-02, T-03-08). A repeated value for the same uid is a no-op. Only
    // the permission-free desktop listener may start here (WR-01).
    ref.listen<AsyncValue<User?>>(authStateProvider, (previous, next) {
      final previousUser = previous?.value;
      final user = next.value;
      if (user == null) {
        if (previousUser != null) {
          unawaited(notificationService.unregister(previousUser.uid));
        }
        // A pending Google credential must never survive sign-out/switch.
        ref.read(pendingGoogleLinkProvider.notifier).clearAll();
        return;
      }
      if (previousUser?.uid == user.uid) return;
      if (previousUser != null) {
        unawaited(notificationService.unregister(previousUser.uid));
      }
      // No FCM register() here: iOS 16.4+ Home-Screen web push needs a dedicated
      // user gesture, so permission is requested only from the
      // EnableNotificationsButton. Desktop needs no prompt, so its Firestore
      // listener starts here via the permission-free seam (WR-01, A7/T-03-09).
      unawaited(notificationService.startDesktopListener(user.uid));
    });

    // Everyone-topic membership follows the resolved role (10-03, A-10-05):
    // students and teachers join the 'announcements-all' topic, admins leave
    // it (and the server route refuses an admin subscribe regardless). The
    // same callback gates the desktop global-announcements listener, so an
    // admin desktop never receives the everyone surface; a null role
    // (signed out or still resolving) closes both. On Web the sync is skipped
    // until a token exists and re-runs after registration/rotation (CR-01);
    // failures are swallowed inside the helper (A-10-09) and never break
    // sign-in.
    ref.listen<AsyncValue<String?>>(roleProvider, (previous, next) {
      final role = next.value;
      notificationService
          .setAnnouncementsEnabled(role == 'student' || role == 'teacher');
      if (ref.read(authStateProvider).value != null) {
        unawaited(notificationService.syncTopicMembership());
      }
    });

    final status = _statusOf(auth);
    final surface = authSurfaceFor(
      authLoading: status == AuthStatus.unknown,
      signedIn: status == AuthStatus.signedIn,
      roleLoading: role.isLoading,
      role: role.value,
    );
    final user = auth.value;

    final Widget content = switch (surface) {
      AuthSurface.loading => _pending(),
      AuthSurface.signIn => const SignInScreen(),
      // Signed in but no role: terminal, actionable, never a bare spinner.
      AuthSurface.pendingAccess => PendingAccessScreen(
          email: user?.email,
          uid: user?.uid,
        ),
      AuthSurface.dashboard => RoleRouter(role: role.value),
    };

    // The one-shot conflict-link confirmation appears on whatever surface is
    // current after the existing-method sign-in (usually a dashboard).
    return GoogleLinkMessageListener(child: content);
  }
}
