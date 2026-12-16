// Mods Page — Perch modules, Modrinth browser, and installed custom mods
import { invoke } from '@tauri-apps/api/core';
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, navigateTo, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { AppConfig, Instance, ModConfig, KeybindConfig } from '../types';

// ── Module metadata ────────────────────────────────────────────────────────────

const MOD_META: Record<keyof ModConfig, { name: string; desc: string; icon: string }> = {
  free_camera:     { name: 'FreeCamera',      desc: 'Detach camera for free-look without moving your player', icon: 'M3 6h12v12H3zM15 10l6-3v10l-6-3z' },
  cps_counter:     { name: 'CPS Counter',     desc: 'Show left and right clicks per second',          icon: 'M12 2a7 7 0 0 1 7 7v6a7 7 0 0 1-14 0V9a7 7 0 0 1 7-7zM12 2v7M5 10h14' },
  combo_counter:   { name: 'Combo Counter',   desc: 'Show your current hit streak',    icon: 'M14 2 4 14h7l-1 8 10-13h-7z' },
  reach_display:   { name: 'Reach Display',   desc: 'Show distance to blocks and entities',        icon: 'M3 6v12M21 6v12M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3' },
  fullbright:      { name: 'Fullbright',       desc: 'Brighten dark areas',         icon: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1' },
  keystrokes_hud:  { name: 'Keystrokes HUD',  desc: 'Show movement keys and mouse clicks',                    icon: 'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M7 15h10' },
  fps_tps_display: { name: 'FPS/TPS Display', desc: 'Show frame rate and server ticks per second',              icon: 'M2 12h5l3-8 4 16 3-8h5' },
};

const KEYBIND_META: Record<keyof KeybindConfig, { name: string }> = {
  menu:                { name: 'Perch menu' },
  free_camera:         { name: 'Toggle FreeCamera' },
  fullbright:          { name: 'Toggle Fullbright' },
  combo_counter_reset: { name: 'Reset Combo Counter' },
};

// ── State ──────────────────────────────────────────────────────────────────────

let selectedInstanceId: string | null = null;
let activeTab: 'modules' | 'browse' | 'installed' = 'modules';
let searchQuery  = '';
const installingMods = new Set<string>();
const installedFiles = new Map<string, string>();
let pendingWrite = Promise.resolve();

// Serialize changes from this page and target the instance the user started with.
function editMods(original: Instance, change: (latest: Instance) => Instance) {
  const write = pendingWrite.then(async () => {
    const config = await invoke<AppConfig>('cmd_get_config');
    const latest = config.instances.find(i => i.id === original.id);
    if (!latest || latest.loader !== original.loader || latest.version !== original.version) {
      throw new Error('Instance removed or changed. Reopen Mods and try again.');
    }
    await invoke('cmd_update_instance', { instance: change(latest) });
    await reloadConfig();
  });
  pendingWrite = write.catch(() => {});
  return write;
}

// ── Entry point ────────────────────────────────────────────────────────────────

export function openInstanceMods(id: string) {
  const instance = appConfig?.instances.find(i => i.id === id);
  if (!instance) return;
  selectedInstanceId = id;
  activeTab = instance.loader === 'Fabric' && instance.version === '26.1.2' ? 'modules' : 'installed';
  navigateTo('mods');
}

export async function renderModsPage() {
  const container = document.getElementById('page-mods')!;
  const instances = appConfig?.instances ?? [];
  if (!selectedInstanceId || !instances.find(i => i.id === selectedInstanceId)) {
    selectedInstanceId = instances[0]?.id ?? null;
  }

  if (instances.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Mods</h1>
        <div class="page-subtitle">Configure modules, browse Modrinth and manage installed mods.</div>
      </div>
      <div class="empty-state">
        <div class="empty-icon">◈</div>
        <div class="empty-title">No instances found</div>
        <div class="empty-sub">Create one in the Instances tab first.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Mods</h1>
      <div class="page-subtitle">Configure modules, browse Modrinth and manage installed mods.</div>
    </div>

    <!-- Top bar: instance picker + tabs + save -->
    <div class="mods-topbar">
      <div class="select-wrapper" style="min-width:180px">
        <select class="select-field" id="mod-instance-select" aria-label="Instance to configure"></select>
      </div>

      <div class="tab-bar">
        ${(['modules', 'browse', 'installed'] as const).map(t => `
          <button class="tab-btn ${activeTab === t ? 'active' : ''}" data-tab="${t}">
            ${t === 'modules' ? 'Modules' : t === 'browse' ? 'Browse' : 'Installed'}
          </button>`).join('')}
      </div>

      <button class="btn btn-primary" id="btn-save-mods" style="margin-left:auto">Save changes</button>
    </div>

    <!-- Tab panels -->
    <div id="tab-modules"   style="display:${activeTab === 'modules'   ? 'block' : 'none'}"></div>
    <div id="tab-browse"    style="display:${activeTab === 'browse'    ? 'block' : 'none'}"></div>
    <div id="tab-installed" style="display:${activeTab === 'installed' ? 'block' : 'none'}"></div>
  `;

  // Tab switcher
  container.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = (btn as HTMLElement).dataset.tab as typeof activeTab;
      renderModsPage();
    });
  });

  // Populate instance options as text and property values, never HTML.
  const sel = document.getElementById('mod-instance-select') as HTMLSelectElement;
  for (const instance of instances) {
    const option = document.createElement('option');
    option.value = instance.id;
    option.textContent = `${instance.name} · ${instance.version}`;
    option.selected = instance.id === selectedInstanceId;
    sel.appendChild(option);
  }
  sel.addEventListener('change', () => {
    selectedInstanceId = sel.value;
    renderModsPage();
  });

  document.getElementById('btn-save-mods')?.addEventListener('click', saveBlossomMods);

  const inst = getSelectedInstance();
  if (!inst) return;

  const save = document.getElementById('btn-save-mods')!;
  const supported = inst.loader === 'Fabric' && inst.version === '26.1.2';
  save.hidden = activeTab !== 'modules' || !supported;
  if (activeTab === 'modules') {
    if (supported) renderModulesTab(inst);
    else document.getElementById('tab-modules')!.textContent =
      'Perch modules and keybinds require a Fabric 26.1.2 instance.';
  }
  if (activeTab === 'browse')    renderBrowseTab(inst);
  if (activeTab === 'installed') renderInstalledTab(inst);

}

function getSelectedInstance(): Instance | null {
  return appConfig?.instances.find(i => i.id === selectedInstanceId) ?? null;
}

// ── Modules tab ────────────────────────────────────────────────────────────────

function renderModulesTab(inst: Instance) {
  document.getElementById('tab-modules')!.innerHTML = `
    <div class="grid-2" style="gap:20px;align-items:start">
      <div>
        <div class="section-label">Perch modules <span id="module-count" role="status"></span></div>
        <div id="mod-toggles"></div>
      </div>
      <div class="bindings-panel">
        <div class="section-label">Keybinds</div>
        <div id="keybind-editor"></div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:14px">
          Click a binding and press a key. Esc cancels. Saved bindings apply on each Fabric launch.
        </div>
      </div>
    </div>
  `;
  renderToggles(inst.mods);
  const toggles = document.getElementById('mod-toggles')!;
  function updateCount() {
    const count = toggles.querySelectorAll('input:checked').length;
    document.getElementById('module-count')!.textContent = count + ' of ' + Object.keys(MOD_META).length + ' enabled';
  }
  toggles.addEventListener('change', updateCount);
  updateCount();
  renderKeybinds(inst.keybinds);
}

function renderToggles(mods: ModConfig) {
  document.getElementById('mod-toggles')!.innerHTML =
    (Object.keys(MOD_META) as (keyof ModConfig)[]).map(key => {
      const meta = MOD_META[key];
      return `
        <div class="toggle-row">
          <label class="toggle-left" for="mod-toggle-${key}">
            <span class="toggle-icon-wrap" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${meta.icon}"/></svg>
            </span>
            <span class="toggle-info">
              <span class="toggle-name">${meta.name}</span>
              <span class="toggle-desc">${meta.desc}</span>
            </span>
          </label>
          <label class="toggle-switch">
            <input type="checkbox" aria-label="${meta.name}" id="mod-toggle-${key}" ${mods[key] ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>`;
    }).join('');
}

function renderKeybinds(keybinds: KeybindConfig) {
  const editor = document.getElementById('keybind-editor')!;
  editor.replaceChildren();

  (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).forEach(key => {
    const row = document.createElement('div');
    row.className = 'keybind-row';

    const name = document.createElement('span');
    name.className = 'keybind-name';
    name.textContent = KEYBIND_META[key].name;

    const button = document.createElement('button');
    button.className = 'keybind-key';
    button.id = `keybind-${key}`;
    button.setAttribute('aria-label', 'Change key for ' + KEYBIND_META[key].name);
    button.dataset.binding = key;
    button.dataset.value = keybinds[key];
    button.textContent = fmtKey(keybinds[key]);
    button.addEventListener('click', () => startListening(button));

    row.append(name, button);
    editor.appendChild(row);
  });
}

const specialKeys: Record<string, string> = {
  ShiftLeft: 'left.shift', ShiftRight: 'right.shift',
  AltLeft: 'left.alt', AltRight: 'right.alt',
  ControlLeft: 'left.control', ControlRight: 'right.control',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  PageUp: 'page.up', PageDown: 'page.down', CapsLock: 'caps.lock',
  BracketLeft: 'left.bracket', BracketRight: 'right.bracket',
  Backquote: 'grave.accent', Quote: 'apostrophe', Equal: 'equal',
  NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract',
  NumpadMultiply: 'keypad.multiply', NumpadDivide: 'keypad.divide',
  NumpadDecimal: 'keypad.decimal', NumpadEnter: 'keypad.enter',
};

function keyId(code: string): string | null {
  let key = specialKeys[code];
  if (/^(Key[A-Z]|Digit[0-9])$/.test(code)) key = code.slice(-1).toLowerCase();
  if (/^Numpad[0-9]$/.test(code)) key = 'keypad.' + code.slice(-1);
  if (/^(F([1-9]|1[0-9]|2[0-4])|Space|Tab|Enter|Backspace|Insert|Delete|Home|End|Minus|Comma|Period|Slash|Semicolon|Backslash|Pause)$/.test(code)) {
    key = code.toLowerCase();
  }
  return key ? 'key.keyboard.' + key : null;
}

function startListening(btn: HTMLButtonElement) {
  if (btn.classList.contains('listening')) return;
  btn.focus();
  btn.textContent = '[ press key ]';
  btn.classList.add('listening');
  const stop = () => {
    btn.textContent = fmtKey(btn.dataset.value!);
    btn.classList.remove('listening');
    btn.removeEventListener('keydown', capture);
    btn.removeEventListener('blur', stop);
  };
  const capture = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (e.code !== 'Escape') {
      const id = keyId(e.code);
      if (!id) {
        showToast('Unsupported key. Choose another key.', 'error');
        return;
      }
      btn.dataset.value = id;
    }
    stop();
  };
  btn.addEventListener('keydown', capture);
  btn.addEventListener('blur', stop);
}

function fmtKey(id: string) {
  return id.replace('key.keyboard.', '').replaceAll('.', ' ').toUpperCase();
}

async function saveBlossomMods() {
  const inst = getSelectedInstance();
  if (!inst) return;

  const mods: ModConfig = {} as ModConfig;
  (Object.keys(MOD_META) as (keyof ModConfig)[]).forEach(key => {
    const el = document.getElementById(`mod-toggle-${key}`) as HTMLInputElement | null;
    mods[key] = el?.checked ?? inst.mods[key];
  });

  const keybinds: KeybindConfig = {} as KeybindConfig;
  (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).forEach(key => {
    const el = document.getElementById(`keybind-${key}`) as HTMLButtonElement | null;
    keybinds[key] = el?.dataset.value ?? inst.keybinds[key];
  });

  const bindings = Object.values(keybinds);
  if (new Set(bindings).size !== bindings.length) {
    showToast('Choose a different key for each action.', 'error');
    return;
  }

  try {
    await editMods(inst, latest => ({ ...latest, mods, keybinds }));
    showToast('Saved', 'success');
  } catch (e: any) { showToast('Save failed: ' + e, 'error'); }
}

// ── Browse (Modrinth) tab ──────────────────────────────────────────────────────

function renderBrowseTab(inst: Instance) {
  const panel = document.getElementById('tab-browse')!;
  panel.innerHTML = `
    <div style="display:flex;gap:12px;margin-bottom:18px;align-items:center">
      <div class="search-bar" style="flex:1">
        <span class="search-icon">🔍</span>
        <input class="search-input" aria-label="Find mods" id="modrinth-search" type="text"
          placeholder="Search Modrinth for mods…">
      </div>
      <div id="modrinth-version-label" style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);white-space:nowrap"></div>
    </div>

    <div class="mod-grid" id="mod-grid" style="min-height:200px"></div>

    <div id="load-more-row" style="text-align:center;margin-top:20px;display:none">
      <button class="btn btn-secondary" id="btn-load-more">Load more</button>
    </div>
  `;

  const searchInput = document.getElementById('modrinth-search') as HTMLInputElement;
  searchInput.value = searchQuery;
  const versionLabel = document.getElementById('modrinth-version-label');
  if (versionLabel) versionLabel.textContent = `${inst.version} · ${inst.loader}`;
  const grid = document.getElementById('mod-grid');
  const loadMoreRow = document.getElementById('load-more-row');
  const loadMore = document.getElementById('btn-load-more') as HTMLButtonElement | null;
  if (!grid || !loadMoreRow || !loadMore) return;

  let searchOffset = 0;
  let generation = 0;
  let debounce: ReturnType<typeof setTimeout>;

  const startSearch = (delay: number) => {
    clearTimeout(debounce);
    // Invalidate pending results immediately, including during the debounce.
    generation++;
    searchQuery = searchInput.value.trim();
    loadMore.disabled = true;
    loadMoreRow.style.display = 'none';
    if (delay) debounce = setTimeout(() => doSearch(true), delay);
    else void doSearch(true);
  };

  searchInput.addEventListener('input', () => startSearch(350));
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) startSearch(0);
  });
  loadMore.addEventListener('click', () => {
    if (!loadMore.disabled) void doSearch(false);
  });

  const doSearch = async (reset: boolean) => {
    if (!grid.isConnected) return;
    const request = generation;
    const query = searchQuery;
    const isCurrent = () => grid.isConnected && request === generation;
    loadMore.disabled = true;

    if (reset) {
      searchOffset = 0;
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-mono)">
          Searching…
        </div>`;
    }

    const loader = inst.loader === 'Fabric' ? 'fabric' : inst.loader === 'Forge' ? 'forge' : 'vanilla';

    try {
      const result = await invoke<{
        hits: any[];
        total_hits: number;
        offset: number;
        limit: number;
      }>('cmd_search_modrinth', {
        query,
        gameVersion: inst.version,
        loader,
        offset: searchOffset,
      });

      if (!isCurrent()) return;

      if (reset) grid.innerHTML = '';

      if (result.hits.length === 0 && searchOffset === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'grid-column:1/-1;text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-mono)';
        empty.textContent = `No mods found for "${query}" on ${inst.version} ${loader}`;
        grid.replaceChildren(empty);
      } else {
        const installedPaths = new Set((inst.custom_mods ?? []).map(p => p.split(/[\\/]/).pop()));

        result.hits.forEach(hit => {
          grid.appendChild(buildModCard(hit, inst, installedPaths));
        });

        searchOffset += result.hits.length;
      }

      loadMoreRow.style.display = result.hits.length > 0 && searchOffset < result.total_hits ? '' : 'none';
    } catch (e: any) {
      if (!isCurrent()) return;
      if (reset) {
        const error = document.createElement('div');
        error.style.cssText = 'grid-column:1/-1;text-align:center;padding:48px 0;color:var(--error);font-family:var(--font-mono)';
        error.textContent = String(e);
        grid.replaceChildren(error);
      } else {
        showToast('Could not load more mods. Try again.', 'error');
      }
      console.error('Modrinth search error:', e);
    } finally {
      if (isCurrent()) loadMore.disabled = false;
    }
  };

  startSearch(0);
}

