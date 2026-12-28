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
vm.runInContext(stripTypeScriptTypes(fs.readFileSync('src/hud.ts', 'utf8').replace(/^export /gm, '') + '\n' + source), context)

async function checkProfiles() {
  const { instance: merged, expected } = await context.mergeProfileEdits(original, edited)
  assert.deepEqual(expected, instances[0])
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

const releases = [...Array.from({ length: 45 }, (_, i) => '26.' + (46 - i)),
  '26.1.2', '1.21.11', '1.20.1', '1.19', '1.18.2', '1.8.9', '26.2', '../bad']
const manifest = { versions: releases.map(id => ({ type: 'release', id })) }
manifest.versions.push({ type: 'snapshot', id: '27.1' })
const options = Array.from(context.releaseOptions(manifest))
assert.deepEqual(options, releases.slice(0, 49))
assert.deepEqual(Array.from(context.releaseOptions(null, '1.18.2')), ['26.1.2', '1.18.2'])
assert.deepEqual(Array.from(context.releaseOptions(null)), ['26.1.2'])

async function switchVersion() {
  const elements = new Map()
  class Field {
    style = {}
    events = {}
    addEventListener(event, callback) { this.events[event] = callback }
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Field())
      return elements.get(selector)
    }
    get valueAsNumber() { return Number(this.value) }
    add(option) { if (option.selected) this.value = option.value }
    append() {}
    before() {}
    after() {}
  }
  let saved
  const editor = vm.createContext({
    document: { createElement: () => new Field() },
    Option: class { constructor(label, value, _, selected) { Object.assign(this, { value, selected }) } },
    crypto: { randomUUID: () => 'new' },
    modVersionEditor: () => ({section: {}, changes: new Map()}),
    mountModal: () => () => {},
    showToast: (message, type) => { if (type === 'error') throw Error(message) },
    reloadConfig: async () => {},
    invoke: async (command, args) => {
      assert.equal(command, 'cmd_create_instance')
      saved = args.instance
    }
  })
  vm.runInContext(stripTypeScriptTypes(fs.readFileSync('src/hud.ts', 'utf8').replace(/^export /gm, '') + '\n' + source), editor)
  const prefs = fs.readFileSync('src/preferences.ts', 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')
  vm.runInContext(stripTypeScriptTypes(prefs), editor)
  assert.equal(editor.parsePreferences(null).intro, 'true')
  assert.equal(editor.parsePreferences('{"intro":"false","motion":"false"}').intro, 'false')
  assert.equal(editor.parsePreferences('{"intro":"invalid"}').intro, 'true')
  assert.equal(editor.parsePreferences('{').ram, '2048')
  assert.equal(editor.parsePreferences('{"loader":"Forge"}').loader, 'Fabric')
  editor.document.documentElement = { dataset: {} }
  const values=new Map()
  editor.localStorage = { setItem:(k,v)=>values.set(k,v),getItem: () => JSON.stringify({ ram: '6144', loader: 'Vanilla', version: '1.21.11' }) }
  editor.loadPreferences()
  editor.openInstanceModal(null, () => {})
  assert.equal(elements.get('#inst-ram').value, '6144')
  assert.equal(elements.get('#inst-loader').value, 'Vanilla')
  assert.equal(elements.get('#inst-version').value, '1.21.11')
  elements.clear()
  editor.openInstanceModal({ ...original, memory_mb: 4096, loader_version: 'old',
    game_dir: 'old-worlds', custom_mods: ['a.jar'], disabled_mods: ['b.jar'] }, () => {})
  const version = elements.get('#inst-version')
  assert.equal(version.value, '26.1.2')
  version.value = '1.20.1'
  version.events.change()
  const save = elements.get('#btn-inst-save')
  assert.equal(save.textContent, 'Create Instance')
  elements.get('#auto-memory').checked=true
  await save.events.click()
  assert.equal(values.get('perch.autoMemory.new'),'true')
  assert.equal(saved.id, 'new')
  assert.equal(saved.version, '1.20.1')
  assert.equal(saved.game_dir, null)
  assert.equal(saved.loader_version, null)
  assert.equal(saved.custom_mods.length + saved.disabled_mods.length, 0)
  assert.equal(saved.memory_mb, 4096)
  console.log('Version switch creates an isolated profile')
}
switchVersion()

for (const target of ['1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11', '26.1', '26.1.1', '26.1.2', '26.2', '26.3', '26.4', '26.4.1']) {
  assert.equal(context.hasHud('Fabric', target), true)
  assert.equal(context.hasHud('Vanilla', target), false)
  assert.equal(context.hasHud('Forge', target), false)
}
for (const target of ['1.21.5', '1.21.9-rc1', '1.21.11-pre1', '26.2.1', '26.2-pre1']) {
  assert.equal(context.hasHud('Fabric', target), false)
}
