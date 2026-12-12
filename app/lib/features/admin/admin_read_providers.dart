// Admin read projections for the Phase 6 admin surfaces (PERM-04, AUDT-02).
//
// Every read goes through the one bearer-token ApiClient; the client renders
// the server projection and owns no authority (T-06-13). Fixed client copy is
// keyed by HTTP status code, never by the server message (T-06-12).
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';

/// Verbatim UI-SPEC generic load-failure copy.
const String kAdminLoadErrorCopy =
    "We couldn't load this. Check your connection and try again.";

/// Verbatim UI-SPEC permission-save failure copy.
const String kPermissionSaveErrorCopy =
    "We couldn't update this permission. Check your connection and try again.";

/// Verbatim UI-SPEC invalid audit date-range copy.
const String kInvalidAuditRangeCopy =
    'The start date must be before the end date.';

/// Read-only projection of a teacher document from GET /api/admin/teachers.
/// `permissions` keeps only boolean values, so an absent key, a missing map or
/// a non-boolean value all deny (A-11 default-deny).
class TeacherPermission {
  const TeacherPermission({
    required this.uid,
    required this.email,
    required this.name,
    required this.permissions,
  });

  final String uid;
  final String email;
  final String name;
  final Map<String, bool> permissions;

  String get displayName => name.trim().isEmpty ? email : name;

  bool allows(String key) => permissions[key] == true;

  factory TeacherPermission.fromJson(Map<String, dynamic> json) {
    final raw = json['permissions'];
    final permissions = <String, bool>{};
    if (raw is Map) {
      for (final entry in raw.entries) {
        final key = entry.key;
        final value = entry.value;
        if (key is String && value is bool) permissions[key] = value;
      }
    }
    return TeacherPermission(
      uid: json['uid'] is String ? json['uid'] as String : '',
      email: json['email'] is String ? json['email'] as String : '',
      name: json['name'] is String ? json['name'] as String : '',
      permissions: Map<String, bool>.unmodifiable(permissions),
    );
  }
}

/// Every teacher with the current default-deny permission map.
///
/// `retry` is disabled deliberately: a failed read renders the canonical copy
/// with an explicit Retry action, never an unbounded background loop.
final FutureProvider<List<TeacherPermission>> teacherPermissionsProvider =
    FutureProvider<List<TeacherPermission>>((ref) async {
  final body = await ref.watch(apiClientProvider).getJson('admin/teachers');
  if (body is! List) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed teacher permissions response',
    );
  }
  return body
      .whereType<Map>()
      .map((map) => TeacherPermission.fromJson(Map<String, dynamic>.from(map)))
      .toList();
}, retry: (retryCount, error) => null);
