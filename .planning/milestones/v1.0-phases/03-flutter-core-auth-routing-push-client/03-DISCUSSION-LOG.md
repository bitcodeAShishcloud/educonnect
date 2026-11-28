# Phase 3: Flutter Core — Auth, Routing & Push Client - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-25
**Phase:** 3-Flutter Core — Auth, Routing & Push Client
**Areas discussed:** Auth state, Role routing, Token writes, Claims refresh, Desktop fallback, UI anchor

---

## Autonomous technical decisions

| Area | Alternatives considered | Selected | Why cheap to undo |
|------|-------------------------|----------|-------------------|
| Auth state | Riverpod stream vs BLoC vs singleton | Riverpod `authStateProvider` | Single provider, no persisted schema |
| Role routing | Role-gated `AuthGate` vs one shared shell with conditionals | Separate role dashboards | Routing table only |
| Token writes | Client-direct `arrayUnion`/`arrayRemove` vs backend register/unregister routes | Client-direct | One helper, matches Phase 2 D-07 |
| Claims refresh | Response flag + forced refresh vs always refresh on foreground | `tokenRefreshRequired` flag | Additive hook |
| Desktop fallback | Firestore listener + local notifications vs polling | Listener + local notifications | One platform facade |
| UI anchor | Accent Sign In button vs neutral button | Accent-filled button + accessible icon labels | Styling/a11y only |

**User's choice:** No user questions were required — every option was either locked by the original brief or a reversible technical choice.

## the agent's Discretion

Internal folder layout, widget decomposition, and test structure.

## Deferred Ideas

None.
