// Desktop notification fallback (NOTIF-06, D-05, T-03-13/14/15).
//
// Linux, Windows and macOS have no native FCM path. This implementation listens
// to the server-written `notification_events` collection (D-07) and presents a
// real local notification through flutter_local_notifications while the app is
// open. It deliberately imports no FCM API: getToken/requestPermission/onMessage
// are never called here. The limitation is stated in-app by desktop_notice.dart.
//
// [ASSUMED] Flutter/Dart are absent in this checkout, so the pinned plugin API
// spellings below must be compiled on a toolchain-equipped host (03-RESEARCH.md,
// Environment Availability). Project-specific values are taken verbatim from
// the backend and firestore.rules, not invented.
import 'dart:async';
import 'dart:developer' as developer;

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// True only for the three desktop targets. `kIsWeb` is checked first because
/// `defaultTargetPlatform` reports the HOST OS for a web build (D-05, T-03-15).
bool get desktopFallbackSupported {
  if (kIsWeb) return false;
  return defaultTargetPlatform == TargetPlatform.linux ||
      defaultTargetPlatform == TargetPlatform.windows ||
      defaultTargetPlatform == TargetPlatform.macOS;
}

/// The only event kinds the client is allowed to present. Any other kind is
/// ignored so an injected payload cannot create arbitrary UI (T-03-14).
const Set<String> knownDesktopEventKinds = <String>{
  'product-assigned',
  'meeting-created',
  'meeting-status',
  'meeting-cancelled',
  'exam-published',
  'teacher-reassigned',
  'class-archived',
  'announcement',
};

/// Plain-text copy for every known desktop kind, derived only from the kind and
/// the server-side field whitelist — never from arbitrary payload text
/// (T-03-14, T-04-09). Unknown kinds yield empty copy and are not presented.
/// Exposed so a toolchain test can prove every known kind shares one contract.
({String title, String body}) desktopEventCopyFor(
  String kind,
  Map<String, dynamic> data,
) {
  switch (kind) {
    case 'product-assigned':
      return (
        title: 'New product assigned',
        body: 'A product has been assigned to you. Open EduConnect to view it.',
      );
    case 'meeting-created':
    case 'meeting-status':
      final Object? joinUrl = data['joinUrl'];
      final String body =
          joinUrl is String && joinUrl.startsWith('https://meet.jit.si/')
              ? 'Open your class: $joinUrl'
              : 'Your class has been updated. Open EduConnect to join.';
      return (
        title: kind == 'meeting-created' ? 'New live class' : 'Live class update',
        body: body,
      );
    case 'meeting-cancelled':
      // Secret-free by construction: this branch never reads data['joinUrl']
      // or a room name, so a cancellation can never carry a join capability
      // (T-08-14).
      return (
        title: 'Live class cancelled',
        body: 'Your live class was cancelled.',
      );
    case 'exam-published':
      final Object? examId = data['examId'];
      final String body =
          examId is String && examId.isNotEmpty
              ? 'An exam is ready (ID: $examId). Open EduConnect to view it.'
              : 'An exam is ready. Open EduConnect to view it.';
      return (title: 'New exam published', body: body);
    case 'teacher-reassigned':
      // Secret-free by construction: never reads joinUrl or a room field.
      return (
        title: 'Class teacher changed',
        body: 'Your teacher assignment for a class has changed. '
            'Open EduConnect for details.',
      );
    case 'class-archived':
      // Secret-free by construction: never reads joinUrl or a room field.
      return (
        title: 'Class archived',
        body: 'A class you belong to was archived. Existing results stay readable.',
      );
    case 'announcement':
      // Fixed generic copy by construction: the announcement body lives only
      // on the announcements document and never crosses into an event or a
      // push payload (A-10-01), so this branch reads no payload field.
      return (
        title: 'Announcement',
        body: 'An announcement was sent to you by an administrator.',
      );
    default:
      return (title: '', body: '');
  }
}

// Keep the window small for the free-tier read quota and dedupe so one event
// can never produce two notifications.
const int _eventWindow = 25;
const int _maxSeenEvents = 100;
const int _maxSeenAnnouncements = 100;

const AndroidInitializationSettings _androidInit = AndroidInitializationSettings(
  '@mipmap/ic_launcher',
);
const DarwinInitializationSettings _darwinInit = DarwinInitializationSettings();
const LinuxInitializationSettings _linuxInit = LinuxInitializationSettings(
  defaultActionName: 'Open EduConnect',
);
// Stable activation GUID required by the Windows plugin; not a credential.
const WindowsInitializationSettings _windowsInit = WindowsInitializationSettings(
  appName: 'EduConnect',
  appUserModelId: 'EduConnect.EduConnect',
  guid: '{2C6E7C9A-3F1B-4D6E-9A44-6B1F0C7D2E55}',
);
const LinuxNotificationDetails _linuxDetails = LinuxNotificationDetails();
const WindowsNotificationDetails _windowsDetails = WindowsNotificationDetails();
const AndroidNotificationDetails _androidDetails = AndroidNotificationDetails(
  'educonnect_events',
  'EduConnect notifications',
  importance: Importance.max,
  priority: Priority.high,
);
const DarwinNotificationDetails _darwinDetails = DarwinNotificationDetails();

