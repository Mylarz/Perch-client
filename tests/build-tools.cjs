const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {findJdk,targetDir} = require('../scripts/build-tools.cjs');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'Perch JDK '));
const old = process.env.CARGO_TARGET_DIR;
try {
  const bin = path.join(dir,'bin');
  fs.mkdirSync(bin);
  for (const tool of ['javac.exe','jar.exe']) fs.writeFileSync(path.join(bin,tool),'');
  const expected = {javac:path.join(bin,'javac.exe'), jar:path.join(bin,'jar.exe')};
  assert.deepEqual(findJdk(dir,assert.fail,'win32'),expected);
  const probe = cmd => cmd === 'javac' ? {} : {stderr:'Properties:\r\n    java.home = '+dir+'\r\n'};
  assert.deepEqual(findJdk('',probe,'win32'),expected);
  fs.unlinkSync(expected.jar);
  assert.throws(()=>findJdk(dir,probe,'win32'),/JAVA_HOME/);
  delete process.env.CARGO_TARGET_DIR;
  assert.equal(targetDir(dir,()=>JSON.stringify({target_directory:dir})),dir);
  process.env.CARGO_TARGET_DIR = 'custom';
  assert.equal(targetDir(dir,assert.fail),path.join(dir,'custom'));
} finally {
  if (old === undefined) delete process.env.CARGO_TARGET_DIR;
  else process.env.CARGO_TARGET_DIR = old;
  fs.rmSync(dir,{recursive:true,force:true});
}
console.log('JDK discovery and workspace target checks passed');