function buildModCard(hit: any, inst: Instance, installedPaths: Set<string | undefined>): HTMLElement {
  const projectId = String(hit.project_id ?? '');
  const title = String(hit.title ?? 'Untitled mod');
  const slug = String(hit.slug ?? '');
  const key = inst.id + ':' + projectId;
  const isInstalling = installingMods.has(key);
  const knownFile = installedFiles.get(key);
  const isInstalled = !isInstalling && installedPaths.size > 0 && (
    (knownFile !== undefined && inst.custom_mods.includes(knownFile)) ||
    [...installedPaths].some(path => path && path.toLowerCase().startsWith(slug.toLowerCase() || '__'))
  );

  const downloads = Number.isFinite(Number(hit.downloads)) ? Number(hit.downloads) : 0;
  const dlFormatted = downloads >= 1_000_000
    ? (downloads / 1_000_000).toFixed(1) + 'M'
    : downloads >= 1_000
    ? (downloads / 1_000).toFixed(0) + 'K'
    : String(downloads);

  const card = document.createElement('div');
  card.className = 'mod-card';

  const top = document.createElement('div');
  top.className = 'mod-card-top';
  const iconWrap = document.createElement('div');
  iconWrap.className = 'mod-icon';

  if (typeof hit.icon_url === 'string') {
    try {
      const iconUrl = new URL(hit.icon_url);
      if (iconUrl.protocol === 'https:' && iconUrl.hostname === 'cdn.modrinth.com') {
        const image = document.createElement('img');
        image.src = iconUrl.href;
        image.alt = '';
        image.style.cssText = 'width:100%;height:100%;object-fit:cover';
        image.addEventListener('error', () => image.remove(), { once: true });
        iconWrap.appendChild(image);
      }
    } catch {
      // Ignore malformed remote image URLs.
    }
  }
  if (!iconWrap.childElementCount) iconWrap.textContent = title.charAt(0);

  const meta = document.createElement('div');
  meta.className = 'mod-meta';
  const titleEl = document.createElement('div');
  titleEl.className = 'mod-title';
  titleEl.textContent = title;
  const downloadsEl = document.createElement('div');
  downloadsEl.className = 'mod-dl';
  downloadsEl.textContent = `↓ ${dlFormatted} downloads`;
  meta.append(titleEl, downloadsEl);
  top.append(iconWrap, meta);

  const description = document.createElement('div');
  description.className = 'mod-desc';
  description.textContent = String(hit.description ?? '');

  const footer = document.createElement('div');
  footer.className = 'mod-footer';
  const tags = document.createElement('div');
  tags.className = 'mod-tags';
  const categories = Array.isArray(hit.categories) ? hit.categories.slice(0, 3) : [];
  for (const category of categories) {
    const tag = document.createElement('span');
    tag.className = 'mod-tag';
    tag.textContent = String(category);
    tags.appendChild(tag);
  }

  const button = document.createElement('button');
  button.id = `install-btn-${key}`;
  button.className = isInstalled ? 'mod-install-btn installed' : 'mod-install-btn';
  button.disabled = isInstalling || isInstalled;
  button.textContent = isInstalling ? '⏳ Installing…' : isInstalled ? '✓ Installed' : '↓ Install';
  button.addEventListener('click', () => installMod(hit, inst));

  footer.append(tags, button);
  card.append(top, description, footer);
  return card;
}

