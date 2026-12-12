// Mods Page — Perch modules, Modrinth browser, and installed custom mods
import { invoke } from '@tauri-apps/api/core';
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import { esc, safeImageUrl } from '../utils/escape';
import type { Instance, ModConfig, KeybindConfig } from '../types';

// ── Module metadata ────────────────────────────────────────────────────────────────────────

const MOD_META: Record<keyof ModConfig, { name: string; desc: string; icon: string }> = {
  free_camera:     { name: 'FreeCamera',      desc: 'Detach camera for free-look without moving your player', icon: '◎' },
  cps_counter:     { name: 'CPS Counter',     desc: 'HUD overlay: clicks per second (L+R separate)',          icon: '⟳' },
  combo_counter:   { name: 'Combo Counter',   desc: 'Tracks consecutive hits — displays your combo streak',    icon: '⚡' },
  reach_display:   { name: 'Reach Display',   desc: 'Real-time exact reach distance to block / entity',        icon: '⬚' },
  fullbright:      { name: 'Fullbright',       desc: 'Gamma override — see everything without torches',         icon: '☀' },
  keystrokes_hud:  { name: 'Keystrokes HUD',  desc: 'WASD + LMB/RMB visualizer on-screen',                    icon: '⌨' },
  fps_tps_display: { name: 'FPS/TPS Display', desc: 'Live FPS and server TPS shown in your HUD',              icon: '◈' },
};

const KEYBIND_META: Record<keyof KeybindConfig, { name: string }> = {
  free_camera:         { name: 'Toggle FreeCamera' },
  fullbright:          { name: 'Toggle Fullbright' },
  combo_counter_reset: { name: 'Reset Combo Counter' },
};

// ── State ──────────────────────────────────────────────────────────────────────────

let selectedInstanceId: string | null = null;
let listeningFor:       string | null = null;
let activeTab: 'modules' | 'browse' | 'installed' = 'modules';
let searchQuery  = '';
let searchOffset = 0;
let searchTotal  = 0;
// Each search gets an id; a response is only used if no newer search has started since.
let searchRequestId = 0;
let installingMods = new Set<string>();

// ── Entry point ─────────────────────────────────────────────────────────────────────────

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
        <div class="page-subtitle">Perch modules · Modrinth browser · installed mods</div>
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
      <div class="page-subtitle">Perch modules · Modrinth browser · installed mods</div>
    </div>

    <!-- Top bar: instance picker + tabs + save -->
    <div class="mods-topbar">
      <div class="select-wrapper" style="min-width:180px">
        <select class="select-field" id="mod-instance-select">
          ${instances.map(i =>
            `<option value="${esc(i.id)}" ${i.id === selectedInstanceId ? 'selected' : ''}>${esc(i.name)} · ${esc(i.version)}</option>`
          ).join('')}
        </select>
      </div>

      <div class="tab-bar">
        ${(['modules', 'browse', 'installed'] as const).map(t => `
          <button class="tab-btn ${activeTab === t ? 'active' : ''}" data-tab="${t}">
            ${t === 'modules' ? 'Modules' : t === 'browse' ? 'Browse' : 'Installed'}
          </button>`).join('')}
      </div>

      <button class="btn btn-primary" id="btn-save-mods" style="margin-left:auto">Save</button>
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

  // Instance switcher
  const sel = document.getElementById('mod-instance-select') as HTMLSelectElement;
  sel.addEventListener('change', () => {
    selectedInstanceId = sel.value;
    searchOffset = 0;
    renderModsPage();
  });

  document.getElementById('btn-save-mods')?.addEventListener('click', saveBlossomMods);

  const inst = getSelectedInstance();
  if (!inst) return;

  if (activeTab === 'modules')   renderModulesTab(inst);
  if (activeTab === 'browse')    renderBrowseTab(inst);
  if (activeTab === 'installed') renderInstalledTab(inst);
}

function getSelectedInstance(): Instance | null {
  return appConfig?.instances.find(i => i.id === selectedInstanceId) ?? null;
}

async function removeCustomMod(path: string) {
  const i = getSelectedInstance();
  if (!i) return;
  const updated: Instance = { ...i, custom_mods: (i.custom_mods ?? []).filter(p => p !== path) };
  try {
    await invoke('cmd_update_instance', { instance: updated });
    await reloadConfig();
    renderModsPage();
    showToast('Mod removed', 'info');
  } catch (e: any) { showToast('Remove failed: ' + e, 'error'); }
}

