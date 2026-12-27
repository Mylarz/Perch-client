const assert = require('node:assert/strict')
const vm = require('node:vm')
const { stripTypeScriptTypes } = require('node:module')
const src = require('node:fs').readFileSync('src/main.ts','utf8')
const modal = src.slice(src.indexOf('async function openAuthModal'),src.indexOf('async function setupEventListeners'))
async function test(mode) {
  const calls = [], nodes = new Map()
  function element(id) {
    if (!nodes.has(id)) nodes.set(id,{
      style:{},isConnected:true,focus(){},querySelector:element,
      addEventListener(event,fn){this[event]=fn}
    })
    return nodes.get(id)
  }
  const overlay = element('overlay')
  const url = 'https://microsoft.com/devicelogin'
  const context = {
    appConfig:null,document:{querySelector:()=>null, createElement:()=>overlay},
    mountModal:()=>()=>{overlay.isConnected=false},
    window:{setTimeout(){},getSelection:()=>({selectAllChildren(){calls.push('select')}})},
    navigator:{clipboard:{writeText:async code=>{
      assert.equal(code,'TEST-ONLY')
      calls.push('copy')
      if (mode==='denied') throw Error('denied')
      if (mode==='cancel') element('#btn-auth-cancel').click()
    }}},
    invoke:async (cmd,args)=>{
      calls.push(cmd)
      if (cmd==='cmd_start_auth') return {user_code:'TEST-ONLY',verification_url:url,expires_in:900}
      if (cmd==='cmd_open_device_login') {
        assert.equal(args.url,url)
        if (mode==='browser') throw Error('no browser')
      }
    }
  }
  await vm.runInNewContext(stripTypeScriptTypes(modal)+'\nopenAuthModal()',context)
  await element('#btn-start-auth').click()
  assert.deepEqual(calls,['cmd_start_auth','copy',mode==='cancel'?'cmd_cancel_auth':'cmd_open_device_login'])
  assert.equal(element('#auth-device-code').textContent,'TEST-ONLY')
  if (mode==='denied') {
    await element('#auth-copy').onclick()
    assert.equal(calls.at(-1),'select')
  }
  if (mode==='ok') assert.match(element('#auth-instructions').textContent,/Ctrl\+V/)
  if (mode==='browser') assert.match(element('#auth-instructions').textContent,/manually/)
}
Promise.all(['ok','cancel','denied','browser'].map(test)).then(()=>console.log('Device login copy order, denial, cancel and browser failure passed'))
