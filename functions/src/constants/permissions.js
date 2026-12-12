'use strict';

// Canonical per-teacher permission keys. This is the single source of truth on
// the server; the Dart client mirrors it in permission_keys.dart. Only a
// literal `true` for a key allows an action (default-deny), so an absent map,
// an absent key, `false` or any non-boolean value all deny.

const PERMISSION_KEYS = Object.freeze(['scheduleClasses', 'createExams']);

function isPermissionKey(name) {
  return typeof name === 'string' && PERMISSION_KEYS.includes(name);
}

module.exports = { PERMISSION_KEYS, isPermissionKey };
