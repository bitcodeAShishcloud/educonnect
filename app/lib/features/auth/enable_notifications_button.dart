// Dedicated post-sign-in notification permission control (NOTIF-01, D-08,
// A-RESEARCH-A7). iOS 16.4+ Home-Screen web push requires a dedicated user
// gesture, so permission is NEVER requested from the Sign In gesture. This is
// a separate control on the student dashboard, not a second primary CTA.
// Icon-only affordances (if any) carry Tooltip + Semantics labels (D-06).
import 'package:flutter/material.dart';

import '../../core/notifications/notification_service.dart';

class EnableNotificationsButton extends StatelessWidget {
  const EnableNotificationsButton({
    super.key,
    required this.uid,
    this.onResult,
  });

  /// The signed-in uid used only to address the user's own token array.
  final String uid;

  /// Reports the real registration outcome so the host can show an accurate
  /// non-blocking note when permission was denied or is unavailable.
  final void Function(bool granted)? onResult;

  @override
  Widget build(BuildContext context) {
    final supported = notificationService.isSupported;
    return Tooltip(
      message: supported
          ? 'Enable notifications for this device'
          : 'Notifications are not available on this device',
      child: Semantics(
        button: true,
        enabled: supported,
        label: 'Enable notifications',
        child: FilledButton.icon(
          onPressed: supported
              ? () async {
                  final granted = await notificationService.register(uid);
                  onResult?.call(granted);
                }
              : null,
          icon: const Icon(Icons.notifications_none),
          label: const Text(
            'Enable notifications',
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          ),
          style: FilledButton.styleFrom(
            backgroundColor: const Color(0xFF0D47A1),
            disabledBackgroundColor: const Color(0xFFE8F0FE),
            minimumSize: const Size(48, 48), // Material 3 minimum hit target
          ),
        ),
      ),
    );
  }
}
