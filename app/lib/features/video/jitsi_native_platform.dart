// Android / iOS strategy for the JitsiMeetingRoom facade (D-03).
//
// This is the ONLY file under app/lib/features/video that imports the mobile
// SDK. Web and desktop strategies never import it. The join URL is validated
// against the locked meet.jit.si base; the room secret comes from the server
// join response and is never logged or persisted here.

import 'package:flutter/material.dart';
import 'package:jitsi_meet_flutter_sdk/jitsi_meet_flutter_sdk.dart';

import 'jitsi_iframe_platform.dart' show kJitsiConnectingCopy;

const String _jitsiBaseUrl = 'https://meet.jit.si';

typedef JitsiNativeJoin = Future<void> Function({
  required String roomName,
  required String joinUrl,
  required String title,
  required bool isTeacher,
});

/// Joins the in-app native meeting. [joinUrl] is used only as a trust check:
/// the native SDK joins by the server-generated room name, never by a string
/// the client assembled (T-04-24).
Future<void> joinJitsiNative({
  required String roomName,
  required String joinUrl,
  required String title,
  required bool isTeacher,
}) async {
  assert(
    joinUrl.startsWith('$_jitsiBaseUrl/'),
    'only the locked meet.jit.si join URL may be used',
  );
  await JitsiMeet().join(
    JitsiMeetConferenceOptions(
      room: roomName,
      serverURL: _jitsiBaseUrl,
      featureFlags: <String, Object?>{
        FeatureFlags.welcomePageEnabled: false,
        FeatureFlags.preJoinPageEnabled: false,
        FeatureFlags.raiseHandEnabled: true,
        FeatureFlags.recordingEnabled: false,
        FeatureFlags.iosRecordingEnabled: false,
      },
    ),
  );
}

class JitsiNativePlatform extends StatefulWidget {
  const JitsiNativePlatform({
    super.key,
    required this.roomName,
    required this.joinUrl,
    required this.title,
    required this.isTeacher,
    this.join = joinJitsiNative,
  });

  final String roomName;
  final String joinUrl;
  final String title;
  final bool isTeacher;
  final JitsiNativeJoin join;

  @override
  State<JitsiNativePlatform> createState() => _JitsiNativePlatformState();
}

class _JitsiNativePlatformState extends State<JitsiNativePlatform> {
  bool _joinStarted = false;

  @override
  void initState() {
    super.initState();
    _joinOnce();
  }

  Future<void> _joinOnce() async {
    if (_joinStarted) return;
    _joinStarted = true;
    try {
      await widget.join(
        roomName: widget.roomName,
        joinUrl: widget.joinUrl,
        title: widget.title,
        isTeacher: widget.isTeacher,
      );
    } catch (_) {
      // The native meeting UI reports its own connection failures. No room
      // secret is written to a log here (T-04-22).
    }
    if (!mounted) return;
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return const Center(child: Text(kJitsiConnectingCopy));
  }
}
