# Phase 1 Emulator Validation Evidence

**Date:** 2026-11-24
**Project:** EduConnect — Phase 1 (Project Structure & Firebase Foundation)
**Status:** Partial human-verification closure — Firestore rules, role claims, and CR-01 runtime behavior verified; Flutter builds and Node 24 clean install remain environment-blocked.

## Command executed

```bash
source /etc/profile
npx --yes firebase-tools@15.37.0 emulators:exec \
  --only firestore --project demo-educonnect -- \
  "node /tmp/opencode/gsd-rules-test/test.js"
```

Runtime prerequisites installed for this run:
- `jre-openjdk-headless` (Firestore emulator requires Java)
- `@firebase/rules-unit-testing` in an isolated scratch directory (`/tmp/opencode/gsd-rules-test`), not in the project
- `firebase-tools@15.37.0` via `npx` (human-approved package gate)

## Results — 8/8 checks passed

| Check | Result |
|-------|--------|
| Student cannot read `exams` (answer key never reaches student token) | PASS |
| Teacher role claim from `request.auth.token.role` permits meeting create | PASS |
| Student with no teacher role cannot create meeting | PASS |
| Student can create own submission | PASS |
| **CR-01:** student cannot take over another student's submission by rewriting `student_id` | PASS (PERMISSION_DENIED at rules L58) |
| **CR-01:** student cannot update another student's submission at all | PASS |
| Client cannot self-promote `users.role` | PASS (L31) |
| Student can read own submission | PASS |

Emulator exited cleanly; script exited with code 0. This validates the runtime authorization semantics that source-level tests could not prove.

## Remaining human verification (environment-blocked)

1. **Flutter six-target build matrix** — Flutter/Dart SDKs and platform SDKs are not installed. Do not claim build success; run `flutter pub get`, `flutter analyze`, `flutter test`, and the six `flutter build` targets on a toolchain-equipped host.
2. **Clean Node 24 install** — this host has Node v26.10.0; `functions/package.json` pins `"node": "24"` with `engine-strict=true`, so `npm --prefix functions install` correctly fails with `EBADENGINE`. Re-run on a Node 24 host.
3. **Real Firebase console setup + billing cap** — requires real credentials, billing account, and console access; deliberately deferred.

## Relation to verification report

`01-VERIFICATION.md` item 2 (Firebase emulator rules/claims validation) and item 3 (CR-01 submission-takeover scenario) are satisfied by this evidence. Items 1 and 4 remain pending in `01-UAT.md`.
