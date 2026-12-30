// Exercise the real home renderer with local sample profiles, without Tauri or network access.
const fs = require('node:fs')
const { stripTypeScriptTypes } = require('node:module')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const read = file => fs.readFileSync(file, 'utf8')
const home = stripTypeScriptTypes(fs.readFileSync('src/hud.ts', 'utf8').replace(/^export /gm, '') + '\n' + read('src/pages/home.ts').replace(/^import .*$/gm, '').replace(/^export /gm, ''))
const page = read('index.html')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + read('src/styles/index.css') + '</style>')
  .replace('<script type="module" src="/src/main.ts"></script>', () => `<script>
    const appConfig = {
      accounts: [{username:'Mylarz', uuid:'a'}],
      instances: ['Survival', 'Creative', 'Vanilla'].map((name,i) => ({
        name, id:String(i), version:'26.1.2', loader:i===2?'Vanilla':'Fabric',
        memory_mb:4096, custom_mods:['a','b','c']
      }))
    }
    function selectModsProfile() {}
    document.querySelector('#account-name').textContent='Mylarz'
    document.querySelector('#account-avatar').textContent='M'
    ${home}
    renderHomePage().then(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect()
      const recovery = document.getElementById('perch-recovery')
      const original = getComputedStyle(recovery).display === 'none'
      document.documentElement.dataset.prefExtras = 'true'
      const expanded = getComputedStyle(recovery).display !== 'none'
      delete document.documentElement.dataset.prefExtras
      const valid = original && expanded && rect('#btn-launch').bottom <= innerHeight - 28 &&
        !document.querySelector('#page-home img,#page-home svg,#topbar img,#topbar svg') &&
        getComputedStyle(document.querySelector('.flight')).backgroundImage === 'none' &&
        document.querySelectorAll('#quick-list button').length === 3 &&
        rect('.top-tabs').right <= rect('.topbar-right').left &&
        rect('.quick-profiles').right <= rect('.play-content').left &&
        rect('#btn-launch').width >= 420 &&
        document.querySelector('#btn-launch').textContent === 'Play'
      parent.postMessage(valid ? 'passed' : 'failed', '*')
    })
  </script>`)
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'perch-preview-'))
const html = path.join(dir,'index.html')
fs.writeFileSync(path.join(dir,'play.html'),page)
fs.mkdirSync('previews',{recursive:true})
for (const [w,h] of [[900,600],[1100,700],[1536,975]]) {
  fs.writeFileSync(html, `<style>body{margin:0}iframe{border:0}</style>
    <script>onmessage=e=>document.body.dataset.layout=e.data</script>
    <iframe src="play.html" width="${w}" height="${h}"></iframe>`)
  const args = ['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
    '--no-default-browser-check','--user-data-dir='+dir+'/profile','--window-size='+w+','+h,
    '--virtual-time-budget=1000',pathToFileURL(html).href]
  const chrome = process.env.CHROME || 'google-chrome'
  const run = option => execFileSync(chrome,[option,...args],{encoding:'utf8',timeout:30000})
  run('--screenshot='+path.resolve('previews/play-'+w+'.png'))
  if (!run('--dump-dom').includes('data-layout="passed"')) throw Error('Play layout failed at '+w+'x'+h)
  console.log('Play layout passed at '+w+'x'+h)
}
