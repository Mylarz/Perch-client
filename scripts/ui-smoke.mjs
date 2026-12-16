import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

function desktopFixture() {
  const sample = {
    mods: {
      free_camera: false, cps_counter: true, combo_counter: true, reach_display: true,
      fullbright: false, keystrokes_hud: true, fps_tps_display: true,
    },
    keybinds: {
      free_camera: 'key.keyboard.f5', menu: 'key.keyboard.right.shift',
      fullbright: 'key.keyboard.f6', combo_counter_reset: 'key.keyboard.r',
    },
    custom_mods: [], java_args: null, loader_version: null, game_dir: null,
  };
  const data = {
    accounts: [{ username: 'Skyward', uuid: 'demo' }],
    active_account: 'demo',
    instances: [
      { ...sample, id: 'a', name: 'Survival', loader: 'Fabric', version: '26.1.2', memory_mb: 4096 },
      { ...sample, id: 'b', name: 'Creative', loader: 'Vanilla', version: '1.21.11', memory_mb: 2048 },
    ],
    settings: { close_on_launch: true, auto_update: false, discord_rpc: false },
    cosmetics: { capes: {} },
    java_path: null,
  };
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
        case 'cmd_search_modrinth':
          return { hits: [{ project_id: 'sample', title: 'Sample mod' }], total_hits: 1 };
        case 'cmd_get_mod_versions':
          return [{ files: [{ primary: true, filename: 'sample.jar' }] }];
        case 'cmd_download_mod_file':
          return new Promise(resolve => { window.completeDownload = () => resolve('sample.jar'); });
        case 'cmd_update_instance':
          window.savedInstance = args.instance;
          return;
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
    await page.waitForSelector('.sky-art canvas');
    const scene = await page.locator('.sky-art canvas').boundingBox();
    const header = await page.locator('#topbar').boundingBox();
    assert.ok(scene.y >= header.y + header.height, 'Lighthouse extends behind title bar');
    await page.click('#switch-instance');
    await page.waitForSelector('#picker:popover-open');
    assert.equal(await page.locator('.instance-choice small').evaluateAll(nodes =>
      nodes.every(el => el.scrollWidth <= el.clientWidth + 1)), true, 'Instance details clipped');
    await page.keyboard.press('Escape');
    await page.click('#servers');
    await page.waitForSelector('#server-menu');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#server-menu', { state:'hidden' });
    for (const tab of ['home', 'instances', 'mods', 'cosmetics', 'settings']) {
      await page.click('[data-page="' + tab + '"]');
      await page.waitForSelector('#page-' + tab + ' > :first-child');
      await page.screenshot({ path: 'screenshots/' + tab + '-' + width + '.png' });
      const overflow = await page.evaluate(() => ['#topbar', '#content', '.page.active']
        .filter(sel => document.querySelector(sel).scrollWidth > document.querySelector(sel).clientWidth + 1));
      assert.deepEqual(overflow, [], tab + ' horizontal overflow at ' + width);
    }
    await page.click('[data-page="home"]');
    await page.click('#switch-instance');
    await page.click('[data-id="b"]');
    assert.equal(await page.textContent('#game-title'), 'Creative');
    await page.click('#btn-launch');
    await page.waitForSelector('.toast.error');
    assert.equal(await page.evaluate(() => window.launchOptions.instance_id), 'b');
    assert.equal(await page.isEnabled('#btn-launch'), true);
    await page.click('#switch-instance');
    await page.click('#manage-instances');
    await page.click('#inst-edit-b');
    assert.equal(await page.inputValue('#inst-version'), '1.21.11');
    await page.click('#btn-inst-cancel');
    await page.waitForSelector('.modal-overlay', { state: 'detached' });
    await page.fill('#instance-search', '  vANilla  ');
    assert.equal(await page.locator('.instance-card:visible').count(), 1);
    assert.equal(await page.isVisible('#inst-edit-b'), true);
    await page.fill('#instance-search', 'no-match');
    assert.equal(await page.isVisible('#library-empty'), true);
    await page.fill('#instance-search', '');
    assert.equal(await page.locator('.instance-card:visible').count(), 2);
    await page.click('[aria-label="Mods Creative"]');
    assert.equal(await page.inputValue('#mod-instance-select'), 'b');
    assert.equal(await page.isVisible('#tab-installed'), true);
    await page.click('[data-page="instances"]');
    await page.click('[aria-label="Mods Survival"]');
    assert.equal(await page.inputValue('#mod-instance-select'), 'a');
    assert.equal(await page.textContent('#module-count'), '5 of 7 enabled');
    await page.click('label[for="mod-toggle-fullbright"] .toggle-name');
    assert.equal(await page.textContent('#module-count'), '6 of 7 enabled');
    await page.click('#keybind-menu');
    await page.keyboard.press('KeyG');
    assert.equal(await page.textContent('#keybind-menu'), 'G');
    await page.selectOption('#mod-instance-select', 'b');
    assert.equal(await page.isVisible('#btn-save-mods'), false);
    await page.click('#btn-settings');
    await page.click('#add-account');
    await page.waitForSelector('#auth-modal-overlay');
    await page.click('#btn-auth-cancel');
    await page.waitForSelector('#auth-modal-overlay', { state: 'detached' });
    console.log('Passed navigation, layout, instance editing and launch recovery at', width, height);
  }
  // Start the theme preview without the prior simulated failure notification.
  await page.goto(url + '?appearance');
  await page.click('#btn-settings');
  await page.click('[aria-label="Iris"]');
  assert.equal(await page.inputValue('#accent-color'), '#c4afff');
  await page.click('[data-page="home"]');
  await page.screenshot({path:'screenshots/iris.png'});
  await page.click('#btn-settings');
  await page.fill('#accent-color', '#001122');
  await page.fill('#sky-color', '#153627');
  await page.locator('#frost-radius').press('End');
  assert.equal(await page.inputValue('#frost-radius'), '40');
  await page.uncheck('#glass');
  assert.equal(await page.isDisabled('#frost-radius'), true);
  await page.reload();
  await page.waitForSelector('#game-title');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.shelf')).backdropFilter), 'none');
  await page.click('#btn-settings');
  assert.equal(await page.inputValue('#accent-color'), '#001122');
  assert.equal(await page.inputValue('#sky-color'), '#153627');
  await page.check('#glass');
  assert.equal(await page.inputValue('#frost-radius'), '40');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.appearance')).backdropFilter.includes('blur(40px)'));
  await page.click('#reset-theme');
  assert.equal(await page.inputValue('#frost-radius'), '20');
  assert.equal(await page.isChecked('#glass'), true);
  assert.equal(await page.inputValue('#accent-color'), '#8ad9ff');
  await page.goto(url + '?mods');
  await page.click('[data-page="mods"]');
  await page.click('[data-tab="browse"]');
  await page.click('.mod-install-btn');
  await page.waitForFunction(() => !!window.completeDownload);
  await page.selectOption('#mod-instance-select', 'b');
  await page.evaluate(() => window.completeDownload());
  await page.waitForFunction(() => !!window.savedInstance);
  assert.equal(await page.evaluate(() => window.savedInstance.id), 'a');
  assert.deepEqual(await page.evaluate(() => window.savedInstance.custom_mods), ['sample.jar']);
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
