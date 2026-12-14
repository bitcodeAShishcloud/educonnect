# API Coverage — Firebase Cloud Messaging (Admin SDK) + Firestore aggregation

> Full coverage by default. Opt-outs are explicit, reasoned decisions.

| capability | decision | reason |
|---|---|---|
| send multicast to a token list | INTEGRATE | the existing `notify()` path is reused unchanged (500-token chunks) |
| send to a topic | INTEGRATE | the everyone audience is one topic send (10-02) |
| subscribeToTopic (server-side) | INTEGRATE | the only supported Web topic path (10-02 subscribe route) |
| unsubscribeFromTopic (server-side) | INTEGRATE | sign-out and admin role transitions (10-02) |
| send to a condition (`/topics/a && /topics/b`) | OPT-OUT | not needed: exactly one topic exists in this phase |
| sendEach (per-message payload variation) | OPT-OUT | not needed: one payload per fan-out |
| dry-run validation | OPT-OUT | not needed yet: no live credentials exist; the emulator and injected fakes cover verification |
| AndroidConfig / APNsConfig / WebpushConfig | OPT-OUT | explicitly out of scope: the opaque data-only payload posture is locked by the project |
| notification-shaped payloads for announcements | OPT-OUT | not needed: the locked payload forbids operator text; generic presentation is a client-side mapping |
| FID-based targeting | OPT-OUT | not needed yet: the existing token-array model is retained and the FID migration is outside this phase |
| topic delivery metrics / analytics | OPT-OUT | not needed: no console access and no analytics surface in this milestone |
| Firestore `count()` aggregation | INTEGRATE | resolves the everyone estimate without listing users (10-01) |
| Firestore offset pagination | OPT-OUT | not needed: opaque cursor pagination is the established contract |
