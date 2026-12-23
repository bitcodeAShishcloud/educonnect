// Admin read projections for the Phase 6 admin surfaces (PERM-04, AUDT-02).
//
// Every read goes through the one bearer-token ApiClient; the client renders
// the server projection and owns no authority (T-06-13). Fixed client copy is
// keyed by HTTP status code, never by the server message (T-06-12).
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import 'admin_pagination.dart';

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

/// Accumulated teacher permissions view: every loaded cursor page.
class TeacherPermissionsState {
  const TeacherPermissionsState({
    this.teachers = const <TeacherPermission>[],
    this.hasMore = false,
    this.nextCursor,
    this.loadingMore = false,
  });

  final List<TeacherPermission> teachers;
  final bool hasMore;
  final String? nextCursor;
  final bool loadingMore;

  TeacherPermissionsState withLoadingMore(bool value) =>
      TeacherPermissionsState(
        teachers: teachers,
        hasMore: hasMore,
        nextCursor: nextCursor,
        loadingMore: value,
      );
}

/// Cursor-paginated teacher permissions reader. [refresh] resets to the first
/// page; [loadMore] appends the next cursor page deduplicated by uid and keeps
/// the loaded rows when a next-page request fails.
class TeacherPermissionsNotifier
    extends AsyncNotifier<TeacherPermissionsState> {
  @override
  Future<TeacherPermissionsState> build() async {
    final api = ref.watch(apiClientProvider);
    final page = await _fetch(api, null);
    return TeacherPermissionsState(
      teachers: page.items,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    );
  }

  Future<AdminListPage<TeacherPermission>> _fetch(
    ApiClient api,
    String? cursor,
  ) async {
    final body = await api.getJson(
      adminListPath('admin/teachers', cursor: cursor),
    );
    return parseAdminListPage<TeacherPermission>(
      body,
      TeacherPermission.fromJson,
      malformedMessage: 'Malformed teacher permissions response',
    );
  }

  Future<void> refresh() async {
    state = const AsyncLoading<TeacherPermissionsState>();
    state = await AsyncValue.guard(() async {
      final page = await _fetch(ref.read(apiClientProvider), null);
      return TeacherPermissionsState(
        teachers: page.items,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
      );
    });
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null ||
        !current.hasMore ||
        current.loadingMore ||
        current.nextCursor == null) {
      return;
    }
    state = AsyncData<TeacherPermissionsState>(
      current.withLoadingMore(true),
    );
    try {
      final page = await _fetch(ref.read(apiClientProvider), current.nextCursor);
      final seen = current.teachers.map((teacher) => teacher.uid).toSet();
      final merged = <TeacherPermission>[
        ...current.teachers,
        ...page.items.where((teacher) => seen.add(teacher.uid)),
      ];
      state = AsyncData<TeacherPermissionsState>(
        TeacherPermissionsState(
          teachers: merged,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
        ),
      );
    } on Object {
      // Keep the loaded rows: a failed next page is not a failed view.
      state = AsyncData<TeacherPermissionsState>(
        current.withLoadingMore(false),
      );
      rethrow;
    }
  }
}

/// Every teacher with the current default-deny permission map, paginated.
///
/// `retry` is disabled deliberately: a failed read renders the canonical copy
/// with an explicit Retry action, never an unbounded background loop.
final AsyncNotifierProvider<TeacherPermissionsNotifier,
        TeacherPermissionsState> teacherPermissionsProvider =
    AsyncNotifierProvider<TeacherPermissionsNotifier,
        TeacherPermissionsState>(
  TeacherPermissionsNotifier.new,
  retry: (retryCount, error) => null,
);

// --- audit log -------------------------------------------------------------

/// Dart mirror of functions/src/constants/auditActions.js. The Node module is
/// the single source of truth; the filter dropdown consumes this list so an
/// action code is never a bare string literal in the UI.
class AuditActionCodes {
  const AuditActionCodes._();

