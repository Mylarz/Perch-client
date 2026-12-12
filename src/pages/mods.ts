// Mods Page — Blossom modules, Modrinth browser, and installed custom mods
import { invoke } from '@tauri-apps/api/core';
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, ModConfig, KeybindConfig } from '../types';

// ── Module metadata ────────────────────────────────────────────────────────────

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

// ── State ──────────────────────────────────────────────────────────────────────

let selectedInstanceId: string | null = null;
let listeningFor:       string | null = null;
let activeTab: 'modules' | 'browse' | 'installed' = 'modules';
let searchQuery  = '';
let searchOffset = 0;
let searchTotal  = 0;
let searchLoading = false;
let searchRequestId = 0;
let modsRenderId = 0;
let installingMods = new Set<string>();

// ── Entry point ────────────────────────────────────────────────────────────────

export async function renderModsPage() {
  modsRenderId += 1;
  searchRequestId += 1;
  searchLoading = false;
  const container = document.getElementById('page-mods')!;
  const instances = appConfig?.instances ?? [];
  if (!selectedInstanceId || !instances.find(i => i.id === selectedInstanceId)) {
    selectedInstanceId = instances[0]?.id ?? null;
  }

  if (instances.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Mods</h1>
        <div class="page-subtitle">Blossom modules · Modrinth browser · installed mods</div>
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
      <div class="page-subtitle">Blossom modules · Modrinth browser · installed mods</div>
    </div>

    <!-- Top bar: instance picker + tabs + save -->
    <div class="mods-topbar">
      <div class="select-wrapper" style="min-width:180px">
        <select class="select-field" id="mod-instance-select"></select>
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

// ── Modules tab ────────────────────────────────────────────────────────────────

function renderModulesTab(inst: Instance) {
  document.getElementById('tab-modules')!.innerHTML = `
    <div class="grid-2" style="gap:20px;align-items:start">
      <div>
        <div class="section-label">Blossom Modules</div>
        <div id="mod-toggles"></div>
      </div>
      <div>
        <div class="section-label">Keybinds</div>
        <div id="keybind-editor"></div>
        <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);margin-top:6px">
          Click a key to rebind, then press any key to assign.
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
    button.dataset.binding = key;
    button.dataset.value = keybinds[key];
    button.textContent = fmtKey(keybinds[key]);
    button.addEventListener('click', () => startListening(key, button));

    row.append(name, button);
    editor.appendChild(row);
  });
}

function startListening(key: string, btn: HTMLElement) {
  if (listeningFor) return;
  listeningFor    = key;
  btn.textContent = '[ press key ]';
  btn.classList.add('listening');
  const handler = (e: KeyboardEvent) => {
    e.preventDefault();
    const id = `key.keyboard.${e.code.toLowerCase().replace('key', '').replace('digit', '')}`;
    btn.dataset.value = id;
    btn.textContent   = fmtKey(id);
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

// ── Browse (Modrinth) tab ──────────────────────────────────────────────────────

function renderBrowseTab(inst: Instance) {
  const panel = document.getElementById('tab-browse')!;
  panel.innerHTML = `
    <div style="display:flex;gap:12px;margin-bottom:18px;align-items:center">
      <div class="search-bar" style="flex:1">
        <span class="search-icon">🔍</span>
        <input class="search-input" id="modrinth-search" type="text"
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
  const requestId = ++searchRequestId;
  const renderId = modsRenderId;
  if (reset) searchOffset = 0;

  const grid = document.getElementById('mod-grid');
  const loadMoreRow = document.getElementById('load-more-row');
  if (!grid) {
    if (requestId === searchRequestId && renderId === modsRenderId) {
      searchLoading = false;
    }
    return;
  }

  searchLoading = true;
  const queryAtRequest = searchQuery;
  const offsetAtRequest = searchOffset;
  const loader = inst.loader === 'Fabric' ? 'fabric' : inst.loader === 'Forge' ? 'forge' : 'vanilla';

  if (reset) {
    grid.replaceChildren();
    const searching = document.createElement('div');
    searching.style.cssText = 'grid-column:1/-1;text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-mono)';
    searching.textContent = 'Searching…';
    grid.appendChild(searching);
    if (loadMoreRow) loadMoreRow.style.display = 'none';
  }

  try {
    const result = await invoke<{
      hits: any[];
      total_hits: number;
      offset: number;
      limit: number;
    }>('cmd_search_modrinth', {
      query: queryAtRequest,
      gameVersion: inst.version,
      loader,
      offset: offsetAtRequest,
    });

    if (requestId !== searchRequestId || renderId !== modsRenderId) return;

    searchTotal = result.total_hits;
    if (reset) grid.replaceChildren();

    if (result.hits.length === 0 && offsetAtRequest === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'grid-column:1/-1;text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-mono)';
      empty.textContent = `No mods found for "${queryAtRequest}" on ${inst.version} ${loader}`;
      grid.replaceChildren(empty);
    } else {
      const installedPaths = new Set((inst.custom_mods ?? []).map(path => path.split(/[\\/]/).pop()));
      result.hits.forEach(hit => grid.appendChild(buildModCard(hit, inst, installedPaths)));
      searchOffset = offsetAtRequest + result.hits.length;
    }

    if (loadMoreRow) {
      loadMoreRow.style.display = searchOffset < searchTotal ? '' : 'none';
    }
  } catch (error) {
    if (requestId === searchRequestId && renderId === modsRenderId && reset) {
      const errorElement = document.createElement('div');
      errorElement.style.cssText = 'grid-column:1/-1;text-align:center;padding:48px 0;color:var(--error);font-family:var(--font-mono)';
      errorElement.textContent = String(error);
      grid.replaceChildren(errorElement);
    }
    if (requestId === searchRequestId) {
      console.error('Modrinth search error:', error);
    }
  } finally {
    if (requestId === searchRequestId && renderId === modsRenderId) {
      searchLoading = false;
    }
  }
}

function buildModCard(hit: any, inst: Instance, installedPaths: Set<string | undefined>): HTMLElement {
  const projectId = String(hit.project_id ?? '');
  const title = String(hit.title ?? 'Untitled mod');
  const slug = String(hit.slug ?? '');
  const isInstalling = installingMods.has(projectId);
  const isInstalled = !isInstalling && installedPaths.size > 0 && (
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
  button.id = `install-btn-${projectId}`;
  button.className = isInstalled ? 'mod-install-btn installed' : 'mod-install-btn';
  button.disabled = isInstalling || isInstalled;
  button.textContent = isInstalling ? '⏳ Installing…' : isInstalled ? '✓ Installed' : '↓ Install';
  button.addEventListener('click', () => installMod(hit, inst));

  footer.append(tags, button);
  card.append(top, description, footer);
  return card;
}

type ModrinthInstallVersion = {
  id: string;
  name?: string;
  game_versions: string[];
  loaders: string[];
  files: Array<{
    url: string;
    filename: string;
    primary: boolean;
    hashes?: { sha1?: string };
  }>;
  dependencies?: Array<{
    version_id?: string | null;
    project_id?: string | null;
    dependency_type?: string | null;
  }>;
};

type ModrinthInstallFile = {
  file: ModrinthInstallVersion['files'][number];
  projectId: string;
  versionId: string;
};

async function collectRequiredModFiles(
  version: ModrinthInstallVersion,
  projectKey: string,
  inst: Instance,
  loader: string,
  visited: Set<string>,
  output: ModrinthInstallFile[],
): Promise<void> {
  const key = projectKey || version.id;
  if (visited.has(key)) return;
  if (visited.size >= 32) {
    throw new Error('This mod requires too many dependencies to install safely.');
  }
  visited.add(key);

  for (const dependency of version.dependencies ?? []) {
    if (dependency.dependency_type !== 'required') continue;

    const pinnedVersionId = dependency.version_id ?? '';
    const dependencyProjectId = dependency.project_id ?? '';
    let dependencyVersion: ModrinthInstallVersion;
    let dependencyKey: string;

    if (pinnedVersionId) {
      dependencyVersion = await invoke<ModrinthInstallVersion>('cmd_get_modrinth_version', {
        versionId: pinnedVersionId,
      });
      dependencyKey = pinnedVersionId;
      if (
        !dependencyVersion.game_versions?.includes(inst.version)
        || !dependencyVersion.loaders?.includes(loader)
      ) {
        throw new Error(`Required dependency ${dependencyVersion.name ?? pinnedVersionId} is incompatible with ${inst.version} ${loader}.`);
      }
    } else if (dependencyProjectId) {
      const versions = await invoke<ModrinthInstallVersion[]>('cmd_get_mod_versions', {
        projectId: dependencyProjectId,
        gameVersion: inst.version,
        loader,
      });
      if (versions.length === 0) {
        throw new Error(`A required dependency (${dependencyProjectId}) has no compatible version.`);
      }
      dependencyVersion = versions[0];
      dependencyKey = dependencyProjectId;
    } else {
      throw new Error('A required Modrinth dependency has no project or version ID.');
    }

    await collectRequiredModFiles(
      dependencyVersion,
      dependencyKey,
      inst,
      loader,
      visited,
      output,
    );
  }

  const file = version.files.find(candidate => candidate.primary) ?? version.files[0];
  if (!file) {
    throw new Error(`No downloadable file found for ${version.name ?? version.id}.`);
  }
  output.push({ file, projectId: projectKey, versionId: version.id });
}

async function installMod(hit: any, inst: Instance) {
  const projectId = String(hit.project_id ?? '');
  if (!projectId || installingMods.has(projectId)) return;
  installingMods.add(projectId);
  let installed = false;

  const btn = document.getElementById(`install-btn-${projectId}`) as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Fetching…'; }

  try {
    const loader = inst.loader === 'Fabric' ? 'fabric' : inst.loader === 'Forge' ? 'forge' : 'vanilla';
    const versions = await invoke<ModrinthInstallVersion[]>('cmd_get_mod_versions', {
      projectId,
      gameVersion: inst.version,
      loader,
    });

    if (versions.length === 0) {
      showToast(`No compatible version of ${hit.title} for ${inst.version} ${loader}`, 'error');
      return;
    }

    const filesToInstall: ModrinthInstallFile[] = [];
    await collectRequiredModFiles(
      versions[0],
      projectId,
      inst,
      loader,
      new Set<string>(),
      filesToInstall,
    );

    const savedPaths: string[] = [];
    for (let index = 0; index < filesToInstall.length; index += 1) {
      const entry = filesToInstall[index];
      if (btn) {
        btn.textContent = `⏳ Downloading ${index + 1}/${filesToInstall.length}…`;
      }
      const savedPath = await invoke<string>('cmd_download_mod_file', {
        url: entry.file.url,
        filename: entry.file.filename,
        sha1: entry.file.hashes?.sha1 ?? '',
      });
      savedPaths.push(savedPath);
    }

    // Reload before mutation so concurrent installs do not overwrite newer config.
    await reloadConfig();
    const freshInst = appConfig?.instances.find(candidate => candidate.id === inst.id);
    if (!freshInst) {
      throw new Error('The target instance no longer exists.');
    }

    const mergedPaths = [...new Set([...(freshInst.custom_mods ?? []), ...savedPaths])];
    if (mergedPaths.length !== (freshInst.custom_mods ?? []).length) {
      await invoke('cmd_update_instance', {
        instance: { ...freshInst, custom_mods: mergedPaths },
      });
      await reloadConfig();
    }

    installed = true;
    const dependencyCount = Math.max(0, filesToInstall.length - 1);
    showToast(
      dependencyCount > 0
        ? `${hit.title} and ${dependencyCount} required dependenc${dependencyCount === 1 ? 'y' : 'ies'} installed!`
        : `${hit.title} installed!`,
      'success',
    );
    if (btn) {
      btn.disabled = true;
      btn.classList.add('installed');
      btn.textContent = '✓ Installed';
    }
  } catch (error) {
    showToast(`Failed to install ${hit.title}: ${error}`, 'error');
  } finally {
    installingMods.delete(projectId);
    if (!installed && btn?.isConnected) {
      btn.disabled = false;
      btn.classList.remove('installed');
      btn.textContent = '↓ Install';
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
        const current = getSelectedInstance();
        if (!current) return;
        const updated: Instance = {
          ...current,
          custom_mods: (current.custom_mods ?? []).filter(existing => existing !== path),
        };
        try {
          await invoke('cmd_update_instance', { instance: updated });
          await reloadConfig();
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
      const current = inst.custom_mods ?? [];
      const updated: Instance = {
        ...inst,
        custom_mods: [...current, ...paths.filter(p => !current.includes(p))],
      };
      await invoke('cmd_update_instance', { instance: updated });
      await reloadConfig();
      renderModsPage();
      showToast(`Added ${paths.length} mod(s)`, 'success');
    } catch (e: any) {
      showToast('Failed to add: ' + e, 'error');
    }
  });
}
