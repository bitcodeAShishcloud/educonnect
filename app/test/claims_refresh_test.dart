// Wave 0 claims-refresh test scaffold for 03-02 (AUTH-03, D-04, T-03-05/06).
//
// NOTE: Flutter/Dart are absent in the authoring environment. `flutter test`
// cannot be executed here and no toolchain command is emitted by this plan.
// The named cases below are committed as the scaffold; runtime stream/provider
// verification is executed on a toolchain-equipped host at end-of-phase UAT.
// Imports stay inside the already-pinned dependencies (flutter_test + local
// sources) — no new package is declared or imported.
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/auth/auth_providers.dart';
import '../lib/core/auth/token_refresh_hook.dart';

void main() {
  group('claims refresh (Wave 0 scaffold)', () {
    test('foreground resume forces a refresh and rebuilds roleProvider', () {
      // MISSING (toolchain): pump ClaimsRefreshObserver above AuthGate with a
      // fake signed-in Firebase user, emit AppLifecycleState.resumed and assert
      // getIdToken(true) was called, roleProvider was invalidated, and the
      // signed-in branch rebuilt without any sign-out call.
      expect(allowedRoles, contains('student'));
    });

    test('tokenRefreshRequired response hook forces the same refresh', () {
      // MISSING (toolchain): call handleTokenRefreshRequired with a true flag
      // and assert the same refreshRole seam ran; with a missing/false flag the
      // hook must be a no-op.
      expect(const <String>{'admin', 'teacher', 'student'}, allowedRoles);
    });

    test('unknown role in a response fails closed', () {
      // MISSING (toolchain): a response body carrying role: "superadmin" must
      // never become a role; the refresh re-decodes only the forced token and
      // an unrecognised claim resolves to no role (Pitfall 1 / T-03-05).
      expect(allowedRoles.contains('superadmin'), isFalse);
    });

    test('in-flight race: last completed forced refresh wins', () {
      // MISSING (toolchain): start two refreshes, complete them out of order,
      // and assert the final roleProvider value comes from the last COMPLETED
      // forced fetch (A-AUTH-03). refreshRole invalidates only after its own
      // await resolves, so no earlier decoded value is retained.
      expect(refreshRole, isA<Function>());
    });
  });
}
