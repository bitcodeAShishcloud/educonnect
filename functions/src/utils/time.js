'use strict';

// Server-authoritative time helpers for the exam vertical (D-08).
//
// The client clock is untrusted; every window decision on the function host is
// made from Timestamp.now() millis (or an explicitly injected clock in unit
// tests). Firestore Timestamps are stored in exam documents; epoch millis are
// what the API returns so the Phase 4 client can offset its countdown.

const { Timestamp } = require('firebase-admin/firestore');

// Accept a Firestore Timestamp (preferred storage form per D-08) or a numeric
// epoch-millis value, and always return a plain number. Anything else is a
// programming/validation error and fails closed rather than comparing garbage.
function toMillis(value) {
  if (value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  throw new TypeError('time value must be a Firestore Timestamp or epoch millis number');
}

// The authoritative "now" used by exam access and submission decisions.
// Never derived from a request body or a client-supplied clock.
function nowMillis() {
  return Timestamp.now().toMillis();
}

// Inclusive window [start, start + duration + grace]. graceMillis defaults to
// 60000 (the +1 minute grace locked by PROJECT.md) and is always applied on
// the server; no client value can widen it.
function isWithinWindow(now, startMillis, durationMinutes, graceMillis = 60000) {
  const deadline = startMillis + durationMinutes * 60000 + graceMillis;
  return now >= startMillis && now <= deadline;
}

module.exports = { toMillis, nowMillis, isWithinWindow };
