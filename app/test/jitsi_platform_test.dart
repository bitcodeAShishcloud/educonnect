// 04-05 Jitsi platform facade: resolver, Web fallback, notices, controls and
// the macOS / Linux / Windows strategies. No Firebase credentials, platform
// SDK invocation or network is involved — every platform seam is injected.
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/video/jitsi_external_platform.dart';
import 'package:educonnect/features/video/jitsi_meeting_room.dart';
import 'package:educonnect/features/video/jitsi_webview_platform.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

const String _roomName = 'ec-TestRoomSecretFromServer';
const String _joinUrl = 'https://meet.jit.si/ec-TestRoomSecretFromServer';

class _ThrowingIframeController implements JitsiIframeController {
  @override
  void executeCommand(String command) {}

  @override
  void dispose() {}
}

class _RecordingLauncher {
  final List<Uri> calls = <Uri>[];

  Future<bool> call(Uri url) async {
    calls.add(url);
    return true;
  }
}

Future<void> _pumpRoom(
  WidgetTester tester, {
  required bool isWeb,
  required TargetPlatform platform,
  bool isTeacher = false,
  List<String>? commands,
  JitsiIframeFactory? iframeFactory,
  String joinUrl = _joinUrl,
  JitsiUrlLauncher? urlLauncher,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.theme,
      home: JitsiMeetingRoom(
        roomName: _roomName,
        joinUrl: joinUrl,
        title: 'Live Class',
        isTeacher: isTeacher,
        isWebOverride: isWeb,
        platformOverride: platform,
        onCommand: commands?.add,
        // Keep widget tests free of real SDK channel calls.
        nativeJoin: ({
          required roomName,
          required joinUrl,
          required title,
          required isTeacher,
        }) async {},
        iframeFactory: iframeFactory ?? (_, __) => _ThrowingIframeController(),
        urlLauncher: urlLauncher,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('platform resolver', () {
    test('returns the native strategy for Android and iOS', () {
      expect(
        resolveJitsiPlatform(isWeb: false, platform: TargetPlatform.android),
        JitsiPlatformStrategy.native,
      );
      expect(
        resolveJitsiPlatform(isWeb: false, platform: TargetPlatform.iOS),
        JitsiPlatformStrategy.native,
      );
    });

    test('returns the IFrame strategy for Web before any platform check', () {
      // A-23: kIsWeb is checked before defaultTargetPlatform. Even when the
      // host reports a mobile platform, Web must never select the SDK path.
      expect(
        resolveJitsiPlatform(isWeb: true, platform: TargetPlatform.android),
        JitsiPlatformStrategy.iframe,
      );
      expect(
        resolveJitsiPlatform(isWeb: true, platform: TargetPlatform.iOS),
        JitsiPlatformStrategy.iframe,
      );
    });
  });

  testWidgets('a blocked Web IFrame shows the exact copy and Open in browser',
      (tester) async {
    await _pumpRoom(
      tester,
      isWeb: true,
      platform: TargetPlatform.android,
      iframeFactory: (_, __) => throw StateError('iframe blocked'),
    );

    expect(
      find.text(kJitsiWebBlockedCopy),
      findsOneWidget,
      reason: 'the blocked Web path must degrade, not crash',
    );
    expect(find.text(kOpenInBrowserLabel), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('both persistent notices are present and moderator copy is teacher-only',
      (tester) async {
    await _pumpRoom(
      tester,
      isWeb: false,
      platform: TargetPlatform.android,
      isTeacher: false,
    );

    expect(find.text(kJitsiNoRecordingNotice), findsOneWidget);
    expect(find.text(kJitsiModeratorNotice), findsNothing);

    await _pumpRoom(
      tester,
      isWeb: false,
      platform: TargetPlatform.android,
      isTeacher: true,
    );

    expect(find.text(kJitsiNoRecordingNotice), findsOneWidget);
    expect(find.text(kJitsiModeratorNotice), findsOneWidget);
  });

  testWidgets('control bar exposes six 48x48dp targets with 8px gaps',
      (tester) async {
    final commands = <String>[];
    await _pumpRoom(
      tester,
      isWeb: true,
      platform: TargetPlatform.android,
      commands: commands,
    );

    const icons = <IconData>[
      Icons.screen_share,
      Icons.chat_bubble_outline,
      Icons.front_hand,
      Icons.mic,
      Icons.videocam,
      Icons.call_end,
    ];
    for (final icon in icons) {
      final button = find.byWidgetPredicate(
        (widget) =>
            widget is IconButton &&
            widget.icon is Icon &&
            (widget.icon as Icon).icon == icon,
      );
      expect(button, findsOneWidget, reason: 'missing control $icon');
      final IconButton actual = tester.widget(button);
      expect(actual.constraints, const BoxConstraints.tightFor(width: 48, height: 48));
    }

    final bar = tester.widget<Wrap>(find.byType(Wrap));
    expect(bar.spacing, AppTheme.spaceSm);
  });

  group('desktop strategies (Task 2)', () {
    test('resolver maps macOS to webview and Linux/Windows to external', () {
      expect(
        resolveJitsiPlatform(isWeb: false, platform: TargetPlatform.macOS),
        JitsiPlatformStrategy.webview,
      );
      expect(
        resolveJitsiPlatform(isWeb: false, platform: TargetPlatform.linux),
        JitsiPlatformStrategy.external,
      );
      expect(
        resolveJitsiPlatform(isWeb: false, platform: TargetPlatform.windows),
        JitsiPlatformStrategy.external,
      );
    });

    testWidgets('macOS renders the webview strategy, not the external fallback',
        (tester) async {
      await _pumpRoom(
        tester,
        isWeb: false,
        platform: TargetPlatform.macOS,
      );
      expect(find.byType(JitsiWebviewPlatform), findsOneWidget);
      expect(find.byType(JitsiExternalPlatform), findsNothing);
    });

    testWidgets('Linux and Windows launch the exact server join URL',
        (tester) async {
      for (final platform in <TargetPlatform>[
        TargetPlatform.linux,
        TargetPlatform.windows,
      ]) {
        final launcher = _RecordingLauncher();
        await _pumpRoom(
          tester,
          isWeb: false,
          platform: platform,
          urlLauncher: launcher.call,
        );

        expect(find.byType(JitsiExternalPlatform), findsOneWidget);
        expect(find.text(kJitsiUnsupportedPlatformCopy), findsOneWidget);
        expect(find.text(kOpenInBrowserLabel), findsOneWidget);

        await tester.tap(find.text(kOpenInBrowserLabel));
        await tester.pumpAndSettle();

        expect(launcher.calls, <Uri>[Uri.parse(_joinUrl)]);
      }
    });

    testWidgets('an off-base join URL is never launched', (tester) async {
      final launcher = _RecordingLauncher();
      await _pumpRoom(
        tester,
        isWeb: false,
        platform: TargetPlatform.linux,
        joinUrl: 'https://evil.example/room',
        urlLauncher: launcher.call,
      );

      await tester.tap(find.text(kOpenInBrowserLabel));
      await tester.pumpAndSettle();

      expect(launcher.calls, isEmpty);
    });
  });
}
