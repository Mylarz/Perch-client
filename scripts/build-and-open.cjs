'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { buildLocal } = require('./publish-windows.cjs');

function buildAndOpen(build = buildLocal, launch = spawn, env = process.env) {
  const { out, bytes } = build();
  if (env.PERCH_NO_OPEN === '1' || (env.CI && env.CI !== 'false')) return;
  if (!fs.readFileSync(out).equals(bytes)) {
    throw Error('Setup verification failed. Rebuild before running the installer.');
  }
  const child = launch(out, [], { cwd: path.dirname(out), detached: true, stdio: 'ignore' });
  child.once('error', error => {
    console.error('Build succeeded but setup could not open:', error.message);
    console.error('Open the installer manually:', out);
  });
  child.once('spawn', () => {
    child.unref();
  });
}

module.exports = { buildAndOpen };
if (require.main === module) buildAndOpen();