  static const String permissionUpdate = 'permission.update';
  static const String permissionCascade = 'permission.cascade';
  static const String roleChange = 'role.change';
  static const String userCreate = 'user.create';
  static const String userUpdate = 'user.update';
  static const String userDelete = 'user.delete';
  static const String classCreate = 'class.create';
  static const String classUpdate = 'class.update';
  static const String classDelete = 'class.delete';
  static const String classReassign = 'class.reassign';
  static const String classCascade = 'class.cascade';
  static const String classStudents = 'class.students';
  static const String classArchive = 'class.archive';
  static const String productAssign = 'product.assign';
  static const String meetingCreate = 'meeting.create';
  static const String meetingStatus = 'meeting.status';
  static const String meetingCancel = 'meeting.cancel';
  static const String examCreate = 'exam.create';
  static const String examPublish = 'exam.publish';
  static const String examClose = 'exam.close';
  static const String examUnpublish = 'exam.unpublish';
  static const String announcementSend = 'announcement.send';

  static const List<String> all = <String>[
    permissionUpdate,
    permissionCascade,
    roleChange,
    userCreate,
    userUpdate,
    userDelete,
    classCreate,
    classUpdate,
    classDelete,
    classReassign,
    classCascade,
    classStudents,
    classArchive,
    productAssign,
    meetingCreate,
    meetingStatus,
    meetingCancel,
    examCreate,
    examPublish,
    examClose,
    examUnpublish,
    announcementSend,
  ];
}

/// Staged/applied audit filters. Dates are treated as calendar days: `from`
/// covers the start of its day and `to` the end of its day when serialized.
class AuditFilters {
  const AuditFilters({
    this.actor,
    this.action,
    this.target,
    this.from,
    this.to,
  });

  final String? actor;
  final String? action;
  final String? target;
  final DateTime? from;
  final DateTime? to;

  static const AuditFilters none = AuditFilters();

  bool get isActive =>
      actor != null || action != null || target != null || from != null || to != null;

  /// A one-sided range is valid; only From after To is rejected.
  bool get isValidRange {
    if (from == null || to == null) return true;
    final start = DateTime(from!.year, from!.month, from!.day);
    final end = DateTime(to!.year, to!.month, to!.day);
    return !start.isAfter(end);
  }
}

/// Page size requested from GET /api/admin/audit (server default is 25).
const int kAuditPageSize = 25;

/// Builds the request path with only the parameters that are set.
String buildAuditPath({required AuditFilters filters, String? cursor}) {
  final params = <String, String>{'limit': '$kAuditPageSize'};
  if (cursor != null && cursor.isNotEmpty) params['cursor'] = cursor;
  final actor = filters.actor;
  if (actor != null && actor.isNotEmpty) params['actor'] = actor;
  final action = filters.action;
  if (action != null && action.isNotEmpty) params['action'] = action;
  final target = filters.target;
  if (target != null && target.isNotEmpty) params['target'] = target;
  final from = filters.from;
  if (from != null) {
    // The server parses with Date.parse, which treats an offset-less string
    // as the SERVER's local time. Send the instant local midnight represents,
    // with an explicit UTC offset, so the selected calendar day is not
    // shifted by the admin's timezone (WR-02).
    params['from'] = DateTime(from.year, from.month, from.day)
        .toUtc()
        .toIso8601String();
  }
  final to = filters.to;
  if (to != null) {
    params['to'] = DateTime(to.year, to.month, to.day, 23, 59, 59, 999)
        .toUtc()
        .toIso8601String();
  }
  return 'admin/audit?${Uri(queryParameters: params).query}';
}

