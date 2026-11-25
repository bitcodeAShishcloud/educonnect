// Admin role dashboard (AUTH-02, D-02, D-09) — desktop/web-first content body.
// The wide monitoring layout is enabled at the 840dp expanded breakpoint by
// AdaptiveShell; navigation lives in app_router.dart. Privileged counts and
// actions stay server-side until Phase 4.
import 'package:flutter/material.dart';

import '../../shared/widgets/empty_state.dart';

class AdminDashboard extends StatelessWidget {
  const AdminDashboard({super.key, this.multiPane = false});

  static const String roleLabel = 'Admin';

  /// True at the 840dp expanded breakpoint supplied by AdaptiveShell.
  final bool multiPane;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(32),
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
