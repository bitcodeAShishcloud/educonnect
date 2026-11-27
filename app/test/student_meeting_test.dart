// 04-10 Task 1 (TDD RED): authorized in-app Jitsi join. No Firebase, network,
// platform SDK or credentials — the HTTP client, join loader and platform are
// all injected. Every assertion below targets the planned behavior surface.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/student/home_screen.dart';
import 'package:educonnect/features/student/meeting_screen.dart';
import 'package:educonnect/features/video/jitsi_meeting_room.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

const String _room = 'ec-ServerGeneratedRoomSecret';
const String _url = 'https://meet.jit.si/ec-ServerGeneratedRoomSecret';

class _RecordingClient extends http.BaseClient {
  _RecordingClient(this.payload, {this.status = 200});

  final String payload;
  final int status;
  String? lastMethod;
  String? lastPath;
  String? lastBody;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    lastMethod = request.method;
    lastPath = request.url.path;
    lastBody = (request as http.Request).body;
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

ApiClient _apiClient(_RecordingClient client) => ApiClient(
      baseUrl: 'http://localhost:5001',
      httpClient: client,
      getIdToken: () async => 'test-token',
    );

Future<void> _pumpMeeting(
  WidgetTester tester, {
  MeetingJoinLoader? loader,
  _RecordingClient? client,
  bool settle = true,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.theme,
      home: Scaffold(
        body: MeetingScreen(
          meetingId: 'm1',
          apiClient: _apiClient(client ?? _RecordingClient('{}')),
          loader: loader,
          platformOverride: TargetPlatform.linux,
          urlLauncher: (_) async => true,
        ),
      ),
    ),
  );
  // A never-completing loader keeps the overlay open; pump a single frame.
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
}

void main() {
  test('join GET carries only the meeting id and whitelists the room secret',
      () async {
    final client = _RecordingClient(jsonEncode(<String, dynamic>{
      'meeting_id': 'm1',
      'title': 'Algebra live',
      'jitsi_room_name': _room,
      'join_url': _url,
      // Malicious/enriched server fields must not survive the projection.
      'role': 'admin',
      'uid': 'victim',
      'answer_key': <int>[1],
    }));
    final info = await loadMeetingJoinInfo(_apiClient(client), 'm1');

    expect(client.lastMethod, 'GET');
    expect(client.lastPath, '/api/meetings/m1/join');
    expect(client.lastBody, isEmpty);
    expect(client.lastBody, isNot(contains('role')));
    expect(client.lastBody, isNot(contains('uid')));
    expect(info.roomName, _room);
    expect(info.joinUrl, _url);
    final encoded = jsonEncode(info.toJson());
    expect(encoded, isNot(contains('role')));
    expect(encoded, isNot(contains('uid')));
    expect(encoded, isNot(contains('answer_key')));
  });

  test('a 403 join response raises before any room projection', () async {
    final client = _RecordingClient(
      jsonEncode(<String, dynamic>{
        'error': <String, dynamic>{
          'code': 'FORBIDDEN',
          'message': 'not a member of this meeting',
        },
      }),
      status: 403,
    );

    await expectLater(
      loadMeetingJoinInfo(_apiClient(client), 'm1'),
      throwsA(
        isA<ApiException>().having(
          (error) => error.statusCode,
          'status code',
          403,
        ),
      ),
    );
    expect(client.lastPath, '/api/meetings/m1/join');
  });

  testWidgets('authorized join hands the exact server room and URL to the facade',
      (tester) async {
    await _pumpMeeting(
      tester,
      loader: (id) async {
        expect(id, 'm1');
        return const MeetingJoinInfo(
          roomName: _room,
          joinUrl: _url,
          title: 'Algebra live',
        );
      },
    );

    final room = tester.widget<JitsiMeetingRoom>(find.byType(JitsiMeetingRoom));
    expect(room.roomName, _room);
    expect(room.joinUrl, _url);
    // The bearer secret is never rendered as text or logged to the UI.
    expect(find.text(_room), findsNothing);
    expect(find.text(_url), findsNothing);
    expect(find.text(kJitsiNoRecordingNotice), findsOneWidget);
  });

  testWidgets('a 403 renders fail-closed copy and no room data', (tester) async {
    await _pumpMeeting(
      tester,
      loader: (id) async => throw const ApiException(
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'not a member of this meeting',
      ),
    );

    expect(find.text(kMeetingAccessDeniedCopy), findsOneWidget);
    expect(find.byType(JitsiMeetingRoom), findsNothing);
    expect(find.text(_room), findsNothing);
    expect(find.text(_url), findsNothing);
  });

  testWidgets('a connecting overlay with Cancel shows while join info loads',
      (tester) async {
    final completer = Completer<MeetingJoinInfo>();
    await _pumpMeeting(tester, loader: (id) => completer.future, settle: false);

    expect(find.byKey(const Key('meeting-connecting-overlay')), findsOneWidget);
    expect(find.text(kJitsiConnectingCopy), findsOneWidget);
    expect(find.text(kMeetingCancelLabel), findsOneWidget);
    expect(find.byType(JitsiMeetingRoom), findsNothing);

    await tester.tap(find.text(kMeetingCancelLabel));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('meeting-connecting-overlay')), findsNothing);
    expect(find.widgetWithText(FilledButton, kJoinClassLabel), findsOneWidget);

    // A cancelled load can never mount a room after it eventually resolves.
    completer.complete(
      const MeetingJoinInfo(roomName: _room, joinUrl: _url, title: 'Live'),
    );
    await tester.pumpAndSettle();
    expect(find.byType(JitsiMeetingRoom), findsNothing);
  });
}
