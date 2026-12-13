// Source-level guard for the Phase 1 fail-closed firestore.rules draft.
// Runs with Node built-ins only (no Firebase emulator or credentials needed).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RULES_PATH = path.join(__dirname, '..', 'firestore.rules');
const rules = fs.readFileSync(RULES_PATH, 'utf8');
// Negative guards inspect effective rules, not prose: explanatory comments may
// legitimately name an unsafe pattern while warning against it.
const effectiveRules = rules.split(/\r?\n/).filter((line) => !line.trim().startsWith('//')).join('\n');

// Extract one top-level collection match block by exact indentation so JWT/brace
// placeholders inside the match path cannot confuse a naive brace counter.
function collectionBlock(collection) {
  const indent = '    ';
  const lines = rules.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`${indent}match /${collection}/{`));
  assert.ok(start !== -1, `missing match block for /${collection}/`);
  let end = start + 1;
  while (end < lines.length && lines[end] !== `${indent}}`) end++;
  assert.ok(end < lines.length, `unterminated match block for /${collection}/`);
  return lines.slice(start, end + 1).join('\n');
}

const COLLECTIONS = ['users', 'classes', 'meetings', 'exams', 'submissions', 'audit_logs'];

test('rules declare v2 and a match block for each specified collection', () => {
  assert.ok(rules.startsWith("rules_version = '2';"), "rules must start with rules_version = '2';");
  assert.match(rules, /service cloud\.firestore\s*\{/);
  assert.match(rules, /match \/databases\/\{database\}\/documents\s*\{/);
  for (const collection of COLLECTIONS) {
    assert.ok(collectionBlock(collection), `expected match /${collection}/{...} block`);
  }
  // The exam-key split is a Phase 2 schema decision — do not invent collections here.
  assert.doesNotMatch(rules, /match \/exam_keys\//);
});

test('helpers derive role from the token claim and ownership from the auth UID', () => {
  for (const helper of ['signedIn()', 'roleIs(name)', 'isOwner(uid)', 'roleUnchanged()']) {
    assert.match(rules, new RegExp(`function\\s+${helper.replace('(', '\\(').replace(')', ('\\)'))}\\s*\\{`),
      `missing helper function ${helper}`);
  }
  assert.match(rules, /request\.auth\.token\.role/);
  assert.match(rules, /request\.auth\.uid/);
});

test('exams deny every read and point at the Phase 2 sanitized projection', () => {
  const exams = collectionBlock('exams');
  assert.match(exams, /allow read:\s*if false\s*;/);
  assert.match(exams, /Cloud Functions only/i);
  assert.doesNotMatch(exams, /allow read:\s*if (?!false)/);
});

test('users update requires unchanged role; create stays admin-only and delete is server-only', () => {
  const users = collectionBlock('users');
  assert.match(users, /allow update:\s*if isOwner\(uid\)[\s\S]*?affectedKeys\(\)[\s\S]*?hasOnly\(\['fcm_tokens'\]\)[\s\S]*?roleUnchanged\(\)\s*;/);
  assert.match(users, /allow create:\s*if roleIs\('admin'\)\s*;/);
  // Deletes go through the audited admin API so the last-admin guard holds.
  assert.match(users, /allow delete:\s*if false\s*;/);
  assert.doesNotMatch(users, /allow delete:\s*if roleIs\('admin'\)\s*;/);
  // A student must never be able to write a different role onto their own doc.
  assert.doesNotMatch(users, /allow update:\s*if isOwner\(uid\)\s*;/);
});

test('submissions are Admin-SDK-only — no client read or write path', () => {
  const submissions = collectionBlock('submissions');
  assert.match(submissions, /allow read:\s*if false\s*;/);
  assert.match(submissions, /allow write:\s*if false\s*;/);
  // Grading and replay are server-authoritative; a client must not be able to
  // pre-create a forged marks_obtained or patch a grade after submission.
  assert.doesNotMatch(submissions, /allow\s+(?:create|update|delete)\s*:/);
  assert.doesNotMatch(submissions, /ownsSubmission/);
});

test('no unconditional allow, catch-all match, or blanket signed-in-only write rule', () => {
  assert.doesNotMatch(effectiveRules, /match \/\{document\s*=\s*\*\*\}/);
  assert.doesNotMatch(effectiveRules, /allow\s+[^:]*:\s*if\s+true\s*;/);
  assert.doesNotMatch(effectiveRules, /allow\s+(?:write|create|update|delete)[^\n]*:\s*if\s+signedIn\(\)\s*;/);
  // Reads gated on signedIn() are fine for classes/meetings; writes must use roleIs/ownership.
  for (const collection of ['classes', 'meetings']) {
    assert.doesNotMatch(collectionBlock(collection), /allow\s+(?:write|create|update|delete)[^\n]*:\s*if\s+signedIn\(\)\s*;/);
  }
});

// --- 04-08 Task 2: server-written owner-only exam_drafts collection ---------

// Reuse the same comment-filtering discipline as the file-level negative guard:
// explanatory prose must never be able to satisfy a rule assertion.
function effectiveCollectionBlock(collection) {
  return collectionBlock(collection)
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
}

test('exam_drafts allows a read only to the owning student and grants no client write path', () => {
  const drafts = effectiveCollectionBlock('exam_drafts');
  assert.match(drafts, /allow read:\s*if isOwner\(resource\.data\.student_id\)\s*;/);
  assert.match(drafts, /allow write:\s*if false\s*;/);
  // No per-method grant may reopen a client write path, and sign-in alone is
  // never an ownership check.
  assert.doesNotMatch(drafts, /allow\s+(?:create|update|delete)\s*:/);
  assert.doesNotMatch(drafts, /allow read:\s*if signedIn\(\)\s*;/);
  assert.doesNotMatch(drafts, /allow\s+[^:]*:\s*if\s+true\s*;/);
});

test('the draft rule keeps every existing guard and the fail-closed default intact', () => {
  for (const collection of [...COLLECTIONS, 'exam_drafts']) {
    assert.ok(collectionBlock(collection), `expected a guarded match block for /${collection}/`);
  }
  // The exams deny-all must survive the additive draft rule.
  assert.match(effectiveCollectionBlock('exams'), /allow read:\s*if false\s*;/);
  assert.doesNotMatch(effectiveRules, /match \/\{document\s*=\s*\*\*\}/);
  assert.doesNotMatch(effectiveRules, /allow\s+[^:]*:\s*if\s+true\s*;/);
  // No new composite index is required: the client reads a draft by document
  // id examId_uid, not by an arrayContains + orderBy query.
});

// --- 05-01 Task 3: finalized membership-scoped classes reads ----------------

test('classes reads are scoped by teacher_id and student_ids, never sign-in alone', () => {
  const classes = effectiveCollectionBlock('classes');
  const readCondition = classes.match(/allow read:\s*if([\s\S]*?);/);
  assert.ok(readCondition, 'classes must declare a read rule');
  assert.match(readCondition[1], /teacher_id/);
  assert.match(readCondition[1], /student_ids/);
  // The roster read must not be granted on authentication alone.
  assert.doesNotMatch(classes, /allow read:\s*if signedIn\(\)\s*;/);
  // Writes stay Admin-SDK-only; no per-method client write path may reopen.
  assert.match(classes, /allow write:\s*if roleIs\('admin'\)\s*;/);
  assert.doesNotMatch(classes, /allow\s+(?:create|update|delete)\s*:/);
});

test('no unresolved rule marker comment remains in firestore.rules', () => {
  // Inspect raw source as well as effective rules: a marker is a comment, so
  // filtering comments would hide the very thing this guard must reject.
  assert.doesNotMatch(rules, /\/\/\s*TODO\b/);
  assert.doesNotMatch(effectiveRules, /\bTODO\b/);
});

// --- milestone integration blocker: deploy-time composite index -------------
// Firestore's emulator auto-creates missing indexes, so a missing entry here
// passes local rules tests but makes `firebase deploy` / production reads fail.
test('exams teacher list declares the composite index its query requires', () => {
  const indexesPath = path.join(__dirname, '..', 'firestore.indexes.json');
  const indexes = JSON.parse(fs.readFileSync(indexesPath, 'utf8'));
  const teacherListIndex = (indexes.indexes ?? []).find(
    (index) =>
      index.collectionGroup === 'exams' &&
      index.queryScope === 'COLLECTION' &&
      Array.isArray(index.fields) &&
      index.fields.length === 2 &&
      index.fields[0].fieldPath === 'teacher_id' &&
      index.fields[0].order === 'ASCENDING' &&
      index.fields[1].fieldPath === 'start_time' &&
      index.fields[1].order === 'DESCENDING'
  );
  assert.ok(
    teacherListIndex,
    'firestore.indexes.json must declare exams(teacher_id ASC, start_time DESC)'
  );

  // Keep the guard tied to the real query shape so a changed query cannot
  // leave a stale index claiming coverage it no longer provides.
  const examSource = fs.readFileSync(
    path.join(__dirname, '..', 'functions', 'src', 'services', 'examService.js'),
    'utf8'
  );
  assert.match(examSource, /\.where\('teacher_id',\s*'==',\s*actor\.uid\)/);
  assert.match(examSource, /\.orderBy\('start_time',\s*'desc'\)/);
});

// --- 06-01 Task 3: audit_logs deny-all, server-only user delete, TTL indexes --

test('audit_logs is deny-all: one allow line and no per-method grant', () => {
  const audit = effectiveCollectionBlock('audit_logs');
  assert.match(audit, /allow read, write:\s*if false\s*;/);
  const allowLines = audit
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('allow '));
  assert.deepEqual(allowLines, ['allow read, write: if false;']);
  // No per-method client path may reopen the collection.
  assert.doesNotMatch(audit, /allow\s+(?:read|write|create|update|delete)\s*:/);
});

test('users has no client delete grant (server-only, audited delete)', () => {
  const users = effectiveCollectionBlock('users');
  assert.match(users, /allow delete:\s*if false\s*;/);
  assert.doesNotMatch(users, /allow delete:\s*if (?:roleIs|isOwner|signedIn)/);
});

test('audit_logs declares the composite indexes and the TTL field exemption', () => {
  const indexesPath = path.join(__dirname, '..', 'firestore.indexes.json');
  const indexes = JSON.parse(fs.readFileSync(indexesPath, 'utf8'));
  for (const field of ['actor_uid', 'action', 'target_id']) {
    const found = (indexes.indexes ?? []).find(
      (index) =>
        index.collectionGroup === 'audit_logs' &&
        index.queryScope === 'COLLECTION' &&
        Array.isArray(index.fields) &&
        index.fields.length === 2 &&
        index.fields[0].fieldPath === field &&
        index.fields[0].order === 'ASCENDING' &&
        index.fields[1].fieldPath === 'created_at' &&
        index.fields[1].order === 'DESCENDING'
    );
    assert.ok(found, `firestore.indexes.json must declare audit_logs(${field} ASC, created_at DESC)`);
  }

  // TTL field exemption: the expire_at field must not carry single-field
  // indexes (Firebase TTL requirement).
  const override = (indexes.fieldOverrides ?? []).find(
    (entry) => entry.collectionGroup === 'audit_logs' && entry.fieldPath === 'expire_at'
  );
  assert.ok(override, 'firestore.indexes.json must exempt audit_logs.expire_at from indexing');
  assert.deepEqual(override.indexes, []);
});

// --- 10-03 Task 1: recipient-scoped announcements, server-only rate_limits ---

test('announcements reads are recipient-scoped and client writes are denied', () => {
  const announcements = effectiveCollectionBlock('announcements');
  const readCondition = announcements.match(/allow read:\s*if([\s\S]*?);/);
  assert.ok(readCondition, 'announcements must declare a read rule');
  assert.match(readCondition[1], /resource\.data\.audience == 'all'/);
  assert.match(readCondition[1], /request\.auth\.uid in resource\.data\.recipient_uids/);
  assert.match(announcements, /allow write:\s*if false\s*;/);
  assert.doesNotMatch(announcements, /allow\s+(?:create|update|delete)\s*:/);
  assert.doesNotMatch(announcements, /allow\s+[^:]*:\s*if\s+true\s*;/);
});

test('rate_limits is deny-all with exactly one allow line', () => {
  const rateLimits = effectiveCollectionBlock('rate_limits');
  assert.match(rateLimits, /allow read, write:\s*if false\s*;/);
  const allowLines = rateLimits
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('allow '));
  assert.deepEqual(allowLines, ['allow read, write: if false;']);
  assert.doesNotMatch(rateLimits, /allow\s+(?:create|update|delete)\s*:/);
});

test('announcements rules keep the fail-closed default and notification_events scoping', () => {
  assert.doesNotMatch(effectiveRules, /match \/\{document\s*=\s*\*\*\}/);
  assert.doesNotMatch(effectiveRules, /allow\s+[^:]*:\s*if\s+true\s*;/);
  const events = effectiveCollectionBlock('notification_events');
  assert.match(events, /allow read:\s*if signedIn\(\) && request\.auth\.uid in resource\.data\.recipient_uids\s*;/);
  assert.match(events, /allow write:\s*if false\s*;/);
});

test('announcements declares the composite index the desktop global listener query requires', () => {
  const indexesPath = path.join(__dirname, '..', 'firestore.indexes.json');
  const indexes = JSON.parse(fs.readFileSync(indexesPath, 'utf8'));
  const found = (indexes.indexes ?? []).find(
    (index) =>
      index.collectionGroup === 'announcements' &&
      index.queryScope === 'COLLECTION' &&
      Array.isArray(index.fields) &&
      index.fields.length === 2 &&
      index.fields[0].fieldPath === 'audience' &&
      index.fields[0].order === 'ASCENDING' &&
      index.fields[1].fieldPath === 'created_at' &&
      index.fields[1].order === 'DESCENDING'
  );
  assert.ok(found, 'firestore.indexes.json must declare announcements(audience ASC, created_at DESC)');
});
