'use strict';

// 11-01: cross-phase adversarial hardening scenarios (SC-1/SC-2/SC-3).
// Run ONLY via its own fresh emulators:exec session:
//   npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/adversarial-hardening.integration.test.js"
// One file per fresh session: shared state poisons count assertions.
// No live project, no credentials; demo-educonnect + Auth emulator fake key only.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getAuth, getFirestore } = require('../../src/config/firebase');

const PROJECT_ID = 'demo-educonnect';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
const API_KEY = 'fake-api-key'; // Auth emulator placeholder, not a secret.
const PASSWORD = 'Passw0rd!';

async function authRest(method, body) {
  const response = await fetch(`${AUTH_BASE}/${method}?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) {
    throw new Error(`Auth emulator ${method} failed: ${JSON.stringify(json)}`);
  }
  return json;
}

async function createUserWithRole(label, role) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `${label}-${suffix}@example.test`;
  const signUp = await authRest('accounts:signUp', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  const uid = signUp.localId;
  await getAuth().setCustomUserClaims(uid, { role });
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  return { uid, email, idToken: signIn.idToken };
}

// Fresh sign-in AFTER a claim change: token carries the claim at that moment.
async function signIn(email) {
  const result = await authRest('accounts:signInWithPassword', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  return result.idToken;
}

async function seedProfile({ uid, email, role, permissions }) {
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role,
    ...(permissions !== undefined ? { permissions } : {}),
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
}

async function seedClass(classId, teacherUid, studentIds = []) {
  await getFirestore().collection('classes').doc(classId).set({
    class_id: classId,
    batch_name: 'adversarial-batch',
    teacher_id: teacherUid,
    student_ids: studentIds,
    created_at: Timestamp.now(),
  });
}

function apiRequest(method, path, idToken, body) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (idToken !== undefined) headers.Authorization = `Bearer ${idToken}`;
  return fetch(`${FUNCTION_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function errorCode(response) {
  const body = await response.json();
  return body.error?.code;
}

function meetingBody(classId, title = 'Adversarial Meeting') {
  return { class_id: classId, title, scheduled_time: Date.now() + 60 * 60 * 1000 };
}

function examBody(classId, title = 'Adversarial Exam') {
  return {
    class_id: classId,
    title,
    start_time: Date.now() - 60 * 1000,
    duration_minutes: 30,
    total_marks: 5,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 1,
        marks: 5,
      },
    ],
  };
}

function uniqueClassId(label) {
  return `class-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function successRoleChangeRows(targetUid) {
  const snap = await getFirestore()
    .collection('audit_logs')
    .where('target_id', '==', targetUid)
    .where('action', '==', 'role.change')
    .get();
  return snap.docs.map((doc) => doc.data()).filter((row) => row.outcome === 'success');
}

// --- SC-3: last-admin guards (must run FIRST in this fresh session) -------
// node:test runs top-level tests in definition order; the LAST_ADMIN
// invariant needs exactly one admin document before any other test seeds one.

test('removing the last admin is 409 LAST_ADMIN on both the claims demote and admin delete paths', async () => {
  const admin = await createUserWithRole('only-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });

  const before = await getFirestore().collection('users').where('role', '==', 'admin').get();
  assert.equal(before.size, 1, 'exactly one admin document at session start');

  const demote = await apiRequest('POST', '/auth/claims', admin.idToken, {
    uid: admin.uid,
    role: 'student',
  });
  assert.equal(demote.status, 409);
  assert.equal(await errorCode(demote), 'LAST_ADMIN');

  const del = await apiRequest('DELETE', `/admin/users/${admin.uid}`, admin.idToken);
  assert.equal(del.status, 409);
  assert.equal(await errorCode(del), 'LAST_ADMIN');

  const doc = await getFirestore().collection('users').doc(admin.uid).get();
  assert.ok(doc.exists);
  assert.equal(doc.data().role, 'admin');
  const credential = await getAuth().getUser(admin.uid);
  assert.equal(credential.uid, admin.uid);
  assert.equal((await successRoleChangeRows(admin.uid)).length, 0);
});

// --- SC-1: same-token revoke denial (tracer) -------------------------------

test('a revoked teacher is denied 403 PERMISSION_REQUIRED on the very next same-token request, but may still end a live meeting', async () => {
  const admin = await createUserWithRole('revoke-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('revoke-teacher', 'teacher');
  await seedProfile({
    ...teacher,
    role: 'teacher',
    permissions: { scheduleClasses: true, createExams: true },
  });
  const classId = uniqueClassId('revoke');
  await seedClass(classId, teacher.uid); // empty student_ids: no fan-out tokens

  // Minted ONCE while granted; this stored string is reused verbatim below.
  // No sign-in or refresh after revocation (Pitfall 4 discipline).
  const teacherToken = teacher.idToken;

  const created = await apiRequest('POST', '/teacher/meetings', teacherToken, meetingBody(classId));
  assert.equal(created.status, 200);
  const { meeting_id: meetingId } = await created.json();

  const started = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacherToken,
    { status: 'ongoing' }
  );
  assert.equal(started.status, 200);

  const revoke = await apiRequest(
    'PATCH',
    `/admin/teachers/${teacher.uid}/permissions`,
    admin.idToken,
    { scheduleClasses: false, createExams: false }
  );
  assert.equal(revoke.status, 200);

  // Very next requests with the SAME pre-revoke token: no re-sign-in between.
  const meetingDenied = await apiRequest('POST', '/teacher/meetings', teacherToken, meetingBody(classId));
  assert.equal(meetingDenied.status, 403);
  assert.equal(await errorCode(meetingDenied), 'PERMISSION_REQUIRED');

  const examDenied = await apiRequest('POST', '/teacher/exams', teacherToken, examBody(classId));
  assert.equal(examDenied.status, 403);
  assert.equal(await errorCode(examDenied), 'PERMISSION_REQUIRED');

  // Ending the already-ongoing meeting is never permission-gated.
  const ended = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacherToken,
    { status: 'ended' }
  );
  assert.equal(ended.status, 200);
  assert.equal((await ended.json()).status, 'ended');
});

test('a demoted admin stale token is 401 TOKEN_STALE on privileged mounts and 200 on /auth/me', async () => {
  const admin = await createUserWithRole('demote-actor', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('demote-teacher', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: { createExams: true } });

  const promote = await apiRequest('POST', '/auth/claims', admin.idToken, {
    uid: teacher.uid,
    role: 'admin',
  });
  assert.equal(promote.status, 200);

  // Sign in while the claim is admin to capture the soon-stale token.
  const staleAdminToken = await signIn(teacher.email);

  const demote = await apiRequest('POST', '/auth/claims', admin.idToken, {
    uid: teacher.uid,
    role: 'teacher',
  });
  assert.equal(demote.status, 200);
  assert.equal((await getFirestore().collection('users').doc(teacher.uid).get()).data().role, 'teacher');

  // TOKEN_STALE scope is authorizePrivileged mounts only (/admin, /teacher,
  // /announcements, claims route); no universal-rejection claim is made.
  const stale = await apiRequest('GET', '/admin/teachers', staleAdminToken);
  assert.equal(stale.status, 401);
  assert.equal(await errorCode(stale), 'TOKEN_STALE');

  // /auth/me is the documented recovery read: same stale token still 200.
  // (Its `role` field is the token claim per authRoutes.js; the fresh
  // document role is asserted above via the Admin SDK.)
  const me = await apiRequest('GET', '/auth/me', staleAdminToken);
  assert.equal(me.status, 200);
  const meBody = await me.json();
  assert.equal(meBody.uid, teacher.uid);
});

// --- SC-2: exam continuity after close vs non-starter denial --------------

test('an attempt holder submits and is graded after close while a non-starter gets 404', async () => {
  const admin = await createUserWithRole('exam-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('exam-teacher', 'teacher');
  await seedProfile({
    ...teacher,
    role: 'teacher',
    permissions: { scheduleClasses: true, createExams: true },
  });
  const holder = await createUserWithRole('holder', 'student');
  await seedProfile({ ...holder, role: 'student' });
  const nonHolder = await createUserWithRole('nonholder', 'student');
  await seedProfile({ ...nonHolder, role: 'student' });
  const classId = uniqueClassId('continuity');
  await seedClass(classId, teacher.uid, [holder.uid, nonHolder.uid]);

  const created = await apiRequest('POST', '/teacher/exams', teacher.idToken, examBody(classId));
  assert.equal(created.status, 200);
  const { exam_id: examId } = await created.json();

  const publishedRes = await apiRequest('POST', `/teacher/exams/${examId}/publish`, teacher.idToken);
  assert.equal(publishedRes.status, 200);

  // Holder fetches while published: this creates the live attempt record.
  const holderRead = await apiRequest('GET', `/student/exams/${examId}`, holder.idToken);
  assert.equal(holderRead.status, 200);

  // Unpublish guard while still published: an attempted exam cannot go to draft.
  // (examService checks status before attempts, so EXAM_HAS_ATTEMPTS is only
  // reachable in the published state; after close it is INVALID_STATUS.)
  const unpublishEarly = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/unpublish`,
    admin.idToken,
    { teacher_id: teacher.uid }
  );
  assert.equal(unpublishEarly.status, 409);
  assert.equal(await errorCode(unpublishEarly), 'EXAM_HAS_ATTEMPTS');

  const closedRes = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/close`,
    admin.idToken,
    { teacher_id: teacher.uid }
  );
  assert.equal(closedRes.status, 200);

  // Holder half: resume + submit after close, server grade (correct index 1 = 5 marks).
  const holderResume = await apiRequest('GET', `/student/exams/${examId}`, holder.idToken);
  assert.equal(holderResume.status, 200, 'live attempt holder resumes after close');
  const submit = await apiRequest('POST', '/exams/submit', holder.idToken, {
    examId,
    answers: { q1: 1 },
  });
  assert.equal(submit.status, 200, 'live attempt holder submits after close');
  assert.equal((await submit.json()).marks_obtained, 5);
  const holderSubmission = await getFirestore()
    .collection('submissions')
    .doc(`${examId}_${holder.uid}`)
    .get();
  assert.ok(holderSubmission.exists);
  assert.equal(holderSubmission.data().marks_obtained, 5);

  // Non-holder half: enrolled but never fetched -> 404 read and submit, no submission.
  const nonHolderRead = await apiRequest('GET', `/student/exams/${examId}`, nonHolder.idToken);
  assert.equal(nonHolderRead.status, 404);
  assert.equal(await errorCode(nonHolderRead), 'NOT_FOUND');
  const nonHolderSubmit = await apiRequest('POST', '/exams/submit', nonHolder.idToken, {
    examId,
    answers: { q1: 1 },
  });
  assert.equal(nonHolderSubmit.status, 404);
  assert.equal(await errorCode(nonHolderSubmit), 'NOT_FOUND');
  const nonHolderSubmission = await getFirestore()
    .collection('submissions')
    .doc(`${examId}_${nonHolder.uid}`)
    .get();
  assert.equal(nonHolderSubmission.exists, false);

  // After close the exam still cannot return to draft (409 INVALID_STATUS).
  const unpublish = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/unpublish`,
    admin.idToken,
    { teacher_id: teacher.uid }
  );
  assert.equal(unpublish.status, 409);
  assert.equal(await errorCode(unpublish), 'INVALID_STATUS');
});

