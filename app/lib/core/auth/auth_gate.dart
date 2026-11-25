// Top-level auth gate (AUTH-01/02, D-02).
// Exactly three terminal states: unknown, signedOut, signedIn. Role resolution
// pending is folded into `unknown` so the 40dp indicator covers both Firebase
// bootstrap and claim decoding.
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/sign_in_screen.dart';
import '../../features/dashboard/student_dashboard.dart';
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
        // Tracer slice: this is the only dashboard that exists until Task 2,
        // which wires the plain Navigator RoleRouter into this branch.
        return StudentDashboard(role: resolved);
    }
  }
}
