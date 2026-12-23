'use strict';

// Exam authority lives here, never in the request body or the client.
//
// - projectExam builds a NEW object field-by-field from a strict whitelist, so
//   neither the answer-key field name nor any unknown field can reach a
//   student (T-02-13, D-02). The source exam document is never spread.
// - getExamForStudent enforces class enrollment and the server-time gate
//   before returning the sanitized projection (T-02-14, T-02-16).
// - Students are denied all direct `exams` reads by firestore.rules; this
//   function is their only exam read path. Rules are deliberately unchanged.

const { randomUUID } = require('node:crypto');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getFirestore } = require('../config/firebase');
const { ApiError } = require('../middleware');
const { toMillis, nowMillis, isWithinWindow } = require('../utils/time');
const { buildEntry, recordWithin } = require('./auditService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const {
  invalidateDashboard,
  invalidateForUsers,
  invalidateClassStudents,
} = require('./cacheService');

// Injectable seams. Production resolves lazily; tests replace both without
// touching Firestore, FCM, or credentials.
let firestoreProvider = () => getFirestore();
// Clock seam: production uses server time; unit tests inject a fixed value.
let nowProvider = () => nowMillis();
// Notifier seam: production lazily uses the Plan 02 notification service;
// tests inject a fake and never call FCM.
let notifierProvider = null;

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __setNowProvider(provider) {
  nowProvider = provider;
}

function __setNotifierProvider(provider) {
  notifierProvider = provider;
}

function __resetProviders() {
  firestoreProvider = () => getFirestore();
  nowProvider = () => nowMillis();
  notifierProvider = null;
}

function resolveNotifier() {
  if (typeof notifierProvider === 'function') {
    return notifierProvider;
  }
  // Lazy require keeps FCM out of module import and out of tests that inject.
  return require('./notificationService').notifyClass;
}

// --- exam attempts: the mid-exam authorization fact (Phase 8, CANC-02) ------
//
// exam_attempts/{examId_uid} is server-written on the first in-window student
// fetch and never re-stamped. It is unreadable and unwritable by every client
// (firestore.rules); the exam API is the only path to it.
//
// The attempt deadline mirrors isWithinWindow's locked 60s grace: an attempt
// started at `now` ends at now + duration + grace. It is a snapshot taken from
// the server clock at creation, never recomputed (08-CONTEXT A1).
const ATTEMPT_GRACE_MILLIS = 60_000;

function attemptIdFor(examId, uid) {
  return `${examId}_${uid}`;
}

function deadlineFor(now, exam) {
  return now + exam.duration_minutes * 60_000 + ATTEMPT_GRACE_MILLIS;
}

// Write-once attempt upsert. The transaction also reads the exam document
// (WR-01): unpublishExam writes that document, so sharing the read forces a
// conflict/retry when an unpublish races a first fetch — instead of both
// committing into the phantom state of a draft exam with a live attempt. On
// the retry a fresh 'draft' read aborts the write (and the caller reports
// not-found); a fresh 'closed' read still writes, because a close must never
// abort an in-flight first fetch (Pitfall 8). An existing record is returned
// untouched: started_at and deadline cannot be extended by a reconnect or a
// repeated fetch (Pitfall 2, T-08-03). Returns false only when the fresh
// exam read forced an abort without writing.
async function ensureAttempt(db, exam, uid, now) {
  const attemptId = attemptIdFor(exam.exam_id, uid);
  const attemptRef = db.collection('exam_attempts').doc(attemptId);
  const examRef = db.collection('exams').doc(exam.exam_id);
  let aborted = false;
  await db.runTransaction(async (tx) => {
    aborted = false;
    const snap = await tx.get(attemptRef);
    if (snap.exists) {
      return;
    }
    // Shared read with the unpublish write: a concurrent status change to
    // draft conflicts with this read and retries with the fresh status.
    const examSnap = await tx.get(examRef);
    const freshStatus = examSnap.exists ? examSnap.data()?.status : undefined;
    if (!examSnap.exists || freshStatus === 'draft') {
      aborted = true;
      return;
    }
    tx.set(attemptRef, {
      attempt_id: attemptId,
      exam_id: exam.exam_id,
      student_id: uid, // the verified uid, never a body field
      class_id: exam.class_id,
      started_at: Timestamp.fromMillis(now),
      deadline: Timestamp.fromMillis(deadlineFor(now, exam)),
    });
  });
  return !aborted;
}

