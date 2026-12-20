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
