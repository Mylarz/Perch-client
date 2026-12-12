// Builds the Fabric mod with Gradle and copies the jar into the Tauri resources folder.
// In CI (CI env var set) any failure stops the build, so a broken mod can never be shipped
// silently with an old jar. Locally it only warns, so you can still work on the launcher
// without a Gradle/Java setup.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const strict = !!process.env.CI;
const root = path.resolve(__dirname, '..');
const modDir = path.join(root, 'mod');
const outDir = path.join(root, 'src-tauri', 'resources');
const dest = path.join(outDir, 'blossom-client-mod.jar');

function fail(msg) {
  if (strict) {
    console.error('ERROR: ' + msg);
    process.exit(1);
  }
  console.warn('WARNING: ' + msg + ' (keeping the existing jar)');
  process.exit(0);
}

const res = spawnSync('gradle build', { cwd: modDir, stdio: 'inherit', shell: true });
if (res.status !== 0) {
  fail('Gradle build of the mod failed (exit code ' + res.status + ')');
}

const libs = path.join(modDir, 'build', 'libs');
const jars = fs.existsSync(libs)
  ? fs.readdirSync(libs).filter((f) => f.endsWith('.jar') && !/-(sources|dev|javadoc)\.jar$/.test(f))
  : [];
if (jars.length === 0) {
  fail('No mod jar found in mod/build/libs');
}
jars.sort((a, b) => a.length - b.length);
const built = path.join(libs, jars[0]);
if (fs.statSync(built).size === 0) {
  fail('The built mod jar is empty');
}

fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(built, dest);
console.log('Mod compiled -> ' + dest + ' (' + fs.statSync(dest).size + ' bytes)');
