// Admin acting-as selection (BHLF-01, BHLF-04, T-07-15).
//
// The selected teacher is LOCAL UI STATE ONLY: it never repoints the signed-in
// session, the auth token or teacherUidProvider. Every on-behalf request keeps
// the admin's own bearer token against /api/admin/* and names the target in the
// body, where the server re-validates it (07-01/07-02).
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'admin_read_providers.dart' show TeacherPermission;

class ActingAsNotifier extends Notifier<TeacherPermission?> {
  @override
  TeacherPermission? build() => null;

  void select(TeacherPermission teacher) => state = teacher;

  void clear() => state = null;
}

/// The teacher the admin is acting for, or null (every on-behalf control is
/// disabled with the visible reason).
final NotifierProvider<ActingAsNotifier, TeacherPermission?> actingAsProvider =
    NotifierProvider<ActingAsNotifier, TeacherPermission?>(
  ActingAsNotifier.new,
);
