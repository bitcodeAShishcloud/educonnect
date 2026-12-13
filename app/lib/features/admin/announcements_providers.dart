// Admin announcement providers (ANNC-01..03).
//
// Every read and write goes through the one bearer-token ApiClient. The client
// names an audience target and a message; it never resolves an audience, never
// counts recipients and never renders a server message (T-10-15/T-10-16).
// Fixed client copy is keyed by HTTP status code at the widget boundary.
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';

/// Audience selection for a broadcast: the wire value and the UI label.
enum AnnouncementAudience {
  user('user', 'One user'),
  classAudience('class', 'One class'),
  all('all', 'Everyone');

  const AnnouncementAudience(this.wire, this.label);

  final String wire;
  final String label;
}

/// Value-equal identity of one estimate request, so re-selecting the same
/// target reuses the cached server answer and a different target refetches.
class AnnouncementEstimateKey {
  const AnnouncementEstimateKey({
    required this.audience,
    this.classId,
    this.uid,
  });

  final AnnouncementAudience audience;
  final String? classId;
  final String? uid;

  /// Only the parameters this audience actually uses are sent.
  String get query {
    final params = <String, String>{'audience': audience.wire};
    if (audience == AnnouncementAudience.user && uid != null) {
      params['uid'] = uid!;
    }
    if (audience == AnnouncementAudience.classAudience && classId != null) {
      params['class_id'] = classId!;
    }
    return Uri(queryParameters: params).query;
  }

  @override
  bool operator ==(Object other) =>
      other is AnnouncementEstimateKey &&
      other.audience == audience &&
      other.classId == classId &&
      other.uid == uid;

  @override
  int get hashCode => Object.hash(audience, classId, uid);
}

/// Server-resolved recipient estimate. The client renders this integer as-is
/// and never derives it from the loaded lists (T-10-16).
final announcementEstimateProvider =
    FutureProvider.family<int, AnnouncementEstimateKey>(
  (ref, key) async {
    final body = await ref
        .watch(apiClientProvider)
        .getJson('admin/announcements/estimate?${key.query}');
    if (body is! Map || body['recipient_count'] is! num) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed announcement estimate',
      );
    }
    return (body['recipient_count'] as num).toInt();
  },
  retry: (retryCount, error) => null,
);

/// One selectable account from GET admin/users.
class AnnouncementUserChoice {
  const AnnouncementUserChoice({
    required this.uid,
    required this.email,
    required this.role,
  });

  final String uid;
  final String email;
  final String role;
}

/// Every account, sorted by email, for the "one user" picker.
final announcementUserChoicesProvider =
    FutureProvider<List<AnnouncementUserChoice>>(
  (ref) async {
    final body = await ref.watch(apiClientProvider).getJson('admin/users');
    if (body is! List) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed user list',
      );
    }
    final users = <AnnouncementUserChoice>[];
    for (final raw in body.whereType<Map>()) {
      final data = Map<String, dynamic>.from(raw);
      final uid = data['uid'] is String ? data['uid'] as String : '';
      if (uid.isEmpty) continue;
      final email =
          data['email'] is String && (data['email'] as String).isNotEmpty
              ? data['email'] as String
              : uid;
      final role = data['role'] is String ? data['role'] as String : '';
      users.add(AnnouncementUserChoice(uid: uid, email: email, role: role));
    }
    users.sort((a, b) {
      final byEmail = a.email.compareTo(b.email);
      return byEmail != 0 ? byEmail : a.uid.compareTo(b.uid);
    });
    return users;
  },
  retry: (retryCount, error) => null,
);

/// One selectable class from GET admin/classes.
class AnnouncementClassChoice {
  const AnnouncementClassChoice({
    required this.classId,
    required this.batchName,
  });

  final String classId;
  final String batchName;
}

/// Non-archived classes sorted by batch name for the "one class" picker.
final announcementClassChoicesProvider =
    FutureProvider<List<AnnouncementClassChoice>>(
  (ref) async {
    final body = await ref.watch(apiClientProvider).getJson('admin/classes');
    if (body is! List) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed class list',
      );
    }
    final classes = <AnnouncementClassChoice>[];
    for (final raw in body.whereType<Map>()) {
      final data = Map<String, dynamic>.from(raw);
      if (data['archived_at'] != null) continue;
      final classId =
          data['class_id'] is String ? data['class_id'] as String : '';
      if (classId.isEmpty) continue;
      final batchName = data['batch_name'] is String
          ? data['batch_name'] as String
          : classId;
      classes.add(
        AnnouncementClassChoice(classId: classId, batchName: batchName),
      );
    }
    classes.sort((a, b) {
      final byName = a.batchName.compareTo(b.batchName);
      return byName != 0 ? byName : a.classId.compareTo(b.classId);
    });
    return classes;
  },
  retry: (retryCount, error) => null,
);