async function installMod(hit: any, inst: Instance) {
  const key = inst.id + ':' + hit.project_id;
  if (installingMods.has(key)) return;
  installingMods.add(key);
  let installed = false;
  const btn = document.getElementById(`install-btn-${key}`) as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Fetching…'; }

  try {
    const loader = inst.loader === 'Fabric' ? 'fabric' : inst.loader === 'Forge' ? 'forge' : 'vanilla';

    const versions = await invoke<any[]>('cmd_get_mod_versions', {
      projectId:   hit.project_id,
      gameVersion: inst.version,
      loader,
    });

    if (versions.length === 0) {
      showToast(`No compatible version of ${hit.title} for ${inst.version} ${loader}`, 'error');
      return;
    }

    const bestVersion = versions[0];
    const file = bestVersion.files.find((f: any) => f.primary) ?? bestVersion.files[0];
    if (!file) {
      showToast(`${hit.title}: no downloadable file found`, 'error');
      return;
    }

    if (btn) btn.textContent = '⏳ Downloading…';

    const savedPath = await invoke<string>('cmd_download_mod_file', {
      url:      file.url,
      filename: file.filename,
      sha1:     file.hashes?.sha1 ?? '',
    });

    await editMods(inst, latest => ({
      ...latest,
      custom_mods: [...new Set([...latest.custom_mods, savedPath])],
    }));
    installedFiles.set(key, savedPath);
    installed = true;
    showToast(`${hit.title} installed in ${inst.name}`, 'success');
  } catch (e: any) {
    showToast(`Failed to install ${hit.title}: ${e}`, 'error');
  } finally {
    installingMods.delete(key);
    const current = document.getElementById(`install-btn-${key}`) as HTMLButtonElement | null;
    if (current) {
      current.disabled = installed;
      current.classList.toggle('installed', installed);
      current.textContent = installed ? '✓ Installed' : '↓ Install';
    }
  }
}

