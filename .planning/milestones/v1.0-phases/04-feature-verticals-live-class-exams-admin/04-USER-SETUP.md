# Phase 4: User Setup Required

**Generated:** 2026-11-27
**Phase:** 04-feature-verticals-live-class-exams-admin
**Status:** Incomplete

Complete these items before the Jitsi live-class vertical can be signed off on real targets. The agent automated every step that can be automated: the facade, four platform strategies, the exact `url_launcher` pin, unit/widget tests and a Web build are already green. Only human-visible target checks remain.

## Environment Variables

None. Public `meet.jit.si` needs no API key and no JWT; the unguessable server-generated room name is the access control. No real credentials were added to this plan.

## Account Setup

None. No new account is required for public Jitsi rooms.

## Dashboard Configuration

- [ ] **Jitsi room secret and copy check** (service: `jitsi`)
  - Location: running app UI copy and the authorized meeting join response (`GET /api/meetings/:meetingId/join`)
  - Confirm: the response supplies the server-generated `jitsi_room_name` and `join_url`; the client never constructs a room name.
  - Confirm: the no-recording notice and, for teachers, the best-effort moderator notice are visible and non-dismissible on every target. No "admit students" or "mute everyone" guarantee is promised in copy.

- [ ] **Cloud Run functions spend cap before a live publish** (service: `firebase`)
  - Location: Firebase Console → Usage and billing; Firebase Console → Firestore → Indexes.
  - Confirm the configured spend cap / `maxInstances` guardrail is still in place before a live publish pushes students a meeting-created, meeting-status or exam-published notification. Reminder: a budget alert only notifies; it is not a hard stop.
  - Confirm the existing `notification_events` composite index (`recipient_uids` array-contains + `created_at` descending) is still present. Plan 08 adds no new index: drafts are read by document id `examId_uid`, not by a query.

- [ ] **Product-assignment push fan-out** (service: `firebase`)
  - Location: Firebase Console → Usage and billing, then the admin Products screen on a real project.
  - Confirm the Cloud Run spend cap / `maxInstances` guardrail and budget alerts are in place before assigning a product by email to a real student. The server resolves the email to one uid and is the only sender; no email is delivered by this flow.

- [ ] **Six-target build and join matrix** (service: `platform-sdks`)
  - Location: CI or a toolchain-equipped host (Android, iOS, Web, macOS, Windows, Linux)
  - Confirm: each target builds with Flutter 3.50.1; join one room per target and exercise screen share, chat, hand-raise and audio/video.
  - Confirm: Web IFrame blocked state shows "This browser blocked the video meeting. Open it in your browser instead." + "Open in browser"; Linux/Windows show the platform-limit copy and launch the exact server URL externally.
  - Confirm: no video is recorded or stored anywhere server-side.

## Verification

The agent already ran (all green):

```bash
cd /home/oncehuman/Ashish/teaching_app/app
/home/oncehuman/flutter-350/bin/flutter test test/jitsi_platform_test.dart   # 9/9
/home/oncehuman/flutter-350/bin/flutter test                                  # 54/54
/home/oncehuman/flutter-350/bin/flutter analyze                               # no issues
/home/oncehuman/flutter-350/bin/flutter build web --no-tree-shake-icons       # built build/web
```

Expected human-visible results: real joins succeed on each target, the blocked/limit fallbacks appear when expected, and no server-side recording artifact exists.

---

**Once all items complete:** Mark status as "Complete" at top of file.
