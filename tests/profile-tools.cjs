const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {stripTypeScriptTypes}=require('node:module')
const storage=new Map()
const context=vm.createContext({localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}})
const source=['src/hud.ts','src/profileTools.ts'].map(p=>fs.readFileSync(p,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
vm.runInContext(stripTypeScriptTypes(source),context)
const p={name:'Trial',id:'a',version:'26.4.1',loader:'Fabric',memory_mb:4096,java_args:'FAKE',custom_mods:['FAKE'],game_dir:'FAKE',mods:{},keybinds:{}}
for(const k of ['free_camera','cps_counter','combo_counter','reach_display','fullbright','keystrokes_hud','fps_tps_display'])p.mods[k]=true
for(const k of ['menu','free_camera','fullbright','combo_counter_reset'])p.keybinds[k]='key.keyboard.a'
context.backupSettings([p])
p.memory_mb=8192
context.backupSettings([p])
const raw=storage.get('perch.snapshot.a.previous')
assert.ok(!raw.includes('FAKE'))
const settings=JSON.parse(raw)
settings.java_args='FAKE'
settings.custom_mods=['FAKE']
settings.performance.jfr=true
const imported=context.parseSettings(JSON.stringify(settings),'b')
assert.equal(imported.instance.memory_mb,4096)
assert.equal(imported.instance.id,'b')
assert.equal(imported.performance.jfr,false)
assert.equal(imported.instance.java_args,null)
assert.equal(imported.instance.custom_mods.length,0)
settings.version='../invalid'
assert.throws(()=>context.parseSettings(JSON.stringify(settings),'b'))
assert.throws(()=>context.parseSettings(' '.repeat(40000),'b'))
console.log('Portable profiles, previous snapshot and input validation passed')

const sync=context.syncedSettings(p,raw)
assert.equal(sync.instance.game_dir,p.game_dir)
assert.equal(sync.instance.java_args,p.java_args)
assert.equal(sync.instance.memory_mb,4096)
assert.equal(sync.instance.custom_mods,p.custom_mods)
assert.throws(()=>context.syncedSettings({...p,version:'1.21.8'},raw),/same Minecraft/)
const copy=context.cleanCopy(p,'separate')
assert.equal(copy.id,'separate')
assert.equal(copy.custom_mods.length,0)
assert.equal(copy.mods.free_camera,false)
assert.equal(p.mods.free_camera,true)
assert.equal(copy.game_dir,null)
assert.equal(copy.java_args,null)
const report=JSON.stringify(context.supportSummary(p,{stages:[['Start',25]],hints:[],screenshots:['FAKE']}))
assert.ok(!report.includes('FAKE')&&!report.includes('Trial'))
console.log('Clean profile isolation and minimal support report passed')
