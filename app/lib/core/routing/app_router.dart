// Role router (AUTH-02/04, D-02, D-08/A-RESEARCH-A8).
// A plain role branch — no router dependency. The role comes ONLY
// from the signed claim (passed by AuthGate, or read from roleProvider).
// Each of the three role branches is wrapped by the shared AdaptiveShell with
// its own destination list: no cross-role destination is ever constructed.
// An unknown/missing role resolves to a safe view with no privileged nav.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/dashboard/admin_dashboard.dart';
import '../../features/dashboard/student_dashboard.dart';
import '../../features/dashboard/teacher_dashboard.dart';
import '../auth/auth_providers.dart';
import 'adaptive_shell.dart';
import 'section_provider.dart';

// Role-appropriate destinations. The verbatim three-role allow-list is the only
// source of role identity; these lists contain no cross-role entry.
const List<AdaptiveDestination> kStudentDestinations = <AdaptiveDestination>[
  AdaptiveDestination(
    label: 'Classes',
    icon: Icons.school_outlined,
    selectedIcon: Icons.school,
  ),
  AdaptiveDestination(
    label: 'Meetings',
    icon: Icons.videocam_off_outlined,
    selectedIcon: Icons.videocam,
  ),
  AdaptiveDestination(
    label: 'Exams',
    icon: Icons.assignment_outlined,
    selectedIcon: Icons.assignment,
  ),
];

const List<AdaptiveDestination> kTeacherDestinations = <AdaptiveDestination>[
  AdaptiveDestination(
    label: 'Meetings',
    icon: Icons.videocam_off_outlined,
    selectedIcon: Icons.videocam,
  ),
  AdaptiveDestination(
    label: 'Exams',
    icon: Icons.quiz_outlined,
    selectedIcon: Icons.quiz,
  ),
  AdaptiveDestination(
    label: 'Classes',
    icon: Icons.class_outlined,
    selectedIcon: Icons.class_,
  ),
];

const List<AdaptiveDestination> kAdminDestinations = <AdaptiveDestination>[
  AdaptiveDestination(
    label: 'Users',
    icon: Icons.people_outline,
    selectedIcon: Icons.people,
  ),
  AdaptiveDestination(
    label: 'Classes',
    icon: Icons.class_outlined,
    selectedIcon: Icons.class_,
  ),
  AdaptiveDestination(
    label: 'Products',
    icon: Icons.inventory_2_outlined,
    selectedIcon: Icons.inventory_2,
  ),
  AdaptiveDestination(
    label: 'Overview',
    icon: Icons.insights_outlined,
    selectedIcon: Icons.insights,
  ),
];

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

  Widget _destinationFor(WidgetRef ref, String? value) {
    // UX-only section selection (T-04-04): the index picks a body, never a
    // privilege. Claims refresh still rebuilds this role branch (D-06).
    void onSectionChanged(int index) =>
        ref.read(roleSectionProvider.notifier).state = index;

    switch (value) {
      case 'admin':
        return AdaptiveShell(
          title: AdminDashboard.roleLabel,
          destinations: kAdminDestinations,
          onSectionChanged: onSectionChanged,
          bodyBuilder: (context, multiPane) =>
              AdminDashboard(multiPane: multiPane),
        );
      case 'teacher':
        return AdaptiveShell(
          title: TeacherDashboard.roleLabel,
          destinations: kTeacherDestinations,
          onSectionChanged: onSectionChanged,
          bodyBuilder: (context, multiPane) =>
              TeacherDashboard(multiPane: multiPane),
        );
      case 'student':
        return AdaptiveShell(
          title: 'Student · $value',
          destinations: kStudentDestinations,
          onSectionChanged: onSectionChanged,
          bodyBuilder: (context, multiPane) => StudentDashboard(
            // The matching case already identifies this role; `value` stays
            // nullable because the accept-list is matched by equality.
            role: 'student',
            multiPane: multiPane,
          ),
        );
      default:
        return const NoRoleView();
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Fall back to the provider only when the gate did not pass a role.
    final resolved = role ?? ref.watch(roleProvider).value;

    // No navigation stack in Phase 3: rebuild the destination directly from the
    // current role so a forced claims refresh actually swaps the role shell.
    // A nested Navigator caches its initial route via onGenerateRoute and would
    // keep showing the previous role's dashboard after a promotion/demotion.
    return _destinationFor(ref, resolved);
  }
}
