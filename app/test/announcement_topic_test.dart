// 10-03 Task 3: platform-branched everyone-topic helper, auth wiring source
// contracts, and the Dart/Node mirror-parity guard (Pitfall 5).
//
// No Firebase, network or credentials: native topic actions are injected
// fakes, the Web branch runs through a real ApiClient over a recording
// MockClient, and parity reads the Node sources as text.
import 'dart:convert';
import 'dart:io';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/notifications/announcement_topic.dart';
import 'package:educonnect/core/notifications/local_platform.dart';
import 'package:educonnect/features/admin/admin_read_providers.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugDefaultTargetPlatformOverride;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _Recording {
  final List<http.Request> requests = <http.Request>[];
  int status = 200;
  Object? responseBody = <String, dynamic>{
    'topic': 'announcements-all',
    'subscribed_tokens': 1,
  };

  Future<http.Response> handler(http.Request request) async {
    requests.add(request);
    return http.Response(jsonEncode(responseBody), status);
  }
}

ApiClient _apiFor(_Recording recording) => ApiClient(
      baseUrl: 'http://test.local',
      httpClient: MockClient(recording.handler),
      getIdToken: () async => 'test-token',
    );

void main() {
  group('announcement topic helper (10-03)', () {
    test('topic constant mirrors the Node ANNOUNCEMENTS_TOPIC literal', () {
      expect(kAnnouncementsTopic, 'announcements-all');
      final source = File(
        '../functions/src/constants/announcements.js',
      ).readAsStringSync();
      final match = RegExp(r"ANNOUNCEMENTS_TOPIC\s*=\s*'([^']+)'")
          .firstMatch(source);
      expect(match, isNotNull, reason: 'Node topic literal must exist');
      expect(kAnnouncementsTopic, match!.group(1));
    });

    test('non-push platform makes no native or web calls', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.linux;
      try {
        var calls = 0;
        Future<void> fake(String topic) async {
          calls += 1;
        }

        await syncAnnouncementTopic(
          subscribe: true,
          web: false,
          nativeSubscribe: fake,
          nativeUnsubscribe: fake,
        );
        await syncAnnouncementTopic(
          subscribe: false,
          web: false,
          nativeSubscribe: fake,
          nativeUnsubscribe: fake,
        );
        expect(calls, 0,
            reason: 'desktop has no FCM topic path; the listener owns it');
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    test('native subscribe and unsubscribe call the topic exactly once',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      try {
        final calls = <String>[];
        Future<void> sub(String topic) async {
          calls.add('subscribe:$topic');
        }

        Future<void> unsub(String topic) async {
          calls.add('unsubscribe:$topic');
        }

        await syncAnnouncementTopic(
          subscribe: true,
          web: false,
          nativeSubscribe: sub,
          nativeUnsubscribe: unsub,
        );
        await syncAnnouncementTopic(
          subscribe: false,
          web: false,
          nativeSubscribe: sub,
          nativeUnsubscribe: unsub,
        );
        expect(calls, <String>[
          'subscribe:announcements-all',
          'unsubscribe:announcements-all',
        ]);
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    test('web branch posts subscribe true and false to the subscribe route',
        () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      try {
        final recording = _Recording();
        await syncAnnouncementTopic(
          subscribe: true,
          web: true,
          api: _apiFor(recording),
        );
        await syncAnnouncementTopic(
          subscribe: false,
          web: true,
          api: _apiFor(recording),
        );
        expect(recording.requests, hasLength(2));
        for (final request in recording.requests) {
          expect(request.method, 'POST');
          expect(request.url.path, '/api/announcements/subscribe');
        }
        expect(jsonDecode(recording.requests[0].body),
            <String, dynamic>{'subscribe': true});
        expect(jsonDecode(recording.requests[1].body),
            <String, dynamic>{'subscribe': false});
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    test('a throwing native action is swallowed', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      try {
        await syncAnnouncementTopic(
          subscribe: true,
          web: false,
          nativeSubscribe: (String topic) async =>
              throw StateError('topic boom'),
        );
        await syncAnnouncementTopic(
          subscribe: false,
          web: false,
          nativeUnsubscribe: (String topic) async =>
              throw StateError('topic boom'),
        );
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    test('a web 500 answer is swallowed', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      try {
        final recording = _Recording()
          ..status = 500
          ..responseBody = <String, dynamic>{
            'error': <String, dynamic>{
              'code': 'INTERNAL',
              'message': 'boom',
            },
          };
        await syncAnnouncementTopic(
          subscribe: true,
          web: true,
          api: _apiFor(recording),
        );
        expect(recording.requests, hasLength(1),
            reason: 'the request was attempted and its failure swallowed');
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    test('Dart mirrors agree with the Node kinds, audit codes, topic and index',
        () {
      // Event kinds: every Node whitelist kind has a Dart mirror and back.
      final notificationSource = File(
        '../functions/src/services/notificationService.js',
      ).readAsStringSync();
      final whitelistStart =
          notificationSource.indexOf('EVENT_KIND_WHITELIST = Object.freeze([');
      expect(whitelistStart, isNonNegative);
      final whitelistEnd =
          notificationSource.indexOf(']);', whitelistStart);
      final whitelist =
          notificationSource.substring(whitelistStart, whitelistEnd);
      final nodeKinds = RegExp(r"'([a-z]+(?:-[a-z]+)*)'")
          .allMatches(whitelist)
          .map((match) => match.group(1)!)
          .toSet();
      expect(nodeKinds, isNotEmpty);
      expect(knownDesktopEventKinds, nodeKinds,
          reason: 'Dart knownDesktopEventKinds must equal the Node whitelist');

      // Audit action codes: exact set equality in both directions.
      final auditSource = File(
        '../functions/src/constants/auditActions.js',
      ).readAsStringSync();
      final nodeCodes = RegExp("'([a-z]+\\.[a-z_]+)'")
          .allMatches(auditSource)
          .map((match) => match.group(1)!)
          .toSet();
      expect(nodeCodes, isNotEmpty);
      expect(AuditActionCodes.all.toSet(), nodeCodes,
          reason: 'AuditActionCodes.all must mirror every Node audit code');

      // The announcements composite index backs the desktop global query.
      final indexes = jsonDecode(
        File('../firestore.indexes.json').readAsStringSync(),
      ) as Map<String, dynamic>;
      final entries = (indexes['indexes'] as List).cast<Map<String, dynamic>>();
      final found = entries.firstWhere(
        (entry) =>
            entry['collectionGroup'] == 'announcements' &&
            entry['queryScope'] == 'COLLECTION',
        orElse: () => <String, dynamic>{},
      );
      expect(found, isNotEmpty,
          reason: 'announcements composite index must exist');
      final fields = (found['fields'] as List).cast<Map<String, dynamic>>();
      expect(fields, hasLength(2));
      expect(fields[0]['fieldPath'], 'audience');
      expect(fields[0]['order'], 'ASCENDING');
      expect(fields[1]['fieldPath'], 'created_at');
      expect(fields[1]['order'], 'DESCENDING');
    });

    test('auth wiring source contracts: subscribe by role, unsubscribe before sign-out',
        () {
      final gate = File('lib/core/auth/auth_gate.dart').readAsStringSync();
      expect(gate, contains('syncAnnouncementTopic'),
          reason: 'auth_gate must sync the topic for the resolved role');
      expect(gate, contains('setAnnouncementsEnabled'),
          reason: 'auth_gate must gate the desktop announcements listener');
      expect(
        gate,
        matches(RegExp(
            r"setAnnouncementsEnabled\([^)]*'student'[^)]*'teacher'[^)]*\)")),
        reason: 'the everyone desktop surface opens only for student/teacher',
      );

      final providers =
          File('lib/core/auth/auth_providers.dart').readAsStringSync();
      final unsubscribeAt =
          providers.indexOf('syncAnnouncementTopic(subscribe: false)');
      final signOutAt = providers.indexOf('FirebaseAuth.instance.signOut()');
      expect(unsubscribeAt, isNonNegative,
          reason: 'signOut must unsubscribe the topic first');
      expect(signOutAt, isNonNegative);
      expect(unsubscribeAt, lessThan(signOutAt),
          reason: 'the unsubscribe must precede FirebaseAuth sign-out');
    });
  });
}
