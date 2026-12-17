const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { stripTypeScriptTypes } = require('node:module')

const source = fs.readFileSync('src/pages/instances.ts', 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, '')
const original = { id: 'one', name: 'Before', version: '26.1.2', loader: 'Fabric', custom_mods: [] }
const edited = { ...original, name: 'After' }
let instances = [{ ...original, custom_mods: ['new.jar'], disabled_mods: ['new.jar'] }]
const context = vm.createContext({
  invoke: async command => {
    assert.equal(command, 'cmd_get_config')
    return { instances }
  }
})
vm.runInContext(stripTypeScriptTypes(source), context)

async function checkProfiles() {
  const merged = await context.mergeProfileEdits(original, edited)
  assert.equal(merged.name, 'After')
  assert.deepEqual(merged.custom_mods, ['new.jar'])
  assert.deepEqual(merged.disabled_mods, ['new.jar'])
  instances[0].version = 'different'
  await assert.rejects(context.mergeProfileEdits(original, edited), /settings changed/)
  instances = []
  await assert.rejects(context.mergeProfileEdits(original, edited), /removed/)
  console.log('Concurrent profile changes and removal passed')
}
checkProfiles()