const List<String> _kMonthNames = <String>[
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/// `MMM d, yyyy` in device local time (no intl dependency).
String formatAuditDate(DateTime time) {
  final local = time.toLocal();
  return '${_kMonthNames[local.month - 1]} ${local.day}, ${local.year}';
}

/// `MMM d, yyyy · h:mm a` in device local time (no intl dependency).
String formatAuditTimestamp(DateTime time) {
  final local = time.toLocal();
  final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
  final minute = local.minute.toString().padLeft(2, '0');
  final period = local.hour < 12 ? 'AM' : 'PM';
  return '${formatAuditDate(local)} · $hour:$minute $period';
}

/// Flattens the whitelisted summary projection into one readable line. Only
/// scalars survive the server allow-list, so no secret can be rendered here.
/// Top-level keys named in [exclude] are skipped.
String formatAuditSummary(
  Object? summary, {
  Set<String> exclude = const <String>{},
}) {
  if (summary == null) return 'No details';
  Object? root = summary;
  if (exclude.isNotEmpty && root is Map) {
    root = <String, dynamic>{
      for (final entry in root.entries)
        if (!exclude.contains('${entry.key}')) '${entry.key}': entry.value,
    };
  }
  final parts = <String>[];
  void walk(String prefix, Object? value) {
    if (value is Map) {
      if (value.isEmpty && prefix.isNotEmpty) parts.add('$prefix: (empty)');
      for (final entry in value.entries) {
        final key = prefix.isEmpty ? '${entry.key}' : '$prefix.${entry.key}';
        walk(key, entry.value);
      }
    } else if (value is List) {
      parts.add(prefix.isEmpty ? value.join(', ') : '$prefix: ${value.join(', ')}');
    } else {
      parts.add(prefix.isEmpty ? '$value' : '$prefix: $value');
    }
  }

  walk('', root);
  return parts.isEmpty ? 'No details' : parts.join(', ');
}

/// Read-only projection of one audit_logs document (expire_at is never
/// projected by the server and never requested by the UI).
class AuditEntry {
  const AuditEntry({
    required this.id,
    this.actorUid,
    this.actorLabel,
    this.actorRole,
    this.action,
    this.targetType,
    this.targetId,
    this.summary,
    this.outcome,
    this.createdAt,
    this.onBehalfOf,
  });

  final String id;
  final String? actorUid;
  final String? actorLabel;
  final String? actorRole;
  final String? action;
  final String? targetType;
  final String? targetId;
  final Object? summary;
  final String? outcome;
  final DateTime? createdAt;

  /// Target teacher uid for an on-behalf entry (null for every other entry).
  final String? onBehalfOf;

  String get actor =>
      (actorLabel != null && actorLabel!.isNotEmpty) ? actorLabel! : (actorUid ?? 'Unknown');

  String get target => targetId ?? 'Unknown';

  String get outcomeLabel => switch (outcome) {
        'success' => 'Success',
        'failure' => 'Failed',
        final String other => other,
        null => 'Unknown',
      };

  String get timeLabel =>
      createdAt == null ? 'Unknown time' : formatAuditTimestamp(createdAt!);

  /// One composed accessibility label per entry, so a screen reader reads the
  /// row once instead of cell by cell.
  String get semanticsLabel =>
      '${action ?? 'Unknown action'} by $actor'
      '${onBehalfOf == null ? '' : ' on behalf of $onBehalfOf,'} on $target, '
      '$outcomeLabel, $timeLabel: '
      '${formatAuditSummary(summary, exclude: const <String>{'on_behalf_of'})}';

  factory AuditEntry.fromJson(Map<String, dynamic> json) {
    final rawCreated = json['created_at'];
    String? text(Object? value) => value is String ? value : null;
    return AuditEntry(
      id: text(json['id']) ?? '',
      actorUid: text(json['actor_uid']),
      actorLabel: text(json['actor_label']),
      actorRole: text(json['actor_role']),
      action: text(json['action']),
      targetType: text(json['target_type']),
      targetId: text(json['target_id']),
      summary: json['summary'],
      outcome: text(json['outcome']),
      createdAt: rawCreated is String ? DateTime.tryParse(rawCreated) : null,
      onBehalfOf: text(json['on_behalf_of']),
    );
  }
}

/// Accumulated audit view: applied filters plus every loaded page.
class AuditLogState {
  const AuditLogState({
    required this.filters,
    this.entries = const <AuditEntry>[],
    this.hasMore = false,
    this.nextCursor,
    this.loadingMore = false,
  });

  final AuditFilters filters;
  final List<AuditEntry> entries;
  final bool hasMore;
  final String? nextCursor;
  final bool loadingMore;

  AuditLogState withLoadingMore(bool value) => AuditLogState(
        filters: filters,
        entries: entries,
        hasMore: hasMore,
        nextCursor: nextCursor,
        loadingMore: value,
      );
}

class _AuditPage {
  const _AuditPage({
    required this.entries,
    required this.hasMore,
    required this.nextCursor,
  });

  final List<AuditEntry> entries;
  final bool hasMore;
  final String? nextCursor;
}

/// Cursor-paginated audit reader. Applying a filter set resets to the first
/// page; [loadMore] appends the server's next cursor page without duplicates.
class AuditLogNotifier extends AsyncNotifier<AuditLogState> {
  @override
  Future<AuditLogState> build() async {
    final page = await _fetch(AuditFilters.none, null);
    return AuditLogState(
      filters: AuditFilters.none,
      entries: page.entries,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    );
  }

  Future<_AuditPage> _fetch(AuditFilters filters, String? cursor) async {
    final api = ref.read(apiClientProvider);
    final body = await api.getJson(buildAuditPath(filters: filters, cursor: cursor));
    if (body is! Map) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed audit response',
      );
    }
    final rawEntries = body['entries'];
    final entries = <AuditEntry>[];
    if (rawEntries is List) {
      for (final raw in rawEntries.whereType<Map>()) {
        entries.add(AuditEntry.fromJson(Map<String, dynamic>.from(raw)));
      }
    }
    final rawCursor = body['next_cursor'];
    return _AuditPage(
      entries: entries,
      hasMore: body['has_more'] == true,
      nextCursor: rawCursor is String && rawCursor.isNotEmpty ? rawCursor : null,
    );
  }

  Future<void> applyFilters(AuditFilters filters) async {
    if (!filters.isValidRange) return;
    state = const AsyncLoading<AuditLogState>();
    state = await AsyncValue.guard(() async {
      final page = await _fetch(filters, null);
      return AuditLogState(
        filters: filters,
        entries: page.entries,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
      );
    });
  }

  Future<void> clearFilters() => applyFilters(AuditFilters.none);

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null ||
        !current.hasMore ||
        current.loadingMore ||
        current.nextCursor == null) {
      return;
    }
    state = AsyncData<AuditLogState>(current.withLoadingMore(true));
    try {
      final page = await _fetch(current.filters, current.nextCursor);
      final seen = current.entries.map((entry) => entry.id).toSet();
      final merged = <AuditEntry>[
        ...current.entries,
        ...page.entries.where((entry) => seen.add(entry.id)),
      ];
      state = AsyncData<AuditLogState>(
        AuditLogState(
          filters: current.filters,
          entries: merged,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
        ),
      );
    } on Object {
      // Keep the loaded entries: a failed next page is not a failed view.
      state = AsyncData<AuditLogState>(current.withLoadingMore(false));
      rethrow;
    }
  }

  Future<void> refresh() =>
      applyFilters(state.value?.filters ?? AuditFilters.none);
}

/// `retry` is disabled deliberately: the screen renders the canonical copy
/// with an explicit Retry action (bounded, visible, no background loop).
final AsyncNotifierProvider<AuditLogNotifier, AuditLogState> auditLogProvider =
    AsyncNotifierProvider<AuditLogNotifier, AuditLogState>(
  AuditLogNotifier.new,
  retry: (retryCount, error) => null,
);