// Teacher-supplied start_time is accepted as a Firestore Timestamp, epoch
// millis, or ISO string and is always stored as a Timestamp (D-08).
function toFirestoreTimestamp(value) {
  if (value && typeof value.toMillis === 'function') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Timestamp.fromMillis(value);
  }
  if (typeof value === 'string') {
    const millis = Date.parse(value);
    if (Number.isFinite(millis)) {
      return Timestamp.fromMillis(millis);
    }
  }
  throw new ApiError(
    'INVALID_START_TIME',
    422,
    'start_time must be a Firestore Timestamp, epoch millis, or ISO string'
  );
}

// Build the ONLY student-visible exam shape. Every field is assigned
// explicitly; `questions` is remapped so correct_option_index is dropped.
// `start_time` is exposed as epoch millis per D-08 and `serverTime` lets the
// client offset its countdown without trusting the device clock.
function projectExam(exam) {
  return {
    examId: exam.exam_id,
    title: exam.title,
    start_time: toMillis(exam.start_time),
    duration_minutes: exam.duration_minutes,
    total_marks: exam.total_marks,
    questions: (exam.questions ?? []).map((question) => ({
      id: question.id,
      question_text: question.question_text,
      options: Array.isArray(question.options) ? [...question.options] : [],
      marks: question.marks,
    })),
    serverTime: nowProvider(),
  };
}

// Metadata-only projection for listing routes (G7/G8, T-04-14). A NEW object
// is built field by field: the stored exam is never spread, so `questions`,
// correct_option_index, answer keys and unknown fields cannot cross the
// boundary even if a document is later given extra fields.
function projectExamMetadata(exam) {
  return {
    examId: exam.exam_id,
    classId: exam.class_id,
    // Non-secret owner uid: the admin on-behalf list groups by selected
    // teacher with it (Pitfall 9). Never a question or an answer key.
    teacherId: exam.teacher_id ?? null,
    title: exam.title,
    start_time: toMillis(exam.start_time),
    duration_minutes: exam.duration_minutes,
    total_marks: exam.total_marks,
    status: exam.status,
  };
}

// List exams for the calling teacher (or every exam for an admin). The uid and
// role come ONLY from req.user — the verified token — never from a query or
// body field (T-04-11, D-06). Ordered-list style matches firestoreService;
// firestore.rules stays deny-all on exams because this is an Admin SDK read.
async function listTeacherExams(actor) {
  const isAdmin = Boolean(actor && actor.role === 'admin');
  if (!isAdmin && (!actor || actor.role !== 'teacher' || !actor.uid)) {
    throw new ApiError('FORBIDDEN', 403, 'only teachers and admins may list exams');
  }

  const db = firestoreProvider();
  let query = db.collection('exams');
  if (!isAdmin) {
    query = query.where('teacher_id', '==', actor.uid);
  }
  const snap = await query.orderBy('start_time', 'desc').get();
  return snap.docs.map((doc) => projectExamMetadata(doc.data()));
}

// Student-facing list of published exams in classes the verified uid is
// enrolled in (G8, T-04-18). Two narrow Admin SDK queries: classes by the
// uid's array membership, then exams chunked by at most 10 class ids with
// `class_id in` + `status == published` (reusing the existing
// exams(class_id, status) composite index). An empty enrollment returns []
// without querying exams at all. Both the query and the in-memory filter
// enforce the published gate, and projectExamMetadata is the same field-by-field
// whitelist the teacher list uses: no questions, correct_option_index or
// unknown field can cross.
async function listStudentExams(uid) {
  if (!uid) {
    throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
  }

  const db = firestoreProvider();
  const classesSnap = await db
    .collection('classes')
    .where('student_ids', 'array-contains', uid)
    .get();
  const enrolledClassIds = new Set(
    classesSnap.docs
      .map((doc) => doc.data()?.class_id ?? doc.id)
      .filter((classId) => typeof classId === 'string' && classId.length > 0)
  );
  if (enrolledClassIds.size === 0) {
    return [];
  }

  const classIds = [...enrolledClassIds];
  const examDocs = [];
  // Firestore `in` accepts at most 10 values per query.
  for (let start = 0; start < classIds.length; start += 10) {
    const chunk = classIds.slice(start, start + 10);
    const snap = await db
      .collection('exams')
      .where('class_id', 'in', chunk)
      .where('status', '==', 'published')
      .get();
    examDocs.push(...snap.docs);
  }

  const exams = examDocs
    .map((doc) => doc.data())
    .filter(
      (exam) => exam && exam.status === 'published' && enrolledClassIds.has(exam.class_id)
    )
    .map((exam) => projectExamMetadata(exam));
  exams.sort((a, b) => a.start_time - b.start_time || a.examId.localeCompare(b.examId));
  return exams;
}

