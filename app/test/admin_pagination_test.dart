// HOTPATH-03: shared strict envelope parser for cursor-paginated admin lists.
// The server returns `{items, has_more, next_cursor}`; there is deliberately
// no bare-list fallback, so malformed payloads fail closed as 502
// INVALID_RESPONSE.
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/features/admin/admin_pagination.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String, dynamic> _parseItem(Map<String, dynamic> json) =>
    <String, dynamic>{'id': json['id']};

Matcher _invalidResponse({String? message}) => isA<ApiException>()
    .having((e) => e.statusCode, 'statusCode', 502)
    .having((e) => e.code, 'code', 'INVALID_RESPONSE')
    .having(
      (e) => e.message,
      'message',
      message ?? 'Malformed admin list response',
    );

void main() {
  test('the default page size is 25', () {
    expect(kAdminListPageSize, 25);
  });

  test('adminListPath encodes limit and optional cursor', () {
    expect(adminListPath('admin/users'), 'admin/users?limit=25');
    expect(
      adminListPath('admin/classes', cursor: 'abc/def'),
      'admin/classes?limit=25&cursor=abc%2Fdef',
    );
    expect(
      adminListPath('admin/teachers', cursor: 'c1', limit: 10),
      'admin/teachers?limit=10&cursor=c1',
    );
  });

  test('a valid envelope parses items, has_more and next_cursor', () {
    final page = parseAdminListPage<Map<String, dynamic>>(
      <String, dynamic>{
        'items': <dynamic>[
          <String, dynamic>{'id': 'a'},
          <String, dynamic>{'id': 'b'},
        ],
        'has_more': true,
        'next_cursor': 'cursor-2',
      },
      _parseItem,
    );

    expect(page.items, <Map<String, dynamic>>[
      <String, dynamic>{'id': 'a'},
      <String, dynamic>{'id': 'b'},
    ]);
    expect(page.hasMore, isTrue);
    expect(page.nextCursor, 'cursor-2');
  });

  test('an empty final page parses with a null next_cursor', () {
    final page = parseAdminListPage<Map<String, dynamic>>(
      <String, dynamic>{
        'items': <dynamic>[],
        'has_more': false,
        'next_cursor': null,
      },
      _parseItem,
    );

    expect(page.items, isEmpty);
    expect(page.hasMore, isFalse);
    expect(page.nextCursor, isNull);
  });

  for (final entry in <String, Object?>{
    'a bare JSON list': <dynamic>[
      <String, dynamic>{'id': 'a'},
    ],
    'a string body': '[]',
    'null': null,
    'a number': 42,
  }.entries) {
    test('rejects ${entry.key} as malformed', () {
      expect(
        () => parseAdminListPage<Map<String, dynamic>>(entry.value, _parseItem),
        throwsA(_invalidResponse()),
      );
    });
  }

  for (final entry in <String, Map<String, dynamic>>{
    'missing items': <String, dynamic>{
      'has_more': false,
      'next_cursor': null,
    },
    'items not a list': <String, dynamic>{
      'items': 'nope',
      'has_more': false,
      'next_cursor': null,
    },
    'missing has_more': <String, dynamic>{
      'items': <dynamic>[],
      'next_cursor': null,
    },
    'has_more not a bool': <String, dynamic>{
      'items': <dynamic>[],
      'has_more': 'false',
      'next_cursor': null,
    },
    'missing next_cursor': <String, dynamic>{
      'items': <dynamic>[],
      'has_more': false,
    },
    'next_cursor not a string': <String, dynamic>{
      'items': <dynamic>[],
      'has_more': true,
      'next_cursor': 7,
    },
    'an item not a map': <String, dynamic>{
      'items': <dynamic>['nope'],
      'has_more': false,
      'next_cursor': null,
    },
  }.entries) {
    test('rejects ${entry.key} as malformed', () {
      expect(
        () => parseAdminListPage<Map<String, dynamic>>(entry.value, _parseItem),
        throwsA(_invalidResponse()),
      );
    });
  }

  test('an item parser error is wrapped as a malformed envelope', () {
    expect(
      () => parseAdminListPage<Map<String, dynamic>>(
        <String, dynamic>{
          'items': <dynamic>[
            <String, dynamic>{'id': 'a'},
          ],
          'has_more': false,
          'next_cursor': null,
        },
        (Map<String, dynamic> json) => throw const FormatException('bad row'),
      ),
      throwsA(_invalidResponse()),
    );
  });

  test('the caller-supplied malformed message is preserved', () {
    expect(
      () => parseAdminListPage<Map<String, dynamic>>(
        null,
        _parseItem,
        malformedMessage: 'Malformed user list',
      ),
      throwsA(_invalidResponse(message: 'Malformed user list')),
    );
  });
}
