// Shared envelope parsing for cursor-paginated admin list reads
// (HOTPATH-03). The server returns `{items, has_more, next_cursor}` for
// admin/users, admin/classes and admin/teachers; there is deliberately no
// bare-list fallback, so a malformed response is a typed 502 INVALID_RESPONSE
// rather than a silently empty list.
import '../../core/api/api_client.dart';

/// Default page size requested from the paginated admin list routes.
const int kAdminListPageSize = 25;

/// Builds the list path with `limit` and an optional cursor.
String adminListPath(
  String endpoint, {
  String? cursor,
  int limit = kAdminListPageSize,
}) {
  final params = <String, String>{'limit': '$limit'};
  if (cursor != null && cursor.isNotEmpty) params['cursor'] = cursor;
  return '$endpoint?${Uri(queryParameters: params).query}';
}

/// One decoded page of a cursor-paginated admin list.
class AdminListPage<T> {
  const AdminListPage({
    required this.items,
    required this.hasMore,
    this.nextCursor,
  });

  final List<T> items;
  final bool hasMore;
  final String? nextCursor;
}

/// Strictly decodes `{items: List, has_more: bool, next_cursor: String?}`.
///
/// Missing or mistyped envelope fields (including a bare JSON list) throw
/// [ApiException] with status 502 and code `INVALID_RESPONSE`.
AdminListPage<T> parseAdminListPage<T>(
  Object? body,
  T Function(Map<String, dynamic> json) parseItem, {
  String malformedMessage = 'Malformed admin list response',
}) {
  ApiException malformed() => ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: malformedMessage,
      );

  if (body is! Map) throw malformed();
  Map<String, dynamic> envelope;
  try {
    envelope = Map<String, dynamic>.from(body);
  } on Object {
    throw malformed();
  }
  if (!envelope.containsKey('items') ||
      !envelope.containsKey('has_more') ||
      !envelope.containsKey('next_cursor')) {
    throw malformed();
  }
  final rawItems = envelope['items'];
  final rawHasMore = envelope['has_more'];
  final rawCursor = envelope['next_cursor'];
  if (rawItems is! List ||
      rawHasMore is! bool ||
      (rawCursor != null && rawCursor is! String)) {
    throw malformed();
  }
  final items = <T>[];
  for (final raw in rawItems) {
    if (raw is! Map) throw malformed();
    try {
      items.add(parseItem(Map<String, dynamic>.from(raw)));
    } on ApiException {
      rethrow;
    } on Object {
      throw malformed();
    }
  }
  final cursor =
      rawCursor is String && rawCursor.isNotEmpty ? rawCursor : null;
  return AdminListPage<T>(
    items: List<T>.unmodifiable(items),
    hasMore: rawHasMore,
    nextCursor: cursor,
  );
}
