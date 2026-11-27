// One reusable Jitsi meeting widget with an injectable platform resolver.
//
// Exactly one strategy is selected per platform (D-03): native SDK on
// Android/iOS, Jitsi IFrame API on Web, webview on macOS, external launch on
// Linux/Windows. kIsWeb is tested before defaultTargetPlatform (A-23) so the
// mobile SDK path can never be reached from Web or desktop. The Web bridge and
// notices are always visible and non-dismissible (VID-01/02, TEACH-04).

import 'package:educonnect/core/theme/app_theme.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'jitsi_external_platform.dart'
    show JitsiExternalPlatform, JitsiUrlLauncher, defaultJitsiUrlLauncher;
import 'jitsi_iframe_platform.dart';
import 'jitsi_native_platform.dart';
import 'jitsi_webview_platform.dart' show JitsiWebviewPlatform;
export 'jitsi_iframe_platform.dart'
    show
        JitsiIframeController,
        JitsiIframeFactory,
        kJitsiConnectingCopy,
        kJitsiModeratorNotice,
        kJitsiNoRecordingNotice,
        kJitsiUnsupportedPlatformCopy,
        kJitsiWebBlockedCopy,
        kOpenInBrowserLabel;
export 'jitsi_native_platform.dart' show JitsiNativeJoin;

enum JitsiPlatformStrategy { native, iframe, webview, external }

typedef JitsiPlatformResolver = JitsiPlatformStrategy Function({
  required bool isWeb,
  required TargetPlatform platform,
});

JitsiPlatformStrategy resolveJitsiPlatform({
  required bool isWeb,
  required TargetPlatform platform,
}) {
  // A-23: Web is decided first — a Web target must never fall into the SDK.
  if (isWeb) return JitsiPlatformStrategy.iframe;
  switch (platform) {
    case TargetPlatform.macOS:
      return JitsiPlatformStrategy.webview;
    case TargetPlatform.linux:
    case TargetPlatform.windows:
      return JitsiPlatformStrategy.external;
    default:
      return JitsiPlatformStrategy.native;
  }
}

class JitsiMeetingRoom extends StatefulWidget {
  const JitsiMeetingRoom({
    super.key,
    required this.roomName,
    required this.joinUrl,
    required this.title,
    required this.isTeacher,
    this.isWebOverride,
    this.platformOverride,
    this.resolver,
    this.iframeFactory,
    this.nativeJoin,
    this.onCommand,
    this.onOpenInBrowser,
    this.urlLauncher,
  });

  /// Server-generated bearer secret. Never logged, cached or constructed here.
  final String roomName;

  /// Server-provided join URL. The only URL an external launch may open.
  final String joinUrl;
  final String title;
  final bool isTeacher;

  /// Test seams: production leaves these null to use the real target.
  final bool? isWebOverride;
  final TargetPlatform? platformOverride;
  final JitsiPlatformResolver? resolver;
  final JitsiIframeFactory? iframeFactory;
  final JitsiNativeJoin? nativeJoin;
  final void Function(String command)? onCommand;
  final VoidCallback? onOpenInBrowser;
  final JitsiUrlLauncher? urlLauncher;

  @override
  State<JitsiMeetingRoom> createState() => _JitsiMeetingRoomState();
}

class _JitsiMeetingRoomState extends State<JitsiMeetingRoom> {
  /// Registered by the active platform when its controller is ready. Commands
  /// are dispatched here so callers no longer have to inject a production
  /// callback for the control bar to do anything (WR-06).
  void Function(String)? _platformCommand;

  void _registerIframeController(JitsiIframeController controller) {
    if (!mounted) {
      controller.dispose();
      return;
    }
    setState(() => _platformCommand = controller.executeCommand);
  }

  void _dispatchCommand(String command) {
    // The injected seam stays observable for tests/embedders; the active
    // platform receives every command even when no seam was supplied.
    widget.onCommand?.call(command);
    _platformCommand?.call(command);
  }

  @override
  Widget build(BuildContext context) {
    final strategy = (widget.resolver ?? resolveJitsiPlatform)(
      isWeb: widget.isWebOverride ?? kIsWeb,
      platform: widget.platformOverride ?? defaultTargetPlatform,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 16),
        Expanded(child: _buildBody(strategy)),
        _PersistentNotices(isTeacher: widget.isTeacher),
        _JitsiControlBar(onCommand: _dispatchCommand),
      ],
    );
  }

  Widget _buildBody(JitsiPlatformStrategy strategy) {
    switch (strategy) {
      case JitsiPlatformStrategy.iframe:
        return JitsiIframePlatform(
          roomName: widget.roomName,
          joinUrl: widget.joinUrl,
          factory: widget.iframeFactory ?? createJitsiIframeController,
          onOpenInBrowser: widget.onOpenInBrowser ?? () {},
          onControllerReady: _registerIframeController,
        );
      case JitsiPlatformStrategy.native:
        return JitsiNativePlatform(
          roomName: widget.roomName,
          joinUrl: widget.joinUrl,
          title: widget.title,
          isTeacher: widget.isTeacher,
          join: widget.nativeJoin ?? joinJitsiNative,
        );
      case JitsiPlatformStrategy.webview:
        return JitsiWebviewPlatform(
          roomName: widget.roomName,
          joinUrl: widget.joinUrl,
          launcher: widget.urlLauncher ?? defaultJitsiUrlLauncher,
        );
      case JitsiPlatformStrategy.external:
        return JitsiExternalPlatform(
          roomName: widget.roomName,
          joinUrl: widget.joinUrl,
          launcher: widget.urlLauncher ?? defaultJitsiUrlLauncher,
        );
    }
  }
}

class _PersistentNotices extends StatelessWidget {
  const _PersistentNotices({required this.isTeacher});

  final bool isTeacher;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _Notice(text: kJitsiNoRecordingNotice),
        if (isTeacher) _Notice(text: kJitsiModeratorNotice),
      ],
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(8),
      color: AppTheme.container,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Icon(Icons.info_outline, color: AppTheme.accent, size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _JitsiControlBar extends StatelessWidget {
  const _JitsiControlBar({this.onCommand});

  final void Function(String command)? onCommand;

  Widget _control(IconData icon, String tooltip, String command) {
    return IconButton(
      key: ValueKey<String>(command),
      icon: Icon(icon),
      tooltip: tooltip,
      // Material 3 minimum 48x48dp hit region; 8px gap in the Wrap below.
      constraints: const BoxConstraints.tightFor(width: 48, height: 48),
      onPressed: () => onCommand?.call(command),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        alignment: WrapAlignment.center,
        children: <Widget>[
          _control(Icons.screen_share, 'Screen share', 'toggleShareScreen'),
          _control(Icons.chat_bubble_outline, 'Chat', 'toggleChat'),
          _control(Icons.front_hand, 'Raise hand', 'toggleRaiseHand'),
          _control(Icons.mic, 'Microphone', 'toggleAudio'),
          _control(Icons.videocam, 'Camera', 'toggleVideo'),
          _control(Icons.call_end, 'Leave meeting', 'hangup'),
        ],
      ),
    );
  }
}
