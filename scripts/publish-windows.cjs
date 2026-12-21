'use strict';

const fs = require('node:fs');
const {jdk} = require('./build-tools.cjs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const repo = 'Mylarz/blossom-client-releases';
const target = 'x86_64-pc-windows-msvc';
const config = require('../src-tauri/tauri.conf.json');
const version = config.version;
const tag = 'v' + version;
const name = 'Perch-Setup-' + version + '-x64.exe';
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

function run(command, args, capture = false) {
  return execFileSync(command, args, {
    cwd: root, encoding: 'utf8', stdio: capture ? ['ignore','pipe','inherit'] : 'inherit'
  })?.trim();
}

function checkAsset(assets, filename, data) {
  const matches = assets.filter(a => a.name === filename);
  if (matches.length !== 1 || matches[0].state !== 'uploaded' ||
      matches[0].size !== data.length || matches[0].digest !== 'sha256:' + hash(data)) {
    throw Error('Upload verification failed for ' + filename + '. Inspect the draft before publishing.');
  }
}

function publish() {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Use Windows x64.');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a numeric release version.');
  if (!process.env.npm_execpath) throw Error('Run npm run publish:windows.');
  const npm = (...args) => run(process.execPath, [process.env.npm_execpath, ...args]);
  const api = route => JSON.parse(run('gh', ['api', '--hostname', 'github.com', 'repos/' + repo + route], true));
  const remote = api('');
  if (remote.private || !remote.permissions?.push) throw Error('Sign in to GitHub CLI with write access to ' + repo);
  const releases = api('/releases?per_page=100');
  if (releases.some(r => r.tag_name === tag)) throw Error('Release already exists. Check drafts or increment tauri.conf.json.');
  const parts = version.split('.').map(Number);
  for (const r of releases) {
    if (r.draft || r.prerelease || !/^v\d+\.\d+\.\d+$/.test(r.tag_name)) continue;
    const diff = r.tag_name.slice(1).split('.').map((x,i) => parts[i] - Number(x));
    if (diff.find(x => x !== 0) < 0) throw Error('Refusing to replace a newer release.');
  }
  if (run('git', ['status','--porcelain'], true)) throw Error('Build from a clean Git checkout.');
  const revision = run('git', ['rev-parse','HEAD'], true);
  const appId = fs.readFileSync(path.join(root,'src-tauri/src/auth/mod.rs'),'utf8')
    .match(/const PERCH_APP_ID: &str = "([a-f0-9-]{36})";/)?.[1];
  process.env.PERCH_MS_CLIENT_ID ||= appId || '';
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(process.env.PERCH_MS_CLIENT_ID))
    throw Error('Missing Perch Microsoft app ID.');
  if (process.env.PERCH_MS_CLIENT_ID.toLowerCase() !== appId)
    throw Error('Release app ID differs from the registered Perch app ID.');
  process.env.CARGO_TARGET_DIR = path.join(root, 'src-tauri', 'target');
  const bundle = path.join(process.env.CARGO_TARGET_DIR, target, 'release', 'bundle', 'nsis');
  const installers = () => fs.existsSync(bundle) ? fs.readdirSync(bundle).filter(x => x.endsWith('-setup.exe')) : [];
  for (const old of installers()) {
    const backup = fs.mkdtempSync(path.join(bundle,'prior-'));
    fs.renameSync(path.join(bundle,old),path.join(backup,old));
  }
  npm('ci');
  for (const test of ['home','profiles','mods','installer-hash','publish-windows','notices']) {
    run(process.execPath, ['tests/' + test + '.cjs']);
  }
  npm('run','build:frontend');
  npm('run','tauri','--','build','--target',target);
  run('cargo', ['test','--locked','--manifest-path','src-tauri/Cargo.toml']);
  run(process.execPath,['scripts/build-installer.cjs',target]);
  const files = installers();
  if (files.length !== 1) throw Error('Expected a single new custom installer.');
  const bytes = fs.readFileSync(path.join(bundle,files[0]));
  if (bytes.length < 1048576 || bytes.toString('ascii',0,2) !== 'MZ') throw Error('Invalid setup file.');
  for (const jar of config.bundle.resources) {
    if (jar === 'resources/THIRD-PARTY-NOTICES.txt') continue;
    const classes = run(jdk().jar,['tf',path.join('src-tauri',jar)],true).split(/\r?\n/);
    for (const screen of ['HudEditorScreen','PerchPanel','WidgetScreen']) {
      if (!classes.includes('com/blossom/client/gui/' + screen + '.class')) throw Error('Missing ' + screen + ' in ' + jar);
    }
  }
  const out = path.join(root, 'releases', name);
  fs.mkdirSync(path.dirname(out),{recursive:true});
  const checksum = Buffer.from(hash(bytes) + '  ' + name + '\n');
  fs.writeFileSync(out,bytes);
  fs.writeFileSync(out+'.sha256',checksum);
  const gh = (...args) => run('gh',['release',...args,'--repo','github.com/'+repo]);
  gh('create',tag,'--draft','--title','Perch Client '+tag,'--notes',
    'PerchClient project · https://perchclient.github.io/contact/ · Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft. Windows x64. Unsigned local build from ' + revision.slice(0,12) + '. Check the SHA-256 before installation.',
    out,out+'.sha256');
  const draft = api('/releases?per_page=100').find(r => r.tag_name === tag && r.draft);
  if (!draft) throw Error('Draft unavailable for verification.');
  checkAsset(draft.assets,name,bytes);
  checkAsset(draft.assets,name+'.sha256',checksum);
  gh('edit',tag,'--draft=false','--latest');
  const latest = api('/releases/latest');
  if (latest.tag_name !== tag) throw Error('Release published. Check GitHub latest status.');
  checkAsset(latest.assets,name,bytes);
  console.log('Published', tag, 'https://perchclient.github.io/download/');
}

module.exports = { checkAsset };
if (require.main === module) publish();