// --- history ---------------------------------------------------------------

/// Page size requested from GET /api/admin/announcements.
const int kAnnouncementPageSize = 25;

/// Read-only projection of one announcement from the server history.
class AnnouncementHistoryEntry {
  const AnnouncementHistoryEntry({
    required this.id,
    required this.body,
    required this.audience,
    this.classId,
    this.recipientUid,
    this.recipientCount = 0,
    this.createdBy,
    this.createdByEmail,
    this.audienceLabel,
    this.createdAt,
  });

  final String id;
  final String body;
  final String audience;
  final String? classId;
  final String? recipientUid;
  final int recipientCount;
  final String? createdBy;
  final String? createdByEmail;
  final String? audienceLabel;
  final DateTime? createdAt;

  /// Stored id shown when the server could not resolve a display label.
  String? get storedTargetId =>
      audience == 'class' ? classId : (audience == 'user' ? recipientUid : null);

  /// Resolved display value or the stored-id fallback.
  String get audienceTarget =>
      (audienceLabel != null && audienceLabel!.isNotEmpty)
          ? audienceLabel!
          : (storedTargetId ?? 'Unknown');

  /// "User · {email}" / "Class · {batch name}" / "Everyone".
  String get audienceChipLabel => switch (audience) {
        'user' => 'User · $audienceTarget',
        'class' => 'Class · $audienceTarget',
        _ => 'Everyone',
      };

  String get recipientLabel =>
      recipientCount == 1 ? '1 recipient' : '$recipientCount recipients';

  String get senderLabel => 'Sent by ${(createdByEmail != null && createdByEmail!.isNotEmpty) ? createdByEmail : (createdBy ?? 'an admin')}';

  factory AnnouncementHistoryEntry.fromJson(Map<String, dynamic> json) {
    String? text(Object? value) => value is String ? value : null;
    final rawCount = json['recipient_count'];
    final rawCreated = json['created_at'];
    return AnnouncementHistoryEntry(
      id: text(json['id']) ?? '',
      body: text(json['body']) ?? '',
      audience: text(json['audience']) ?? 'all',
      classId: text(json['class_id']),
      recipientUid: text(json['recipient_uid']),
      recipientCount: rawCount is num ? rawCount.toInt() : 0,
      createdBy: text(json['created_by']),
      createdByEmail: text(json['created_by_email']),
      audienceLabel: text(json['audience_label']),
      createdAt: rawCreated is String ? DateTime.tryParse(rawCreated) : null,
    );
  }
}

/// Accumulated history view: every loaded page plus the paging cursor.
class AnnouncementHistoryState {
  const AnnouncementHistoryState({
    this.entries = const <AnnouncementHistoryEntry>[],
    this.hasMore = false,
    this.nextCursor,
    this.loadingMore = false,
  });

  final List<AnnouncementHistoryEntry> entries;
  final bool hasMore;
  final String? nextCursor;
  final bool loadingMore;

  AnnouncementHistoryState withLoadingMore(bool value) =>
      AnnouncementHistoryState(
        entries: entries,
        hasMore: hasMore,
        nextCursor: nextCursor,
        loadingMore: value,
      );
}

class _AnnouncementPage {
  const _AnnouncementPage({
    required this.entries,
    required this.hasMore,
    required this.nextCursor,
  });

  final List<AnnouncementHistoryEntry> entries;
  final bool hasMore;
  final String? nextCursor;
}

