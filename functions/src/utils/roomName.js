'use strict';

// Server-authoritative Jitsi room secret (VID-04 / D-06).
//
// The room name is the ONLY access control on a public meet.jit.si room, so it
// must be unguessable and generated exclusively on the server. 18 bytes from
// the CSPRNG give 144 bits of entropy, encoded as 24 base64url characters;
// `ec-` is a cosmetic prefix (research A10). Nothing here is derived from a
// meeting id, class id, title, timestamp, or any client input.

const { randomBytes } = require('node:crypto');

const ROOM_PREFIX = 'ec-';
const RANDOM_BYTES = 18;

function generateJitsiRoomName() {
  return `${ROOM_PREFIX}${randomBytes(RANDOM_BYTES).toString('base64url')}`;
}

module.exports = { generateJitsiRoomName, ROOM_PREFIX, RANDOM_BYTES };
