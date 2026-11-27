// 04-05 Task 1 (RED): the Jitsi platform facade contract.
//
// These tests describe behavior only: platform selection, the Web IFrame
// blocked fallback, the two persistent notices and the 48dp control bar.
// No Firebase credentials, platform SDK invocation or network is involved.
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/video/jitsi_meeting_room.dart';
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

Future<void> _pumpRoom(
  WidgetTester tester, {
  required bool isWeb,
  required TargetPlatform platform,
  bool isTeacher = false,
  List<String>? commands,
  JitsiIframeFactory? iframeFactory,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.theme,
      home: JitsiMeetingRoom(
        roomName: _roomName,
        joinUrl: _joinUrl,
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
}
