const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const path='src/pages/mods.ts'
const src=fs.readFileSync(fs.existsSync('native/'+path)?'native/'+path:path,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')
const ts=require('node:module').stripTypeScriptTypes
let a={id:'a',name:'Survival',loader:'Fabric',version:'26.1.2',custom_mods:[]}
let b={...a,id:'b',name:'Creative',custom_mods:[]}
let profiles=[a,b],failed=false
const catalog={}, storage=new Map()
const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
const ctx=vm.createContext({URL,console,localStorage,confirm:()=>true,reloadConfig:async()=>{},invoke:async(cmd,args)=>{
 if(cmd==='cmd_get_mod_versions')return catalog[args.projectId] || []
 if(cmd==='cmd_get_config')return {instances:structuredClone(profiles)}
 if(cmd==='cmd_update_instance'){let p=args.instance;profiles=profiles.map(i=>i.id===p.id?p:i);return}
 if(cmd==='cmd_download_mod_file'){if(failed)throw Error('offline');assert.equal(args.loader,'fabric');assert.ok(!args.url);return 'cache/'+args.versionId+'.jar'}
 throw Error(cmd)
}})
vm.runInContext(ts(fs.readFileSync('src/hud.ts', 'utf8').replace(/^export /gm, '') + '\n' + src),ctx)
async function installFile(profile,file){
 const saved=await ctx.downloadFile(profile,file,'test',file.filename.slice(0,-4))
 await ctx.mutateMods(profile, paths=>[...paths,saved])
}
const f=name=>({filename:name+'.jar',url:'https://cdn.modrinth.com/data/test/'+name+'.jar',hashes:{sha1:'a'.repeat(40)}})
;(async()=>{
 ctx.selectModsProfile('a')
 let download=installFile(a,f('one'))
 ctx.selectModsProfile('b')
 await download
 assert.deepEqual(Array.from(profiles[0].custom_mods),['cache/one.jar'])
 assert.equal(profiles[1].custom_mods.length,0)
 await Promise.all(['two','three'].map(n=>installFile(a,f(n))))
 assert.equal(profiles[0].custom_mods.length,3)
 await installFile(a,f('two'));assert.equal(profiles[0].custom_mods.length,3)
 failed=true;await assert.rejects(installFile(b,f('retry')),/offline/);failed=false
 await installFile(b,f('retry'));assert.equal(profiles[1].custom_mods.length,1)
 await assert.rejects(installFile(a,{...f('other'),url:'https://example.com/file.jar'}),/Invalid/)
 await assert.rejects(installFile(a,f('../other')),/Invalid/)
 await ctx.mutateMods(b,p=>p,'cache/retry.jar')
 assert.equal(profiles[1].disabled_mods.length,1)
 await ctx.mutateMods(b,p=>p.filter(x=>x!=='cache/retry.jar'))
 assert.equal(profiles[1].disabled_mods.length,0)
 const build=(id,deps=[])=>({id,version_type:'release',loaders:['fabric'],game_versions:['26.1.2'],
    files:[f(id)],dependencies:deps.map(project_id=>({project_id,dependency_type:'required'}))})
 catalog.lib=[build('lib1',['root'])]
 const root=build('r1',['lib','lib'])
 assert.equal((await ctx.resolvePlan(b,'root',root)).size,2)
 await ctx.applyPlan(b,'root',root)
 assert.deepEqual(Array.from(profiles[1].custom_mods),['cache/r1.jar','cache/lib1.jar'])
 await ctx.applyPlan(profiles[1],'root',{...build('r2',['lib']),date_published:'2026-01-01'})
 assert.equal(storage.get(ctx.rollbackKey(b,'root')),'r1')
 catalog.root=[{...build('r3'),date_published:'2026-02-01'}]
 assert.equal((await ctx.availableUpdates(profiles[1])).get('root').id,'r3')
 assert.equal((await ctx.availableUpdates({...profiles[1],disabled_mods:['cache/r2.jar']})).size,0)
 assert.equal(storage.get(ctx.rollbackKey(a,'root')),undefined)
 assert.deepEqual(Array.from(profiles[1].custom_mods),['cache/r2.jar','cache/lib1.jar'])
 await assert.rejects(ctx.resolvePlan(b,'root',build('bad',['missing'])),/No compatible/)
 root.dependencies[1].version_id='different'
 await assert.rejects(ctx.resolvePlan(b,'root',root),/Conflicting/)
 catalog.root=[{...build('test'),version_type:'beta'},build('r3'),{...build('wrong'),loaders:['forge']}]
 assert.equal((await ctx.latestStable(b,'root')).id,'r3')
 await assert.rejects(ctx.latestStable(b,'none'),/No stable/)
 const disabled={...profiles[1],disabled_mods:['cache/r2.jar']}
 await assert.rejects(ctx.saveModVersions(disabled,new Map([['root',build('r1')]])),/Profile changed/)
 profiles[1]=disabled
 await ctx.saveModVersions(disabled,new Map([['root',build('r1')]]))
 assert.equal(storage.get(ctx.rollbackKey(b,'root')),'r2')
 assert.deepEqual(Array.from(profiles[1].disabled_mods),['cache/r1.jar'])
 assert.deepEqual(Array.from(profiles[1].custom_mods),['cache/r1.jar','cache/lib1.jar'])
 const hotwire='6CCeZxnF'
 assert.equal(ctx.hotwireSource({...b,custom_mods:['C:\\mods\\hotwire-0.9.7.jar']}),'C:\\mods\\hotwire-0.9.7.jar')
 assert.equal(ctx.hotwireSource({...b,custom_mods:['hotwireless.jar']}),undefined)
 await assert.rejects(ctx.compatible(b,hotwire),/manual/)
 await assert.rejects(ctx.compatible(b,'irenehotwire'),/manual/)
 await assert.rejects(ctx.resolvePlan(b,'dependent',build('d',[hotwire])),/manually/)
 await assert.rejects(ctx.downloadPlan(b,new Map([[hotwire,build('hw')]])),/manually/)
 console.log('Hotwire manual install, dependency and update checks passed')
 const sodium='AANobbMI', lithium='gvQqBUqZ'
 catalog[sodium]=[{...build('preview'),version_type:'beta'},build('render',['shared'])]
 catalog[lithium]=[build('logic',['shared'])]
 catalog.shared=[build('shared1')]
 const plan=await ctx.performancePlan(b,[sodium,lithium])
 assert.deepEqual([...plan.keys()],[sodium,'shared',lithium])
 await assert.rejects(ctx.performancePlan({...b,loader:'Vanilla'},[sodium]),/Fabric/)
 await assert.rejects(ctx.performancePlan({...b,custom_mods:['C:/mods/sodium-fabric.jar']},[sodium]),/Local Sodium/)
 await assert.rejects(ctx.performancePlan(b,['uXXizFIs']),/No stable/)
 const before=JSON.stringify(profiles)
 ctx.confirm=()=>false
 assert.equal(await ctx.installPlan(b,plan,true),false)
 assert.equal(JSON.stringify(profiles),before)
 ctx.confirm=()=>true
 failed=true
 await assert.rejects(ctx.installPlan(b,plan,true),/offline/)
 assert.equal(JSON.stringify(profiles),before)
 failed=false
 catalog[lithium][0].dependencies.push({dependency_type:'incompatible',project_id:sodium})
 await assert.rejects(ctx.performancePlan(b,[sodium,lithium]),/Incompatible/)
 console.log('Performance selections, dependencies, conflict, cancel and failed download passed')
 const conflict=build('new1')
 conflict.dependencies.push({dependency_type:'incompatible',version_id:'lib1'})
 await assert.rejects(ctx.resolvePlan(profiles[1],'new',conflict),/Incompatible mod version/)
 const stale={...profiles[1],disabled_mods:['cache/lib1.jar']}
 const pending=await ctx.resolvePlan(stale,'new',conflict)
 await assert.rejects(ctx.installPlan(stale,pending,false),/Incompatible mod version/)
 const replacement=new Map([['lib',build('lib2')]])
 await assert.rejects(ctx.installPlan(stale,replacement,false),/Mod state changed/)
 assert.equal(JSON.stringify(profiles),before)
 console.log('Version-only conflicts and mod state changes during install passed')
 const bbe='ONZm0H7Y'
 catalog[bbe]=[build('static',['AANobbMI','P7dR8mSH'])]
 catalog[bbe][0].dependencies[0].version_id='pinned'
 catalog[sodium]=[build('latest'),build('pinned')]
 const pinned=await ctx.performancePlan(b,[sodium,bbe])
 assert.equal(pinned.get(sodium).id,'pinned')
 assert.equal(pinned.size,2)
 await assert.rejects(ctx.performancePlan({...b,custom_mods:['bbe-fabric-1.jar']},[bbe]),/Local Better Block/)
 catalog[sodium]=[build('latest')]
 await assert.rejects(ctx.performancePlan(b,[sodium,bbe]),/different Sodium/)
 storage.set('perch.performance.a',JSON.stringify({target:144,preset:'quality',backend:'vulkan'}))
 assert.equal(ctx.readPerformance('a','26.2').backend,'vulkan')
 assert.equal(ctx.readPerformance('a','1.21.11').backend,'default')
 assert.equal(ctx.readPerformance('b','26.2').target,0)
 storage.set('perch.performance.a','malformed')
 assert.equal(ctx.readPerformance('a','26.2').preset,'custom')
 assert.equal(ctx.suggestedPreset(8192,8),'maximum')
 assert.equal(ctx.suggestedPreset(16384,12),'balanced')
 console.log('Pinned Sodium, nested API, graphics isolation and recommendation checks passed')
 const originalInvoke=ctx.invoke
 const batch=new Map(Array.from({length:7},(_,i)=>['id'+i,build('file'+i)]))
 const turn=()=>new Promise(resolve=>setImmediate(resolve))
 const inFlight=[]
 ctx.invoke=(cmd,args)=>new Promise((resolve,reject)=>inFlight.push({resolve,reject}))
 const downloadBatch=ctx.downloadPlan(b,batch)
 assert.equal(inFlight.length,3)
 inFlight[2].resolve('file2')
 await turn()
 assert.equal(inFlight.length,4)
 for(const i of [1,0,3,4,5,6]){inFlight[i].resolve('file'+i);await turn()}
 assert.deepEqual([...(await downloadBatch).keys()],Array.from({length:7},(_,i)=>'file'+i))
 inFlight.length=0
 let finished=false
 const draining=assert.rejects(ctx.downloadPlan(b,batch),/offline/).then(()=>{finished=true})
 inFlight[0].reject(Error('offline'))
 await turn()
 assert.equal(finished,false)
 inFlight[1].resolve('one')
 inFlight[2].resolve('two')
 await draining
 assert.equal(inFlight.length,3)
 ctx.invoke=async()=> 'duplicate.jar'
 await assert.rejects(ctx.downloadPlan(b,batch),/same mod file/)
 ctx.invoke=originalInvoke
 assert.equal((await ctx.downloadPlan(b,batch)).size,7)
 let reads=0
 const get=localStorage.getItem
 localStorage.getItem=k=>{reads++;return get(k)}
 const indexed=ctx.installedProjects({...b,custom_mods:Array.from({length:128},(_,i)=>'mod'+i)})
 for(let i=0;i<20;i++) indexed.has('id'+i)
 assert.equal(reads,128)
 localStorage.getItem=get
 console.log('Bounded downloads, ordering, draining, duplicate paths, retries and receipt indexing passed')
 profiles[0].version='1.21.4'
 await assert.rejects(installFile(a,f('old')),/Profile changed/)
 console.log('Profile routing, concurrent changes, retry, metadata and stale version checks passed')
})()

const bench=vm.createContext({})
vm.runInContext(ts(fs.readFileSync('src/benchmarks.ts','utf8').replace(/^export /gm,'')),bench)
const sample=bench.parseRun('frame_ns\n'+('10000000\n'.repeat(999))+'100000000\n')
assert.equal(sample.tail,10)
assert.equal(sample.p99,10)
assert.equal(sample.low.toFixed(2),'52.63')
const summary=bench.parseRun('frames,avg_fps,low_1,low_0_1,p50_ms,p99_ms\n1000,99.11,52.63,10,10,10')
assert.equal(bench.medianRun([sample,summary,bench.parseRun('frame_ms\n100\n')]).fps,sample.fps)
assert.throws(()=>bench.parseRun('frame_ms\n0\n'))
assert.throws(()=>bench.parseRun('frame_ms\nNaN\n'))
assert.throws(()=>bench.parseRun('slot,draws\n0,1\n'))
console.log('Frame imports, invalid CSV rejection and median checks passed')
const pmHeader='"Application",ProcessID,SwapChainAddress,MsBetweenPresents,MsGPUActive,Dropped\n'
const capture=bench.parseRun(pmHeader+'"java,w",5,0xa,0,NA,0\n"java,w",5,0xa,10,5,0\n"java,w",5,0xa,10,NA,1\n"java,w",5,0xa,10,4,0\nother,9,0x1,40,9,0')
assert.equal(capture.fps,100)
assert.equal(capture.gpu,4)
assert.equal(capture.dropped,1)
assert.throws(()=>bench.parseRun(pmHeader+'game,1,x,10,1,0\ngame,1,y,15,2,0'))
assert.throws(()=>bench.regressions(capture,sample))
assert.throws(()=>bench.medianRun([sample,capture]))
assert.equal(bench.parseRun('ProcessID,SwapChainAddress,FrameTime,GPUTime\n1,x,8,NA').gpu,undefined)
const before={...sample,heap:500,startup:4000,stalls:0}
assert.equal(bench.regressions(before,{...before,heap:601,startup:4501,stalls:2,low:1,p99:11,fps:85}).length,6)
assert.equal(bench.regressions(before,before).length,0)
console.log('PresentMon parsing, mixed source rejection and regression checks passed')
