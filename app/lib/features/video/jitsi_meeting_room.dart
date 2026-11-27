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

import 'jitsi_iframe_platform.dart';
import 'jitsi_native_platform.dart';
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

class JitsiMeetingRoom extends StatelessWidget {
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

  @override
  Widget build(BuildContext context) {
    final strategy = (resolver ?? resolveJitsiPlatform)(
      isWeb: isWebOverride ?? kIsWeb,
      platform: platformOverride ?? defaultTargetPlatform,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 16),
        Expanded(child: _buildBody(strategy)),
        _PersistentNotices(isTeacher: isTeacher),
        _JitsiControlBar(onCommand: onCommand),
      ],
    );
  }

  Widget _buildBody(JitsiPlatformStrategy strategy) {
    switch (strategy) {
      case JitsiPlatformStrategy.iframe:
        return JitsiIframePlatform(
          roomName: roomName,
          joinUrl: joinUrl,
          factory: iframeFactory ?? createJitsiIframeController,
          onOpenInBrowser: onOpenInBrowser ?? () {},
        );
      case JitsiPlatformStrategy.native:
        return JitsiNativePlatform(
          roomName: roomName,
          joinUrl: joinUrl,
          title: title,
          isTeacher: isTeacher,
          join: nativeJoin ?? joinJitsiNative,
        );
      // Task 2 replaces these two branches with the webview and external
      // launch strategies. Until then they show the honest platform-limit
      // copy and recovery action rather than a blank container.
      case JitsiPlatformStrategy.webview:
      case JitsiPlatformStrategy.external:
        return _OpenInBrowserNotice(
          copy: kJitsiUnsupportedPlatformCopy,
          onOpen: onOpenInBrowser ?? () {},
        );
    }
  }
}

class _OpenInBrowserNotice extends StatelessWidget {
  const _OpenInBrowserNotice({required this.copy, required this.onOpen});

  final String copy;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(copy, textAlign: TextAlign.center),
            const SizedBox(height: 8),
            FilledButton(
              onPressed: onOpen,
              child: const Text(kOpenInBrowserLabel),
            ),
          ],
        ),
      ),
    );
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
