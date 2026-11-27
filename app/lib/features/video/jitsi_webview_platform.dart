// macOS strategy for the JitsiMeetingRoom facade (D-03).
//
// Embeds the server join URL in webview_flutter. The mobile SDK is never
// imported here. If the host cannot provide a webview, the honest
// platform-limit copy and Open in browser action remain available rather than
// leaving a blank container.

import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'jitsi_external_platform.dart'
    show JitsiUrlLauncher, defaultJitsiUrlLauncher, isLockedJitsiJoinUrl;
import 'jitsi_iframe_platform.dart'
    show kJitsiUnsupportedPlatformCopy, kOpenInBrowserLabel;

class JitsiWebviewPlatform extends StatefulWidget {
  const JitsiWebviewPlatform({
    super.key,
    required this.roomName,
    required this.joinUrl,
    this.launcher = defaultJitsiUrlLauncher,
  });

  final String roomName;
  final String joinUrl;
  final JitsiUrlLauncher launcher;

  @override
  State<JitsiWebviewPlatform> createState() => _JitsiWebviewPlatformState();
}

class _JitsiWebviewPlatformState extends State<JitsiWebviewPlatform> {
  WebViewController? _controller;
  bool _unavailable = false;

  @override
  void initState() {
    super.initState();
    try {
      if (!isLockedJitsiJoinUrl(widget.joinUrl)) {
        throw StateError('not a locked meet.jit.si join URL');
      }
      _controller = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..loadRequest(Uri.parse(widget.joinUrl));
    } catch (_) {
      // Unsupported host or untrusted URL: degrade to the honest fallback.
      _unavailable = true;
    }
  }

  Future<void> _openInBrowser() async {
    if (!isLockedJitsiJoinUrl(widget.joinUrl)) return;
    try {
      await widget.launcher(Uri.parse(widget.joinUrl));
    } catch (_) {
      // Keep the notice visible; never log the room secret.
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    if (_unavailable || controller == null) {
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
    return WebViewWidget(controller: controller);
  }
}
