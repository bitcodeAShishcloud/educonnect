# Phase 2: Cloud Functions Backend Contract - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-24
**Phase:** 2-Cloud Functions Backend Contract
**Areas discussed:** Public HTTPS Contract, Exam Answer Key

---

## Public HTTPS Contract

| Option | Description | Selected |
|--------|-------------|----------|
| `/api/<role>/<resource>` | Role in path, resource after it; easy to document and gate | ✓ |
| `/api/<resource> with role middleware` | One resource namespace, RBAC in middleware | |
| `Callable-style /api/<action>` | Verb-first paths; simple but less RESTful | |

**User's choice:** `/api/<role>/<resource>`
**Notes:** Public URL contract is costly to change; fixed now for the Flutter client.

---

## Exam Answer Key

| Option | Description | Selected |
|--------|-------------|----------|
| Function-only sanitization | Students denied direct exam reads; function strips correct_option_index; no new collection | ✓ |
| Add exam_keys subcollection | Clearer separation but extends fixed schema | |
| Duplicate sanitized exam docs | Easy reads but two documents to sync | |

**User's choice:** Function-only sanitization
**Notes:** Preserves the fixed five-collection schema and keeps grading server-authoritative.

---

## the agent's Discretion

Internal file layout, test organization, and emulator harness details.

## Deferred Ideas

None beyond previously recorded out-of-scope items.
