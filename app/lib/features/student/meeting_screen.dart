// Authorized in-app live-class join (STUD-02, VID-01..03, D-03/D-06).
//
// This screen is a thin consumer of the server join route. The room name and
// join URL are bearer capabilities: they are read from the response field by
// field, handed to JitsiMeetingRoom unchanged, never constructed locally,
// logged, cached or persisted. A 403 renders the exact fail-closed copy and
// mounts no room widget. Caller identity reaches the server only through the
// bearer token — the GET carries no body, so no role/uid can be forged here.
import 'package:flutter/material.dart';

import '../../core/api/api_client.dart';
import '../../shared/widgets/error_banner.dart';
import '../video/jitsi_external_platform.dart' show JitsiUrlLauncher;
import '../video/jitsi_iframe_platform.dart' show JitsiIframeFactory;
import '../video/jitsi_meeting_room.dart'
    show
        JitsiMeetingRoom,
        JitsiNativeJoin,
        kJitsiConnectingCopy;
import 'home_screen.dart' show kJoinClassLabel;

export '../video/jitsi_meeting_room.dart' show kJitsiConnectingCopy;

/// Exact cross-role / non-enrolled access copy from 04-UI-SPEC.md. Fail closed:
/// no room name, join URL or meeting title is rendered with this message.
const String kMeetingAccessDeniedCopy = "You don't have access to this.";

/// Fixed copy for the server's 409 MEETING_CANCELLED: no room is mounted and
/// no rejoin is offered (the server gate remains authoritative).
const String kMeetingCancelledCopy = 'This live class was cancelled.';

const String kMeetingCancelLabel = 'Cancel';
const String kMeetingRetryLabel = 'Retry';
const String kMeetingLoadErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kMeetingIdleTitle = 'Live Class';

/// The only three server fields the client consumes from the join response.
/// Questions, answer keys, uid and role never enter this model.
class MeetingJoinInfo {
  const MeetingJoinInfo({
    required this.roomName,
    required this.joinUrl,
    required this.title,
  });

  final String roomName;
  final String joinUrl;
  final String title;

  Map<String, Object?> toJson() => <String, Object?>{
        'roomName': roomName,
        'joinUrl': joinUrl,
        'title': title,
      };
}

typedef MeetingJoinLoader = Future<MeetingJoinInfo> Function(String meetingId);

/// The one HTTP seam: GET /api/meetings/:meetingId/join through ApiClient.
/// A GET has no request body, so no role/uid/marks/answer key can be smuggled
/// (D-06, T-04-29). The response is projected field by field; a malformed or
/// unauthorized response throws before any room widget is mounted.
Future<MeetingJoinInfo> loadMeetingJoinInfo(
  ApiClient apiClient,
  String meetingId,
) async {
  final body = await apiClient.getJson('meetings/$meetingId/join');
  if (body is! Map) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed join response',
    );
  }
  final room = body['jitsi_room_name'];
  final url = body['join_url'];
  if (room is! String || room.isEmpty || url is! String || url.isEmpty) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed join response',
    );
  }
  return MeetingJoinInfo(
    roomName: room,
    joinUrl: url,
    title: (body['title'] ?? '').toString(),
  );
}

enum _MeetingPhase {
  connecting,
  joined,
  denied,
  failed,
  cancelled,
  meetingCancelled
}

/// Renders the authorized room secret through the reusable platform facade.
/// All platform seams are injectable so a widget test never opens a real
/// Firebase connection, native SDK channel or browser.
class MeetingScreen extends StatefulWidget {
  const MeetingScreen({
    super.key,
    required this.meetingId,
    required this.apiClient,
    this.title,
    this.loader,
    this.isWebOverride,
    this.platformOverride,
    this.nativeJoin,
    this.iframeFactory,
    this.urlLauncher,
    this.onCommand,
  });

  final String meetingId;
  final ApiClient apiClient;

  /// Display-only heading; the room name is always the server value.
  final String? title;

  /// Test seam. Production uses [loadMeetingJoinInfo] with [apiClient].
  final MeetingJoinLoader? loader;

  // Platform seams forwarded verbatim to JitsiMeetingRoom.
  final bool? isWebOverride;
  final TargetPlatform? platformOverride;
  final JitsiNativeJoin? nativeJoin;
  final JitsiIframeFactory? iframeFactory;
  final JitsiUrlLauncher? urlLauncher;
  final void Function(String command)? onCommand;

