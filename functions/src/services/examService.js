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

const { FieldValue } = require('firebase-admin/firestore');
const { getFirestore } = require('../config/firebase');
const { ApiError } = require('../middleware');
const { toMillis, nowMillis, isWithinWindow } = require('../utils/time');

// Injectable seams. Production resolves lazily; tests replace both without
// touching Firestore, FCM, or credentials.
let firestoreProvider = () => getFirestore();
// Clock seam: production uses server time; unit tests inject a fixed value.
let nowProvider = () => nowMillis();

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __setNowProvider(provider) {
  nowProvider = provider;
}

function __resetProviders() {
  firestoreProvider = () => getFirestore();
  nowProvider = () => nowMillis();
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
    serverTime: nowMillis(),
  };
}

// Read an exam on behalf of an enrolled student. Authorization order:
// exam exists + published -> caller is in class.student_ids -> server clock is
// at or after start_time. A draft exam is reported as not found so its
// existence is not disclosed before publish (Rule 2 hardening).
async function getExamForStudent(uid, examId) {
  const db = firestoreProvider();
  const examSnap = await db.collection('exams').doc(examId).get();
  if (!examSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'exam not found');
  }
  const exam = examSnap.data();
  if (exam.status !== 'published') {
    throw new ApiError('NOT_FOUND', 404, 'exam not found');
  }

  const classSnap = await db.collection('classes').doc(exam.class_id).get();
  const studentIds = classSnap.exists ? classSnap.data()?.student_ids ?? [] : [];
  if (!studentIds.includes(uid)) {
    throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
  }

  if (nowMillis() < toMillis(exam.start_time)) {
    throw new ApiError('OUTSIDE_WINDOW', 422, 'exam is not yet available');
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
async function submitExam(uid, examId, answers) {
  const db = firestoreProvider();
  const examRef = db.collection('exams').doc(examId);
  const submissionId = `${examId}_${uid}`;
  const submissionRef = db.collection('submissions').doc(submissionId);
  const now = nowProvider();

  return db.runTransaction(async (transaction) => {
    const examSnap = await transaction.get(examRef);
    const existing = await transaction.get(submissionRef);

    // Idempotent replay: one document per exam/student pair, saved grade wins.
    if (existing.exists) {
      return existing.data();
    }
    if (!examSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'exam not found');
    }

    const exam = examSnap.data();
    const classSnap = await transaction.get(db.collection('classes').doc(exam.class_id));
    const studentIds = classSnap.exists ? classSnap.data()?.student_ids ?? [] : [];
    if (!studentIds.includes(uid)) {
      throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
    }

    const startMillis = toMillis(exam.start_time);
    if (!isWithinWindow(now, startMillis, exam.duration_minutes)) {
      throw new ApiError('OUTSIDE_WINDOW', 422, 'Outside exam window');
    }

    // Full marks per correct MCQ option, zero otherwise (A8). The correct
    // answer values come from the server-held exam only; `answers` supplies
    // neither the key nor the score.
    const selected = answers ?? {};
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
      auto_submitted: false,
    };
    transaction.set(submissionRef, {
      ...result,
      submitted_at: FieldValue.serverTimestamp(),
    });
    return result;
  });
}

module.exports = {
  projectExam,
  getExamForStudent,
  submitExam,
  __setFirestoreProvider,
  __setNowProvider,
  __resetProviders,
};
