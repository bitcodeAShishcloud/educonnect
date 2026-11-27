// Linux / Windows strategy for the JitsiMeetingRoom facade (D-03, T-04-24).
//
// Opens ONLY the server-provided join URL externally. Room names are never
// constructed on the client, and any URL outside the locked meet.jit.si base
// is rejected before a launch is attempted. No mobile SDK or FCM is imported.

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'jitsi_iframe_platform.dart'
    show kJitsiUnsupportedPlatformCopy, kOpenInBrowserLabel;

const String _jitsiHost = 'meet.jit.si';
const String _jitsiScheme = 'https';

typedef JitsiUrlLauncher = Future<bool> Function(Uri url);

Future<bool> defaultJitsiUrlLauncher(Uri url) => launchUrl(url);

/// True only for a well-formed https://meet.jit.si/... URL from the server.
bool isLockedJitsiJoinUrl(String value) {
  final uri = Uri.tryParse(value);
  if (uri == null || uri.scheme != _jitsiScheme || uri.host != _jitsiHost) {
    return false;
  }
  return uri.path.startsWith('/') && uri.path.length > 1;
}

class JitsiExternalPlatform extends StatelessWidget {
  const JitsiExternalPlatform({
    super.key,
    required this.roomName,
    required this.joinUrl,
    this.launcher = defaultJitsiUrlLauncher,
  });

  /// Server-generated bearer secret, shown nowhere and never logged.
  final String roomName;

  /// Server-provided join URL — the only value a launcher may receive.
  final String joinUrl;
  final JitsiUrlLauncher launcher;

  Future<void> _openInBrowser() async {
    if (!isLockedJitsiJoinUrl(joinUrl)) return;
    try {
      await launcher(Uri.parse(joinUrl));
    } catch (_) {
      // The platform-limit notice stays visible; no secret is logged.
    }
  }

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const Text(kJitsiUnsupportedPlatformCopy, textAlign: TextAlign.center),
            const SizedBox(height: 8),
            FilledButton(
              onPressed: _openInBrowser,
              child: const Text(kOpenInBrowserLabel),
            ),
          ],
        ),
      ),
    );
  }
}