// Persist only selected option indices for real question ids. A client cannot
// smuggle marks, an answer key or an arbitrary field into the draft through the
// answers map (T-04-18). The draft is never an authority source for grading.
function projectDraftAnswers(exam, answers) {
  const clean = {};
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    return clean;
  }
  const byId = new Map((exam.questions ?? []).map((question) => [question.id, question]));
  for (const [questionId, value] of Object.entries(answers)) {
    const question = byId.get(questionId);
    if (!question) {
      continue;
    }
    const optionCount = Array.isArray(question.options) ? question.options.length : 0;
    if (Number.isInteger(value) && value >= 0 && value < optionCount) {
      clean[questionId] = value;
    }
  }
  return clean;
}

// Server-written autosave (D-01). The Admin SDK is the sole writer; the
// deterministic examId_uid id makes debounced repeated saves overwrite ONE
// document. Published status and enrollment are re-checked on every write
// (T-04-17), and only student_id, answers and a server timestamp are stored —
// never marks, a question or an answer key (T-04-18).
async function saveDraft(uid, examId, answers) {
  if (!uid || !examId) {
    throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
  }

  const db = firestoreProvider();
  const examSnap = await db.collection('exams').doc(examId).get();
  if (!examSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'exam not found');
  }
  const exam = examSnap.data();

  // Attempt-first: a recorded attempt inside its deadline may autosave even
  // after the exam is closed, while an expired attempt persists nothing. With
  // no attempt the pre-existing published + enrollment gates apply unchanged.
  const attemptSnap = await db
    .collection('exam_attempts')
    .doc(attemptIdFor(examId, uid))
    .get();
  if (attemptSnap.exists) {
    if (nowProvider() > toMillis(attemptSnap.data().deadline)) {
      throw new ApiError('OUTSIDE_WINDOW', 422, 'Outside exam window');
    }
  } else {
    if (exam.status !== 'published') {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }
    const classSnap = await db.collection('classes').doc(exam.class_id).get();
    const classDoc = classSnap.exists ? classSnap.data() ?? {} : {};
    const studentIds = classDoc.student_ids ?? [];
    if (!studentIds.includes(uid)) {
      throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
    }
    if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
      throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
    }
  }

  const draftId = `${examId}_${uid}`;
  await db.collection('exam_drafts').doc(draftId).set({
    student_id: uid,
    answers: projectDraftAnswers(exam, answers),
    updated_at: FieldValue.serverTimestamp(),
  });
  return { draftId, examId };
}

