'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync, execFileSync} = require('node:child_process');

function findJdk(home = process.env.JAVA_HOME, probe = spawnSync, platform = process.platform) {
  const suffix = platform === 'win32' ? '.exe' : '';
  function tools(dir) {
    if (!dir || !path.isAbsolute(dir)) return;
    const javac = path.join(dir,'bin','javac' + suffix);
    const jar = path.join(dir,'bin','jar' + suffix);
    if (fs.existsSync(javac) && fs.existsSync(jar)) return {javac, jar};
  }
  const configured = tools(home);
  if (configured) return configured;
  // Oracle's Windows javapath directory can expose javac and java without jar.
  for (const [command, flag] of [['javac','-J-XshowSettings:properties'],['java','-XshowSettings:properties']]) {
    const result = probe(command, [flag,'-version'], {encoding:'utf8', windowsHide:true});
    const match = (result.stderr || result.stdout || '').match(/^\s*java\.home\s*=\s*(.+)$/m);
    const found = tools(match?.[1].trim());
    if (found) return found;
  }
  throw Error('JDK tools missing. Set JAVA_HOME to the JDK 25 folder containing bin/javac and bin/jar.');
}

let cached;
function jdk() { return cached ||= findJdk(); }

function targetDir(root, cargo = execFileSync) {
  if (process.env.CARGO_TARGET_DIR) return path.resolve(root, process.env.CARGO_TARGET_DIR);
  const metadata = cargo('cargo', ['metadata','--no-deps','--format-version','1',
    '--manifest-path','src-tauri/Cargo.toml'], {cwd:root,encoding:'utf8'});
  return JSON.parse(metadata).target_directory;
}
module.exports = { findJdk, jdk, targetDir };
