# API Coverage — Phase 4 external integrations

> Full coverage by default. Every OPT-OUT is an explicit, reasoned decision.
> Phase 4 consumes three external surfaces: the Jitsi Web IFrame API, the Jitsi
> mobile SDK, and Firebase Cloud Messaging via the Phase 2 notification service.
> Each surface starts from its own full-capability baseline; opt-outs are not
> inherited between surfaces.

## Jitsi Web IFrame API (`JitsiMeetExternalAPI`, meet.jit.si)

| capability | decision | reason |
|---|---|---|
| `new JitsiMeetExternalAPI` / room join | INTEGRATE | | 
| `executeCommand('toggleAudio')` | INTEGRATE | | 
| `executeCommand('toggleVideo')` | INTEGRATE | | 
| `executeCommand('toggleChat')` | INTEGRATE | | 
| `executeCommand('toggleRaiseHand')` | INTEGRATE | | 
| `executeCommand('toggleShareScreen')` | INTEGRATE | | 
| `executeCommand('hangup')` | INTEGRATE | | 
| `dispose()` | INTEGRATE | | 
| `executeCommand('muteEveryone')` | OPT-OUT | moderator-gated and deployment-dependent on public meet.jit.si; v1 promises best-effort controls only (D-04) |
| `executeCommand('kickParticipant')` | OPT-OUT | same public-instance moderator ceiling; refined controls are v2 item MODR-01 |
| `executeCommand('endConference')` | OPT-OUT | same public-instance moderator ceiling; not guaranteed on meet.jit.si |
| `getRoomsInfo()` | OPT-OUT | not needed in v1; no participant-list UI is in scope |
| `isP2pActive()` | OPT-OUT | not needed in v1; P2P is a documented property, not a queried state |
| `executeCommand('invite')` | OPT-OUT | not needed in v1; no invite UI is in scope |
| `setDisplayName()` | OPT-OUT | not needed in v1; display identity comes from Firebase Auth |

## Jitsi mobile SDK (`jitsi_meet_flutter_sdk` 13.3.4, Android/iOS only)

| capability | decision | reason |
|---|---|---|
| `JitsiMeet().join` with server room name | INTEGRATE | | 
| `FeatureFlags.welcomePageEnabled = false` | INTEGRATE | | 
| local audio mute / unmute | INTEGRATE | | 
| local video mute / unmute | INTEGRATE | | 
| screen share | INTEGRATE | | 
| `openChat` / `sendChatMessage` | INTEGRATE | | 
| `readyToClose` / leave | INTEGRATE | | 
| custom native raise-hand control | OPT-OUT | the 13.3.4 API exposes no raise-hand method; native meeting UI satisfies VID-01 and copy documents the limit |
| JWT / token authentication | OPT-OUT | meet.jit.si cannot honour JWT auth; room-name secrecy is the documented control |
| lobby / admit participants | OPT-OUT | requires a self-hosted deployment, explicitly out of scope |
| recording / live streaming | OPT-OUT | zero server-side video storage is a locked constraint (D-05) |

## Firebase Cloud Messaging (via Phase 2 notification service)

| capability | decision | reason |
|---|---|---|
| `sendEachForMulticast()` fan-out | INTEGRATE | existing Phase 2 service; Phase 4 adds the product-assigned call site |
| dead-token prune from `responses[]` | INTEGRATE | existing Phase 2 service; unchanged by Phase 4 |
| desktop event persistence (`notification_events`) | INTEGRATE | existing D-07 fallback; Phase 4 adds the product-assigned kind |
| topic subscription | OPT-OUT | not needed; recipients are resolved per class from Firestore |
| notification click deep link | OPT-OUT | no notification center in v1 (NOTF-01 is v2); foreground toast only |
| native push on Linux/Windows/macOS | OPT-OUT | FCM has no native desktop path; real Firestore-listener + local-notification fallback is the locked decision |

## Notes

- The internal Express API routes added in this phase (`GET /api/admin/classes`,
  `PATCH/DELETE /api/admin/classes/:classId`, `POST /api/admin/products/assign`,
  `GET /api/teacher/exams`, `GET /api/student/exams`, `POST /api/exams/draft`)
  are first-party surfaces, not external API integrations; they are covered by
  the plan task matrix instead.
- No self-hosted Jitsi URL, JaaS plan, paid CPaaS, or recording service is
  integrated; these are out of scope by project constraint.
