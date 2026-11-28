// Server-response refresh hook (AUTH-03, D-04, T-03-05).
//
// claimsService.setRole() returns `{ uid, role, tokenRefreshRequired: true }`
// (functions/src/services/claimsService.js:40). This hook consumes ONLY the
// boolean `tokenRefreshRequired` as a *trigger*: any `role` or `uid` field in
// the same body is deliberately ignored. Role can only come from a freshly
// forced Firebase ID token, re-decoded by auth_providers.dart, so a forged or
// stale response can never become an authority input.
//
// Phase 3 delivers and proves the hook. The HTTP client that would call it
// lands with the feature API calls in Phase 4; no package is added here.
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth_providers.dart';

/// The single forced-refresh action. Defaults to the real [refreshRole] seam;
/// tests override it so the trigger contract can be proven without Firebase.
final Provider<Future<void> Function()> tokenRefreshHandlerProvider =
    Provider<Future<void> Function()>((ref) => () => refreshRole(ref));

/// Bridge from a widget's `WidgetRef` to the provider-side [Ref] this hook
/// requires (same seam as `claims_refresh_observer.dart`).
final Provider<Ref> tokenRefreshRefProvider = Provider<Ref>((ref) => ref);

/// Call from a feature API response handler when the server signals that
/// claims changed. A missing, non-map or false flag is a no-op.
///
/// The [responseBody] map is read only for `tokenRefreshRequired == true`;
/// no identity or role value is extracted from it. The forced token re-decode
/// in [refreshRole] is the only source of a new client role.
Future<void> handleTokenRefreshRequired(
  Ref ref,
  Map<String, dynamic>? responseBody,
) async {
  if (responseBody?['tokenRefreshRequired'] != true) return;
  await ref.read(tokenRefreshHandlerProvider)();
}
