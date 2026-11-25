// Shared empty-state copy (UI-SPEC Copywriting Contract, D-09).
// Both strings are verbatim. Used by all three role dashboards; data views
// arrive in Phase 4, so this is the canonical placeholder for now.
import 'package:flutter/material.dart';

const String kEmptyStateHeading = 'Nothing here yet';
const String kEmptyStateBody =
    "Your classes, meetings, and exams will appear here once they're set up. Check back soon.";

class EmptyState extends StatelessWidget {
  const EmptyState({super.key});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: const <Widget>[
            Icon(Icons.inbox_outlined, size: 48),
            SizedBox(height: 24),
            Text(
              kEmptyStateHeading,
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            SizedBox(height: 16),
            Text(
              kEmptyStateBody,
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
