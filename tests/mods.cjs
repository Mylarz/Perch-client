const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const path='src/pages/mods.ts'
const src=fs.readFileSync(fs.existsSync('native/'+path)?'native/'+path:path,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')
const ts=require('node:module').stripTypeScriptTypes
let a={id:'a',name:'Survival',loader:'Fabric',version:'26.1.2',custom_mods:[]}
let b={...a,id:'b',name:'Creative',custom_mods:[]}
let profiles=[a,b],failed=false
const ctx=vm.createContext({URL,console,reloadConfig:async()=>{},invoke:async(cmd,args)=>{
 if(cmd==='cmd_get_config')return {instances:structuredClone(profiles)}
 if(cmd==='cmd_update_instance'){let p=args.instance;profiles=profiles.map(i=>i.id===p.id?p:i);return}
 if(cmd==='cmd_download_mod_file'){if(failed)throw Error('offline');return 'cache/'+args.filename}
 throw Error(cmd)
}})
vm.runInContext(ts(src),ctx)
const f=name=>({filename:name+'.jar',url:'https://cdn.modrinth.com/data/test/'+name+'.jar',hashes:{sha1:'a'.repeat(40)}})
;(async()=>{
 ctx.selectModsProfile('a')
 let download=ctx.installFile(a,f('one'))
 ctx.selectModsProfile('b')
 await download
 assert.deepEqual(Array.from(profiles[0].custom_mods),['cache/one.jar'])
 assert.equal(profiles[1].custom_mods.length,0)
 await Promise.all(['two','three'].map(n=>ctx.installFile(a,f(n))))
 assert.equal(profiles[0].custom_mods.length,3)
 await ctx.installFile(a,f('two'));assert.equal(profiles[0].custom_mods.length,3)
 failed=true;await assert.rejects(ctx.installFile(b,f('retry')),/offline/);failed=false
 await ctx.installFile(b,f('retry'));assert.equal(profiles[1].custom_mods.length,1)
 await assert.rejects(ctx.installFile(a,{...f('other'),url:'https://example.com/file.jar'}),/Invalid/)
 await assert.rejects(ctx.installFile(a,f('../other')),/Invalid/)
 profiles[0].version='1.21.4'
 await assert.rejects(ctx.installFile(a,f('old')),/Profile changed/)
 console.log('Profile routing, concurrent changes, retry, metadata and stale version checks passed')
})()
