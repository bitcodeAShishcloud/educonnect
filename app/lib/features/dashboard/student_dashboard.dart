// Student role dashboard (first vertical slice of AUTH-02).
// A real standalone widget, not a re-skinned shared shell. Data views arrive
// in Phase 4; until then the shared empty-state copy is shown (D-09).
import 'package:flutter/material.dart';

import '../../shared/widgets/empty_state.dart';

class StudentDashboard extends StatelessWidget {
  /// The role decoded from the signed claim. Display only — never authority.
  final String role;

  const StudentDashboard({super.key, this.role = 'student'});

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final destinations = <NavigationDestination>[
          const NavigationDestination(
            icon: Icon(Icons.school_outlined),
            selectedIcon: Icon(Icons.school),
            label: 'Classes',
          ),
          const NavigationDestination(
            icon: Icon(Icons.videocam_off_outlined),
            selectedIcon: Icon(Icons.videocam),
            label: 'Meetings',
          ),
          const NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment),
            label: 'Exams',
          ),
        ];

        const body = EmptyState();

        final title = Text(
          'Student · $role',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        );

        if (constraints.maxWidth >= 600) {
          return Scaffold(
            appBar: AppBar(title: title),
            body: Row(
              children: <Widget>[
                NavigationRail(
                  selectedIndex: 0,
                  onDestinationSelected: (_) {},
                  labelType: NavigationRailLabelType.all,
                  destinations: destinations
                      .map(
                        (d) => NavigationRailDestination(
                          icon: d.icon,
                          selectedIcon: d.selectedIcon ?? d.icon,
                          label: d.label,
                        ),
                      )
                      .toList(),
                ),
                const VerticalDivider(width: 1),
                const Expanded(child: body),
              ],
            ),
          );
        }

        return Scaffold(
          appBar: AppBar(title: title),
          bottomNavigationBar: NavigationBar(
            selectedIndex: 0,
            onDestinationSelected: (_) {},
            destinations: destinations,
          ),
          body: body,
        );
      },
    );
  }
}
