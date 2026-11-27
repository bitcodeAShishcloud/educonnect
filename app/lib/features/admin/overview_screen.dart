// Admin Overview monitoring surface (ADMIN-04, A-05). Exactly three numeric
// cards — a zero renders 0, never an empty state. A failed fetch renders the
// canonical copy with Retry, never a blank or stale privileged view (T-04-05).
// Extends the shared ErrorBanner and the approved AppTheme; no new palette.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';

/// Verbatim UI-SPEC generic load-failure copy.
const String kAdminDashboardErrorCopy =
    "We couldn't load this. Check your connection and try again.";

class OverviewScreen extends ConsumerWidget {
  const OverviewScreen({super.key});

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
      data: (counts) => Container(
        color: AppTheme.container,
        padding: const EdgeInsets.all(AppTheme.spaceXl),
        child: Wrap(
          spacing: AppTheme.spaceMd,
          runSpacing: AppTheme.spaceMd,
          children: <Widget>[
            MetricCard(label: 'Total users', value: counts.users),
            MetricCard(label: 'Total meetings', value: counts.meetings),
            MetricCard(label: 'Total exams', value: counts.exams),
          ],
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
