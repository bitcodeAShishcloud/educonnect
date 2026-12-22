// Typed caller state projected from GET /api/auth/me.
//
// This is UX-only: the server re-reads users/{uid} on every privileged request
// and remains the authority. A forged or stale client value can hide or show a
// control but can never grant an action (T-06-10).
import 'permission_keys.dart';

class Caller {
  const Caller({
    required this.uid,
    required this.role,
    required this.permissions,
    this.email,
    this.providers = const <String>[],
  });

  final String uid;
  final String role;
  final Map<String, bool> permissions;

  /// Profile email from the server projection (null when neither the profile
  /// nor the Auth record has one).
  final String? email;

  /// Linked sign-in provider ids, already allow-listed by the server
  /// (`password`, `google.com`). Empty means none.
  final List<String> providers;

  /// Parses the fixed server projection. Only boolean values survive: a
  /// missing map, a non-map or a non-boolean value is treated as absent, so
  /// `can` stays default-deny (A-11). Providers are filtered to the same
  /// allow-list as defense in depth and deduplicated.
  factory Caller.fromJson(Map<String, dynamic> json) {
    final raw = json['permissions'];
    final permissions = <String, bool>{};
    if (raw is Map) {
      for (final entry in raw.entries) {
        final key = entry.key;
        final value = entry.value;
        if (key is String && value is bool) permissions[key] = value;
      }
    }
    final rawProviders = json['providers'];
    final providers = <String>[];
    if (rawProviders is List) {
      for (final value in rawProviders) {
        if (value is String &&
            (value == 'password' || value == 'google.com') &&
            !providers.contains(value)) {
          providers.add(value);
        }
      }
    }
    return Caller(
      uid: json['uid'] is String ? json['uid'] as String : '',
      role: json['role'] is String ? json['role'] as String : '',
      email: json['email'] is String ? json['email'] as String : null,
      providers: List<String>.unmodifiable(providers),
      permissions: Map<String, bool>.unmodifiable(permissions),
    );
  }

  /// True only for a literal `true` (A-11).
  bool can(String key) => permissions[key] == true;

  bool get canScheduleClasses => can(PermissionKeys.scheduleClasses);
  bool get canCreateExams => can(PermissionKeys.createExams);
}
