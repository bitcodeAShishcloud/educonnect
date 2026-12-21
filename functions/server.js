'use strict';

// Altare App Hosting entry point (plain Node server).
//
// The Gen 2 Cloud Function mounts this same Express app under the `api`
// function name, so public paths already carry `/api` (e.g. /api/auth/me).
// On Altare there is no function-name prefix, so createApp strips an
// optional leading `/api` segment before routing (see app.js).

const { createApp } = require('./app.js');

const app = createApp({ stripApiPrefix: true });

const port = Number(process.env.PORT) || 8080;
app.listen(port, '0.0.0.0', () => {
  console.log(`educonnect-api listening on 0.0.0.0:${port}`);
});
