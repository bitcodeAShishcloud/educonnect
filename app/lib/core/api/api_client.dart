// Single authenticated HTTP path for the whole client (04-01 tracer, D-06).
// Caller identity and authority come ONLY from a Firebase ID token presented
// as a Bearer header. The client never sends its own role, uid, marks,
// timestamps or answer key in a body; write plans reuse the guard below with
// an explicit per-route whitelist (T-04-01/02/03/05).
import 'dart:convert';

import 'package:http/http.dart' as http;

/// Typed error raised for every non-2xx response and for a missing token.
/// Built from the shared server envelope `{ error: { code, message } }`.
/// Holds only fixed/whitelisted strings — never a raw body, stack trace or
/// credential text (T-04-03).
class ApiException implements Exception {
  const ApiException({
    required this.statusCode,
    required this.code,
    required this.message,
    this.details = const <String, dynamic>{},
  });

  final int statusCode;
  final String code;
  final String message;

  /// Additive envelope `error.details` map (empty when absent/non-map).
  /// Callers may read only documented fixed values from it (e.g. `uid`).
  final Map<String, dynamic> details;

  @override
  String toString() => 'ApiException($statusCode, $code): $message';
}

/// Caller-authority keys that must never appear in a request body (D-06).
/// `allowed` lets a later admin write route forward a validated *target* role;
/// the caller's own identity still arrives only through the token.
const Set<String> kAuthorityBodyKeys = <String>{
  'role',
  'uid',
  'marks',
  'timestamp',
  'created_at',
  'answer_key',
  'correct_option_index',
};

/// Throws [ApiException] when [body] carries a caller-authority field that the
/// route has not explicitly allowed. Reusable by every later write method so
/// no widget can smuggle a forged role/uid/marks/timestamp/answer key.
void assertNoAuthorityFields(
  Map<String, dynamic> body, {
  Set<String> allowed = const <String>{},
}) {
  final offending = body.keys
      .where((key) => kAuthorityBodyKeys.contains(key) && !allowed.contains(key))
      .toList()
    ..sort();
  if (offending.isNotEmpty) {
    throw ApiException(
      statusCode: 422,
      code: 'CLIENT_AUTHORITY_FIELD',
      message: 'Authority fields may not be sent: ${offending.join(', ')}',
    );
  }
}

/// The one HTTP client every role vertical imports. Injectable so tests can
/// exercise the real header/envelope path without Firebase or a network.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    http.Client? httpClient,
    Future<String?> Function()? getIdToken,
  }) : _httpClient = httpClient ?? http.Client(),
       _getIdToken = getIdToken ?? _noToken;

  /// Gen 2 `api` function base URL, e.g. http://localhost:5001.
  final String baseUrl;

  final http.Client _httpClient;
  final Future<String?> Function() _getIdToken;

  static Future<String?> _noToken() async => null;

  /// Builds `baseUrl + /api/ + path` with no doubled slashes.
  Uri buildUri(String path) {
    final base = baseUrl.endsWith('/')
        ? baseUrl.substring(0, baseUrl.length - 1)
        : baseUrl;
    final route = path.startsWith('/') ? path.substring(1) : path;
    return Uri.parse('$base/api/$route');
  }

  Map<String, String> _headers(String token) => <String, String>{
        'Authorization': 'Bearer $token',
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      };

  /// GET with a bearer header and no request body.
  Future<Object?> getJson(String path) => _send('GET', path);

  /// POST a JSON body through the one authenticated seam.
  ///
  /// [allowed] names authority keys this route legitimately forwards as a
  /// validated *target* (e.g. `role`/`uid` on the admin claims route). The
  /// caller's own identity still arrives only through the bearer token (D-06).
  Future<Object?> postJson(
    String path,
    Map<String, dynamic> body, {
    Set<String> allowed = const <String>{},
  }) async {
    assertNoAuthorityFields(body, allowed: allowed);
    return _send('POST', path, body: jsonEncode(body));
  }

  /// PATCH a whitelisted JSON body. Caller-authority fields are always
  /// rejected before a request leaves the device (D-06).
  Future<Object?> patchJson(String path, Map<String, dynamic> body) async {
    assertNoAuthorityFields(body);
    return _send('PATCH', path, body: jsonEncode(body));
  }

  /// DELETE with a bearer header and no request body.
  Future<Object?> deleteJson(String path) => _send('DELETE', path);

  Future<Object?> _send(String method, String path, {String? body}) async {
    final token = await _getIdToken();
    if (token == null || token.isEmpty) {
      throw const ApiException(
        statusCode: 401,
        code: 'UNAUTHENTICATED',
        message: 'Sign in required',
      );
    }
    final uri = buildUri(path);
    final headers = _headers(token);
    final http.Response response;
    if (method == 'GET') {
      response = await _httpClient.get(uri, headers: headers);
    } else if (method == 'POST') {
      response = await _httpClient.post(uri, headers: headers, body: body);
    } else if (method == 'PATCH') {
      response = await _httpClient.patch(uri, headers: headers, body: body);
    } else if (method == 'DELETE') {
      response = await _httpClient.delete(uri, headers: headers);
    } else {
      throw ApiException(
        statusCode: 0,
        code: 'UNSUPPORTED_METHOD',
        message: 'Unsupported HTTP method: $method',
      );
    }
    return _decode(response);
  }

  Object? _decode(http.Response response) {
    if (response.statusCode >= 200 && response.statusCode < 300) {
      final body = response.body;
      return body.isEmpty ? null : jsonDecode(body);
    }
    var code = 'INTERNAL';
    var message = 'Internal server error';
    var details = const <String, dynamic>{};
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map && decoded['error'] is Map) {
        final envelope = decoded['error'] as Map;
        if (envelope['code'] is String) code = envelope['code'] as String;
        if (envelope['message'] is String) {
          message = envelope['message'] as String;
        }
        final rawDetails = envelope['details'];
        if (rawDetails is Map) {
          details = Map<String, dynamic>.from(rawDetails);
        }
      }
    } on Object {
      // Never surface a raw/non-JSON error body to the UI (T-04-03).
    }
    throw ApiException(
      statusCode: response.statusCode,
      code: code,
      message: message,
      details: details,
    );
  }
}
