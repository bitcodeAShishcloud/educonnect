// Role router (AUTH-02, D-02, D-08/A-RESEARCH-A8).
// A plain Navigator branch — no go_router dependency. The role comes ONLY
// from the signed claim (passed by AuthGate, or read from roleProvider).
// An unknown/missing role resolves to a safe view with no privileged nav.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/dashboard/admin_dashboard.dart';
import '../../features/dashboard/student_dashboard.dart';
import '../../features/dashboard/teacher_dashboard.dart';
import '../auth/auth_providers.dart';

/// No-role fallback: renders no privileged destination and no dashboard.
class NoRoleView extends StatelessWidget {
  const NoRoleView({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'EduConnect',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'Your account does not have a role yet. Ask an administrator to assign one.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
          ),
        ),
      ),
    );
  }
}

class RoleRouter extends ConsumerWidget {
  /// Decoded claim supplied by AuthGate. When omitted, read the provider.
  final String? role;

  const RoleRouter({super.key, this.role});

  Widget _destinationFor(String? value) {
    switch (value) {
      case 'admin':
        return const AdminDashboard();
      case 'teacher':
        return const TeacherDashboard();
      case 'student':
        return const StudentDashboard();
      default:
        return const NoRoleView();
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Fall back to the provider only when the gate did not pass a role.
    final resolved = role ?? ref.watch(roleProvider).value;

    return Navigator(
      onGenerateRoute: (_) => MaterialPageRoute<void>(
        builder: (_) => _destinationFor(resolved),
      ),
    );
  }
}
