'use strict';

// Canonical audit action codes. Every audit write names one of these values and
// the admin audit filter UI consumes the same set, so a code is never a bare
// string literal at a call site.

const AUDIT_ACTIONS = Object.freeze({
  PERMISSION_UPDATE: 'permission.update',
  PERMISSION_CASCADE: 'permission.cascade',
  ROLE_CHANGE: 'role.change',
  USER_CREATE: 'user.create',
  USER_UPDATE: 'user.update',
  USER_DELETE: 'user.delete',
  CLASS_CREATE: 'class.create',
  CLASS_UPDATE: 'class.update',
  CLASS_DELETE: 'class.delete',
  CLASS_REASSIGN: 'class.reassign',
  CLASS_CASCADE: 'class.cascade',
  CLASS_STUDENTS: 'class.students',
  CLASS_ARCHIVE: 'class.archive',
  PRODUCT_ASSIGN: 'product.assign',
  MEETING_CREATE: 'meeting.create',
  MEETING_STATUS: 'meeting.status',
  MEETING_CANCEL: 'meeting.cancel',
  EXAM_CREATE: 'exam.create',
  EXAM_PUBLISH: 'exam.publish',
  EXAM_CLOSE: 'exam.close',
  EXAM_UNPUBLISH: 'exam.unpublish',
  ANNOUNCEMENT_SEND: 'announcement.send',
});

const AUDIT_ACTION_CODES = Object.freeze(Object.values(AUDIT_ACTIONS));

module.exports = { AUDIT_ACTIONS, AUDIT_ACTION_CODES };
