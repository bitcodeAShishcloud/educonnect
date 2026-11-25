// Non-blocking notification-permission note (NOTIF-01, A-NOTIF-01, UI-SPEC
// permission-denied row). Denial or unavailability never disables a dashboard:
// the app remains fully usable and the note carries no blocking action.
import 'package:flutter/material.dart';

class PermissionNote extends StatelessWidget {
  const PermissionNote({
    super.key,
    this.denied = false,
    this.unavailable = false,
  });

  /// True when the user explicitly declined notification permission.
  final bool denied;

  /// True when this platform has no notification path in Phase 3 (desktop).
  final bool unavailable;

  @override
  Widget build(BuildContext context) {
    if (!denied && !unavailable) return const SizedBox.shrink();

    final message = unavailable
        ? 'Notifications are not available on this device. EduConnect still works normally.'
        : 'Notifications are turned off. You can keep using all of EduConnect and enable them any time from the button above.';

    return Semantics(
      label: message,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        color: const Color(0xFFE8F0FE),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            const Icon(Icons.info_outline, color: Color(0xFF0D47A1)),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w400,
                  height: 1.5,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