// Read an exam on behalf of an enrolled student. Authorization order:
// exam exists -> live attempt (resume until its deadline, any status) ->
// published -> caller is in class.student_ids -> server clock is at or after
// start_time. A draft exam is reported as not found so its existence is not
// disclosed before publish (Rule 2 hardening). The first in-window fetch
// writes the write-once attempt record; later fetches never re-stamp it.
async function getExamForStudent(uid, examId) {
  const db = firestoreProvider();
  const now = nowProvider();
  const examSnap = await db.collection('exams').doc(examId).get();
  if (!examSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'exam not found');
  }
  const exam = examSnap.data();

  // An attempt holder resumes inside the deadline even after a close: the
  // attempt, not the admin-controlled release flag, is the mid-exam
  // authorization fact (08-CONTEXT [Resume after close], T-08-02).
  const attemptSnap = await db
    .collection('exam_attempts')
    .doc(attemptIdFor(examId, uid))
    .get();
  if (attemptSnap.exists && now <= toMillis(attemptSnap.data().deadline)) {
    return projectExam(exam);
  }

  if (exam.status !== 'published') {
    throw new ApiError('NOT_FOUND', 404, 'exam not found');
  }

  const classSnap = await db.collection('classes').doc(exam.class_id).get();
  const classDoc = classSnap.exists ? classSnap.data() ?? {} : {};
  const studentIds = classDoc.student_ids ?? [];
  if (!studentIds.includes(uid)) {
    throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
  }

  // Phase 9 (09-REVIEW WR-02): the archive claim may commit before its
  // cascade finishes, so an archived class must not hand out a new attempt.
  // A recorded live attempt returned above and still resumes.
  if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
    throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
  }

  if (now < toMillis(exam.start_time)) {
    throw new ApiError('OUTSIDE_WINDOW', 422, 'exam is not yet available');
  }

  // Record a new start only inside the real window; an expired attempt falls
  // through to the legacy gates and is never extended. If the attempt
  // transaction's fresh exam read shows the exam was unpublished to draft
  // mid-fetch (WR-01), no attempt is written and the draft is reported as
  // not found, exactly like the gates above.
  if (isWithinWindow(now, toMillis(exam.start_time), exam.duration_minutes)) {
    const recorded = await ensureAttempt(db, exam, uid, now);
    if (!recorded) {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }
  }

  return projectExam(exam);
}

// Submit an exam on behalf of an enrolled student. Every authority decision
// is made here from server state and the injected server clock (T-02-14,
// T-02-15): no request timestamp, role, or mark is ever consulted.
//
// The deterministic document ID and runTransaction give an atomic, retry-safe
// idempotency contract. The transaction only reads/writes Firestore — no FCM,
// no logging, no external side effect — so a Firestore retry cannot duplicate
// anything. An existing submission is replayed as-is (HTTP 200 per D-09).
async function submitExam(uid, examId, answers, autoSubmittedHint) {
  const db = firestoreProvider();
  const examRef = db.collection('exams').doc(examId);
  const submissionId = `${examId}_${uid}`;
  const submissionRef = db.collection('submissions').doc(submissionId);
  const attemptRef = db.collection('exam_attempts').doc(attemptIdFor(examId, uid));
  const now = nowProvider();
  // Non-authoritative client hint (04-CONTEXT.md research Q2). A strict boolean
  // check fails closed on any other value. It is copied into the result only
  // after the window check below passes and never feeds marks or the deadline.
  const autoSubmitted = autoSubmittedHint === true;

  return db.runTransaction(async (transaction) => {
    const examSnap = await transaction.get(examRef);
    const existing = await transaction.get(submissionRef);

    // Idempotent replay: one document per exam/student pair, saved grade wins.
    // firestore.rules deny every client write to submissions, so an existing
    // document can only have been written by this server. Still verify its
    // identity before trusting it — fail closed on a mismatched document.
    if (existing.exists) {
      const saved = existing.data();
      if (saved.student_id !== uid || saved.exam_id !== examId) {
        throw new ApiError('FORBIDDEN', 403, 'submission does not belong to this student/exam');
      }
      return saved;
    }
    if (!examSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }

    const exam = examSnap.data();
    // A recorded attempt inside its deadline survives a close: it is the
    // mid-exam authorization fact and skips the release/enrollment/window
    // gates below. Grading stays unchanged and server-side.
    const attemptSnap = await transaction.get(attemptRef);
    const liveAttempt =
      attemptSnap.exists && now <= toMillis(attemptSnap.data().deadline);
    if (!liveAttempt) {
      // Publish is the release gate. A draft is reported exactly like a
      // missing exam so its existence is not disclosed to an enrolled
      // student (WR-01).
      if (exam.status !== 'published') {
        throw new ApiError('NOT_FOUND', 404, 'exam not found');
      }
      const classSnap = await transaction.get(db.collection('classes').doc(exam.class_id));
      const classDoc = classSnap.exists ? classSnap.data() ?? {} : {};
      const studentIds = classDoc.student_ids ?? [];
      if (!studentIds.includes(uid)) {
        throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
      }
      // Phase 9 (09-REVIEW WR-02): no new submission after the archive claim,
      // even while its cascade is still draining. A live attempt skipped the
      // gates above and still submits.
      if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
        throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
      }

      const startMillis = toMillis(exam.start_time);
      if (!isWithinWindow(now, startMillis, exam.duration_minutes)) {
        throw new ApiError('OUTSIDE_WINDOW', 422, 'Outside exam window');
      }
    }

    // Full marks per correct MCQ option, zero otherwise (A8). The correct
    // answer values come from the server-held exam only; `answers` supplies
    // neither the key nor the score. WR-05: the stored map is the same strict
    // whitelist drafts use (real question ids, in-range integer options), so
    // arbitrary keys, nested objects, oversized values and non-object bodies
    // never reach the submissions document. Grading below compares only
    // selected[question.id] against the server key, and every valid correct
    // index survives the projection, so marks are unchanged.
    const selected = projectDraftAnswers(exam, answers ?? {});
    const marks = (exam.questions ?? []).reduce(
      (sum, question) =>
        sum + (selected[question.id] === question.correct_option_index ? question.marks : 0),
      0
    );

    const result = {
      submission_id: submissionId,
      exam_id: examId,
      student_id: uid,
      answers: selected,
      marks_obtained: marks,
      auto_submitted: autoSubmitted,
    };
    transaction.set(submissionRef, {
      ...result,
      submitted_at: FieldValue.serverTimestamp(),
    });
    return result;
  });
}