class LocalPlatform {
  LocalPlatform({FlutterLocalNotificationsPlugin? notifications, FirebaseFirestore? firestore})
      : _notifications = notifications ?? FlutterLocalNotificationsPlugin(),
        _firestore = firestore;

  final FlutterLocalNotificationsPlugin _notifications;
  final FirebaseFirestore? _firestore;

  FirebaseFirestore get _db => _firestore ?? FirebaseFirestore.instance;

  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _subscription;
  final Set<String> _seenEventIds = <String>{};
  bool _initialized = false;

  // Global announcements listener (10-03, A-10-10): the everyone audience has
  // no notification_events fan-out, so desktop receives it by listening to the
  // global announcements documents themselves. Role-gated through
  // [setAnnouncementsEnabled] (students/teachers only; an admin desktop never
  // opens it, A-10-05) and seeded silently on its first snapshot so sign-in
  // never replays the window. Its seen set is deliberately separate from
  // [_seenEventIds]: an announcement id can never be suppressed by an event id
  // with the same value.
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>?
      _announcementsSubscription;
  final Set<String> _seenAnnouncementIds = <String>{};
  bool _announcementsEnabled = false;
  bool _announcementsSeeded = false;

  // WR-07: the uid this instance is actually listening for, plus the
  // in-flight start future. `start()` is reachable from two facade entry
  // points (register + startDesktopListener) that can both fire within one
  // sign-in; routing the second through stop() wiped _seenEventIds and
  // re-notified the whole snapshot window. Same-account restarts are now a
  // no-op while listening — dedupe state clears only on an actual account
  // switch (inside _startListening) or an explicit stop()/logout.
  String? _activeUid;
  Future<void>? _pendingStart;
  int _listenGeneration = 0;

  /// Whether a listener is currently subscribed (observability/testing).
  bool get isListening => _subscription != null;

  /// Whether the global announcements listener is subscribed.
  bool get isAnnouncementsListening => _announcementsSubscription != null;

  /// The uid currently being listened for, if any (observability/testing).
  String? get activeUid => _activeUid;

  /// Subscribe for [uid]. Recipients are filtered server-side by the rules
  /// allowance (recipient_uids contains the signed-in UID); the client query
  /// mirrors it. Restarting cleanly on an account switch prevents a stale UID
  /// from receiving another user's events, while a restart for the SAME uid
  /// (WR-07) leaves the live subscription and its dedupe state untouched.
  Future<void> start(String uid) async {
    if (!desktopFallbackSupported || uid.isEmpty) return;
    if (_activeUid == uid && _subscription != null) return;
    final pending = _pendingStart;
    if (pending != null) {
      // Serialize with the in-flight start: afterwards the checks below
      // either no-op (same uid now listening) or start fresh (switch).
      await pending;
      if (_activeUid == uid && _subscription != null) return;
    }
    final future = _startListening(uid);
    _pendingStart = future;
    try {
      await future;
    } finally {
      if (identical(_pendingStart, future)) _pendingStart = null;
    }
  }

  Future<void> _startListening(String uid) async {
    // Account switch (or first start): cancel any stale listener and clear
    // dedupe state via stop() — the one place besides explicit logout where
    // _seenEventIds is reset.
    await stop();
    final generation = _listenGeneration;
    await _ensureInitialized();
    if (generation != _listenGeneration) return; // stopped/superseded meanwhile
    _activeUid = uid;

    _subscription = _db
        .collection('notification_events')
        .where('recipient_uids', arrayContains: uid)
        .orderBy('created_at', descending: true)
        .limit(_eventWindow)
        .snapshots()
        .listen(
          _onSnapshot,
          onError: (Object error, StackTrace stackTrace) {
            // CR-02: a failed desktop listener must be observable — never
            // indistinguishable from "no notifications". In a deployed project
            // this fires as FAILED_PRECONDITION when the composite index on
            // recipient_uids (CONTAINS) + created_at (DESCENDING) is missing.
            // Logging keeps the failure visible without crashing the UI; a later
            // successful snapshot is still handled normally.
            developer.log(
              'notification_events listener failed',
              name: 'educonnect.desktop',
              error: error,
              stackTrace: stackTrace,
            );
          },
        );

    // The announcements listener opens only when the role gate enabled it
    // (student/teacher); an admin desktop never subscribes (A-10-05).
    if (_announcementsEnabled) _subscribeAnnouncements();
  }

