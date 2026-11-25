// Honest desktop notification limitation copy (NOTIF-06, D-05, UI-SPEC
// platform-limit row). Native FCM does not exist on Linux/Windows/macOS; the
// Firestore listener in local_platform.dart can only deliver while the app is
// running. This note is rendered by AdaptiveShell on desktop targets.
//
// Sensitive-by-design copy: informational only — it uses body text styling,
// never the reserved accent or destructive colors from UI-SPEC.md.
import 'package:flutter/material.dart';

const String desktopNotificationsLimitation =
    'Notifications on desktop work only while the app is open. '
    'You will not receive alerts when the app is closed.';

class DesktopNotice extends StatelessWidget {
  const DesktopNotice({super.key});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: desktopNotificationsLimitation,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Text(
          desktopNotificationsLimitation,
          maxLines: 3,
          overflow: TextOverflow.ellipsis,
          style: Theme.of(context).textTheme.bodyMedium,
        ),
      ),
    );
  }
}
