const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module')
let src=fs.readFileSync(fs.existsSync('native/src/pages/home.ts')?'native/src/pages/home.ts':'src/pages/home.ts','utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')
let target=''
let visible=true
const dom={},make=()=>({children:[],style:{},classList:{contains:()=>visible,toggle(){}},setAttribute(){},add(o){this.children.push(o)},focus(){},insertBefore(el){this.children.push(el)},append(...nodes){this.children.push(...nodes)},querySelector:node,querySelectorAll:()=>[]})
const node=k=>dom[k]??=make()
let appConfig={accounts:[{uuid:'A',username:'User'}],instances:[{name:'Test',id:'1',version:'26.1.2',loader:'Fabric'},{name:'Two',id:'2',version:'26.1.2',loader:'Vanilla'}],settings:{}}
let calls=0
const ctx=vm.createContext({preferences:{confirmPlay:"false"},selectModsProfile:id=>target=id,document:{createElement:make,getElementById:id=>node('#'+id)},localStorage:{getItem(){},setItem(){}},Option:class{constructor(label,id){this.id=id}},appConfig,invoke:async(c,{opts})=>{assert.equal(opts.instance_id,'2');assert.equal(opts.account_uuid,'A');if(++calls===1)throw Error('offline')}})
vm.runInContext(stripTypeScriptTypes(fs.readFileSync('src/hud.ts', 'utf8').replace(/^export /gm, '') + '\n' + src),ctx)
;(async()=>{
 await ctx.renderHomePage()
 const b=node('#btn-launch'),s=node('#perch-profiles')
 assert.deepEqual(s.children.map(o=>o.id),['1','2']);s.value='2';await s.onchange();assert.equal(target,'2');assert.equal(node('#perch-profiles').value,'2')
 ctx.preferences.confirmPlay='true'
 ctx.confirm=()=>false
 await b.onclick();assert.equal(calls,0)
 ctx.confirm=()=>true
 await b.onclick();assert.equal(b.textContent,'Retry');assert.match(node('#perch-state').textContent,/offline/)
 await b.onclick();assert.equal(b.textContent,'Running');assert.equal(b.disabled,true)
 ctx.endSession();assert.equal(b.textContent,'Play')
 appConfig.accounts.push({uuid:'B',username:'Second'})
 appConfig.active_account='B'
 await ctx.renderHomePage()
 const user=node('#select-account')
 assert.equal(user.value,'B')
 user.value='A'
 user.onchange()
 await ctx.renderHomePage()
 assert.equal(user.value,'A')

 let finish
 ctx.invoke=(_, {opts})=>{
   assert.equal(opts.account_uuid,'A')
   return new Promise(resolve=>{finish=resolve})
 }
 const pending=b.onclick()
 node('#progress-label').textContent='Downloading'
 const before=s.children.length
 await ctx.renderHomePage()
 assert.equal(s.children.length,before)
 assert.equal(node('#progress-label').textContent,'Downloading')
 ctx.endSession()
 finish()
 await pending
 assert.equal(b.textContent,'Play')
 assert.equal(b.disabled,false)
 appConfig.instances[1].custom_mods=['a.jar','b.jar']
 appConfig.instances[1].disabled_mods=['a.jar']
 visible=false
 target='other'
 await ctx.renderHomePage()
 assert.equal(target,'other')
 assert.equal(node('span').textContent,'1/2 enabled')
 visible=true
 const store = new Map()
 ctx.preferences.confirmPlay="false"
 ctx.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
 const fabric=appConfig.instances[1]
 fabric.loader='Fabric'
 let settings,requests=0
 ctx.invoke=async(cmd,{opts})=>{settings=opts.performance}
 ctx.confirm=()=>{requests++;return true}
 for(let i=0;i<2;i++) {
   await ctx.renderHomePage()
   await b.onclick()
   ctx.endSession(false,false)
 }
 assert.equal(requests,0)
 await ctx.renderHomePage()
 await b.onclick()
 assert.equal(requests,1)
 assert.equal(settings.preset,'maximum')
 assert.equal(settings.jfr,false)
 ctx.endSession(false,true)
 assert.equal(JSON.parse(store.get('perch.exits.2.26.1.2.good')).preset,'maximum')
 assert.equal(store.get('perch.exits.2.26.1.2'),'0')
 store.set('perch.exits.2.26.1.2','2')
 store.set('perch.exits.2.26.1.2.good',JSON.stringify({preset:'balanced',target:120,backend:'vulkan',jfr:true,distance:true}))
 await ctx.renderHomePage();await b.onclick()
 assert.equal(settings.preset,'balanced')
 assert.equal(settings.backend,'default')
 assert.equal(settings.jfr,false);assert.equal(settings.distance,false)
 ctx.endSession(false,true)
 let recovered=false
 ctx.invoke=async(cmd,{opts})=>{recovered=opts.recovery;assert.equal(opts.performance,undefined)}
 await ctx.renderHomePage()
 await node('#perch-recovery').onclick()
 assert.equal(recovered,true)
 ctx.endSession(false,true)
 assert.equal(JSON.parse(store.get('perch.playtime.2.history'))[0][2],true)
 appConfig.accounts=[];await ctx.renderHomePage();assert.equal(b.textContent,'Sign in')
 appConfig.instances=[];await ctx.renderHomePage();assert.equal(b.textContent,'Create profile')
 console.log('Launch handler checks passed')
})()