  /// Role gate for the global announcements listener (10-03, A-10-05).
  ///
  /// Enabling while a uid is active subscribes immediately (its first
  /// snapshot silent-seeds); enabling before [start] takes effect on the next
  /// start. Disabling cancels the subscription and clears the seen set, so a
  /// later enable silent-seeds again instead of replaying.
  void setAnnouncementsEnabled(bool enabled) {
    if (!enabled) {
      _announcementsEnabled = false;
      final subscription = _announcementsSubscription;
      _announcementsSubscription = null;
      if (subscription != null) unawaited(subscription.cancel());
      _seenAnnouncementIds.clear();
      _announcementsSeeded = false;
      return;
    }
    _announcementsEnabled = true;
    _subscribeAnnouncements();
  }

  void _subscribeAnnouncements() {
    if (_announcementsSubscription != null || _activeUid == null) return;
    // The query carries the audience constraint that proves the read rule
    // (rules are not filters, Pattern 5) and is backed by the
    // announcements(audience ASC, created_at DESC) composite index.
    _announcementsSubscription = _db
        .collection('announcements')
        .where('audience', isEqualTo: 'all')
        .orderBy('created_at', descending: true)
        .limit(_eventWindow)
        .snapshots()
        .listen(
          _onAnnouncementSnapshot,
          onError: (Object error, StackTrace stackTrace) {
            // A failed announcements listener must be observable but never
            // take the notification_events listener down with it.
            developer.log(
              'announcements listener failed',
              name: 'educonnect.desktop',
              error: error,
              stackTrace: stackTrace,
            );
          },
        );
  }

  void _onAnnouncementSnapshot(
      QuerySnapshot<Map<String, dynamic>> snapshot) {
    // First snapshot after (re)subscribing is a silent seed: record every id
    // without presenting, so sign-in never replays old announcements
    // (A-10-10). Later snapshots present each unseen id exactly once.
    final bool isSeed = !_announcementsSeeded;
    _announcementsSeeded = true;
    for (final QueryDocumentSnapshot<Map<String, dynamic>> doc in snapshot.docs) {
      if (!_seenAnnouncementIds.add(doc.id)) continue;
      if (_seenAnnouncementIds.length > _maxSeenAnnouncements) {
        _seenAnnouncementIds.remove(_seenAnnouncementIds.first);
      }
      if (isSeed) continue;
      // Fixed generic copy only: the announcement body on the document is
      // never rendered into the desktop notice (A-10-01).
      final ({String title, String body}) copy =
          desktopEventCopyFor('announcement', doc.data());
      unawaited(
        _notifications.show(
          id: doc.id.hashCode & 0x7fffffff,
          title: copy.title,
          body: copy.body,
          notificationDetails: const NotificationDetails(
            android: _androidDetails,
            iOS: _darwinDetails,
            macOS: _darwinDetails,
            linux: _linuxDetails,
            windows: _windowsDetails,
          ),
        ),
      );
    }
  }

  Future<void> _ensureInitialized() async {
    if (_initialized) return;
    const InitializationSettings settings = InitializationSettings(
      android: _androidInit,
      iOS: _darwinInit,
      macOS: _darwinInit,
      linux: _linuxInit,
      windows: _windowsInit,
    );
    await _notifications.initialize(settings: settings);
    _initialized = true;
  }

  void _onSnapshot(QuerySnapshot<Map<String, dynamic>> snapshot) {
    for (final QueryDocumentSnapshot<Map<String, dynamic>> doc in snapshot.docs) {
      // One notification per event, ever — a re-emitted snapshot cannot repeat.
      if (!_seenEventIds.add(doc.id)) continue;
      if (_seenEventIds.length > _maxSeenEvents) {
        _seenEventIds.remove(_seenEventIds.first);
      }
      final Map<String, dynamic> data = doc.data();
      final Object? kind = data['kind'];
      if (kind is! String || !knownDesktopEventKinds.contains(kind)) {
        continue; // unknown kinds are silent (A-NOTIF-06)
      }
      final ({String title, String body}) copy = desktopEventCopyFor(kind, data);
      if (copy.title.isEmpty || copy.body.isEmpty) continue;
      unawaited(
        _notifications.show(
          id: doc.id.hashCode & 0x7fffffff,
          title: copy.title,
          body: copy.body,
          notificationDetails: const NotificationDetails(
            android: _androidDetails,
            iOS: _darwinDetails,
            macOS: _darwinDetails,
            linux: _linuxDetails,
            windows: _windowsDetails,
          ),
        ),
      );
    }
  }

  /// Cancel the listener and clear dedupe state on logout or account switch.
  /// This is the explicit-reset path; same-account restarts no longer route
  /// through here (WR-07).
  Future<void> stop() async {
    _listenGeneration += 1;
    await _subscription?.cancel();
    _subscription = null;
    await _announcementsSubscription?.cancel();
    _announcementsSubscription = null;
    _activeUid = null;
    _seenEventIds.clear();
    _seenAnnouncementIds.clear();
    _announcementsSeeded = false;
  }

  Future<void> dispose() => stop();
}
