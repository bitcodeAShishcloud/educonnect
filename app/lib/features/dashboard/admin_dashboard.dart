// Admin role dashboard (AUTH-02, D-02, D-09, ADMIN-04) — desktop/web-first body.
// The wide monitoring layout is enabled at the 840dp expanded breakpoint by
// AdaptiveShell; navigation lives in app_router.dart. The selected destination
// index chooses the body only: Overview renders the Plan 01 metric cards while
// Users/Classes/Products keep the shared EmptyState until their own plans land.
// Privileged counts and actions stay server-side (D-06, T-04-04).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/routing/section_provider.dart';
import '../../features/admin/classes_screen.dart';
import '../../features/admin/overview_screen.dart';
import '../../features/admin/products_screen.dart';
import '../../features/admin/users_screen.dart';
import '../../shared/widgets/empty_state.dart';

/// Position of Overview in the verbatim admin destination allow-list.
const int kAdminOverviewSection = 3;

/// Position of the Users destination (04-03 replaces the Plan 02 placeholder).
const int kAdminUsersSection = 0;

/// Position of the Classes destination (04-03 replaces the Plan 02 placeholder).
const int kAdminClassesSection = 1;

/// Position of the Products destination (04-04 replaces the Plan 02 placeholder).
const int kAdminProductsSection = 2;

/// Mirrors the labels of kAdminDestinations in app_router.dart. Kept local to
/// avoid a circular import: the router already owns this dashboard.
const List<String> kAdminSectionHeadings = <String>[
  'Users',
  'Classes',
  'Products',
  'Overview',
];

class AdminDashboard extends ConsumerWidget {
  const AdminDashboard({super.key, this.multiPane = false});

  static const String roleLabel = 'Admin';

  /// True at the 840dp expanded breakpoint supplied by AdaptiveShell.
  final bool multiPane;

  Widget _bodyFor(BuildContext context, int section) {
    if (section == kAdminOverviewSection) return const OverviewScreen();
    if (section == kAdminUsersSection) return const UsersScreen();
    if (section == kAdminClassesSection) return const ClassesScreen();
    if (section == kAdminProductsSection) return const ProductsScreen();

    final index = section < 0 || section >= kAdminSectionHeadings.length
        ? 0
        : section;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          kAdminSectionHeadings[index],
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
      padding: const EdgeInsets.all(32),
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
