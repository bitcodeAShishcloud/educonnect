// RED stub — temporary test double so the target tests execute and fail on the
// planned assertions. Replaced by the real ADC-based helper in the GREEN step.
'use strict';

function validateRole(role) {
  return undefined;
}

function mergeClaims(currentClaims, role) {
  return undefined;
}

async function setClaim(uid, role) {
  return undefined;
}

module.exports = { validateRole, mergeClaims, setClaim };
