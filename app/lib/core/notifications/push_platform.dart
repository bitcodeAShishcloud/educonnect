// FCM token lifecycle on mobile + Web (NOTIF-01/02, D-03, T-03-08/09).
//
// Security contract: this client writes ONLY its own registration token into
// the signed-in user's `users/{uid}.fcm_tokens` array (an owner-allowed update;
// firestore.rules `roleUnchanged()` forbids any role edit from this path). The
// exact presenting token is remembered in provider-local memory only — it is
// never persisted, logged, or shared — and logout removes that exact value with
// FieldValue.arrayRemove so other devices and other array entries survive.
//
// No FCM API is called on Linux/Windows/macOS here: plan 03-04 owns the desktop
// Firestore-listener/local-notification branch. VAPID is consumed exclusively
// through --dart-define (String.fromEnvironment); no key literal is committed.
import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;

/// True when this target has a native FCM path in Phase 3. `kIsWeb` is checked
/// first because `defaultTargetPlatform` reflects the HOST OS on Web. Desktop
/// targets are explicitly excluded: 03-04 owns their real listener fallback.
bool get pushSupportedOnPlatform {
  if (kIsWeb) return true;
  if (defaultTargetPlatform == TargetPlatform.linux ||
      defaultTargetPlatform == TargetPlatform.windows ||
      defaultTargetPlatform == TargetPlatform.macOS) {
    return false;
  }
  return defaultTargetPlatform == TargetPlatform.android ||
      defaultTargetPlatform == TargetPlatform.iOS;
}

class PushPlatform {
  PushPlatform({FirebaseMessaging? messaging, FirebaseFirestore? firestore})
      : _messaging = messaging,
        _firestore = firestore;

  final FirebaseMessaging? _messaging;
  final FirebaseFirestore? _firestore;

  FirebaseMessaging get _fcm => _messaging ?? FirebaseMessaging.instance;
  FirebaseFirestore get _db => _firestore ?? FirebaseFirestore.instance;

  /// Exact token presented at registration, and the account it belongs to.
  /// In-memory only; cleared on logout and on account switch (A-NOTIF-02).
  String? _registeredToken;
  String? _registeredUid;
  StreamSubscription<String>? _refreshSubscription;

  /// Request permission, obtain this device's token and append it to the
  /// signed-in user's array. Web passes the operator-supplied VAPID key;
  /// Android/iOS use the plain registration-token API that Phase 2's
  /// `sendEachForMulticast({ tokens })` sender consumes.
  Future<String?> register(String uid) async {
    if (!pushSupportedOnPlatform) return null; // desktop: 03-04 owns fallback

    // Account switch: drop the PREVIOUS account's exact token before binding to
    // the new one, so a shared device never keeps the old user subscribed.
    if (_registeredUid != null && _registeredUid != uid) {
      await _removeExactToken(_registeredUid!, _registeredToken);
      clearLocalToken();
    }

    try {
      await _fcm.requestPermission();
      late final String? token;
      if (kIsWeb) {
        token = await _fcm.getToken(
          vapidKey: const String.fromEnvironment('VAPID_PUBLIC_KEY'),
        );
      } else {
        token = await _fcm.getToken();
      }
      if (token == null || token.isEmpty) return null;

      // Dedupe against the remembered token before any write: a repeated
      // registration is a no-op rather than a second array entry.
      if (_registeredToken == token && _registeredUid == uid) return token;

      await _writeToken(uid, token);
      _registeredToken = token;
      _registeredUid = uid;
      _ensureRefreshSubscription();
      return token;
    } on Object {
      // Permission denial or a missing/invalid VAPID key must never break
      // sign-in. The non-blocking UI note is owned by permission_note.dart.
      return null;
    }
  }

  /// Remove exactly the token remembered at registration — never clear or
  /// replace the array. Other devices' tokens survive (NOTIF-02, T-03-08).
  Future<void> unregister(String uid) async {
    if (_registeredUid == uid) {
      await _removeExactToken(uid, _registeredToken);
    }
    clearLocalToken();
  }

  Future<void> _writeToken(String uid, String token) {
    return _db.collection('users').doc(uid).update(<String, Object>{
      'fcm_tokens': FieldValue.arrayUnion(<String>[token]),
    });
  }

  Future<void> _removeExactToken(String uid, String? token) async {
    if (token == null || token.isEmpty) return;
    await _db.collection('users').doc(uid).update(<String, Object>{
      'fcm_tokens': FieldValue.arrayRemove(<String>[token]),
    });
  }

  void _ensureRefreshSubscription() {
    if (_refreshSubscription != null) return;
    _refreshSubscription = _fcm.onTokenRefresh.listen(_onTokenRefreshed);
  }

  /// Rotation: dedupe first, then add the new token and drop the exact old one.
  /// The new token is written first so a failure mid-rotation cannot leave the
  // device unsubscribed; local state is advanced only after both writes land.
  Future<void> _onTokenRefreshed(String newToken) async {
    final uid = _registeredUid;
    final oldToken = _registeredToken;
    if (uid == null || newToken.isEmpty || newToken == oldToken) return;
    try {
      await _writeToken(uid, newToken);
      if (oldToken != null) await _removeExactToken(uid, oldToken);
      _registeredToken = newToken;
    } on Object {
      // Keep the old remembered token so a retry can still clean it up.
    }
  }

  /// Clear in-memory token state (used on logout and account switch).
  void clearLocalToken() {
    _registeredToken = null;
    _registeredUid = null;
    _refreshSubscription?.cancel();
    _refreshSubscription = null;
  }

  void dispose() => clearLocalToken();
}
