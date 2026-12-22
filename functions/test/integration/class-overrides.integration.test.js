'use strict';

// Emulator-only proof for Phase 9 class overrides (09-01): reassignment access
// loss on the very next request, teacher-token refusal on the admin route, and
// (Task 3) removed-student attempt continuity. Run ONLY via:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/class-overrides.integration.test.js"
// No live project, no credentials, no FCM call (users carry no tokens).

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
const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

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

async function createUserWithRole(label, role, permissions = {}) {
  const email = `${label}-${SUFFIX}-${Math.random().toString(36).slice(2, 6)}@example.test`;
  const password = 'Passw0rd!';
  const signUp = await authRest('accounts:signUp', {
    email,
    password,
    returnSecureToken: true,
  });
  const uid = signUp.localId;
  if (role !== undefined) {
    await getAuth().setCustomUserClaims(uid, { role });
  }
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role: role ?? 'student',
    permissions,
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  return { uid, email, idToken: signIn.idToken };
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

// --- Task 2: reassignment denies the old teacher on the next request --------

test('reassign: old teacher refused on join/create/results, new teacher publishes the transferred draft, teacher token gets 403 on the route', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const oldTeacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const newTeacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const student = await createUserWithRole('student', 'student');

  const classId = `class-reassign-${SUFFIX}`;
  const createdClass = await apiRequest('POST', '/admin/classes', admin.idToken, {
    class_id: classId,
    batch_name: 'Overrides Batch',
    teacher_id: oldTeacher.uid,
    student_ids: [student.uid],
  });
  assert.equal(createdClass.status, 200);

  const meetingRes = await apiRequest('POST', '/teacher/meetings', oldTeacher.idToken, {
    class_id: classId,
    title: 'Scheduled class',
    scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  assert.equal(meetingRes.status, 200, 'old teacher seeds a scheduled meeting');
  const meeting = await meetingRes.json();

  const examRes = await apiRequest('POST', '/teacher/exams', oldTeacher.idToken, {
    class_id: classId,
    title: 'Transfer Draft',
    duration_minutes: 30,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
    ],
  });
  assert.equal(examRes.status, 200, 'old teacher seeds a draft exam');
  const draft = await examRes.json();
  assert.equal(draft.teacher_id, oldTeacher.uid);
  assert.equal(draft.status, 'draft');

  // A teacher token cannot reach the reassign route at all (admin mount).
  const asTeacher = await apiRequest(
    'POST',
    `/admin/classes/${classId}/reassign`,
    oldTeacher.idToken,
    { teacher_id: newTeacher.uid }
  );
  assert.equal(asTeacher.status, 403, 'teacher token receives 403 on the reassign route');

  // The one admin call: cancel + transfer cascade.
  const reassignRes = await apiRequest(
    'POST',
    `/admin/classes/${classId}/reassign`,
    admin.idToken,
    { teacher_id: newTeacher.uid }
  );
  assert.equal(reassignRes.status, 200);
  const reassignBody = await reassignRes.json();
  assert.equal(reassignBody.class_id, classId);
  assert.equal(reassignBody.teacher_id, newTeacher.uid);
  assert.equal(reassignBody.meetings_cancelled, 1);
  assert.equal(reassignBody.exams_transferred, 1);

  // Stored state: class flipped, meeting cancelled, exam transferred.
  const classSnap = await getFirestore().collection('classes').doc(classId).get();
  assert.equal(classSnap.data().teacher_id, newTeacher.uid);
  const meetingSnap = await getFirestore().collection('meetings').doc(meeting.meeting_id).get();
  assert.equal(meetingSnap.data().status, 'cancelled');
  const examSnap = await getFirestore().collection('exams').doc(draft.exam_id).get();
  assert.equal(examSnap.data().teacher_id, newTeacher.uid);
  assert.equal(examSnap.data().status, 'draft');

  // Old teacher, very next request: join refused.
  const joinRes = await apiRequest('GET', `/meetings/${meeting.meeting_id}/join`, oldTeacher.idToken);
  assert.equal(joinRes.status, 403, 'old teacher join refused after reassign');

  // Old teacher: create meeting refused.
  const createMeetingRes = await apiRequest('POST', '/teacher/meetings', oldTeacher.idToken, {
    class_id: classId,
    title: 'Should fail',
    scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  assert.equal(createMeetingRes.status, 403, 'old teacher create-meeting refused');

  // Old teacher: create exam refused.
  const createExamRes = await apiRequest('POST', '/teacher/exams', oldTeacher.idToken, {
    class_id: classId,
    title: 'Should fail',
    duration_minutes: 10,
    questions: [
      { id: 'q1', question_text: 'Q', options: ['a', 'b'], correct_option_index: 0, marks: 1 },
    ],
  });
  assert.equal(createExamRes.status, 403, 'old teacher create-exam refused');

  // Old teacher: transferred-exam results refused.
  const resultsRes = await apiRequest(
    'GET',
    `/teacher/exams/${draft.exam_id}/submissions`,
    oldTeacher.idToken
  );
  assert.equal(resultsRes.status, 403, 'old teacher results read refused');

  // New teacher publishes the transferred draft.
  const publishRes = await apiRequest(
    'POST',
    `/teacher/exams/${draft.exam_id}/publish`,
    newTeacher.idToken,
    {}
  );
  assert.equal(publishRes.status, 200, 'new teacher publishes the transferred draft');
  assert.equal((await publishRes.json()).status, 'published');
});

// --- Task 3: removed student's recorded attempt still finishes ---------------

test('removed attempt holder autosaves and submits with server marks; removed non-holder is refused and creates no attempt', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const teacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const holder = await createUserWithRole('student', 'student');
  const nonHolder = await createUserWithRole('student', 'student');

  const classId = `class-remove-${SUFFIX}`;
  const examId = `exam-remove-${SUFFIX}`;
  const createdClass = await apiRequest('POST', '/admin/classes', admin.idToken, {
    class_id: classId,
    batch_name: 'Removal Batch',
    teacher_id: teacher.uid,
    student_ids: [holder.uid, nonHolder.uid],
  });
  assert.equal(createdClass.status, 200);

  await getFirestore().collection('exams').doc(examId).set({
    exam_id: examId,
    class_id: classId,
    teacher_id: teacher.uid,
    title: 'Continuity Exam',
    start_time: Timestamp.fromMillis(Date.now() - 60 * 1000),
    duration_minutes: 30,
    total_marks: 8,
    status: 'published',
    questions: [
      { id: 'q1', question_text: 'Q1', options: ['a', 'b', 'c'], correct_option_index: 2, marks: 5 },
      { id: 'q2', question_text: 'Q2', options: ['a', 'b', 'c'], correct_option_index: 0, marks: 3 },
    ],
  });

  // The holder starts: the first in-window fetch writes the attempt record.
  const fetchRes = await apiRequest('GET', `/student/exams/${examId}`, holder.idToken);
  assert.equal(fetchRes.status, 200, 'enrolled student fetches the published exam');
  const attemptSnap = await getFirestore()
    .collection('exam_attempts')
    .doc(`${examId}_${holder.uid}`)
    .get();
  assert.equal(attemptSnap.exists, true, 'attempt recorded on first fetch');

  // Admin removes the holder mid-attempt.
  const removeHolder = await apiRequest('PATCH', `/admin/classes/${classId}`, admin.idToken, {
    remove_student_ids: [holder.uid],
  });
  assert.equal(removeHolder.status, 200);
  const afterRemove = await removeHolder.json();
  assert.deepEqual(afterRemove.student_ids, [nonHolder.uid]);

  // Attempt-first authorization: autosave and submit still succeed.
  const draftRes = await apiRequest('POST', '/exams/draft', holder.idToken, {
    examId,
    answers: { q1: 2 },
  });
  assert.equal(draftRes.status, 200, 'removed holder can autosave inside the attempt');

  const submitRes = await apiRequest('POST', '/exams/submit', holder.idToken, {
    examId,
    answers: { q1: 2, q2: 1 },
  });
  assert.equal(submitRes.status, 200, 'removed holder can submit inside the attempt');
  const submitBody = await submitRes.json();
  assert.equal(typeof submitBody.marks_obtained, 'number');
  assert.equal(submitBody.marks_obtained, 5, 'server-computed marks (q1 correct, q2 wrong)');

  // No new access for a removed student without an attempt.
  const removeNonHolder = await apiRequest('PATCH', `/admin/classes/${classId}`, admin.idToken, {
    remove_student_ids: [nonHolder.uid],
  });
  assert.equal(removeNonHolder.status, 200);

  const deniedFetch = await apiRequest('GET', `/student/exams/${examId}`, nonHolder.idToken);
  assert.equal(deniedFetch.status, 403, 'removed non-holder fetch refused');
  const nonHolderAttempt = await getFirestore()
    .collection('exam_attempts')
    .doc(`${examId}_${nonHolder.uid}`)
    .get();
  assert.equal(nonHolderAttempt.exists, false, 'no attempt created for the removed non-holder');

  // The generic PATCH can no longer flip teacher or replace student_ids.
  for (const patch of [{ teacher_id: 'x' }, { student_ids: [] }]) {
    const res = await apiRequest('PATCH', `/admin/classes/${classId}`, admin.idToken, patch);
    assert.equal(res.status, 422, `PATCH ${JSON.stringify(patch)} must be 422`);
    assert.equal((await res.json()).error.code, 'INVALID_FIELD');
  }

  // Exactly the delta removals were audited with actual counts.
  const auditSnap = await getFirestore()
    .collection('audit_logs')
    .where('action', '==', 'class.students')
    .where('target_id', '==', classId)
    .get();
  assert.equal(auditSnap.docs.length, 2, 'one class.students entry per removal edit');
  for (const doc of auditSnap.docs) {
    assert.deepEqual(doc.data().summary, { students_added: 0, students_removed: 1 });
  }
});

// --- 09-02 Task 1: archive claim + cascade happy path ------------------------

test('archive: POST archive claims the class, cancels its scheduled meeting, closes its published exam and keeps the class document', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const teacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const student = await createUserWithRole('student', 'student');

  const classId = `class-archive-${SUFFIX}`;
  const createdClass = await apiRequest('POST', '/admin/classes', admin.idToken, {
    class_id: classId,
    batch_name: 'Archive Batch',
    teacher_id: teacher.uid,
    student_ids: [student.uid],
  });
  assert.equal(createdClass.status, 200);

  const meetingRes = await apiRequest('POST', '/teacher/meetings', teacher.idToken, {
    class_id: classId,
    title: 'Scheduled class',
    scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  assert.equal(meetingRes.status, 200);
  const meeting = await meetingRes.json();

  const examRes = await apiRequest('POST', '/teacher/exams', teacher.idToken, {
    class_id: classId,
    title: 'Archive Exam',
    duration_minutes: 30,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
    ],
  });
  assert.equal(examRes.status, 200);
  const exam = await examRes.json();
  const publishRes = await apiRequest(
    'POST',
    `/teacher/exams/${exam.exam_id}/publish`,
    teacher.idToken,
    {}
  );
  assert.equal(publishRes.status, 200);

  const archiveRes = await apiRequest(
    'POST',
    `/admin/classes/${classId}/archive`,
    admin.idToken,
    {}
  );
  assert.equal(archiveRes.status, 200);
  const archiveBody = await archiveRes.json();
  assert.equal(archiveBody.class_id, classId);
  assert.equal(archiveBody.archived, true);
  assert.equal(archiveBody.claimed, true);
  assert.equal(archiveBody.complete, true);
  assert.equal(archiveBody.meetings_cancelled, 1);
  assert.equal(archiveBody.exams_closed, 1);

  // The class document survives with the additive marker; ownership stays.
  const classSnap = await getFirestore().collection('classes').doc(classId).get();
  assert.equal(classSnap.exists, true, 'archive never deletes the class document');
  assert.ok(classSnap.data().archived_at !== undefined, 'archived_at marker stored');
  assert.equal(classSnap.data().teacher_id, teacher.uid);
  assert.deepEqual(classSnap.data().student_ids, [student.uid]);

  const meetingSnap = await getFirestore().collection('meetings').doc(meeting.meeting_id).get();
  assert.equal(meetingSnap.data().status, 'cancelled');
  assert.ok(meetingSnap.data().cancelled_at !== undefined);
  const examSnap = await getFirestore().collection('exams').doc(exam.exam_id).get();
  assert.equal(examSnap.data().status, 'closed');
  assert.ok(examSnap.data().closed_at !== undefined);

  const auditSnap = await getFirestore()
    .collection('audit_logs')
    .where('action', '==', 'class.archive')
    .where('target_id', '==', classId)
    .get();
  assert.equal(auditSnap.docs.length, 1, 'exactly one class.archive claim entry');
  assert.deepEqual(auditSnap.docs[0].data().summary, { class_id: classId });
});

// --- 09-02 Task 2: archived-class guards --------------------------------------

test('archived class: mutations refused 409 CLASS_ARCHIVED, repeat archive 200, member reads and attempt finishes keep working', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const teacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const otherTeacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const student = await createUserWithRole('student', 'student');
  const extraStudent = await createUserWithRole('student', 'student');

  const classId = `class-guard-${SUFFIX}`;
  const createdClass = await apiRequest('POST', '/admin/classes', admin.idToken, {
    class_id: classId,
    batch_name: 'Guard Batch',
    teacher_id: teacher.uid,
    student_ids: [student.uid],
  });
  assert.equal(createdClass.status, 200);

  // A scheduled meeting and a draft exam the cascade must not close.
  const meetingRes = await apiRequest('POST', '/teacher/meetings', teacher.idToken, {
    class_id: classId,
    title: 'Guard class',
    scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  assert.equal(meetingRes.status, 200);
  const meeting = await meetingRes.json();

  const draftRes = await apiRequest('POST', '/teacher/exams', teacher.idToken, {
    class_id: classId,
    title: 'Remaining Draft',
    duration_minutes: 30,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 1,
        marks: 2,
      },
    ],
  });
  assert.equal(draftRes.status, 200);
  const remainingDraft = await draftRes.json();

  // A published exam in window: the student records an attempt before archive.
  const liveRes = await apiRequest('POST', '/teacher/exams', teacher.idToken, {
    class_id: classId,
    title: 'Live Exam',
    duration_minutes: 30,
    start_time: new Date(Date.now() - 60 * 1000).toISOString(),
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
    ],
  });
  assert.equal(liveRes.status, 200);
  const liveExam = await liveRes.json();
  const publishLive = await apiRequest(
    'POST',
    `/teacher/exams/${liveExam.exam_id}/publish`,
    teacher.idToken,
    {}
  );
  assert.equal(publishLive.status, 200);

  const fetchRes = await apiRequest('GET', `/student/exams/${liveExam.exam_id}`, student.idToken);
  assert.equal(fetchRes.status, 200, 'student starts the attempt before the archive');
  const attemptSnap = await getFirestore()
    .collection('exam_attempts')
    .doc(`${liveExam.exam_id}_${student.uid}`)
    .get();
  assert.equal(attemptSnap.exists, true);

  const archiveRes = await apiRequest(
    'POST',
    `/admin/classes/${classId}/archive`,
    admin.idToken,
    {}
  );
  assert.equal(archiveRes.status, 200);
  assert.equal((await archiveRes.json()).claimed, true);

  // Documents an incomplete drain could still leave behind: an ongoing
  // meeting (never force-ended) and a published exam (seeded through the
  // Admin SDK after the archive). Membership alone must not keep them usable.
  const ongoingMeetingId = `${classId}-ongoing`;
  const leftoverExamId = `${classId}-leftover`;
  await Promise.all([
    getFirestore().collection('meetings').doc(ongoingMeetingId).set({
      meeting_id: ongoingMeetingId,
      class_id: classId,
      teacher_id: teacher.uid,
      title: 'Ongoing class',
      scheduled_time: Timestamp.fromMillis(Date.now() - 60 * 1000),
      jitsi_room_name: `room-${ongoingMeetingId}`,
      status: 'ongoing',
    }),
    getFirestore().collection('exams').doc(leftoverExamId).set({
      exam_id: leftoverExamId,
      class_id: classId,
      teacher_id: teacher.uid,
      title: 'Leftover Exam',
      start_time: Timestamp.fromMillis(Date.now() - 60 * 1000),
      duration_minutes: 30,
      total_marks: 1,
      status: 'published',
      questions: [
        { id: 'q1', question_text: 'Q1', options: ['a', 'b'], correct_option_index: 0, marks: 1 },
      ],
    }),
  ]);

  const counts = async () => {
    const db = getFirestore();
    const [meetings, exams, archiveAudit] = await Promise.all([
      db.collection('meetings').where('class_id', '==', classId).get(),
      db.collection('exams').where('class_id', '==', classId).get(),
      db
        .collection('audit_logs')
        .where('action', '==', 'class.archive')
        .where('target_id', '==', classId)
        .get(),
    ]);
    return {
      meetings: meetings.docs.length,
      exams: exams.docs.length,
      archiveAudit: archiveAudit.docs.length,
    };
  };
  const before = await counts();
  assert.deepEqual(before, { meetings: 2, exams: 3, archiveAudit: 1 });

  const assert409 = async (res, label) => {
    assert.equal(res.status, 409, label);
    assert.equal((await res.json()).error.code, 'CLASS_ARCHIVED', label);
  };

  await assert409(
    await apiRequest('POST', '/teacher/meetings', teacher.idToken, {
      class_id: classId,
      title: 'Blocked',
      scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }),
    'teacher create-meeting refused'
  );

  await assert409(
    await apiRequest('POST', '/admin/on-behalf/meetings', admin.idToken, {
      teacher_id: teacher.uid,
      class_id: classId,
      title: 'Blocked',
      scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }),
    'admin on-behalf create-meeting refused'
  );

  await assert409(
    await apiRequest('POST', '/teacher/exams', teacher.idToken, {
      class_id: classId,
      title: 'Blocked',
      duration_minutes: 10,
      questions: [
        {
          id: 'q1',
          question_text: 'Q',
          options: ['a', 'b'],
          correct_option_index: 0,
          marks: 1,
        },
      ],
    }),
    'create-exam refused'
  );

  await assert409(
    await apiRequest(
      'POST',
      `/teacher/exams/${remainingDraft.exam_id}/publish`,
      teacher.idToken,
      {}
    ),
    'publish of the remaining draft refused'
  );
  const remainingDraftSnap = await getFirestore()
    .collection('exams')
    .doc(remainingDraft.exam_id)
    .get();
  assert.equal(remainingDraftSnap.data().status, 'draft', 'the draft never becomes visible');

  await assert409(
    await apiRequest('PATCH', `/admin/classes/${classId}`, admin.idToken, {
      add_student_ids: [extraStudent.uid],
    }),
    'membership edit refused'
  );
  await assert409(
    await apiRequest('POST', `/admin/classes/${classId}/reassign`, admin.idToken, {
      teacher_id: otherTeacher.uid,
    }),
    'reassign refused'
  );

  const after = await counts();
  assert.deepEqual(after, before, 'refused writes change no document and add no audit row');

  const repeat = await apiRequest(
    'POST',
    `/admin/classes/${classId}/archive`,
    admin.idToken,
    {}
  );
  assert.equal(repeat.status, 200, 'repeat archive is never 409');
  assert.equal((await repeat.json()).claimed, false);
  assert.equal((await counts()).archiveAudit, 1);

  // Member read path is untouched: the student still lists the archived
  // class's meetings (membership survived the archive).
  const studentMeetings = await apiRequest('GET', '/student/meetings', student.idToken);
  assert.equal(studentMeetings.status, 200);
  const meetingsBody = await studentMeetings.json();
  assert.ok(
    meetingsBody.some((row) => row.meeting_id === meeting.meeting_id),
    'member still reads the archived class meetings'
  );

  // A cancelled meeting keeps its existing join refusal.
  const joinRes = await apiRequest(
    'GET',
    `/meetings/${meeting.meeting_id}/join`,
    teacher.idToken
  );
  assert.equal(joinRes.status, 409);
  assert.equal((await joinRes.json()).error.code, 'MEETING_CANCELLED');

  // A still-ongoing meeting in the archived class is not joinable by a member:
  // the archive marker alone withdraws the room, even before/without a drain.
  const ongoingJoin = await apiRequest(
    'GET',
    `/meetings/${ongoingMeetingId}/join`,
    student.idToken
  );
  assert.equal(ongoingJoin.status, 409, 'ongoing meeting join refused after archive');
  assert.equal((await ongoingJoin.json()).error.code, 'CLASS_ARCHIVED');

  // A published exam that survived the drain cannot be started: the archived
  // gate refuses before any attempt is recorded.
  const leftoverFetch = await apiRequest(
    'GET',
    `/student/exams/${leftoverExamId}`,
    student.idToken
  );
  assert.equal(leftoverFetch.status, 409, 'published exam start refused after archive');
  assert.equal((await leftoverFetch.json()).error.code, 'CLASS_ARCHIVED');
  const leftoverAttempt = await getFirestore()
    .collection('exam_attempts')
    .doc(`${leftoverExamId}_${student.uid}`)
    .get();
  assert.equal(leftoverAttempt.exists, false, 'no attempt is recorded for an archived class');

  // The attempt holder still finishes: the closed exam does not block submit.
  const submitRes = await apiRequest('POST', '/exams/submit', student.idToken, {
    examId: liveExam.exam_id,
    answers: { q1: 2 },
  });
  assert.equal(submitRes.status, 200, 'live attempt submits after the cascade closed the exam');
  assert.equal((await submitRes.json()).marks_obtained, 5);
});