// --- SC-2: cancelled-meeting join denial -----------------------------------

test('an outsider gets 403 and a member gets 409 MEETING_CANCELLED on a cancelled meeting, with no room fields', async () => {
  const admin = await createUserWithRole('cancel-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('cancel-teacher', 'teacher');
  await seedProfile({
    ...teacher,
    role: 'teacher',
    permissions: { scheduleClasses: true, createExams: true },
  });
  const member = await createUserWithRole('member', 'student');
  await seedProfile({ ...member, role: 'student' });
  const outsider = await createUserWithRole('outsider', 'student');
  await seedProfile({ ...outsider, role: 'student' });
  const classId = uniqueClassId('cancelled');
  await seedClass(classId, teacher.uid, [member.uid]);

  const created = await apiRequest('POST', '/teacher/meetings', teacher.idToken, meetingBody(classId));
  assert.equal(created.status, 200);
  const createdBody = await created.json();
  const meetingId = createdBody.meeting_id;
  const roomName = createdBody.jitsi_room_name;

  const cancelled = await apiRequest(
    'POST',
    `/admin/on-behalf/meetings/${meetingId}/cancel`,
    admin.idToken,
    { teacher_id: teacher.uid }
  );
  assert.equal(cancelled.status, 200);

  const outsiderRes = await apiRequest('GET', `/meetings/${meetingId}/join`, outsider.idToken);
  assert.equal(outsiderRes.status, 403);
  const outsiderBody = await outsiderRes.json();
  assert.equal('jitsi_room_name' in outsiderBody, false);
  assert.equal('join_url' in outsiderBody, false);
  if (roomName) assert.equal(JSON.stringify(outsiderBody).includes(roomName), false);

  const memberRes = await apiRequest('GET', `/meetings/${meetingId}/join`, member.idToken);
  assert.equal(memberRes.status, 409);
  const memberBody = await memberRes.json();
  assert.equal(memberBody.error?.code, 'MEETING_CANCELLED');
  assert.equal('jitsi_room_name' in memberBody, false);
  assert.equal('join_url' in memberBody, false);
  if (roomName) assert.equal(JSON.stringify(memberBody).includes(roomName), false);
});

// --- AUDT-02: IN-01 page-2 ordering + IN-03 oversized cursor ---------------

test('admin audit pages past page 1 with a stable descending document-id tie-break', async () => {
  const admin = await createUserWithRole('audit-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const target = `audit-probe-${suffix}`;
  const base = 1700000000000;
  const seeds = [
    [`${target}-a`, base + 1000],
    [`${target}-b`, base + 3000],
    [`${target}-c`, base + 3000],
    [`${target}-d`, base + 2000],
  ];
  const db = getFirestore();
  for (const [id, millis] of seeds) {
    await db.collection('audit_logs').doc(id).set({
      actor_uid: admin.uid,
      actor_role: 'admin',
      actor_label: admin.email,
      action: 'permission.update',
      target_type: 'user',
      target_id: target,
      on_behalf_of: null,
      summary: { changed: { scheduleClasses: { from: false, to: true } } },
      outcome: 'success',
      created_at: Timestamp.fromMillis(millis),
      expire_at: Timestamp.fromMillis(millis + 180 * 24 * 60 * 60 * 1000),
    });
  }

  const page1Res = await apiRequest('GET', `/admin/audit?target=${target}&limit=2`, admin.idToken);
  assert.equal(page1Res.status, 200);
  const page1 = await page1Res.json();
  assert.deepEqual(page1.entries.map((e) => e.id), [`${target}-c`, `${target}-b`]);
  assert.equal(page1.has_more, true);
  assert.equal(typeof page1.next_cursor, 'string');

  const page2Res = await apiRequest(
    'GET',
    `/admin/audit?target=${target}&limit=2&cursor=${encodeURIComponent(page1.next_cursor)}`,
    admin.idToken
  );
  assert.equal(page2Res.status, 200, 'page 2 must not trigger the SDK cursor-arity rejection');
  const page2 = await page2Res.json();
  assert.deepEqual(page2.entries.map((e) => e.id), [`${target}-d`, `${target}-a`]);
  assert.equal(page2.has_more, false);
  assert.equal(page2.next_cursor, null);
});

test('oversized crafted cursors return 422 INVALID_CURSOR on both admin list endpoints', async () => {
  const admin = await createUserWithRole('cursor-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const cursor = Buffer.from('999999999999999:some-doc', 'utf8').toString('base64url');

  const auditRes = await apiRequest(
    'GET',
    `/admin/audit?cursor=${encodeURIComponent(cursor)}`,
    admin.idToken
  );
  assert.equal(auditRes.status, 422);
  assert.equal(await errorCode(auditRes), 'INVALID_CURSOR');

  const annRes = await apiRequest(
    'GET',
    `/admin/announcements?cursor=${encodeURIComponent(cursor)}`,
    admin.idToken
  );
  assert.equal(annRes.status, 422);
  assert.equal(await errorCode(annRes), 'INVALID_CURSOR');
});
