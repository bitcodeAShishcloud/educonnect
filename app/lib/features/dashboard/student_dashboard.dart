// Student role dashboard (AUTH-02, D-09) — mobile-first content body.
// Navigation is owned by the shared AdaptiveShell wired in app_router.dart;
// keeping this widget content-only avoids two competing navigation surfaces.
// Data views arrive in Phase 4; until then the shared empty-state copy is shown.
import 'package:flutter/material.dart';

import '../../shared/widgets/empty_state.dart';

class StudentDashboard extends StatelessWidget {
  /// The role decoded from the signed claim. Display/accessibility only — never
  /// an authorization input.
  const StudentDashboard({
    super.key,
    this.role = 'student',
    this.multiPane = false,
  });

  final String role;

  /// True at the 840dp expanded breakpoint supplied by AdaptiveShell.
  final bool multiPane;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Student dashboard for $role',
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: multiPane
            ? Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: const <Widget>[
                  Expanded(child: EmptyState()),
                  SizedBox(width: 32),
                  Expanded(child: EmptyState()),
                ],
              )
            : const EmptyState(),
      ),
    );
  }
}
