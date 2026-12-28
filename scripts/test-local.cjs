'use strict';
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function run(bin,...args){execFileSync(bin,args,{cwd:root,stdio:'inherit'});}
const node=(...args)=>run(process.execPath,...args);
const npm=(...args)=>node(process.env.npm_execpath,...args);
if(!process.env.npm_execpath)throw Error('Use npm run test:local');
for(const suite of ['home','device-login','profiles','profile-tools','mods','pack','build-tools','installer-hash','publish-windows','notices']){
  node('tests/'+suite+'.cjs');
}
node('tests/channels.mjs');
npm('run','build:frontend');
if(!process.argv.includes('--frontend')){
  if(process.platform==='win32')node('scripts/build-installer.cjs','--check-ui');
  process.env.PERCH_VERIFY_HUD='1';
  npm('run','build:mod');
  npm('run','build:ensure-jar');
  node('scripts/notices.cjs');
  run('cargo','test','--locked','--manifest-path','src-tauri/Cargo.toml');
}
console.log('Local verification finished. No upload or publication.');
