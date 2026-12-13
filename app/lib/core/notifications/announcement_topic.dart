// RED skeleton for 10-03 Task 3: the platform-branched topic helper lands
// in the GREEN commit. This stub exists only so the failing tests exercise
// assertions rather than a missing-file load failure.
import '../api/api_client.dart';

/// The FCM topic every student/teacher installation joins for the everyone
/// audience. Mirrors `ANNOUNCEMENTS_TOPIC` in
/// functions/src/constants/announcements.js; a parity test asserts equality.
const String kAnnouncementsTopic = 'announcements-all';

/// RED skeleton — replaced by the real platform-branched sync in GREEN.
Future<void> syncAnnouncementTopic({
  required bool subscribe,
  ApiClient? api,
  bool? web,
  Future<void> Function(String topic)? nativeSubscribe,
  Future<void> Function(String topic)? nativeUnsubscribe,
}) async {
  return;
}
