const {execFileSync}=require('node:child_process');
const files={
  "src-tauri/gen/schemas/acl-manifests.json": "9b011a64700f16c9dcb8a49fe46c70b6cf993446",
  "src-tauri/gen/schemas/capabilities.json": "9e26dfeeb6e641a33dae4961196235bdb965b21b",
  "src-tauri/gen/schemas/desktop-schema.json": "f8718d6f98ed7a307c07f4cbf02e358811759e33",
  "src-tauri/gen/schemas/windows-schema.json": "f8718d6f98ed7a307c07f4cbf02e358811759e33",
};
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const tracked=git('ls-files','-s').split('\n');
const staged=Object.fromEntries(tracked.map(line=>[line.split('\t')[1],line.split(' ')[1]]));
const safe=Object.keys(files).filter(path=>staged[path]===files[path]);
console.log(safe.length,'unmodified generated entries eligible for untracking. Local files stay on disk.');
if(process.argv.includes('--untrack') && safe.length)git('rm','--cached','--',...safe);
