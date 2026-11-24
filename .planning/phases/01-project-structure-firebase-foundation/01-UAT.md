---
status: testing
phase: 1-Project Structure & Firebase Foundation
source: [01-VERIFICATION.md]
started: 2026-11-24T10:56:00Z
updated: 2026-11-24T10:56:00Z
---

## Current Test

number: 1
name: Six-target Flutter build matrix + clean install
expected: |
  On a Flutter 3.50 / Dart 3.14 host, `flutter pub get`, `flutter analyze`, `flutter test` and all six `flutter build` targets resolve and compile; `npm --prefix functions install` is clean under Node 24.
awaiting: user response

## Tests

### 1. Six-target Flutter build matrix + clean install
expected: All six targets compile; no analyzer errors; smoke test passes; iOS CI-only without Xcode.
result: [pending]

### 2. Firebase emulator + rules/claims validation
expected: Emulator starts on 9099/5001/8080, rules compile, claim readable as `request.auth.token.role`.
result: [pending]

### 3. CR-01 submission-takeover scenario
expected: Update to another student's submission by rewriting `student_id` is denied.
result: [pending]

### 4. Real console setup + billing cap
expected: docs/SETUP.md steps succeed with placeholder config only; smallest-positive cap configured with delayed-enforcement caveat understood.
result: [pending]

## Summary

total: 4
passed: 0
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps
