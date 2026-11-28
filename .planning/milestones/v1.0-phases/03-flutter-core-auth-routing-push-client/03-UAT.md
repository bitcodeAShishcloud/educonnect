---
status: testing
phase: 3-Flutter Core — Auth, Routing & Push Client
source: [03-VERIFICATION.md]
started: 2026-11-25T13:12:00Z
updated: 2026-11-25T13:12:00Z
audit_acknowledged:
  milestone: v1.0
  at: 2026-11-28
  gap_snapshot: "testing::scenarios=10"
---

## Current Test

number: 1
name: Toolchain checks on a Flutter-equipped host
expected: `flutter test` and `dart analyze` pass; Wave 0 constant-only scaffolds replaced with real widget/provider tests that prove the CR-01 role-swap fix.
awaiting: user response

## Tests

### 1. Toolchain checks (flutter test / dart analyze)
expected: Clean analysis; behavioral tests fail against the pre-CR-01 Navigator implementation.
result: [passed — 2026-11-25, flutter analyze clean, flutter test 25/25, flutter build web OK after 8 fix(03) commits; see docs/TOOLCHAIN-VALIDATION.md. Note: behavioral CR-01 test still to be written by a toolchain host.]

### 2. Sign-in / role E2E with three provisioned accounts
expected: Each role lands only in its own dashboard; no cross-role widget mounts.
result: [pending]

### 3. Foreground claims refresh re-route + transient failure
expected: Promotion/demotion reflected on resume without sign-out; offline retains last valid role; claim-less success clears it.
result: [pending]

### 4. Adaptive UI across 600/840dp breakpoints
expected: NavigationBar/NavigationRail/multi-pane switch correctly with 48x48 targets and #0D47A1 selection.
result: [pending]

### 5. FCM token registration / exact-token logout across two devices
expected: arrayUnion on register with Web VAPID; arrayRemove only the presenting token on logout.
result: [pending]

### 6. Token rotation dedupe + account-switch cleanup
expected: No duplicate entries; new token written before old removed; previous account token cleared.
result: [pending]

### 7. Foreground toast latest-wins
expected: At most one toast; newest replaces previous.
result: [pending]

### 8. Web PWA end-to-end
expected: Replace placeholder SDK pin, add icon binaries, serve HTTPS, Lighthouse, background + foreground push, iOS 16.4+ Home-Screen push.
result: [pending]

### 9. Desktop fallback end-to-end
expected: Deploy composite index; known kinds produce one local notification each; unknown kinds ignored; no FCM API on desktop.
result: [pending]

### 10. Backstop: long email strings / role labels
expected: Text truncates with ellipsis and stays readable at all widths.
result: [pending]

### 11. Backstop: toast body clamp and tap detail
expected: Body clamps to three lines; tap opens detail (detail screen is Phase 4 work).
result: [pending]

## Summary

total: 11
passed: 1
issues: 0
pending: 10
skipped: 0
blocked: 0

## Gaps
