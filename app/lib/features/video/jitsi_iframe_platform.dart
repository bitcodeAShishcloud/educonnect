// Web strategy for the JitsiMeetingRoom facade (D-02 / D-03 / A-23).
//
// The JS bridge lives behind a conditional import so that `dart:js_interop`
// never enters a native compile: on the test host / desktop a stub is used,
// on Web the real JitsiMeetExternalAPI binding is used. Construction failures
// degrade to the exact blocked copy plus an Open in browser action instead of
// crashing the meeting screen.

import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';

import 'jitsi_iframe_bindings_stub.dart'
    if (dart.library.js_interop) 'jitsi_iframe_bindings_web.dart';
export 'jitsi_iframe_bindings_stub.dart'
    if (dart.library.js_interop) 'jitsi_iframe_bindings_web.dart';

// Shared Jitsi copy (04-UI-SPEC.md Copywriting Contract). These are fixed
// literals: no backend or postMessage payload is ever rendered from them.
const String kJitsiNoRecordingNotice =
    'This class is peer-to-peer. Nothing is recorded or stored.';
const String kJitsiModeratorNotice =
    'Moderator controls are best-effort on this public meeting service.';
const String kJitsiWebBlockedCopy =
    'This browser blocked the video meeting. Open it in your browser instead.';
const String kJitsiUnsupportedPlatformCopy =
    "This meeting opens in your browser — your device doesn't support in-app video.";
const String kOpenInBrowserLabel = 'Open in browser';
const String kJitsiConnectingCopy = 'Connecting to the meeting…';

/// Factory seam: a real Web bridge or a test fake. Returning a [Future] is
/// supported because the external_api.js script loads asynchronously.
typedef JitsiIframeFactory = FutureOr<JitsiIframeController> Function(
  String roomName,
  String elementId,
);

class JitsiIframePlatform extends StatefulWidget {
  const JitsiIframePlatform({
    super.key,
    required this.roomName,
    required this.joinUrl,
    required this.onOpenInBrowser,
    this.factory = createJitsiIframeController,
    this.onControllerReady,
  });

  /// Server-generated bearer secret. Never logged or persisted by this widget.
  final String roomName;

  /// Server-provided join URL. The only URL an external launch may use.
  final String joinUrl;
  final VoidCallback onOpenInBrowser;
  final JitsiIframeFactory factory;

  /// Lets the owning room dispatch control-bar commands to the live iframe
  /// API controller instead of relying on callers to inject a callback (WR-06).
  final ValueChanged<JitsiIframeController>? onControllerReady;

  @override
  State<JitsiIframePlatform> createState() => _JitsiIframePlatformState();
}

class _JitsiIframePlatformState extends State<JitsiIframePlatform> {
  JitsiIframeController? _controller;
  bool _blocked = false;

  // The iframe host id is derived from the room name only as a DOM key; the
  // secret itself is still never written to logs, analytics or Firestore.
  String get _elementId => 'educonnect-jitsi-${widget.roomName}';

  @override
  void initState() {
    super.initState();
    _construct();
  }

  Future<void> _construct() async {
    try {
      final created = widget.factory(widget.roomName, _elementId);
      final controller = created is Future<JitsiIframeController>
          ? await created
          : created;
      if (!mounted) {
        controller.dispose();
        return;
      }
      setState(() => _controller = controller);
      widget.onControllerReady?.call(controller);
    } catch (_) {
      // D-02: an unexpected origin or blocked API must degrade, not crash.
      if (mounted) setState(() => _blocked = true);
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  /// Best-effort command. Public meet.jit.si may refuse any command; failures
  /// are silent and never asserted as guaranteed moderation (D-04).
  void execute(String command) {
    try {
      _controller?.executeCommand(command);
    } catch (_) {
      // Opportunistic only.
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_blocked) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const Text(kJitsiWebBlockedCopy, textAlign: TextAlign.center),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: widget.onOpenInBrowser,
                child: const Text(kOpenInBrowserLabel),
              ),
            ],
          ),
        ),
      );
    }
    return SizedBox(
      height: 320,
      child: kIsWeb
          ? HtmlElementView(viewType: _elementId)
          : const Center(child: Text(kJitsiConnectingCopy)),
    );
  }
}
