// Admin Overview monitoring surface (ADMIN-04, A-05). Exactly three numeric
// cards — a zero renders 0, never an empty state. A failed fetch renders the
// canonical copy with Retry, never a blank or stale privileged view (T-04-05).
// Extends the shared ErrorBanner and the approved AppTheme; no new palette.
//
// Phase 6 adds the "Admin tools" section: two navigation tiles that push
// full-screen routes on the root navigator. The shell's selected section is
// never touched, so Back returns to Overview exactly where it was.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import 'all_results_screen.dart';
import 'announcements_screen.dart';
import 'audit_log_screen.dart';
import 'on_behalf_screen.dart';
import 'permissions_screen.dart';

/// Verbatim UI-SPEC generic load-failure copy.
const String kAdminDashboardErrorCopy =
    "We couldn't load this. Check your connection and try again.";

class OverviewScreen extends ConsumerWidget {
  const OverviewScreen({super.key});

  void _push(BuildContext context, Widget screen) {
    Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute<void>(builder: (_) => screen),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(adminDashboardProvider);
    return async.when(
      loading: () => const Center(
        child: SizedBox(
          width: 40,
          height: 40,
          child: CircularProgressIndicator(),
        ),
      ),
      error: (_, __) => Center(
        child: Padding(
          padding: const EdgeInsets.all(AppTheme.spaceLg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const ErrorBanner(message: kAdminDashboardErrorCopy),
              const SizedBox(height: AppTheme.spaceMd),
              TextButton(
                onPressed: () => ref.invalidate(adminDashboardProvider),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      ),
      data: (counts) => SingleChildScrollView(
        child: Container(
          color: AppTheme.container,
          padding: const EdgeInsets.all(AppTheme.spaceXl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Wrap(
                spacing: AppTheme.spaceMd,
                runSpacing: AppTheme.spaceMd,
                children: <Widget>[
                  MetricCard(label: 'Total users', value: counts.users),
                  MetricCard(label: 'Total meetings', value: counts.meetings),
                  MetricCard(label: 'Total exams', value: counts.exams),
                ],
              ),
              const SizedBox(height: AppTheme.spaceXl),
              Text(
                'Admin tools',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: AppTheme.spaceMd),
              AdminToolTile(
                key: const Key('admin-tools-permissions'),
                icon: Icons.admin_panel_settings_outlined,
                title: 'Teacher permissions',
                subtitle:
                    'Allow or block scheduling and exam creation for each teacher.',
                onTap: () => _push(context, const PermissionsScreen()),
              ),
              const SizedBox(height: AppTheme.spaceSm),
              AdminToolTile(
                key: const Key('admin-tools-on-behalf'),
                icon: Icons.switch_account_outlined,
                title: 'Act on behalf',
                subtitle: "Take a teacher's actions with full attribution.",
                onTap: () => _push(context, const OnBehalfScreen()),
              ),
              const SizedBox(height: AppTheme.spaceSm),
              AdminToolTile(
                key: const Key('admin-tools-results'),
                icon: Icons.assessment_outlined,
                title: 'All results',
                subtitle: "Review every teacher's submissions and results.",
                onTap: () => _push(context, const AllResultsScreen()),
              ),
              const SizedBox(height: AppTheme.spaceSm),
              AdminToolTile(
                key: const Key('admin-tools-audit'),
                icon: Icons.receipt_long_outlined,
                title: 'Audit log',
                subtitle: 'Review every privileged admin action.',
                onTap: () => _push(context, const AuditLogScreen()),
              ),
              const SizedBox(height: AppTheme.spaceSm),
              AdminToolTile(
                key: const Key('admin-tools-announcements'),
                icon: Icons.campaign_outlined,
                title: 'Announcements',
                subtitle:
                    'Broadcast a plain-text announcement to a user, a class, or everyone.',
                onTap: () => _push(context, const AnnouncementsScreen()),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// One white navigation face on the container fill: icon, title, one-line
/// subtitle (the full description lives on the pushed screen) and a chevron.
class AdminToolTile extends StatelessWidget {
  const AdminToolTile({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppTheme.surface,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppTheme.spaceMd),
          child: Row(
            children: <Widget>[
              Icon(icon, color: AppTheme.accent),
              const SizedBox(width: AppTheme.spaceMd),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      title,
                      style: Theme.of(context).textTheme.labelLarge,
                    ),
                    const SizedBox(height: AppTheme.spaceXs),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right),
            ],
          ),
        ),
      ),
    );
  }
}

/// One white face on the #E8F0FE fill with a Display 28px semibold value.
/// `FontFeature.tabularFigures()` keeps digits from shifting the layout.
class MetricCard extends StatelessWidget {
  const MetricCard({super.key, required this.label, required this.value});

  final String label;
  final int value;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 200,
      child: Container(
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        color: AppTheme.surface,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(label, style: Theme.of(context).textTheme.labelLarge),
            const SizedBox(height: AppTheme.spaceSm),
            Text(
              '$value',
              style: Theme.of(context).textTheme.displaySmall?.copyWith(
                    fontFeatures: const <FontFeature>[
                      FontFeature.tabularFigures(),
                    ],
                  ),
            ),
          ],
        ),
      ),
    );
  }
}