// ── Installed tab ──────────────────────────────────────────────────────────────

function renderInstalledTab(inst: Instance) {
  const panel = document.getElementById('tab-installed')!;
  const mods  = inst.custom_mods ?? [];

  panel.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">
      <div class="section-label" style="margin:0">Installed (${mods.length})</div>
      <button class="btn btn-secondary" id="btn-add-jar" style="margin-left:auto">
        + Add .jar from disk
      </button>
    </div>
    ${mods.length === 0 ? `
      <div class="empty-state">
        <div class="empty-icon">◈</div>
        <div class="empty-title">No mods installed</div>
        <div class="empty-sub">Browse Modrinth or add a local .jar file.</div>
      </div>
    ` : `<div id="installed-list"></div>`}
  `;

  if (mods.length > 0) {
    const list = document.getElementById('installed-list')!;
    for (const path of mods) {
      const item = document.createElement('div');
      item.className = 'installed-item';

      const icon = document.createElement('div');
      icon.className = 'installed-icon';
      icon.textContent = '◈';

      const details = document.createElement('div');
      details.style.cssText = 'flex:1;min-width:0';
      const name = document.createElement('div');
      name.style.cssText = 'font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      name.textContent = path.split(/[\\/]/).pop() ?? path;
      const fullPath = document.createElement('div');
      fullPath.style.cssText = 'font-family:var(--font-mono);font-size:10px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      fullPath.textContent = path;
      details.append(name, fullPath);

      const remove = document.createElement('button');
      remove.className = 'btn btn-danger';
      remove.style.flexShrink = '0';
      remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        try {
          await editMods(inst, latest => ({
            ...latest,
            custom_mods: latest.custom_mods.filter(existing => existing !== path),
          }));
          renderModsPage();
          showToast('Mod removed', 'info');
        } catch (error) {
          showToast('Remove failed: ' + error, 'error');
        }
      });

      item.append(icon, details, remove);
      list.appendChild(item);
    }
  }

  document.getElementById('btn-add-jar')?.addEventListener('click', async () => {
    try {
      const result = await openFileDialog({
        title:    'Select Mod JAR(s)',
        filters:  [{ name: 'Mod JAR', extensions: ['jar'] }],
        multiple: true,
      });
      if (!result) return;
      const paths   = Array.isArray(result) ? result : [result];
      await editMods(inst, latest => ({
        ...latest,
        custom_mods: [...new Set([...latest.custom_mods, ...paths])],
      }));
      renderModsPage();
      showToast(`Added ${paths.length} mod(s)`, 'success');
    } catch (e: any) {
      showToast('Failed to add: ' + e, 'error');
    }
  });
}
