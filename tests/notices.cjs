const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {cargoPackages,npmPackages,assemble} = require('../scripts/notices.cjs');
const root = path.resolve(__dirname,'..');
const packages = ['root','a','b','dev'].map(id=>({id}));
const edge = (pkg,kind=null)=>({pkg,dep_kinds:[{kind}]});
const metadata = {packages,resolve:{root:'root',nodes:[
  {id:'root',deps:[edge('a'),edge('dev','dev')]},
  {id:'a',deps:[edge('b')]},{id:'b',deps:[]}
]}};
assert.deepEqual(cargoPackages(metadata).map(p=>p.id),['a','b']);
const result = assemble(npmPackages(root),'Perch');
assert.match(result.text,/Apache License/);
assert.match(result.text,/@tauri-apps\/api/);
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'perch-notices-'));
try {
  const manifest_path = path.join(temp,'package.json');
  fs.writeFileSync(path.join(temp,'LICENSE.spdx'),'PackageCopyrightText: Test attribution');
  const fixtures = ['api','plugin-dialog'].map(name => ({
    name:'@tauri-apps/'+name, version:'1', npm:true, manifest_path, license:'MIT OR Apache-2.0'
  }));
  const fallback = assemble(fixtures,'Perch');
  assert.match(fallback.text,/END OF TERMS AND CONDITIONS/);
  assert.match(fallback.text,/Test attribution/);
  assert.deepEqual(fallback.review,[]);
  assert.deepEqual(assemble([{...fixtures[0],license:'MIT'}],'').review,['@tauri-apps/api 1']);
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
assert.match(result.text,/@tauri-apps\/plugin-dialog/);
assert.deepEqual(result.review,[]);
const unresolved = assemble([{name:'test',version:'1',manifest_path:__filename}],'');
assert.deepEqual(unresolved.review,['test 1']);
const config = require('../src-tauri/tauri.conf.json');
assert(config.bundle.resources.includes('resources/THIRD-PARTY-NOTICES.txt'));
assert.match(fs.readFileSync(path.join(root,'mod/LICENSE'),'utf8'),/Permission is hereby granted/);
console.log('Notice generation and resource checks passed');
