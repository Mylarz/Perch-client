import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

function desktopFixture() {
const mods={free_camera:false,cps_counter:true,combo_counter:true,reach_display:true,fullbright:false,keystrokes_hud:true,fps_tps_display:true};
const keybinds={free_camera:'key.keyboard.f5',menu:'key.keyboard.right.shift',fullbright:'key.keyboard.f6',combo_counter_reset:'key.keyboard.r'};
const sample={mods,keybinds,custom_mods:[],java_args:null,loader_version:null,game_dir:null};
const data={accounts:[{username:'Skyward',uuid:'demo'}],active_account:'demo',instances:[{...sample,id:'a',name:'Survival',loader:'Fabric',version:'26.1.2',memory_mb:4096},{...sample,id:'b',name:'Creative',loader:'Vanilla',version:'1.21.11',memory_mb:2048}],settings:{close_on_launch:true,auto_update:false,discord_rpc:false},cosmetics:{capes:{}},java_path:null};
  if (location.hash === '#empty') data.instances = [];
  if (location.hash === '#signedout') data.accounts = [];
  let id = 0;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback: () => ++id,
    async invoke(command, args) {
      switch (command) {
        case 'plugin:event|listen': return ++id;
        case 'cmd_get_config': return structuredClone(data);
        case 'cmd_get_versions': return { versions: [{ type: 'release', id: '26.1.2' }] };
        case 'cmd_get_system_ram': return 16384;
        case 'cmd_launch_game':
          window.launchOptions = args.opts;
          throw new Error('Simulated launch failure');
        case 'cmd_search_modrinth': return { hits: [], total_hits: 0 };
        default: throw new Error('Unexpected desktop command: ' + command);
      }
    },
  };
}

await mkdir('screenshots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => { console.error(e); errors.push(e.message); });
  page.setDefaultTimeout(5000);
  await page.addInitScript(desktopFixture);
  const url = 'http://127.0.0.1:4173/';
  for (const [width, height] of [[1100, 700], [900, 600], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto(url);
    await page.waitForSelector('#game-title');
    await page.evaluate(async () => {
      const image = new Image();
      image.src = '/sunset.webp';
      await image.decode();
    });
    for (const tab of ['home', 'instances', 'mods', 'cosmetics', 'settings']) {
      await page.click('[data-page="' + tab + '"]');
      await page.waitForSelector('#page-' + tab + ' > :first-child');
      await page.screenshot({ path: 'screenshots/' + tab + '-' + width + '.png' });
      const overflow = await page.evaluate(() => ['#topbar', '#content', '.page.active']
        .filter(sel => document.querySelector(sel).scrollWidth > document.querySelector(sel).clientWidth + 1));
      assert.deepEqual(overflow, [], tab + ' horizontal overflow at ' + width);
    }
    await page.click('[data-page="home"]');
    await page.click('[data-id="b"]');
    assert.equal(await page.textContent('#game-title'), 'Creative');
    await page.click('#btn-launch');
    await page.waitForSelector('.toast.error');
    assert.equal(await page.evaluate(() => window.launchOptions.instance_id), 'b');
    assert.equal(await page.isEnabled('#btn-launch'), true);
    await page.click('#manage-instances');
    await page.click('#inst-edit-b');
    assert.equal(await page.inputValue('#inst-version'), '1.21.11');
    await page.click('#btn-inst-cancel');
    console.log('Passed navigation, layout, instance editing and launch recovery at', width, height);
  }
  // Different query strings force a page load before the bridge reads the hash.
  await page.goto(url + '?empty#empty');
  await page.click('#btn-launch');
  await page.waitForSelector('#btn-new-instance');
  await page.goto(url + '?signedout#signedout');
  await page.click('#btn-launch');
  await page.waitForSelector('#auth-modal-overlay');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.httpServer.close();
}
