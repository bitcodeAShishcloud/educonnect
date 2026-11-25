// Teacher role dashboard (AUTH-02, D-02, D-09) — content body.
// Adaptive navigation is provided by the shared AdaptiveShell in app_router.dart.
// Role identity is carried by content and labels, never by a different palette.
import 'package:flutter/material.dart';

import '../../shared/widgets/empty_state.dart';

class TeacherDashboard extends StatelessWidget {
  const TeacherDashboard({super.key, this.multiPane = false});

  static const String roleLabel = 'Teacher';

  /// True at the 840dp expanded breakpoint supplied by AdaptiveShell.
  final bool multiPane;

  @override
  Widget build(BuildContext context) {
    return Padding(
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
    );
  }
}