// ── Modules tab ─────────────────────────────────────────────────────────────────────────

function renderModulesTab(inst: Instance) {
  document.getElementById('tab-modules')!.innerHTML = `
    <div class="grid-2" style="gap:20px;align-items:start">
      <div>
        <div class="section-label">Perch Modules</div>
        <div id="mod-toggles"></div>
      </div>
      <div>
        <div class="section-label">Keybinds</div>
        <div id="keybind-editor"></div>
        <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);margin-top:6px">
          Click a key to rebind, then press any key to assign (Esc cancels).
        </div>
      </div>
    </div>
  `;
  renderToggles(inst.mods);
  renderKeybinds(inst.keybinds);
}

function renderToggles(mods: ModConfig) {
  document.getElementById('mod-toggles')!.innerHTML =
    (Object.keys(MOD_META) as (keyof ModConfig)[]).map(key => {
      const meta = MOD_META[key];
      return `
        <div class="toggle-row">
          <div class="toggle-left">
            <div class="toggle-icon-wrap">${meta.icon}</div>
            <div class="toggle-info">
              <div class="toggle-name">${meta.name}</div>
              <div class="toggle-desc">${meta.desc}</div>
            </div>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="mod-toggle-${key}" ${mods[key] ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>`;
    }).join('');
}

function renderKeybinds(keybinds: KeybindConfig) {
  document.getElementById('keybind-editor')!.innerHTML =
    (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).map(key => `
      <div class="keybind-row">
        <span class="keybind-name">${KEYBIND_META[key].name}</span>
        <button class="keybind-key" id="keybind-${key}" data-binding="${key}" data-value="${esc(keybinds[key])}">
          ${esc(fmtKey(keybinds[key]))}
        </button>
      </div>`).join('');

  (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).forEach(key => {
    document.getElementById(`keybind-${key}`)?.addEventListener('click', function () {
      startListening(key, this as HTMLElement);
    });
  });
}

function startListening(key: string, btn: HTMLElement) {
  if (listeningFor) return;
  listeningFor    = key;
  const previousValue = btn.dataset.value ?? '';
  btn.textContent = '[ press key ]';
  btn.classList.add('listening');
  const handler = (e: KeyboardEvent) => {
    e.preventDefault();
    if (e.key === 'Escape') {
      // Cancel: keep the old binding
      btn.textContent = fmtKey(previousValue);
    } else {
      const id = `key.keyboard.${e.code.toLowerCase().replace('key', '').replace('digit', '')}`;
      btn.dataset.value = id;
      btn.textContent   = fmtKey(id);
    }
    btn.classList.remove('listening');
    listeningFor = null;
    document.removeEventListener('keydown', handler);
  };
  document.addEventListener('keydown', handler);
}

function fmtKey(id: string) {
  return id.replace('key.keyboard.', '').toUpperCase().replace('LEFT', 'L-').replace('RIGHT', 'R-');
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

  try {
    await invoke('cmd_update_instance', { instance: { ...inst, mods, keybinds } });
    await reloadConfig();
    showToast('Saved', 'success');
  } catch (e: any) { showToast('Save failed: ' + e, 'error'); }
}

// ── Browse (Modrinth) tab ────────────────────────────────────────────────────────────────────

function renderBrowseTab(inst: Instance) {
  const panel = document.getElementById('tab-browse')!;
  panel.innerHTML = `
    <div style="display:flex;gap:12px;margin-bottom:18px;align-items:center">
      <div class="search-bar" style="flex:1">
        <input class="search-input" id="modrinth-search" type="text"
          aria-label="Search Modrinth"
          placeholder="Search Modrinth for mods…"
          value="${esc(searchQuery)}">
      </div>
      <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);white-space:nowrap">
        ${esc(inst.version)} · ${esc(inst.loader)}
      </div>
    </div>

    <div class="mod-grid" id="mod-grid" style="min-height:200px"></div>

    <div id="load-more-row" style="text-align:center;margin-top:20px;display:none">
      <button class="btn btn-secondary" id="btn-load-more">Load more</button>
    </div>
  `;

  const searchInput = document.getElementById('modrinth-search') as HTMLInputElement;
  let debounce: ReturnType<typeof setTimeout>;
  searchInput.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      searchQuery  = searchInput.value.trim();
      searchOffset = 0;
      doSearch(inst, true);
    }, 350);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(debounce);
      searchQuery  = searchInput.value.trim();
      searchOffset = 0;
      doSearch(inst, true);
    }
  });

  document.getElementById('btn-load-more')?.addEventListener('click', () => doSearch(inst, false));

  doSearch(inst, true);
}

