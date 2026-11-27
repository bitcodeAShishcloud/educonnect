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

const COLLECTIONS = ['users', 'classes', 'meetings', 'exams', 'submissions'];

test('rules declare v2 and a match block for each of the five specified collections', () => {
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
  for (const helper of ['signedIn()', 'roleIs(name)', 'isOwner(uid)', 'roleUnchanged()', 'ownsSubmission(doc)']) {
    assert.match(rules, new RegExp(`function\\s+${helper.replace('(', '\\(').replace(')', ('\\)'))}\\s*\\{`),
      `missing helper function ${helper}`);
  }
  assert.match(rules, /request\.auth\.token\.role/);
  assert.match(rules, /request\.auth\.uid/);
});

test('exams deny every read and point at the Phase 2 sanitized projection', () => {
  const exams = collectionBlock('exams');
  assert.match(exams, /allow read:\s*if false\s*;/);
  assert.match(exams, /sanitized projection/i);
  assert.doesNotMatch(exams, /allow read:\s*if (?!false)/);
});

test('users update requires unchanged role; create/delete stay admin-only', () => {
  const users = collectionBlock('users');
  assert.match(users, /allow update:\s*if isOwner\(uid\)\s*&&\s*roleUnchanged\(\)\s*;/);
  assert.match(users, /allow create:\s*if roleIs\('admin'\)\s*;/);
  assert.match(users, /allow delete:\s*if roleIs\('admin'\)\s*;/);
  // A student must never be able to write a different role onto their own doc.
  assert.doesNotMatch(users, /allow update:\s*if isOwner\(uid\)\s*;/);
});

test('submissions are owner-scoped on write and readable only by owner/admin/teacher', () => {
  const submissions = collectionBlock('submissions');
  assert.match(submissions, /allow read:\s*if ownsSubmission\(resource\)/);
  assert.match(submissions, /roleIs\('admin'\)/);
  assert.match(submissions, /roleIs\('teacher'\)/);
  // A combined `create, update` grant would check the post-image on update and
  // let a caller reassign student_id to take over another student's document.
  assert.match(submissions, /allow create:\s*if ownsSubmission\(request\.resource\)\s*;/);
  assert.doesNotMatch(submissions, /allow\s+create\s*,\s*update\s*:/);
  // Update must gate on ownership of the EXISTING document and pin student_id.
  assert.match(submissions, /allow update:\s*if ownsSubmission\(resource\)/);
  assert.match(submissions, /request\.resource\.data\.student_id\s*==\s*resource\.data\.student_id/);
  assert.match(submissions, /allow delete:\s*if false\s*;/);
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
