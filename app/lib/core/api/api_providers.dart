// Injectable API seam for the 04-01 tracer. The base URL comes only from a
// build-time --dart-define; the token comes only from FirebaseAuth on each
// request (T-04-01). No token is persisted and no role/uid is read from a
// response body (D-06).
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api_client.dart';

/// Base URL of the Gen 2 `api` onRequest function. Operator-supplied per
/// environment: http://10.0.2.2:5001 on Android emulator,
/// http://localhost:5001 on desktop/Web.
final Provider<String> apiBaseUrlProvider = Provider<String>((ref) {
  return const String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:5001',
  );
});

/// The shared default HTTP client: the same dart-defined base URL and the
/// same current-user token closure the provider below uses, factored out so
/// non-Riverpod call sites (the announcement topic sync on sign-out) build
/// the identical client. [baseUrl] lets provider callers pass an overridden
/// base; without it the build-time --dart-define is read. The token closure
/// re-reads the CURRENT signed-in user on every request — no token or role is
/// cached.
ApiClient buildDefaultApiClient({String? baseUrl}) {
  return ApiClient(
    baseUrl: baseUrl ??
        const String.fromEnvironment(
          'API_BASE_URL',
          defaultValue: 'http://localhost:5001',
        ),
    getIdToken: () async => FirebaseAuth.instance.currentUser?.getIdToken(),
  );
}

/// The single HTTP client.
final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((ref) {
  // The watched value is forwarded, so an override of apiBaseUrlProvider
  // (tests, alternate environments) actually redirects this client instead of
  // silently falling back to the compile-time URL (WR-04).
  return buildDefaultApiClient(baseUrl: ref.watch(apiBaseUrlProvider));
});

/// Immutable, typed counts from GET /api/admin/dashboard (A-05). Only the three
/// numeric fields are consumed; no authority field is read from the response.
class AdminDashboardCounts {
  const AdminDashboardCounts({
    required this.users,
    required this.meetings,
    required this.exams,
  });

  final int users;
  final int meetings;
  final int exams;
}

/// Reads the three bounded counts through the one ApiClient path.
///
/// `retry` is disabled deliberately: Riverpod 3 retries failed async providers
/// by default, but T-04-05 requires a bounded single request and an explicit
/// Retry action — never an unbounded background loop (and never a hidden FCM
/// or billing load). The UI triggers the one retry via `ref.invalidate`.
final FutureProvider<AdminDashboardCounts> adminDashboardProvider =
    FutureProvider<AdminDashboardCounts>((ref) async {
  final body = await ref.watch(apiClientProvider).getJson('admin/dashboard');
  if (body is! Map) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed dashboard response',
    );
  }

  int count(Object? key) {
    final value = body[key];
    if (value is num) return value.toInt();
    if (value is String) return int.tryParse(value) ?? 0;
    return 0;
  }

  return AdminDashboardCounts(
    users: count('users'),
    meetings: count('meetings'),
    exams: count('exams'),
  );
}, retry: (retryCount, error) => null);