// Preserve the full server-held question set (including correct_option_index)
// while dropping any unknown client field. Validating the index against the
// options array prevents an ungradeable exam from ever being published.
function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new ApiError('INVALID_QUESTIONS', 422, 'questions must be a non-empty array');
  }
  // Grading keys answers by question id and the draft projection collapses
  // duplicates into one map entry, so a repeated id would double-count one
  // selected answer (WR-06).
  const ids = new Set();
  return questions.map((question, index) => {
    if (!question || typeof question !== 'object') {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} must be an object`);
    }
    const { id, question_text: text, options, correct_option_index: answer, marks } = question;
    if (typeof id !== 'string' || id.length === 0) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} needs an id`);
    }
    if (ids.has(id)) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} duplicates id '${id}'`);
    }
    ids.add(id);
    if (typeof text !== 'string' || text.length === 0) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} needs question_text`);
    }
    if (
      !Array.isArray(options) ||
      options.length < 2 ||
      !options.every((option) => typeof option === 'string')
    ) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} needs at least two string options`);
    }
    if (options.filter((option) => option.trim().length > 0).length < 2) {
      throw new ApiError(
        'INVALID_QUESTION',
        422,
        `question ${index} needs at least two non-empty options`
      );
    }
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} has an invalid correct_option_index`);
    }
    // An empty correct option is ungradeable from a student's perspective: the
    // invisible choice could never be selected meaningfully (WR-04).
    if (options[answer].trim().length === 0) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} correct option must not be empty`);
    }
    if (typeof marks !== 'number' || !Number.isFinite(marks) || marks < 0) {
      throw new ApiError('INVALID_QUESTION', 422, `question ${index} needs non-negative marks`);
    }
    return {
      id,
      question_text: text,
      options: [...options],
      correct_option_index: answer,
      marks,
    };
  });
}

// A teacher may only act on exams they own; an admin may act on any exam.
// The actor comes from req.user (verified token), never from the request body.
function assertTeacherOwner(exam, actor) {
  // Fail closed: every caller supplies req.user (the verified token). A future
  // caller that omits it must NOT inherit ownership of every exam (WR-10).
  if (!actor || !actor.uid || !actor.role) {
    throw new ApiError('FORBIDDEN', 403, 'a verified actor is required');
  }
  if (actor.role === 'admin') {
    return;
  }
  if (actor.role !== 'teacher' || actor.uid !== exam.teacher_id) {
    throw new ApiError('FORBIDDEN', 403, 'only the exam teacher may do this');
  }
}

// The subject's stored owner is the truth for status actions: the picker is a
// hint. An admin acting on another teacher's exam must have selected that
// exam's owner, else the action would be attributed to the wrong teacher
// (T-07-07). Runs before any write.
function ownerCheck(exam, ctx) {
  assertTeacherOwner(exam, { uid: ctx.actorUid, role: ctx.actorRole });
  if (ctx.teacherUid !== exam.teacher_id) {
    throw new ApiError('TARGET_MISMATCH', 409, 'the selected teacher does not own this exam');
  }
}

// Create an exam as a draft for a class the subject teacher owns. `ctx` is the
// action context built by resolveActionContext: the actor (admin or teacher)
// and the subject whose ownership is written. Answer values remain server-held
// in Firestore; the student projection never exposes them.
async function createExam(ctx, input) {
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }
  const body = input ?? {};
  const { class_id: classId, title, duration_minutes: durationMinutes } = body;

  if (typeof classId !== 'string' || classId.length === 0) {
    throw new ApiError('INVALID_CLASS_ID', 422, 'class_id is required');
  }
  if (typeof title !== 'string' || title.length === 0) {
    throw new ApiError('INVALID_TITLE', 422, 'title is required');
  }
  if (
    typeof durationMinutes !== 'number' ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes <= 0
  ) {
    throw new ApiError('INVALID_DURATION', 422, 'duration_minutes must be a positive number');
  }
  // No client constant may decide reachability. When the builder omits a start
  // time, derive a near-future one from the SERVER clock so a freshly published
  // exam is immediately inside its window. Any supplied value is still parsed
  // and validated here (WR-04).
  const startTime =
    body.start_time === undefined || body.start_time === null
      ? Timestamp.fromMillis(nowMillis() + 60_000)
      : toFirestoreTimestamp(body.start_time);
  const questions = validateQuestions(body.questions);
  // The advertised total is derived from the server-validated questions, never
  // trusted from the body: grading sums the per-question marks, so a
  // body-supplied total could contradict the maximum achievable score (WR-05).
  const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);

  const exam = {
    exam_id: randomUUID(),
    class_id: classId,
    // Ownership is always the subject teacher, never the admin actor.
    teacher_id: ctx.teacherUid,
    title,
    start_time: startTime,
    duration_minutes: durationMinutes,
    total_marks: totalMarks,
    questions,
    status: 'draft',
  };

  const firestore = firestoreProvider();
  // The class read, the ownership check, the exam write and (for an admin) the
  // audit entry share one transaction: a retry cannot duplicate the audit row
  // and a mismatch aborts before any write (T-07-06, T-07-09).
  await firestore.runTransaction(async (transaction) => {
    const classRef = firestore.collection('classes').doc(classId);
    const classSnap = await transaction.get(classRef);
    if (!classSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const classDoc = classSnap.data() ?? {};
    // Archived classes are read-only (A-09-05): refuse before the ownership
    // branches and before any exam write or audit co-write.
    if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
      throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
    }
    if (ctx.override) {
      // An admin override changes WHO may act, never WHAT is valid: the
      // selected teacher must own the class (no split-brain ownership).
      if (classDoc.teacher_id !== ctx.teacherUid) {
        throw new ApiError(
          'CLASS_TEACHER_MISMATCH',
          409,
          'the selected teacher does not own this class'
        );
      }
    } else if (classDoc.teacher_id !== ctx.teacherUid) {
      throw new ApiError('FORBIDDEN', 403, 'only the class teacher may create an exam');
    }

    transaction.set(firestore.collection('exams').doc(exam.exam_id), exam);

    if (ctx.actorRole === 'admin') {
      recordWithin(
        transaction,
        firestore,
        buildEntry({
          actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
          action: AUDIT_ACTIONS.EXAM_CREATE,
          targetType: 'exam',
          targetId: exam.exam_id,
          // Whitelisted summary only: no title, no questions, no answer key.
          summary: { class_id: classId },
          outcome: 'success',
          onBehalfOf: classDoc.teacher_id,
        })
      );
    }
  });

  // Post-commit invalidation: exams count in the admin dashboard.
  await invalidateDashboard();

  return exam;
}

// Publish claims the status change atomically, then calls the injected
// notifier with a data-only payload carrying the exam ID — never answer data,
// and never from inside a transaction (T-02-SC / Pitfall 4). Only the caller
// that won the draft -> published claim notifies, so neither a sequential
// re-publish nor concurrent double-publish can send two pushes (WR-03).
// `ctx` is the action context: the owner check rejects a mismatched picker
// before any write, and an admin's publish co-writes one attributed audit
// entry inside the claim transaction (exactly-once, T-07-10).
async function publishExam(examId, notifierOverride, ctx) {
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }
  const db = firestoreProvider();
  const ref = db.collection('exams').doc(examId);
  let classStudentIds = null;

  const claim = await db.runTransaction(async (tx) => {
    classStudentIds = null;
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }
    const exam = snap.data();
    ownerCheck(exam, ctx);
    if (exam.status === 'published') {
      return { claimed: false, classId: exam.class_id };
    }
    // Close is terminal (draft -> published -> closed). Re-publishing a closed
    // exam would silently reopen it, keep the stale closed_at and allow a
    // second exam.close audit row (WR-01).
    if (exam.status !== 'draft') {
      throw new ApiError('INVALID_STATUS', 409, 'only a draft exam can be published');
    }
    // Archived-class guard (A-09-05): the class is re-read inside this same
    // transaction before the single write, so a concurrent archive either
    // conflicts with this read (retry sees the marker) or lands after the
    // publish committed. A missing class doc fails closed. The already-
    // published no-op above returns before this read, so a published exam
    // stays a 200 no-op even when its class was archived after publication.
    const classSnap = await tx.get(db.collection('classes').doc(exam.class_id));
    if (!classSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const classDoc = classSnap.data() ?? {};
    if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
      throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
    }
    classStudentIds = Array.isArray(classDoc.student_ids)
      ? [...classDoc.student_ids]
      : [];
    tx.update(ref, { status: 'published' });

    if (ctx.actorRole === 'admin') {
      recordWithin(
        tx,
        db,
        buildEntry({
          actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
          action: AUDIT_ACTIONS.EXAM_PUBLISH,
          targetType: 'exam',
          targetId: examId,
          summary: { status: 'published' },
          outcome: 'success',
          onBehalfOf: exam.teacher_id,
        })
      );
    }

    return { claimed: true, classId: exam.class_id };
  });

  // Nothing outside the transaction commits on a lost claim; the notifier is
  // the externally visible side effect and must run exactly once, after commit.
  if (!claim.claimed) {
    return { exam_id: examId, status: 'published' };
  }

  // Post-commit: published exams appear in enrolled students' exam lists.
  if (Array.isArray(classStudentIds)) {
    await invalidateForUsers(classStudentIds, ['student-exams']);
  } else {
    await invalidateClassStudents(claim.classId, ['student-exams'], { firestore: db });
  }

  const notify = notifierOverride || resolveNotifier();
  // WR-02: the publish has already committed; a push failure must not turn
  // it into a 500 whose retry is a claimed:false no-op that never re-pushes.
  try {
    await notify(claim.classId, {
      kind: 'exam-published',
      classId: claim.classId,
      examId,
    });
  } catch (err) {
    console.error('[exam-service] exam-published push failed', {
      classId: claim.classId,
      examId,
      error: err && err.message ? err.message : String(err),
    });
  }

  return { exam_id: examId, status: 'published' };
}

// Close a published exam as a terminal lifecycle transition (Phase 7:
// draft -> published -> closed; Phase 8 adds attempt continuity). The same
// claim shape as publish makes close exactly-once: a repeat close is a 200
// no-op with no second audit row. Close is always allowed: a student who
// already started is protected by their attempt deadline (resume, autosave
// and submit survive the close), while everyone else is exactly who closing
// stops (Pitfall 1, T-08-04). No student notification is sent.
async function closeExam(examId, ctx) {
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }
  const db = firestoreProvider();
  const ref = db.collection('exams').doc(examId);
  let closedClassId = null;

  await db.runTransaction(async (tx) => {
    closedClassId = null;
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }
    const exam = snap.data();
    ownerCheck(exam, ctx);
    if (exam.status === 'closed') {
      // Idempotent repeat: no write, no second audit row.
      return;
    }
    if (exam.status !== 'published') {
      throw new ApiError('INVALID_STATUS', 409, 'only a published exam can be closed');
    }

    // A corrupt start_time is refused rather than closed over: lifecycle
    // decisions must never trust unreadable state (fail closed).
    try {
      toMillis(exam.start_time);
    } catch (_err) {
      throw new ApiError('INVALID_EXAM_STATE', 409, 'exam start time is unreadable');
    }

    closedClassId = exam.class_id ?? null;
    tx.update(ref, { status: 'closed', closed_at: FieldValue.serverTimestamp() });
    recordWithin(
      tx,
      db,
      buildEntry({
        actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
        action: AUDIT_ACTIONS.EXAM_CLOSE,
        targetType: 'exam',
        targetId: examId,
        summary: { status: 'closed' },
        outcome: 'success',
        onBehalfOf: exam.teacher_id,
      })
    );
  });

  if (closedClassId) {
    await invalidateClassStudents(closedClassId, ['student-exams'], { firestore: db });
  }

  return { exam_id: examId, status: 'closed' };
}

// Unpublish returns a published exam to draft ONLY when no student has an
// attempt: draft makes saveDraft/submitExam 404 for a live attempt (Pitfall 1),
// so an administered exam must be closed instead (Pitfall 7, T-08-04). The
// attempt check runs inside the same transaction as the status write, so a
// concurrent first fetch cannot slip an attempt under a draft. Idempotent
// repeat on a draft is a 200 no-op with no second audit row; a closed exam can
// never be re-opened this way.
async function unpublishExam(examId, ctx) {
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }
  const db = firestoreProvider();
  const ref = db.collection('exams').doc(examId);
  let unpublishedClassId = null;

  const result = await db.runTransaction(async (tx) => {
    unpublishedClassId = null;
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }
    const exam = snap.data();
    ownerCheck(exam, ctx);
    if (exam.status === 'draft') {
      // Idempotent repeat: no write, no second audit row.
      return { exam_id: examId, status: 'draft' };
    }
    if (exam.status !== 'published') {
      throw new ApiError('INVALID_STATUS', 409, 'only a published exam can be unpublished');
    }

    // A transaction read of a query holds a pessimistic lock (Admin SDK), so
    // no attempt can be created between this check and the status write.
    // The other direction is closed by ensureAttempt reading this exam
    // document inside its transaction (WR-01): a first fetch racing this
    // write retries, then sees 'draft' and aborts without writing.
    const attempts = await tx.get(
      db.collection('exam_attempts').where('exam_id', '==', examId).limit(1)
    );
    if (!attempts.empty) {
      throw new ApiError(
        'EXAM_HAS_ATTEMPTS',
        409,
        'students have started this exam; close it instead of unpublishing'
      );
    }

    unpublishedClassId = exam.class_id ?? null;
    tx.update(ref, { status: 'draft' });
    recordWithin(
      tx,
      db,
      buildEntry({
        actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
        action: AUDIT_ACTIONS.EXAM_UNPUBLISH,
        targetType: 'exam',
        targetId: examId,
        summary: { status: 'draft' },
        outcome: 'success',
        onBehalfOf: exam.teacher_id,
      })
    );
    return { exam_id: examId, status: 'draft' };
  });

  if (unpublishedClassId) {
    await invalidateClassStudents(unpublishedClassId, ['student-exams'], {
      firestore: db,
    });
  }
  return result;
}

// Results are ordered by submitted_at descending (A-PLAT-03-ORDER) and scoped
// to exams the calling teacher owns. WR-05: each row is projected
// field-by-field and its answers re-whitelisted against the exam's real
// questions, instead of returning doc.data() raw — a legacy or smuggled
// field in a stored submission never crosses to the teacher client.
function projectSubmission(exam, doc) {
  const data = doc.data() ?? {};
  return {
    submission_id: data.submission_id ?? doc.id,
    exam_id: data.exam_id ?? exam.exam_id ?? null,
    student_id: data.student_id ?? null,
    answers: projectDraftAnswers(exam, data.answers),
    marks_obtained: data.marks_obtained ?? 0,
    auto_submitted: data.auto_submitted === true,
    submitted_at: data.submitted_at ?? null,
  };
}

async function listSubmissions(examId, actor) {
  const db = firestoreProvider();
  const examSnap = await db.collection('exams').doc(examId).get();
  if (!examSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'exam not found');
  }
  assertTeacherOwner(examSnap.data(), actor);

  const snap = await db
    .collection('submissions')
    .where('exam_id', '==', examId)
    .orderBy('submitted_at', 'desc')
    .get();
  return snap.docs.map((doc) => projectSubmission(examSnap.data(), doc));
}

module.exports = {
  projectExam,
  projectExamMetadata,
  listTeacherExams,
  listStudentExams,
  saveDraft,
  getExamForStudent,
  submitExam,
  createExam,
  publishExam,
  closeExam,
  unpublishExam,
  listSubmissions,
  __setFirestoreProvider,
  __setNowProvider,
  __setNotifierProvider,
  __resetProviders,
};
