// Dart mirror of functions/src/constants/permissions.js.
//
// The Node module is the single source of truth; this list must stay byte-for-
// byte identical to PERMISSION_KEYS. Only a literal `true` for a key allows an
// action (default-deny), so an absent map, an absent key, `false` or any
// non-boolean value all deny.
class PermissionKeys {
  const PermissionKeys._();

  static const String scheduleClasses = 'scheduleClasses';
  static const String createExams = 'createExams';

  /// Every permission key the server understands. Ordering is irrelevant to
  /// the server; it is kept stable for tests and UI iteration.
  static const List<String> all = <String>[scheduleClasses, createExams];
}
