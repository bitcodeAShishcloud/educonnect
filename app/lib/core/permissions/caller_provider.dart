// Caller permission state and the stale-token/403 contracts (PERM-03).
//
// The permissions map comes from GET /api/auth/me, which re-reads
// users/{uid}.permissions on the server. The client renders advice only: the
// requirePermission middleware from 06-01 remains the control (T-06-10).
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show ProviderOrFamily;

import '../api/api_client.dart';
import '../api/api_providers.dart';
import '../auth/token_refresh_hook.dart';
import 'caller.dart';

/// Fixed client copy keyed by HTTP status code. The raw server message is
/// never rendered (T-06-12).
const String kPermissionDeniedActionCopy =
    "You don't have permission to do that. Ask an admin to enable it.";
const String kPermissionDeniedAdminCopy = "You don't have access to this.";
const String kSessionStaleCopy = 'Your session is out of date. Sign in again.';

bool _isStaleToken(ApiException error) =>
    error.statusCode == 401 && error.code == 'TOKEN_STALE';

/// Runs [fetch], and on exactly one `401 TOKEN_STALE` forces one token refresh
/// through [refreshToken] and retries exactly once. A second stale response
/// fails closed with fixed copy (T-06-11): no unbounded refresh/retry loop.
///
/// Takes the refresh action and the fetch as functions (not a provider [Ref])
/// so both provider and widget callers can use the one contract: every call
/// that can receive `TOKEN_STALE` from `authorizePrivileged` is wrapped, not
/// just the `/auth/me` read that can never emit it.
Future<T> withStaleTokenRetry<T>(
  Future<void> Function() refreshToken,
  Future<T> Function() fetch,
) async {
  try {
    return await fetch();
  } on ApiException catch (error) {
    if (!_isStaleToken(error)) rethrow;
    await refreshToken();
    try {
      return await fetch();
    } on ApiException catch (retryError) {
      if (_isStaleToken(retryError)) {
        throw const ApiException(
          statusCode: 401,
          code: 'TOKEN_STALE',
          message: kSessionStaleCopy,
        );
      }
      rethrow;
    }
  }
}

/// Maps a typed API failure to fixed UI copy and invalidates the cached caller
/// on a 403 so the affected control re-renders disabled.
///
/// Takes the invalidation action itself (`ref.invalidate` works for both a
/// provider [Ref] and a widget `WidgetRef`, which share no public base type)
/// so screens and providers use one contract.
///
/// Returns `null` for any non-403 status: the caller keeps its generic copy.
String? handlePermissionDenied(
  void Function(ProviderOrFamily provider) invalidate,
  ApiException error,
) {
  if (error.statusCode != 403) return null;
  invalidate(callerProvider);
  return kPermissionDeniedActionCopy;
}

/// Maps a surviving `TOKEN_STALE` to fixed copy and invalidates the cached
/// caller so the affected controls re-render from the server state. Returns
/// `null` for any other error (the caller keeps its generic copy).
String? handleStaleSession(
  void Function(ProviderOrFamily provider) invalidate,
  ApiException error,
) {
  if (error.code != 'TOKEN_STALE') return null;
  invalidate(callerProvider);
  return kSessionStaleCopy;
}

/// One cached caller read. `retry` is disabled deliberately: the stale-token
/// contract above is the only retry, and the UI triggers it explicitly.
final FutureProvider<Caller> callerProvider = FutureProvider<Caller>(
  (ref) async {
    final api = ref.watch(apiClientProvider);
    final body = await withStaleTokenRetry(
      () => ref.read(tokenRefreshHandlerProvider)(),
      () => api.getJson('auth/me'),
    );
    if (body is! Map) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed caller response',
      );
    }
    return Caller.fromJson(Map<String, dynamic>.from(body));
  },
  retry: (retryCount, error) => null,
);