/// Cursor-paginated history reader mirroring the audit log: [loadMore] appends
/// the next page without duplicates and keeps the loaded entries on failure.
class AnnouncementHistoryNotifier
    extends AsyncNotifier<AnnouncementHistoryState> {
  @override
  Future<AnnouncementHistoryState> build() async {
    final page = await _fetch(null);
    return AnnouncementHistoryState(
      entries: page.entries,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    );
  }

  Future<_AnnouncementPage> _fetch(String? cursor) async {
    final params = <String, String>{'limit': '$kAnnouncementPageSize'};
    if (cursor != null && cursor.isNotEmpty) params['cursor'] = cursor;
    final body = await ref
        .read(apiClientProvider)
        .getJson('admin/announcements?${Uri(queryParameters: params).query}');
    if (body is! Map) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed announcement history',
      );
    }
    final rawEntries = body['announcements'];
    final entries = <AnnouncementHistoryEntry>[];
    if (rawEntries is List) {
      for (final raw in rawEntries.whereType<Map>()) {
        entries.add(
          AnnouncementHistoryEntry.fromJson(Map<String, dynamic>.from(raw)),
        );
      }
    }
    final rawCursor = body['next_cursor'];
    return _AnnouncementPage(
      entries: entries,
      hasMore: body['has_more'] == true,
      nextCursor:
          rawCursor is String && rawCursor.isNotEmpty ? rawCursor : null,
    );
  }

  Future<void> refresh() async {
    state = const AsyncLoading<AnnouncementHistoryState>();
    state = await AsyncValue.guard(() async {
      final page = await _fetch(null);
      return AnnouncementHistoryState(
        entries: page.entries,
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
    state = AsyncData<AnnouncementHistoryState>(current.withLoadingMore(true));
    try {
      final page = await _fetch(current.nextCursor);
      final seen = current.entries.map((entry) => entry.id).toSet();
      final merged = <AnnouncementHistoryEntry>[
        ...current.entries,
        ...page.entries.where((entry) => seen.add(entry.id)),
      ];
      state = AsyncData<AnnouncementHistoryState>(
        AnnouncementHistoryState(
          entries: merged,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
        ),
      );
    } on Object {
      // Keep the loaded entries: a failed next page is not a failed view.
      state = AsyncData<AnnouncementHistoryState>(current.withLoadingMore(false));
      rethrow;
    }
  }
}

/// `retry` is disabled deliberately: the screen renders fixed copy with an
/// explicit Retry action (bounded, visible, no background loop).
final AsyncNotifierProvider<AnnouncementHistoryNotifier,
        AnnouncementHistoryState> announcementHistoryProvider =
    AsyncNotifierProvider<AnnouncementHistoryNotifier,
        AnnouncementHistoryState>(
  AnnouncementHistoryNotifier.new,
  retry: (retryCount, error) => null,
);

// --- send ------------------------------------------------------------------

/// The server's answer to one send (a duplicate request_id returns the
/// existing announcement with the same fields). [deliveryFailed] is true when
/// the announcement committed but the whole fan-out failed, so the screen
/// must not show a success state.
class AnnouncementSendOutcome {
  const AnnouncementSendOutcome({
    required this.announcementId,
    required this.audience,
    required this.recipientCount,
    required this.duplicate,
    this.deliveryFailed = false,
  });

  final String announcementId;
  final String audience;
  final int recipientCount;
  final bool duplicate;
  final bool deliveryFailed;

  factory AnnouncementSendOutcome.fromJson(Map<String, dynamic> json) {
    final rawCount = json['recipient_count'];
    return AnnouncementSendOutcome(
      announcementId: json['announcement_id'] is String
          ? json['announcement_id'] as String
          : '',
      audience: json['audience'] is String ? json['audience'] as String : '',
      recipientCount: rawCount is num ? rawCount.toInt() : 0,
      duplicate: json['duplicate'] == true,
      deliveryFailed: json['delivery_failed'] == true,
    );
  }
}

/// One logical send per [send] call. The screen owns the request_id so a Retry
/// repeats the same logical request; the server's idempotency makes the repeat
/// a 200 no-op (T-10-17).
class AnnouncementSendNotifier extends AsyncNotifier<AnnouncementSendOutcome?> {
  @override
  Future<AnnouncementSendOutcome?> build() async => null;

  Future<AnnouncementSendOutcome> send({
    required AnnouncementAudience audience,
    String? classId,
    String? uid,
    required String body,
    required String requestId,
  }) async {
    final payload = <String, dynamic>{
      'audience': audience.wire,
      if (audience == AnnouncementAudience.user && uid != null) 'uid': uid,
      if (audience == AnnouncementAudience.classAudience && classId != null)
        'class_id': classId,
      'body': body,
      'request_id': requestId,
    };
    // `uid` is a validated *target* here; the caller identity stays in the
    // bearer token (D-06).
    final response = await ref
        .read(apiClientProvider)
        .postJson('admin/announcements', payload, allowed: <String>{'uid'});
    if (response is! Map) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed announcement response',
      );
    }
    final outcome =
        AnnouncementSendOutcome.fromJson(Map<String, dynamic>.from(response));
    state = AsyncData<AnnouncementSendOutcome>(outcome);
    ref.invalidate(announcementHistoryProvider);
    ref.invalidate(announcementEstimateProvider);
    return outcome;
  }
}

final AsyncNotifierProvider<AnnouncementSendNotifier,
        AnnouncementSendOutcome?> announcementSendProvider =
    AsyncNotifierProvider<AnnouncementSendNotifier,
        AnnouncementSendOutcome?>(
  AnnouncementSendNotifier.new,
  retry: (retryCount, error) => null,
);

/// A request id shorter than the server's 128-character bound: a timestamp
/// plus 16 secure random bytes in hex.
String newAnnouncementRequestId() {
  final random = Random.secure();
  final hex = List<String>.generate(
    16,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  return 'ann-${DateTime.now().microsecondsSinceEpoch}-$hex';
}
