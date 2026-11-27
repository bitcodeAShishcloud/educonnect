// Teacher role dashboard (AUTH-02, D-02, D-09) — content body.
// Adaptive navigation is provided by the shared AdaptiveShell in app_router.dart.
// The section index is UX-only (T-04-04); every write still verifies ownership
// from the token in the service. No notification-center surface is introduced
// (A-UI-NOTIF-CENTER); the Exams section stays a placeholder until Plan 07.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/routing/section_provider.dart';
import '../../features/teacher/meetings_screen.dart';
import '../../features/teacher/roster_screen.dart';
import '../../shared/widgets/empty_state.dart';

/// Positions in the verbatim kTeacherDestinations allow-list in app_router.dart.
const int kTeacherMeetingsSection = 0;
const int kTeacherExamsSection = 1;
const int kTeacherClassesSection = 2;

const List<String> kTeacherSectionHeadings = <String>[
  'Meetings',
  'Exams',
  'Classes',
];

class TeacherDashboard extends ConsumerWidget {
  const TeacherDashboard({super.key, this.multiPane = false});

  static const String roleLabel = 'Teacher';

  /// True at the 840dp expanded breakpoint supplied by AdaptiveShell.
  final bool multiPane;

  Widget _bodyFor(BuildContext context, int section) {
    if (section == kTeacherMeetingsSection) return const MeetingsScreen();
    if (section == kTeacherClassesSection) return const RosterScreen();

    final index = section >= 0 && section < kTeacherSectionHeadings.length
        ? section
        : kTeacherMeetingsSection;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          kTeacherSectionHeadings[index],
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        const EmptyState(),
      ],
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final section = ref.watch(roleSectionProvider);
    final body = _bodyFor(context, section);
    return Padding(
      padding: const EdgeInsets.all(24),
      child: multiPane
          ? Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Expanded(child: body),
                const SizedBox(width: 32),
                const Expanded(child: EmptyState()),
              ],
            )
          : body,
    );
  }
}
