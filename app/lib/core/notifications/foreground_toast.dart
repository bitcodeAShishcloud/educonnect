// 0-or-1 foreground notification toast (NOTIF-05, T-03-11, UI-SPEC backstop).
//
// `FirebaseMessaging.onMessage` feeds a single-slot presenter: a new message
// replaces the previous one (latest wins) — there is no notification center in
// Phase 3 (NOTF-01 is tracked outside this phase). Payload is rendered as plain
// text only; there is no HTML/WebView path. The banner clamps to three lines
// with an ellipsis and exposes an explicit tap-to-detail affordance.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

class ForegroundToast {
  ForegroundToast({Stream<RemoteMessage>? messages, this.onShow})
      : _messages = messages ?? FirebaseMessaging.onMessage;

  final Stream<RemoteMessage> _messages;

  /// Optional presenter seam (e.g. ScaffoldMessenger.showSnackBar). Replacing
  // the current snack bar gives the same latest-wins behaviour on screen.
  void Function(RemoteMessage message)? onShow;

  StreamSubscription<RemoteMessage>? _subscription;
  RemoteMessage? _current;

  /// At most one message is retained; `null` means no toast is showing.
  RemoteMessage? get current => _current;

  void start() {
    if (_subscription != null) return;
    _subscription = _messages.listen(show);
  }

  void show(RemoteMessage message) {
    _current = message; // single slot overwrites the previous toast
    onShow?.call(message);
  }

  void stop() {
    _subscription?.cancel();
    _subscription = null;
    _current = null;
  }
}

/// Plain-text banner for one foreground message. Long bodies clamp to three
/// lines; tapping the whole banner opens detail through [onOpenDetail].
class ForegroundToastBanner extends StatelessWidget {
  const ForegroundToastBanner({
    super.key,
    required this.message,
    this.onOpenDetail,
  });

  final RemoteMessage message;
  final VoidCallback? onOpenDetail;

  @override
  Widget build(BuildContext context) {
    // Announcement pushes are data-only and opaque (A-10-01): when no
    // notification payload is present, a data kind of 'announcement' maps to
    // fixed generic copy keyed by the kind only — operator text never crosses
    // into the payload, so nothing from data is rendered as text.
    final notification = message.notification;
    final String? title;
    final String body;
    if (notification != null) {
      title = notification.title;
      body = notification.body ?? '';
    } else if (message.data['kind'] == 'announcement') {
      title = 'Announcement';
      body = 'An announcement was sent to you by an administrator.';
    } else {
      title = null;
      body = '';
    }
    return Semantics(
      button: onOpenDetail != null,
      label: title == null ? 'Notification: $body' : 'Notification: $title. $body',
      child: InkWell(
        onTap: onOpenDetail,
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          color: const Color(0xFFE8F0FE),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              if (title != null)
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              Text(
                body,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 16),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
