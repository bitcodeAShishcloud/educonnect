// Student role dashboard (AUTH-02, D-09) — mobile-first content body.
// Navigation is owned by the shared AdaptiveShell wired in app_router.dart;
// keeping this widget content-only avoids two competing navigation surfaces.
// Data views arrive in Phase 4; until then the shared empty-state copy is shown.
// 03-03 hosts the dedicated iOS permission control and its non-blocking note
// here (student-only; no notification center, no second navigation surface).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/auth_providers.dart';
import '../../core/notifications/notification_service.dart';
import '../../features/auth/enable_notifications_button.dart';
import '../../shared/widgets/empty_state.dart';
import '../../shared/widgets/permission_note.dart';

class StudentDashboard extends ConsumerStatefulWidget {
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
  ConsumerState<StudentDashboard> createState() => _StudentDashboardState();
}

class _StudentDashboardState extends ConsumerState<StudentDashboard> {
  /// null = no attempt yet; true = token registered; false = denied/unavailable.
  bool? _permissionGranted;

  @override
  Widget build(BuildContext context) {
    final uid = ref.watch(authStateProvider).value?.uid;
    final content = widget.multiPane
        ? Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: const <Widget>[
              Expanded(child: EmptyState()),
              SizedBox(width: 32),
              Expanded(child: EmptyState()),
            ],
          )
        : const EmptyState();

    return Semantics(
      label: 'Student dashboard for ${widget.role}',
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (uid != null)
              EnableNotificationsButton(
                uid: uid,
                onResult: (granted) {
                  if (!mounted) return;
                  setState(() => _permissionGranted = granted);
                },
              ),
            const SizedBox(height: 8),
            PermissionNote(
              denied: _permissionGranted == false,
              unavailable: !notificationService.isSupported,
            ),
            const SizedBox(height: 24),
            Expanded(child: content),
          ],
        ),
      ),
    );
  }
}
