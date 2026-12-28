const assert = require('node:assert/strict');
const { checkAsset } = require('../scripts/publish-windows.cjs');
const data = Buffer.from('abc');
const asset = {name:'setup.exe', state:'uploaded', size:3,
  digest:'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};
checkAsset([asset], asset.name, data);
for (const assets of [[],[asset,asset],[{...asset,name:'other'}],[{...asset,state:'open'}],
  [{...asset,size:4}],[{...asset,digest:null}],[{...asset,digest:'sha256:'+'0'.repeat(64)}]]) {
  assert.throws(() => checkAsset(assets,asset.name,data),/verification failed/);
}
console.log('Release asset checks passed');

const {checkRelease,tag}=require('../scripts/publish-windows.cjs');
assert.equal(tag,'v1.1.0-rc.1');
checkRelease([{tag_name:'v1.0.13'}]);
assert.throws(()=>checkRelease([{tag_name:tag,draft:true}]),/exists/);
assert.throws(()=>checkRelease([{tag_name:'v1.1.0'}]),/newer/);
assert.throws(()=>checkRelease([{tag_name:'v1.2.0'}]),/newer/);
console.log('Version agreement, legacy upgrade, duplicate and downgrade checks passed');

const { buildAndOpen } = require('../scripts/build-and-open.cjs');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'Perch test '));
try {
  const out = path.join(dir, 'Perch Setup.exe');
  const build = () => ({out, bytes:data});
  const never = () => assert.fail('Unexpected setup launch');
  fs.writeFileSync(out, 'changed');
  assert.throws(() => buildAndOpen(build, never, {}), /verification failed/);
  assert.throws(() => buildAndOpen(() => { throw Error('build failed'); }, never, {}), /build failed/);
  fs.writeFileSync(out, data);
  buildAndOpen(build, never, {CI:'true'});
  buildAndOpen(build, never, {PERCH_NO_OPEN:'1'});
  let launches = 0;
  const child = new EventEmitter();
  let detached = false;
  child.unref = () => { detached = true; };
  buildAndOpen(build, (file, args, opts) => {
    assert.equal(file, out);
    assert.deepEqual(args, []);
    assert.deepEqual(opts, {cwd:dir, detached:true, stdio:'ignore'});
    launches++;
    return child;
  }, {});
  child.emit('spawn');
  assert.equal(launches, 1);
  assert.ok(detached);
} finally {
  fs.rmSync(dir, {recursive:true, force:true});
}
console.log('Local installer auto-open checks passed');
