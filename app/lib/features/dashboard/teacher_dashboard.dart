// Teacher role dashboard (AUTH-02, D-02, D-09).
// Distinct widget, adaptive across phone/tablet/desktop. Role identity is
// carried by content and labels, never by a different color scheme.
import 'package:flutter/material.dart';

import '../../shared/widgets/empty_state.dart';

class TeacherDashboard extends StatelessWidget {
  const TeacherDashboard({super.key});

  static const String roleLabel = 'Teacher';

  @override
  Widget build(BuildContext context) {
    final destinations = <NavigationDestination>[
      const NavigationDestination(
        icon: Icon(Icons.videocam_off_outlined),
        selectedIcon: Icon(Icons.videocam),
        label: 'Meetings',
      ),
      const NavigationDestination(
        icon: Icon(Icons.quiz_outlined),
        selectedIcon: Icon(Icons.quiz),
        label: 'Exams',
      ),
      const NavigationDestination(
        icon: Icon(Icons.class_outlined),
        selectedIcon: Icon(Icons.class_),
        label: 'Classes',
      ),
    ];

    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final title = Text(
          roleLabel,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        );
        final body = Container(
          padding: const EdgeInsets.all(24),
          child: const EmptyState(),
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
                Expanded(child: body),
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
