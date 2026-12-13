// Top-level auth gate (AUTH-01/02, D-02).
// Exactly three terminal states: unknown, signedOut, signedIn. Role resolution
// pending is folded into `unknown` so the 40dp indicator covers both Firebase
// bootstrap and claim decoding. The signed-in branch delegates to RoleRouter.
// Notification lifecycle: desktop starts its event listener on sign-in (no
// permission gesture needed); FCM permission/token registration belongs ONLY to
// the dedicated button. Sign-out removes the exact remembered token/listener.
import 'dart:async' show unawaited;

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_providers.dart';
import '../../core/notifications/announcement_topic.dart';
import '../../core/notifications/notification_service.dart';
import '../../core/routing/app_router.dart';
import '../../features/auth/sign_in_screen.dart';
import 'auth_providers.dart';

enum AuthStatus { unknown, signedOut, signedIn }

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
    // (signed out or still resolving) closes both. Failures are swallowed
    // inside the helper (A-10-09) and never break sign-in.
    ref.listen<AsyncValue<String?>>(roleProvider, (previous, next) {
      final role = next.value;
      notificationService
          .setAnnouncementsEnabled(role == 'student' || role == 'teacher');
      if (ref.read(authStateProvider).value != null) {
        unawaited(syncAnnouncementTopic(
          subscribe: role == 'student' || role == 'teacher',
          api: ref.read(apiClientProvider),
        ));
      }
    });

    switch (_statusOf(auth)) {
      case AuthStatus.unknown:
        return _pending();
      case AuthStatus.signedOut:
        return const SignInScreen();
      case AuthStatus.signedIn:
        // Signed in but claim still resolving: stay in the safe pending state
        // rather than guessing a role or flashing another role's view.
        final resolved = role.value;
        if (resolved == null) return _pending();
        return RoleRouter(role: resolved);
    }
  }
}
