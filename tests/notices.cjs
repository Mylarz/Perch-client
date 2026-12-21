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
assert.match(result.text,/Tauri Apps Contributors/);
assert.match(result.text,/@tauri-apps\/plugin-dialog/);
assert.deepEqual(result.review,[]);
const unresolved = assemble([{name:'test',version:'1',manifest_path:__filename}],'');
assert.deepEqual(unresolved.review,['test 1']);
const config = require('../src-tauri/tauri.conf.json');
assert(config.bundle.resources.includes('resources/THIRD-PARTY-NOTICES.txt'));
assert.match(fs.readFileSync(path.join(root,'mod/LICENSE'),'utf8'),/Permission is hereby granted/);
console.log('Notice generation and resource checks passed');