  @override
  State<MeetingScreen> createState() => _MeetingScreenState();
}

class _MeetingScreenState extends State<MeetingScreen> {
  _MeetingPhase _phase = _MeetingPhase.connecting;
  MeetingJoinInfo? _info;
  bool _cancelled = false;

  @override
  void initState() {
    super.initState();
    _startJoin();
  }

  void _startJoin() {
    if (!mounted) return;
    setState(() {
      _phase = _MeetingPhase.connecting;
      _info = null;
      _cancelled = false;
    });
    final loader = widget.loader ??
        (String id) => loadMeetingJoinInfo(widget.apiClient, id);
    loader(widget.meetingId).then(
      (info) {
        if (!mounted || _cancelled) return;
        setState(() {
          _info = info;
          _phase = _MeetingPhase.joined;
        });
      },
      onError: (Object error) {
        if (!mounted || _cancelled) return;
        final meetingCancelled =
            error is ApiException && error.code == 'MEETING_CANCELLED';
        final denied = error is ApiException && error.statusCode == 403;
        setState(() {
          _info = null;
          _phase = meetingCancelled
              ? _MeetingPhase.meetingCancelled
              : denied
                  ? _MeetingPhase.denied
                  : _MeetingPhase.failed;
        });
      },
    );
  }

  void _cancel() {
    _cancelled = true;
    final navigator = Navigator.of(context);
    if (navigator.canPop()) navigator.pop();
    if (!mounted) return;
    setState(() {
      _info = null;
      _phase = _MeetingPhase.cancelled;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.all(16),
          child: Text(
            widget.title ?? kMeetingIdleTitle,
            style: Theme.of(context).textTheme.titleLarge,
          ),
        ),
        const SizedBox(height: 8),
        Expanded(child: _buildPhase()),
      ],
    );
  }

  Widget _buildPhase() {
    switch (_phase) {
      case _MeetingPhase.connecting:
        return _connectingOverlay();
      case _MeetingPhase.joined:
        final info = _info!;
        return JitsiMeetingRoom(
          roomName: info.roomName,
          joinUrl: info.joinUrl,
          title: info.title.isEmpty ? (widget.title ?? kMeetingIdleTitle) : info.title,
          isTeacher: false,
          isWebOverride: widget.isWebOverride,
          platformOverride: widget.platformOverride,
          nativeJoin: widget.nativeJoin,
          iframeFactory: widget.iframeFactory,
          urlLauncher: widget.urlLauncher,
          onCommand: widget.onCommand,
        );
      case _MeetingPhase.denied:
        return const Center(
          key: Key('meeting-access-denied'),
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(Icons.lock_outline, size: 48),
                SizedBox(height: 16),
                Text(
                  kMeetingAccessDeniedCopy,
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        );
      case _MeetingPhase.failed:
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const ErrorBanner(message: kMeetingLoadErrorCopy),
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: _startJoin,
                child: const Text(kMeetingRetryLabel),
              ),
            ],
          ),
        );
      case _MeetingPhase.meetingCancelled:
        return const Center(
          key: Key('meeting-cancelled'),
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              kMeetingCancelledCopy,
              textAlign: TextAlign.center,
            ),
          ),
        );
      case _MeetingPhase.cancelled:
        return Center(
          child: FilledButton(
            key: const Key('meeting-rejoin'),
            style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: _startJoin,
            child: const Text(kJoinClassLabel),
          ),
        );
    }
  }

  Widget _connectingOverlay() {
    return Stack(
      children: <Widget>[
        // Only the content BELOW the overlay is absorbed; the Cancel control
        // itself must stay hit-testable while the join info is in flight.
        const Positioned.fill(
          child: AbsorbPointer(child: Center(child: Icon(Icons.videocam, size: 48))),
        ),
        Positioned.fill(
          child: Container(
            key: const Key('meeting-connecting-overlay'),
            color: Colors.white54,
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  const SizedBox(
                    width: 40,
                    height: 40,
                    child: CircularProgressIndicator(),
                  ),
                  const SizedBox(height: 16),
                  const Text(kJitsiConnectingCopy, textAlign: TextAlign.center),
                  const SizedBox(height: 8),
                  TextButton(
                    key: const Key('meeting-cancel'),
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _cancel,
                    child: const Text(kMeetingCancelLabel),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
