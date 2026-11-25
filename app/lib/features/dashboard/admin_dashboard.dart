// Admin role dashboard (AUTH-02, D-02, D-09).
// Distinct widget, desktop/web-first rail. Labels and destinations only —
// all privileged counts and actions stay server-side until Phase 4.
import 'package:flutter/material.dart';

import '../../shared/widgets/empty_state.dart';

class AdminDashboard extends StatelessWidget {
  const AdminDashboard({super.key});

  static const String roleLabel = 'Admin';

  @override
  Widget build(BuildContext context) {
    final destinations = <NavigationDestination>[
      const NavigationDestination(
        icon: Icon(Icons.people_outline),
        selectedIcon: Icon(Icons.people),
        label: 'Users',
      ),
      const NavigationDestination(
        icon: Icon(Icons.class_outlined),
        selectedIcon: Icon(Icons.class_),
        label: 'Classes',
      ),
      const NavigationDestination(
        icon: Icon(Icons.inventory_2_outlined),
        selectedIcon: Icon(Icons.inventory_2),
        label: 'Products',
      ),
      const NavigationDestination(
        icon: Icon(Icons.monitoring_outlined),
        selectedIcon: Icon(Icons.monitoring),
        label: 'Overview',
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
          padding: const EdgeInsets.all(32),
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