// --- 09-02 Task 3: archive at scale, concurrent repeats, legacy DELETE -------

test('archive at 120/120 scale with concurrent repeats: zero orphans, one claim, one notification set, legacy DELETE archives', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const teacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const student = await createUserWithRole('student', 'student');

  const classId = `class-scale-${SUFFIX}`;
  const createdClass = await apiRequest('POST', '/admin/classes', admin.idToken, {
    class_id: classId,
    batch_name: 'Scale Batch',
    teacher_id: teacher.uid,
    student_ids: [student.uid],
  });
  assert.equal(createdClass.status, 200);

  const db = getFirestore();
  const seededWrites = [];
  for (let i = 0; i < 120; i += 1) {
    seededWrites.push(
      db.collection('meetings').doc(`${classId}-m${i}`).set({
        meeting_id: `${classId}-m${i}`,
        class_id: classId,
        teacher_id: teacher.uid,
        title: `Meeting ${i}`,
        jitsi_room_name: `room-${classId}-${i}`,
        status: 'scheduled',
      })
    );
    seededWrites.push(
      db.collection('exams').doc(`${classId}-e${i}`).set({
        exam_id: `${classId}-e${i}`,
        class_id: classId,
        teacher_id: teacher.uid,
        title: `Exam ${i}`,
        start_time: Timestamp.fromMillis(Date.now() - 60 * 1000),
        duration_minutes: 30,
        total_marks: 1,
        status: 'published',
        questions: [
          { id: 'q1', question_text: 'Q1', options: ['a', 'b'], correct_option_index: 0, marks: 1 },
        ],
      })
    );
  }
  // Siblings the cascade must preserve.
  seededWrites.push(
    db.collection('meetings').doc(`${classId}-ongoing`).set({
      meeting_id: `${classId}-ongoing`,
      class_id: classId,
      teacher_id: teacher.uid,
      status: 'ongoing',
    }),
    db.collection('meetings').doc(`${classId}-ended`).set({
      meeting_id: `${classId}-ended`,
      class_id: classId,
      teacher_id: teacher.uid,
      status: 'ended',
    }),
    db.collection('exams').doc(`${classId}-draft`).set({
      exam_id: `${classId}-draft`,
      class_id: classId,
      teacher_id: teacher.uid,
      status: 'draft',
    }),
    db.collection('exams').doc(`${classId}-closed`).set({
      exam_id: `${classId}-closed`,
      class_id: classId,
      teacher_id: teacher.uid,
      status: 'closed',
    }),
    db.collection('submissions').doc(`${classId}-sub`).set({
      submission_id: `${classId}-sub`,
      exam_id: `${classId}-e0`,
      student_id: student.uid,
      marks_obtained: 1,
    }),
    db.collection('exam_attempts').doc(`${classId}-att`).set({
      attempt_id: `${classId}-att`,
      exam_id: `${classId}-e0`,
      student_id: student.uid,
      deadline: 999,
    }),
    db.collection('exam_drafts').doc(`${classId}-draft-save`).set({
      student_id: student.uid,
      answers: { q1: 0 },
    })
  );
  await Promise.all(seededWrites);

  const preservedBefore = JSON.stringify({
    ongoing: (await db.collection('meetings').doc(`${classId}-ongoing`).get()).data(),
    ended: (await db.collection('meetings').doc(`${classId}-ended`).get()).data(),
    draft: (await db.collection('exams').doc(`${classId}-draft`).get()).data(),
    closed: (await db.collection('exams').doc(`${classId}-closed`).get()).data(),
    submission: (await db.collection('submissions').doc(`${classId}-sub`).get()).data(),
    attempt: (await db.collection('exam_attempts').doc(`${classId}-att`).get()).data(),
    draftSave: (await db.collection('exam_drafts').doc(`${classId}-draft-save`).get()).data(),
  });

  // Two concurrent archive POSTs and one legacy DELETE, all racing one claim.
  const [postA, postB, legacyDelete] = await Promise.all([
    apiRequest('POST', `/admin/classes/${classId}/archive`, admin.idToken, {}),
    apiRequest('POST', `/admin/classes/${classId}/archive`, admin.idToken, {}),
    apiRequest('DELETE', `/admin/classes/${classId}`, admin.idToken),
  ]);
  assert.equal(postA.status, 200);
  assert.equal(postB.status, 200);
  assert.equal(legacyDelete.status, 200);

  const bodies = await Promise.all([postA.json(), postB.json(), legacyDelete.json()]);
  assert.equal(bodies.filter((body) => body.claimed === true).length, 1, 'exactly one claim');
  assert.equal(bodies.filter((body) => body.claimed === false).length, 2);
  for (const body of bodies) {
    assert.equal(body.class_id, classId);
    assert.equal(body.archived, true);
  }
  const winner = bodies.find((body) => body.claimed === true);
  assert.equal(winner.meetings_cancelled, 120);
  assert.equal(winner.exams_closed, 120);

  // Zero orphans by class_id.
  const [scheduledLeft, publishedLeft] = await Promise.all([
    db.collection('meetings').where('class_id', '==', classId).where('status', '==', 'scheduled').get(),
    db.collection('exams').where('class_id', '==', classId).where('status', '==', 'published').get(),
  ]);
  assert.equal(scheduledLeft.docs.length, 0, 'no scheduled meeting survives the drain');
  assert.equal(publishedLeft.docs.length, 0, 'no published exam survives the drain');

  // Exactly one class.archive claim entry, and class.delete was never emitted.
  const archiveAudit = await db
    .collection('audit_logs')
    .where('action', '==', 'class.archive')
    .where('target_id', '==', classId)
    .get();
  assert.equal(archiveAudit.docs.length, 1);
  const deleteAudit = await db
    .collection('audit_logs')
    .where('action', '==', 'class.delete')
    .where('target_id', '==', classId)
    .get();
  assert.equal(deleteAudit.docs.length, 0, 'class.delete emission is retired');

  // Exactly one class-archived notification set (student fan-out + teacher),
  // and one cancelled-meeting event per cancelled meeting.
  const eventSnap = await db.collection('notification_events').get();
  const events = eventSnap.docs.map((doc) => doc.data());
  const classArchived = events.filter(
    (event) => event.kind === 'class-archived' && event.classId === classId
  );
  assert.equal(classArchived.length, 2, 'one class-archived event per audience');
  assert.deepEqual(
    classArchived.map((event) => event.recipient_uids).flat().sort(),
    [student.uid, teacher.uid].sort()
  );
  const meetingCancelled = events.filter(
    (event) => event.kind === 'meeting-cancelled' && event.classId === classId
  );
  assert.equal(meetingCancelled.length, 120);

  // The class survives in the admin listing, marked archived.
  const listing = await apiRequest('GET', '/admin/classes?limit=100', admin.idToken);
  assert.equal(listing.status, 200);
  const listed = (await listing.json()).items.find((row) => row.class_id === classId);
  assert.ok(listed, 'the archived class is still listed');
  assert.ok(listed.archived_at !== undefined, 'the listing carries the archive marker');
  assert.deepEqual(listed.student_ids, [student.uid]);
  assert.equal(listed.teacher_id, teacher.uid);

  const preservedAfter = JSON.stringify({
    ongoing: (await db.collection('meetings').doc(`${classId}-ongoing`).get()).data(),
    ended: (await db.collection('meetings').doc(`${classId}-ended`).get()).data(),
    draft: (await db.collection('exams').doc(`${classId}-draft`).get()).data(),
    closed: (await db.collection('exams').doc(`${classId}-closed`).get()).data(),
    submission: (await db.collection('submissions').doc(`${classId}-sub`).get()).data(),
    attempt: (await db.collection('exam_attempts').doc(`${classId}-att`).get()).data(),
    draftSave: (await db.collection('exam_drafts').doc(`${classId}-draft-save`).get()).data(),
  });
  assert.equal(preservedAfter, preservedBefore, 'siblings and results are unchanged');
});
