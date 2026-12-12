// Makes sure src-tauri/resources/blossom-client-mod.jar exists (Tauri's bundle config needs the file).
// CI never accepts a missing or empty jar. Locally an empty placeholder is created and the launcher
// skips it at runtime (it checks for a valid jar before copying it into a game).
const fs = require('fs');
const path = require('path');

const dest = path.join(__dirname, '..', 'src-tauri', 'resources', 'blossom-client-mod.jar');
const ok = fs.existsSync(dest) && fs.statSync(dest).size > 0;
if (ok) process.exit(0);

if (process.env.CI) {
  console.error('ERROR: src-tauri/resources/blossom-client-mod.jar is missing or empty');
  process.exit(1);
}

fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, '');
console.warn('WARNING: created an EMPTY placeholder mod jar; the Perch mod will be skipped at launch.');
