const fs = require('node:fs');
const {jdk} = require('./build-tools.cjs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..', 'sodium-companion');
const entry = 'META-INF/jars/perch-sodium.jar';

function buildCompanion(output) {
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'perch-sodium-'));
  try {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    execFileSync(jdk().javac, ['--release', '21', '-encoding', 'UTF-8', '-d', temp, path.join(root, 'FrameBudget.java')], {stdio:'inherit'});
    fs.copyFileSync(path.join(root, 'fabric.mod.json'), path.join(temp, 'fabric.mod.json'));
    fs.copyFileSync(path.join(root, '..', 'mod', 'LICENSE'), path.join(temp, 'LICENSE'));
    execFileSync(jdk().jar, ['cf', output, '-C', temp, '.']);
    const entries = execFileSync(jdk().jar, ['tf', output], {encoding:'utf8'}).split(/\r?\n/);
    if (!entries.includes('LICENSE') || !entries.includes('fabric.mod.json') || !entries.includes('dev/perch/sodium/FrameBudget.class'))
      throw Error('Incomplete Sodium companion');
  } finally { fs.rmSync(temp, {recursive:true, force:true}); }
}

function nestCompanion(target, companion, work) {
  const run = args => execFileSync(jdk().jar, args, {cwd:work});
  run(['xf', target, 'fabric.mod.json']);
  const file = path.join(work, 'fabric.mod.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (manifest.jars.some(j => j.file === entry)) throw Error('Duplicate companion');
  manifest.jars.push({file:entry});
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  fs.mkdirSync(path.dirname(path.join(work, entry)), {recursive:true});
  fs.copyFileSync(companion, path.join(work, entry));
  run(['uf', target, 'fabric.mod.json', entry]);
  fs.unlinkSync(path.join(work, entry));
  run(['xf', target, 'fabric.mod.json', entry]);
  if (!JSON.parse(fs.readFileSync(file, 'utf8')).jars.some(j => j.file === entry) ||
      !fs.readFileSync(path.join(work, entry)).equals(fs.readFileSync(companion)))
    throw Error('Sodium companion packaging failed');
}

module.exports = {buildCompanion, nestCompanion};
if (require.main === module) buildCompanion(path.resolve(process.argv[2]));