async function doSearch(inst: Instance, reset: boolean) {
  const grid        = document.getElementById('mod-grid');
  const loadMoreRow = document.getElementById('load-more-row');
  if (!grid) return;

  const requestId = ++searchRequestId;

  if (reset) {
    searchOffset = 0;
    grid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-mono)">
        Searching…
      </div>`;
    if (loadMoreRow) loadMoreRow.style.display = 'none';
  }

  const loader = inst.loader === 'Fabric' ? 'fabric' : inst.loader === 'Forge' ? 'forge' : 'vanilla';

  try {
    const result = await invoke<{
      hits: any[];
      total_hits: number;
      offset: number;
      limit: number;
    }>('cmd_search_modrinth', {
      query:       searchQuery,
      gameVersion: inst.version,
      loader,
      offset:      searchOffset,
    });

    // A newer search started while this one was running: drop this result
    if (requestId !== searchRequestId) return;

    searchTotal = result.total_hits;

    if (reset) grid.innerHTML = '';

    if (result.hits.length === 0 && searchOffset === 0) {
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-mono)">
          No mods found for "${esc(searchQuery)}" on ${esc(inst.version)} ${esc(loader)}
        </div>`;
    } else {
      const installedPaths = new Set((inst.custom_mods ?? []).map(p => p.split(/[\\/]/).pop()));

      result.hits.forEach(hit => {
        grid.insertAdjacentHTML('beforeend', buildModCard(hit, inst, installedPaths));
      });

      searchOffset += result.hits.length;

      // Wire install buttons and hide icons that fail to load
      result.hits.forEach(hit => {
        document.getElementById(`install-btn-${hit.project_id}`)?.addEventListener('click', () => {
          installMod(hit, inst);
        });
      });
      grid.querySelectorAll<HTMLImageElement>('img[data-mod-icon]').forEach(img => {
        img.addEventListener('error', () => { img.style.display = 'none'; }, { once: true });
      });
    }

    if (loadMoreRow) {
      loadMoreRow.style.display = searchOffset < searchTotal ? '' : 'none';
    }
  } catch (e: any) {
    if (requestId !== searchRequestId) return;
    if (reset) {
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:48px 0;color:var(--error);font-family:var(--font-mono)">
          ${esc(String(e))}
        </div>`;
    } else {
      showToast('Could not load more: ' + e, 'error');
    }
    console.error('Modrinth search error:', e);
  }
}

function buildModCard(hit: any, _inst: Instance, installedPaths: Set<string | undefined>): string {
  const isInstalling = installingMods.has(hit.project_id);
  // Detect already-installed mods by comparing the slug with installed file names
  const slug = typeof hit.slug === 'string' ? hit.slug.toLowerCase() : '';
  const isInstalled = !isInstalling && slug !== '' && installedPaths.size > 0 && (
    [...installedPaths].some(p => !!p && p.toLowerCase().startsWith(slug))
  );

  const downloads = Number(hit.downloads) || 0;
  const dlFormatted = downloads >= 1_000_000
    ? (downloads / 1_000_000).toFixed(1) + 'M'
    : downloads >= 1_000
    ? (downloads / 1_000).toFixed(0) + 'K'
    : String(downloads);

  // Remote data: the icon must come from Modrinth's CDN, everything else is escaped.
  const icon = safeImageUrl(hit.icon_url);
  const iconHtml = icon
    ? `<img data-mod-icon src="${esc(icon)}" alt="" style="width:100%;height:100%;object-fit:cover" />`
    : esc(String(hit.title ?? '?').charAt(0));

  const categories = (Array.isArray(hit.categories) ? hit.categories : []).slice(0, 3)
    .map((c: unknown) => `<span class="mod-tag">${esc(c)}</span>`)
    .join('');

  const btnClass = isInstalled ? 'mod-install-btn installed' : 'mod-install-btn';
  const btnText  = isInstalling ? 'Installing…' : isInstalled ? 'Installed' : 'Install';
  const btnDisabled = isInstalling || isInstalled ? 'disabled' : '';

  return `
    <div class="mod-card">
      <div class="mod-card-top">
        <div class="mod-icon">${iconHtml}</div>
        <div class="mod-meta">
          <div class="mod-title">${esc(hit.title)}</div>
          <div class="mod-dl">${esc(dlFormatted)} downloads</div>
        </div>
      </div>
      <div class="mod-desc">${esc(hit.description)}</div>
      <div class="mod-footer">
        <div class="mod-tags">${categories}</div>
        <button id="install-btn-${esc(hit.project_id)}" class="${btnClass}" ${btnDisabled}>
          ${btnText}
        </button>
      </div>
    </div>`;
}

async function installMod(hit: any, inst: Instance) {
  if (installingMods.has(hit.project_id)) return;
  installingMods.add(hit.project_id);

  const btn = document.getElementById(`install-btn-${hit.project_id}`) as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Fetching…'; }

  let success = false;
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

    if (btn) btn.textContent = 'Downloading…';

    const savedPath = await invoke<string>('cmd_download_mod_file', {
      url:      file.url,
      filename: file.filename,
      sha1:     file.hashes?.sha1 ?? '',
    });

    // Always reload before mutating so concurrent installs don't clobber each other
    await reloadConfig();
    const freshInst = getSelectedInstance() ?? inst;
    const alreadyInstalled = (freshInst.custom_mods ?? []).includes(savedPath);
    if (!alreadyInstalled) {
      const updated: Instance = {
        ...freshInst,
        custom_mods: [...(freshInst.custom_mods ?? []), savedPath],
      };
      await invoke('cmd_update_instance', { instance: updated });
      await reloadConfig();
    }

    success = true;
    showToast(`${hit.title} installed!`, 'success');
    if (btn) {
      btn.classList.add('installed');
      btn.textContent = 'Installed';
    }
  } catch (e: any) {
    showToast(`Failed to install ${hit.title}: ${e}`, 'error');
  } finally {
    installingMods.delete(hit.project_id);
    // Every exit path that did not succeed gives the button back
    if (!success && btn) { btn.disabled = false; btn.textContent = 'Install'; }
  }
}

// ── Installed tab ─────────────────────────────────────────────────────────────────────────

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
    list.innerHTML = mods.map(p => {
      const name = p.split(/[\\/]/).pop() ?? p;
      return `
        <div class="installed-item">
          <div class="installed-icon">◈</div>
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name)}</div>
            <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);
              white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p)}</div>
          </div>
          <button class="btn btn-danger" style="flex-shrink:0" data-remove="${esc(p)}">Remove</button>
        </div>`;
    }).join('');

    // No inline handlers: the path is read back from the attribute when clicked
    list.querySelectorAll<HTMLButtonElement>('button[data-remove]').forEach(b => {
      b.addEventListener('click', () => removeCustomMod(b.dataset.remove ?? ''));
    });
  }

  document.getElementById('btn-add-jar')?.addEventListener('click', async () => {
    try {
      const result = await openFileDialog({
        title:    'Select Mod JAR(s)',
        filters:  [{ name: 'Mod JAR', extensions: ['jar'] }],
        multiple: true,
      });
      if (!result) return;
      const paths   = (Array.isArray(result) ? result : [result])
        .filter(p => p.toLowerCase().endsWith('.jar'));
      const current = inst.custom_mods ?? [];
      const fresh   = paths.filter(p => !current.includes(p));
      if (fresh.length === 0) {
        showToast('Those mods are already added', 'info');
        return;
      }
      const updated: Instance = {
        ...inst,
        custom_mods: [...current, ...fresh],
      };
      await invoke('cmd_update_instance', { instance: updated });
      await reloadConfig();
      renderModsPage();
      showToast(`Added ${fresh.length} mod(s)`, 'success');
    } catch (e: any) {
      showToast('Failed to add: ' + e, 'error');
    }
  });
}
