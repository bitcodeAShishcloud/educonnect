// Role-section selection state (ADMIN-04, D-06, T-04-04).
//
// The index is local UX state only: it chooses which body a role dashboard
// shows. It is NEVER an authorization input - server requireRole() and
// Firestore rules stay authoritative, so a forged index reveals no privileged
// data. No notification-center section exists in Phase 4 (NOTF-01 deferred).
// Riverpod 3 moved the legacy StateProvider to a dedicated export.
import 'package:flutter_riverpod/legacy.dart';

/// Selected destination index, shared with the role dashboard body.
///
/// Written by AdaptiveShell's `onSectionChanged` callback and watched by the
/// dashboard that owns the section. Defaults to the first role destination.
final StateProvider<int> roleSectionProvider = StateProvider<int>((ref) => 0);
