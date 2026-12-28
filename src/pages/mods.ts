import {archive,readPack} from '../pack';
import { compareRuns, historyReport } from '../benchmarks';
import { modWarnings, presets, targets, backends, heapGuide, suggestedPreset, actionLabel, readPerformance, hasHud, hudRequirement } from '../hud';
// Mods Page — Perch modules, Modrinth browser, and installed custom mods
import { invoke } from '@tauri-apps/api/core';
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, ModConfig, KeybindConfig } from '../types';

// ── Module metadata ────────────────────────────────────────────────────────────

const MOD_META: Record<keyof ModConfig, { name: string; desc: string; icon: string }> = {
  free_camera:     { name: 'FreeCamera',      desc: 'Private singleplayer only. Assign a key other than F5.', icon: '◎' },
  cps_counter:     { name: 'CPS Counter',     desc: 'HUD overlay: clicks per second (L+R separate)',          icon: '⟳' },
  combo_counter:   { name: 'Combo Counter',   desc: 'Tracks consecutive hits — displays your combo streak',    icon: '⚡' },
  reach_display:   { name: 'Reach Display',   desc: 'Private singleplayer only. Shows observed target distance.',        icon: '⬚' },
  fullbright:      { name: 'Fullbright',       desc: 'Maximum vanilla brightness in private singleplayer.',         icon: '☀' },
  keystrokes_hud:  { name: 'Keystrokes HUD',  desc: 'WASD + LMB/RMB visualizer on-screen',                    icon: '⌨' },
  fps_tps_display: { name: 'FPS/TPS Display', desc: 'Live FPS and server TPS shown in your HUD',              icon: '◈' },
};

const KEYBIND_META: Record<keyof KeybindConfig, { name: string }> = {
  menu:                { name: 'Perch menu' },
  free_camera:         { name: 'Toggle FreeCamera' },
  fullbright:          { name: 'Toggle Fullbright' },
  combo_counter_reset: { name: 'Reset Combo Counter' },
};

// ── State ──────────────────────────────────────────────────────────────────────

let selectedInstanceId: string | null = null;
let activeTab: 'modules' | 'browse' | 'installed' | 'performance' = 'modules';
let searchQuery  = '';
let installingMods = new Set<string>();

// ── Entry point ────────────────────────────────────────────────────────────────

export function selectModsProfile(id: string, tab: typeof activeTab = 'browse') {
  selectedInstanceId = id;
  activeTab = tab;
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
        <select class="select-field" id="mod-instance-select"></select>
      </div>

      <div class="tab-bar">
        ${(['modules', 'browse', 'installed', 'performance'] as const).map(t => `
          <button class="tab-btn ${activeTab === t ? 'active' : ''}" data-tab="${t}">
            ${t === 'modules' ? 'Modules' : t === 'browse' ? 'Browse' : t === 'performance' ? 'Performance' : 'Installed'}
          </button>`).join('')}
      </div>

      <button class="btn btn-primary" id="btn-save-mods" style="margin-left:auto">Save</button>
    </div>

    <!-- Tab panels -->
    <div id="tab-performance"></div>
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

  document.getElementById('btn-save-mods')?.addEventListener('click', savePerchMods);

  const inst = getSelectedInstance();
  if (!inst) return;

  const supported = hasHud(inst.loader, inst.version);
  document.getElementById('btn-save-mods')!.hidden = activeTab !== 'modules' || !supported;
  if (activeTab === 'modules') {
    if (supported) renderModulesTab(inst);
    else document.getElementById('tab-modules')!.textContent = hudRequirement;
  }
  if (activeTab === 'browse')    renderBrowseTab(inst);
  if (activeTab === 'installed') renderInstalledTab(inst);
  if (activeTab === 'performance') renderPerformance(inst);

}

function getSelectedInstance(): Instance | null {
  return appConfig?.instances.find(i => i.id === selectedInstanceId) ?? null;
}

// ── Modules tab ────────────────────────────────────────────────────────────────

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
          Click a binding and press a key. Delete clears it. Esc cancels. Saved bindings apply on each Fabric launch.
        </div>
      </div>
    </div>
  `;
  renderToggles(inst.mods);
  const find=document.createElement('input');
  find.type='search';find.className='select-field launcher-extra';find.placeholder='Search module settings';
  find.setAttribute('aria-label',find.placeholder);
  const toggles=document.getElementById('mod-toggles')!;
  find.oninput=()=>toggles.querySelectorAll<HTMLElement>('.toggle-row').forEach(row=>{
    row.style.display=(row.textContent||'').toLowerCase().includes(find.value.toLowerCase().trim())?'':'none';
  });
  toggles.before(find);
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
    button.dataset.value = key==='free_camera' && keybinds[key]==='key.keyboard.f5' ? 'key.keyboard.unknown' : keybinds[key];
    button.textContent = fmtKey(button.dataset.value);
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
      const id = e.code === 'Delete' ? 'key.keyboard.unknown' : keyId(e.code);
      if(btn.dataset.binding==='free_camera' && id==='key.keyboard.f5'){
        showToast('F5 is reserved for Minecraft perspective. Choose another key.', 'error');
        return;
      }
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
  if (id === 'key.keyboard.unknown') return 'Unassigned';
  return id.replace('key.keyboard.', '').replaceAll('.', ' ').toUpperCase();
}

async function savePerchMods() {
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
    await invoke('cmd_update_instance', { instance: { ...inst, mods, keybinds }, expected: inst });
    await reloadConfig();
    showToast('Saved', 'success');
  } catch (e: any) { showToast('Save failed: ' + e, 'error'); }
}

// ── Browse (Modrinth) tab ──────────────────────────────────────────────────────

type Hit = { license?: string; project_id: string; title: string; description: string; downloads: number; icon_url?: string };
function licenseLabel(value?: string) {
  return typeof value === 'string' && value.trim() ? value.slice(0, 80) : 'Check project terms';
}

type Build = {
  project_license?: string;
  id: string; date_published: string; version_type: string;
  version_number: string; game_versions: string[]; loaders: string[];
  files: { primary: boolean; filename: string; url: string; size:number; hashes: { sha1: string; sha512:string } }[];
  dependencies: { dependency_type: string; project_id?: string; version_id?: string }[];
};
let category = '';
let ordering = 'relevance';
let searchGeneration = 0;
let mutating = Promise.resolve();
const categories = ['optimization','utility','adventure','decoration','equipment','library','storage','technology','worldgen'];

function action(text: string, fn: () => void) {
  const b = document.createElement('button');
  b.className = 'get-mod';
  b.textContent = text;
  b.onclick = fn;
  return b;
}

const HOTWIRE = '6CCeZxnF';

function hotwireSource(inst: Instance) {
  return inst.custom_mods.find(path => {
    const item = receipt(path);
    if (item) return item.project === HOTWIRE;
    return /^(?:irene)?hotwire(?:[-_.+ ].*)?\.jar$/i.test(path.split(/[\\/]/).pop() || '');
  });
}

function hotwireLink() {
  return action(actionLabel('View on Modrinth'), async () => {
    try { await invoke('cmd_open_hotwire_page'); }
    catch { showToast('Open https://modrinth.com/mod/irenehotwire/versions in your browser.', 'error'); }
  });
}

function hotwireCard(inst: Instance) {
  const row = document.createElement('article');
  row.className = 'listing-row';
  const copy = document.createElement('div');
  copy.className = 'result-copy';
  const title = document.createElement('strong');
  const help = document.createElement('p');
  const status = document.createElement('small');
  const path = hotwireSource(inst);
  title.textContent = 'Hotwire';
  help.textContent = path
    ? 'Manage compatible mods in game. Download updates directly from the author.'
    : 'Download a matching Fabric JAR from Modrinth, then use Installed → Add JAR from disk. Restart Minecraft.';
  status.textContent = path && inst.disabled_mods?.includes(path) ? 'Disabled in this profile'
    : !hasHud(inst.loader, inst.version) ? 'Perch in-game controls unavailable on this version'
    : path ? 'JAR selected · Right Shift → Hotwire when loaded'
    : 'Optional · Check Minecraft ' + inst.version + ' compatibility on Modrinth';
  copy.append(title, help, status);
  row.append(copy, hotwireLink());
  return row;
}

function renderBrowseTab(inst: Instance) {
  const panel = document.getElementById('tab-browse')!;
  if (inst.loader !== 'Fabric') {
    panel.textContent = 'Select a Fabric profile to install mods.';
    return;
  }
  panel.innerHTML = `
    <div class="browse-tools">
      <input type="search" aria-label="Search Modrinth" placeholder="Search Modrinth…" />
      <select aria-label="Category"><option value="">All categories</option></select>
      <select aria-label="Sort"><option value="relevance">Relevance</option><option value="downloads">Downloads</option><option value="updated">Recently updated</option><option value="newest">Newest</option></select>
    </div>
    <div class="result-info"><span role="status"></span><span class="target"></span></div>
    <div class="catalog-list"></div><div class="catalog-end"></div>`;
  const input = panel.querySelector('input')!;
  const selects = panel.querySelectorAll('select');
  const status = panel.querySelector<HTMLElement>('[role="status"]')!;
  const list = panel.querySelector<HTMLElement>('.catalog-list')!;
  const end = panel.querySelector<HTMLElement>('.catalog-end')!;
  panel.querySelector('.target')!.textContent = inst.loader + ' · ' + inst.version;
  categories.forEach(c => selects[0].add(new Option(c[0].toUpperCase()+c.slice(1),c)));
  selects[0].value = category;
  selects[1].value = ordering;
  input.value = searchQuery;
  panel.querySelector('.result-info')?.append(action(actionLabel('Find Replay Mod'),()=>{
    category='';selects[0].value='';input.value='Replay Mod';search();
  }));
  let timer: ReturnType<typeof setTimeout>;
  async function search(offset = 0) {
    clearTimeout(timer);
    if (!panel.closest('.page.active') || !panel.isConnected) return;
    const generation = ++searchGeneration;
    searchQuery = input.value.trim();
    if (!offset) list.replaceChildren();
    end.replaceChildren();
    status.textContent = 'Searching Modrinth…';
    try {
      const result = await invoke<{ hits: Hit[]; total_hits: number }>('cmd_search_modrinth', {
        query: searchQuery, gameVersion: inst.version, loader: inst.loader.toLowerCase(), offset, category, ordering,
      });
      if (generation !== searchGeneration || !panel.isConnected || !panel.closest('.page.active')) return;
      const current = appConfig?.instances.find(p => p.id === inst.id);
      if (!current || current.loader !== inst.loader || current.version !== inst.version)
        throw new Error('Profile changed. Reopen Mods.');
      const installed = installedProjects(current);
      list.append(...result.hits.map(hit => buildRow(hit, current, installed)));
      const next = offset + result.hits.length;
      status.textContent = result.total_hits ? result.total_hits.toLocaleString() + ' matches' : 'No matches. Try another category or search.';
      if (next < result.total_hits && result.hits.length) end.append(action(actionLabel('Load more'), () => search(next)));
    } catch (e) {
      if (generation !== searchGeneration || !panel.isConnected || !panel.closest('.page.active')) return;
      status.textContent = 'Modrinth search failed. ' + String(e);
      end.append(action(actionLabel('Retry'), () => search(offset)));
    }
  }
  input.oninput = () => {
    ++searchGeneration;
    end.replaceChildren();
    clearTimeout(timer);
    timer = setTimeout(() => search(), 280);
  };
  input.onkeydown = e => { if (e.key === 'Enter') search(); };
  selects[0].onchange = () => { category = selects[0].value; search(); };
  selects[1].onchange = () => { ordering = selects[1].value; search(); };
  search();
}

// Scope the index to a single render so a completed install is visible on the next page.
function installedProjects(inst: Instance) {
  const projects = new Map<string, string>();
  for (const path of inst.custom_mods) {
    const item = receipt(path);
    if (item && !projects.has(item.project)) projects.set(item.project, path);
  }
  return projects;
}

function buildRow(hit: Hit, inst: Instance, installed: ReadonlyMap<string, string>) {
  if (hit.project_id === HOTWIRE) return hotwireCard(inst);
  const row = document.createElement('article');
  row.className = 'listing-row';
  row.innerHTML = '<div class="mod-art"></div><div class="result-copy"><strong></strong><p></p><small></small></div>';
  const art = row.querySelector<HTMLElement>('.mod-art')!;
  art.textContent = hit.title.slice(0,1);
  if (hit.icon_url?.startsWith('https://cdn.modrinth.com/')) {
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => { art.textContent = hit.title.slice(0,1); };
    img.src = hit.icon_url;
    art.replaceChildren(img);
  }
  row.querySelector('strong')!.textContent = hit.title;
  row.querySelector('p')!.textContent = hit.description;
  row.querySelector('small')!.textContent = hit.downloads.toLocaleString() + ' downloads · License · ' + licenseLabel(hit.license);
  const get = action(actionLabel('Install'), async () => {
    get.disabled = true;
    get.textContent = 'Checking…';
    try {
      const current = appConfig?.instances.find(p => p.id === inst.id);
      if (!current || current.loader !== inst.loader || current.version !== inst.version)
        throw new Error('Profile changed. Reopen Mods.');
      const build = await latestStable(current, hit.project_id);
      if (!row.isConnected) return;
      get.textContent = 'Installing…';
      if (!await applyPlan(current, hit.project_id, build)) {
        get.textContent = actionLabel('Install');
        get.disabled = false;
        return;
      }
      get.textContent = 'Installed';
      showToast(hit.title + ' ' + build.version_number + ' added to ' + inst.name, 'success');
    } catch (e) {
      get.disabled = false;
      get.textContent = actionLabel('Retry');
      showToast(String(e), 'error');
    }
  });
  if (installed.has(hit.project_id)) {
    get.disabled = true;
    get.textContent = 'Installed';
    get.title = 'Change versions in Edit Instance';
  }
  row.append(get);
  return row;
}

function rollbackKey(inst:Instance, project:string) {
  return 'perch.rollback.'+inst.id+'.'+inst.version+'.'+project;
}

function rememberVersions(inst:Instance, results:Map<string,Receipt>) {
  const versions = new Map([...results.values()].map(item=>[item.project,item.version]));
  for (const path of inst.custom_mods) {
    const old = receipt(path);
    if (!old || !versions.has(old.project) || versions.get(old.project)===old.version) continue;
    try { localStorage.setItem(rollbackKey(inst,old.project),old.version); }
    catch { showToast('Previous mod version unavailable.', 'info'); }
  }
}

function remember(receipts?: Map<string, Receipt>) {
  receipts?.forEach((item, path) => {
    try { localStorage.setItem('perch.mod.' + path, JSON.stringify(item)); }
    catch { showToast('Installed. Local update history unavailable.', 'info'); }
  });
}

function mutateMods(inst: Instance, change: (paths: string[], current: Instance) => string[], toggle?: string, receipts?: Map<string, Receipt>) {
  const task = mutating.then(async () => {
    const config = await invoke<{instances: Instance[]}>('cmd_get_config');
    const fresh = config.instances.find(p => p.id === inst.id);
    if (!fresh || fresh.version !== inst.version || fresh.loader !== inst.loader)
      throw new Error('Profile changed. Reopen Mods and select a compatible version.');
    const paths = [...new Set(change(fresh.custom_mods ?? [], fresh))];
    const disabled = new Set((fresh.disabled_mods ?? []).filter(p => paths.includes(p)));
    if (toggle && paths.includes(toggle)) {
      if (disabled.has(toggle)) disabled.delete(toggle);
      else disabled.add(toggle);
    }
    receipts?.forEach((_, path) => disabled.delete(path));
    await invoke('cmd_update_instance', {instance: {...fresh, custom_mods: paths, disabled_mods: [...disabled]}, expected: fresh});
    if (receipts) rememberVersions(fresh,receipts);
    remember(receipts);
    await reloadConfig();
  });
  mutating = task.catch(() => {});
  return task;
}

type Receipt = { games?:string[], dependencies?:Build['dependencies'], license?: string; project: string; version: string; filename: string; published: string };
type Plan = Map<string, Build>;

function receipt(path: string): Receipt | null {
  try {
    const item = JSON.parse(localStorage.getItem('perch.mod.' + path) || 'null');
    if (item && typeof item.filename === 'string' && typeof item.project === 'string' &&
        /^[A-Za-z0-9_-]{1,128}$/.test(item.project)) return item;
  } catch { /* A missing display record does not disable a local mod. */ }
  return null;
}

function primary(build: Build) {
  return build.files.find(f => f.primary) ?? build.files[0];
}

async function compatible(inst: Instance, project: string) {
  if (project === HOTWIRE || project.toLowerCase() === 'irenehotwire')
    throw new Error('Hotwire requires a manual installation from Modrinth.');
  const loader = inst.loader.toLowerCase();
  const builds = await invoke<Build[]>('cmd_get_mod_versions', {
    projectId: project, gameVersion: inst.version, loader,
  });
  return builds.filter(b => b.loaders.includes(loader) && b.game_versions.includes(inst.version)
    && primary(b)?.filename.toLowerCase().endsWith('.jar'))
    .sort((a,b) => Date.parse(b.date_published) - Date.parse(a.date_published));
}

async function latestStable(inst: Instance, project: string) {
  const build = (await compatible(inst, project)).find(b => b.version_type === 'release');
  if (!build) throw new Error('No stable release for ' + inst.loader + ' ' + inst.version + '.');
  return build;
}

async function resolvePlan(inst: Instance, project: string, root: Build, plan: Plan = new Map()): Promise<Plan> {
  if (plan.has(project)) {
    if (plan.get(project)?.id !== root.id) throw new Error('Conflicting versions for ' + project);
    return plan;
  }
  async function visit(id: string, build: Build) {
    if (plan.size >= 24) throw new Error('Too many dependencies. Review this project manually.');
    plan.set(id, build);
    for (const dep of build.dependencies) {
      if (dep.dependency_type !== 'required') continue;
      const child = dep.project_id;
      if (!child) throw new Error('A required dependency has no project ID.');
      const pin = dep.version_id;
      if (child === HOTWIRE) continue;
      // The matching HUD jar already includes Fabric API. Explicit version pins still matter.
      if (child === 'P7dR8mSH' && !pin && hasHud(inst.loader, inst.version)) continue;
      if (plan.has(child)) {
        if (pin && plan.get(child)?.id !== pin) throw new Error('Conflicting versions for ' + child);
        continue;
      }
      const versions = await compatible(inst, child);
      const existing = inst.custom_mods.find(path => receipt(path)?.project === child);
      const current = existing && receipt(existing)?.version;
      const match = pin ? versions.find(v => v.id === pin)
        : versions.find(v => v.id === current) ?? versions.find(v => v.version_type === 'release');
      if (!match) throw new Error('No compatible dependency for ' + child);
      await visit(child, match);
    }
  }
  await visit(project, root);
  validatePlan(inst, plan);
  return plan;
}

function validatePlan(inst: Instance, plan: Plan) {
  const active = new Map<string, string>();
  for (const path of inst.custom_mods) {
    if (inst.disabled_mods?.includes(path)) continue;
    const item = receipt(path);
    if (item && !plan.has(item.project)) active.set(item.project, item.version);
  }
  for (const [id, build] of plan) active.set(id, build.id);
  for (const build of plan.values()) {
    for (const d of build.dependencies) {
      if (d.dependency_type === 'required' && d.project_id === HOTWIRE) {
        const path = hotwireSource(inst);
        const item = path && !inst.disabled_mods?.includes(path) ? receipt(path) : null;
        if (!item || item.project !== HOTWIRE || (d.version_id && item.version !== d.version_id))
          throw new Error('Requires Hotwire. Install it and this dependent mod manually from Modrinth.');
      }
      if (d.dependency_type !== 'incompatible') continue;
      if (d.project_id) {
        const other = active.get(d.project_id);
        if (other && (!d.version_id || d.version_id === other))
          throw new Error('Incompatible mod: ' + d.project_id);
      } else if (d.version_id && [...active.values()].includes(d.version_id)) {
        throw new Error('Incompatible mod version: ' + d.version_id);
      }
    }
  }
}

async function applyPlan(inst: Instance, project: string, build: Build) {
  const plan = await resolvePlan(inst, project, build);
  return installPlan(inst, plan, false);
}

async function installPlan(inst: Instance, plan: Plan, review: boolean) {
  const old = inst.custom_mods.filter(p => plan.has(receipt(p)?.project ?? ''));
  const names = Array.from(plan.values(), b => primary(b).filename + ' · ' + licenseLabel(b.project_license));
  if ((review || old.length) && !confirm('Install and enable in ' + inst.name +
      ' replacing matching versions?\n' + names.join('\n'))) return false;
  const results = await downloadPlan(inst, plan);
  await mutateMods(inst, (paths, current) => {
    validatePlan(current, plan);
    const matches = paths.filter(p => plan.has(receipt(p)?.project ?? ''));
    if (matches.length !== old.length || matches.some(p => !old.includes(p)))
      throw new Error('Installed versions changed. Reopen Mods and try again.');
    if (matches.some(p => !!current.disabled_mods?.includes(p) !== !!inst.disabled_mods?.includes(p)))
      throw new Error('Mod state changed. Reopen Mods and try again.');
    return [...paths.filter(p => !old.includes(p)), ...results.keys()];
  }, undefined, results);
  return true;
}

async function downloadPlan(inst: Instance, plan: Plan) {
  if (plan.has(HOTWIRE)) throw new Error('Hotwire is installed manually from Modrinth.');
  const entries = [...plan];
  const saved = new Array<[string, Receipt]>(entries.length);
  const paths = new Set<string>();
  let next = 0;
  let failure: { error: unknown } | undefined;

  // Stop admitting new files after a failure, then drain in-flight writes before retry.
  async function worker() {
    while (!failure && next < entries.length) {
      const index = next++;
      const [id, version] = entries[index];
      try {
        const file = primary(version);
        const path = await downloadFile(inst, file, id, version.id);
        if (paths.has(path)) throw new Error('Two projects resolved to the same mod file.');
        paths.add(path);
        saved[index] = [path, { license: version.project_license, project: id, version: version.id,
          games:version.game_versions,dependencies:version.dependencies,filename: file.filename, published: version.date_published }];
      } catch (error) {
        failure ??= { error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, entries.length) }, worker));
  if (failure) throw failure.error;
  return new Map(saved);
}

async function downloadFile(inst: Instance, file: Build['files'][number], projectId: string, versionId: string) {
  const key = JSON.stringify([inst.id,file.filename]);
  if (installingMods.has(key)) throw new Error('Already downloading this file.');
  if (new URL(file.url).origin !== 'https://cdn.modrinth.com' ||
      !/^[^\\/<>:"|?*]+\.jar$/i.test(file.filename) || !/^[a-f0-9]{40}$/i.test(file.hashes.sha1))
    throw new Error('Invalid Modrinth file metadata. Refresh the catalog.');
  installingMods.add(key);
  try {
    const saved = await invoke<string>('cmd_download_mod_file', {
      projectId, versionId, gameVersion: inst.version, loader: inst.loader.toLowerCase(),
    });
    return saved;
  } finally { installingMods.delete(key); }
}

// Keep changes pending until the profile editor saves. Local JARs have no catalog identity.
export function modVersionEditor(inst: Instance, footer: Element) {
  const section = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Mod versions · ' + inst.custom_mods.length;
  summary.style.cursor = 'pointer';
  section.append(summary);
  const changes: Plan = new Map();
  section.ontoggle = () => {
    if (!section.open) return;
    section.ontoggle = null;
    populateVersionRows(inst, section, changes);
  };
  footer.before(section);
  return { section, changes };
}

function populateVersionRows(inst: Instance, section: HTMLElement, changes: Plan) {
  for (const path of inst.custom_mods) {
    const item = receipt(path);
    const line = document.createElement('div');
    line.style.cssText = 'display:grid;grid-template-columns:1fr 160px;gap:12px;align-items:center;margin-top:10px';
    const name = document.createElement('span');
    name.style.overflowWrap = 'anywhere';
    name.textContent = item?.filename ?? path.split(/[\\/]/).pop() ?? path;
    line.append(name);
    section.append(line);
    if (item?.project === HOTWIRE) { line.append(hotwireLink()); continue; }
    if (!item) { line.append('Unmanaged JAR'); continue; }
    const load = action(actionLabel('Change version'), async () => {
      load.disabled = true;
      load.textContent = 'Loading…';
      try {
        const builds = await compatible(inst, item.project);
        if (!builds.length) throw new Error('No compatible versions available.');
        const select = document.createElement('select');
        select.className = 'select-field input-field';
        select.setAttribute('aria-label', 'Version for ' + item.filename);
        select.add(new Option('Keep installed', ''));
        for (const build of builds) {
          if (build.id === item.version) continue;
          select.add(new Option(build.version_number + ' · ' + build.version_type, build.id));
        }
        if (select.length === 1) select.options[0].text = 'Only version';
        select.onchange = () => {
          const selected = builds.find(b => b.id === select.value);
          if (selected) changes.set(item.project, selected);
          else changes.delete(item.project);
        };
        load.replaceWith(select);
        select.focus();
      } catch (error) {
        load.disabled = false;
        load.textContent = actionLabel('Retry');
        showToast(String(error), 'error');
      }
    });
    load.className = 'btn btn-secondary';
    line.append(load);
  }
}

export async function saveModVersions(inst: Instance, changes: Plan, original: Instance = inst) {
  const plan: Plan = new Map();
  for (const [id, build] of changes) {
    if (!inst.custom_mods.some(p => receipt(p)?.project === id))
      throw new Error('Installed mods changed. Reopen the profile.');
    await resolvePlan(inst, id, build, plan);
  }
  for (const [id, build] of plan) {
    const disabled = (project: string) => inst.disabled_mods?.some(p => receipt(p)?.project === project);
    if (!disabled(id) && build.dependencies.some(d =>
      d.dependency_type === 'required' && d.project_id && disabled(d.project_id)))
      throw new Error('Enable required dependencies in Mods before changing this version.');
  }
  if (plan.size > changes.size && !confirm('Include required dependencies?\n' +
    [...plan.values()].map(b => primary(b).filename + ' · ' + licenseLabel(b.project_license)).join('\n'))) return false;
  const results = await downloadPlan(inst, plan);
  const replacements = new Map([...results].map(([path, item]) => [item.project, path]));
  const replace = (p: string) => replacements.get(receipt(p)?.project ?? '') ?? p;
  const custom_mods = [...new Set([...inst.custom_mods.map(replace), ...results.keys()])];
  const disabled_mods = (inst.disabled_mods ?? []).map(replace);
  const config = await invoke<{instances: Instance[]}>('cmd_get_config');
  const latest = config.instances.find(p => p.id === inst.id);
  if (!latest || JSON.stringify(latest) !== JSON.stringify(original))
    throw new Error('Profile changed during download. Reopen the editor.');
  await invoke('cmd_update_instance', {instance: {...inst, custom_mods, disabled_mods}, expected: latest});
  rememberVersions(original,results);
  remember(results);
  return true;
}

async function inspectDependencies(inst:Instance) {
  const active = new Map<string,Receipt>();
  const lines:string[]=[];
  for(const path of inst.custom_mods){
    if(inst.disabled_mods?.includes(path))continue;
    const r=receipt(path);
    if(!r){lines.push('Unverified local file · '+path.split(/[\\/]/).pop());continue;}
    if(active.has(r.project))lines.push('Duplicate project · '+r.project);
    active.set(r.project,r);
  }
  const items=[...active.values()].filter(r=>r.project!==HOTWIRE);
  for(let i=0;i<items.length;i+=3){
    const results=await Promise.all(items.slice(i,i+3).map(async r=>{
      let build:Build|undefined;
      try{build=(await compatible(inst,r.project)).find(b=>b.id===r.version);}
      catch{return [r.filename+' · lookup failed'];}
      if(!build)return [r.filename+' · version unavailable for this profile'];
      return build.dependencies.flatMap(d=>{
        const required=d.dependency_type==='required';
        if(!required && d.dependency_type!=='incompatible')return [];
        const other=d.project_id?active.get(d.project_id):
          [...active.values()].find(x=>x.version===d.version_id);
        const bundled=d.project_id==='P7dR8mSH'&&!d.version_id&&hasHud(inst.loader,inst.version);
        const matches=bundled||!!other&&(!d.version_id||other.version===d.version_id);
        if(!required&&!matches)return [];
        const label=other?.filename??(bundled?'Fabric API (bundled)':d.project_id??d.version_id??'unknown');
        const status=!required?'conflict':matches?'ready':other?'needs '+d.version_id:'missing or disabled';
        return [r.filename+' → '+label+' · '+status];
      });
    }));
    results.forEach(rows=>lines.push(...rows));
  }
  return lines;
}

async function availableUpdates(inst:Instance) {
  const updates:Plan = new Map();
  const items = inst.custom_mods.filter(path=>!inst.disabled_mods?.includes(path)).map(receipt)
    .filter((item):item is Receipt => !!item && item.project!==HOTWIRE);
  for (let i=0;i<items.length;i+=3) {
    const batch = items.slice(i,i+3);
    const builds = await Promise.all(batch.map(item=>compatible(inst,item.project)));
    batch.forEach((item,j)=>{
      const newer = builds[j].find(b=>b.version_type==='release' && Date.parse(b.date_published)>Date.parse(item.published));
      if (newer) updates.set(item.project,newer);
    });
  }
  return updates;
}

type PackEntry={path:string;downloads:string[];hashes:{sha1:string;sha512:string};fileSize:number};
async function packPlan(inst:Instance,index:any){
  if(index?.formatVersion!==1||index.game!=='minecraft'||index.dependencies?.minecraft!==inst.version||
    !/^\d+\.\d+\.\d+$/.test(index.dependencies?.['fabric-loader']??'')||
    !Array.isArray(index.files)||!index.files.length||index.files.length>24)
    throw Error('Use a Fabric pack for this Minecraft version with 1–24 managed mods.');
  const plan:Plan=new Map();
  for(const entry of index.files as PackEntry[]){
    const match=/^https:\/\/cdn\.modrinth\.com\/data\/([a-zA-Z0-9]+)\/versions\/([a-zA-Z0-9]+)\//.exec(entry.downloads?.[0]??'');
    if(!match||plan.has(match[1]))throw Error('Unsupported or duplicate Modrinth project.');
    const build=(await compatible(inst,match[1])).find(v=>v.id===match[2]);
    if(!build)throw Error('Missing compatible approved build for '+match[1]);
    const file=primary(build);
    if(file.url!==entry.downloads[0]||entry.path!=='mods/'+file.filename||file.size!==entry.fileSize||
      !file.hashes.sha512||file.hashes.sha512!==entry.hashes?.sha512||file.hashes.sha1!==entry.hashes?.sha1)
      throw Error('Pack metadata differs from approved version '+build.id);
    plan.set(match[1],build);
  }
  for(const build of plan.values())for(const dep of build.dependencies){
    if(dep.dependency_type!=='required')continue;
    if(dep.project_id==='P7dR8mSH'&&!dep.version_id&&hasHud(inst.loader,inst.version))continue;
    const target=dep.project_id?plan.get(dep.project_id):[...plan.values()].find(v=>v.id===dep.version_id);
    if(!target||dep.version_id&&target.id!==dep.version_id)throw Error('Missing required project or pin in pack. Include all requirements.');
  }
  validatePlan(inst,plan);
  return plan;
}

function packControls(inst:Instance){
  const area=document.createElement('details');
  const label=document.createElement('summary');label.textContent='Modrinth packs and troubleshooting';
  area.append(label);
  const info=document.createElement('p');
  info.textContent='Mods-only .mrpack files, up to 24 managed projects. Import checks the catalog and asks before changing this profile. Game files and loader stay unchanged.';
  area.append(info);
  area.append(action(actionLabel('Import .mrpack'),()=>{
    const input=document.createElement('input');input.type='file';input.accept='.mrpack';
    input.onchange=async()=>{
      const file=input.files?.[0];if(!file)return;
      try{
        const index:any=await readPack(file);
        const plan=await packPlan(inst,index);
        if(!confirm('Pack requests Fabric Loader '+index.dependencies['fabric-loader']+'. Keep the current loader setting ('+(inst.loader_version||'automatic')+')?'))return;
        if(await installPlan(inst,plan,true)){await reloadConfig();renderModsPage();}
      }catch(e){showToast(String(e),'error');}
    };input.click();
  }),action(actionLabel('Export .mrpack'),async()=>{
    try{
      const items=inst.custom_mods.filter(p=>!inst.disabled_mods?.includes(p)).map(receipt);
      if(!items.length||items.length>24||items.some(r=>!r||r.project===HOTWIRE))throw Error('Export supports 1–24 enabled Modrinth projects. Disable manual and Hotwire entries first.');
      const loader=inst.loader_version||prompt('Enter the exact Fabric Loader version from your game log.');
      if(!loader)return;
      if(!/^\d+\.\d+\.\d+$/.test(loader))throw Error('Expected a numeric Fabric Loader version.');
      const files:PackEntry[]=[];
      for(const item of items){
        const build=(await compatible(inst,item!.project)).find(v=>v.id===item!.version);
        if(!build)throw Error('Unavailable project '+item!.project);
        const f=primary(build);
        files.push({path:'mods/'+f.filename,downloads:[f.url],hashes:f.hashes,fileSize:f.size});
      }
      const index={formatVersion:1,game:'minecraft',versionId:'1.0.0',name:'Perch Fabric pack',files,dependencies:{minecraft:inst.version,'fabric-loader':loader}};
      await packPlan(inst,index);
      const a=document.createElement('a');a.href=URL.createObjectURL(archive(index));a.download='Perch-Fabric.mrpack';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch(e){showToast(String(e),'error');}
  }),action('Split into two test profiles',async()=>{
    try{
      const mods=inst.custom_mods.filter(p=>!inst.disabled_mods?.includes(p));
      if(mods.length<2)throw Error('Enable at least two mods for isolation.');
      const builds=new Map<string,Build>();
      for(const path of mods){
        const item=receipt(path);
        if(!item||item.project===HOTWIRE)throw Error('Use managed Modrinth projects only.');
        const build=(await compatible(inst,item.project)).find(b=>b.id===item.version);
        if(!build)throw Error('Unknown dependency graph.');
        builds.set(path,build);
      }
      const sets=splitGroups(builds);
      if(!sets)throw Error('All enabled mods share dependencies. Test without optional mods in Tools.');
      if(!confirm('Create two isolated profiles with '+sets.map(s=>s.length).join(' and ')+' mods? Test both, then repeat on the failing group. No worlds are copied.'))return;
      for(const [i,paths] of sets.entries()){
        await invoke('cmd_create_instance',{instance:{...inst,id:crypto.randomUUID(),game_dir:null,java_args:null,
          name:inst.name.slice(0,49)+' (test '+(i+1)+')',custom_mods:paths,disabled_mods:[]}});
      }
      showToast('Open Profiles to launch the test groups.','success');
    }catch(e){showToast(String(e),'error');}finally{await reloadConfig();}
  }));
  return area;
}

function splitGroups(builds:Map<string,Build>){
  let groups=[...builds.keys()].map(k=>[k]);
  for(const [path,b] of builds)for(const d of b.dependencies){
    if(d.dependency_type!=='required')continue;
    const other=[...builds].find(([p,v])=>d.project_id?receipt(p)?.project===d.project_id:v.id===d.version_id)?.[0];
    if(!other)continue;
    const a=groups.find(g=>g.includes(path))!,c=groups.find(g=>g.includes(other))!;
    if(a!==c){a.push(...c);groups=groups.filter(g=>g!==c);}
  }
  if(groups.length<2)return null;
  const sets:string[][]=[[],[]];
  for(const g of groups.sort((a,b)=>b.length-a.length))sets[sets[0].length<=sets[1].length?0:1].push(...g);
  return sets;
}

// Build an isolated test profile. Keep the original mod order and never touch its saves.
function compatibilityCopy(inst:Instance,id:string){
  const disabled=new Set(inst.disabled_mods??[]);
  const accepted:string[]=[];
  for(const path of inst.custom_mods){
    if(disabled.has(path))continue;
    const candidate={...inst,custom_mods:[...accepted,path]};
    if(modWarnings(candidate).length)disabled.add(path);
    else accepted.push(path);
  }
  const known=inst.custom_mods.map(receipt).filter((x):x is Receipt=>!!x);
  let changed=true;
  while(changed){
    changed=false;
    const active=accepted.filter(p=>!disabled.has(p)).map(receipt).filter((x):x is Receipt=>!!x);
    for(const path of accepted){
      if(disabled.has(path))continue;
      const item=receipt(path);
      if(!Array.isArray(item?.dependencies))continue;
      for(const d of item.dependencies){
        if(!d||d.dependency_type!=='required'||(!d.project_id&&!d.version_id))continue;
        if(d.project_id==='P7dR8mSH'&&!d.version_id&&hasHud(inst.loader,inst.version))continue;
        const matches=(r:Receipt)=>(!d.project_id||r.project===d.project_id)&&(!d.version_id||r.version===d.version_id);
        if(known.some(matches)&&!active.some(matches)){
          disabled.add(path);changed=true;break;
        }
      }
    }
  }
  return {...inst,id,game_dir:null,name:Array.from(inst.name).slice(0,44).join('')+' (mod check)',disabled_mods:[...disabled]};
}

function renderInstalledTab(inst: Instance) {
  const panel = document.getElementById('tab-installed')!;
  panel.innerHTML = '<div class="result-info"><strong></strong></div>';
  panel.querySelector('strong')!.textContent = 'Installed · ' + (inst.custom_mods ?? []).length;
  panel.firstElementChild!.append(action(actionLabel('Add JAR from disk'), async () => {
    try {
      const files = await openFileDialog({title:'Choose mods', filters:[{name:'Mod JAR',extensions:['jar']}], multiple:true});
      if (!files) return;
      const paths = Array.isArray(files) ? files : [files];
      await mutateMods(inst, old => [...old,...paths]);
      if (panel.isConnected) renderModsPage();
    } catch (e) { showToast(String(e), 'error'); }
  }));
  if (inst.loader === 'Fabric') {
    const alerts=modWarnings(inst);
    if(alerts.length)panel.append(action('Create compatibility profile',async()=>{
      try{
        const copy=compatibilityCopy(inst,crypto.randomUUID());
        const names=copy.disabled_mods.filter(p=>!inst.disabled_mods?.includes(p)).map(p=>receipt(p)?.filename??'Unknown');
        if(!names.length)return;
        if(!confirm('Create an isolated profile without worlds? These mods will be disabled in the copy based on local metadata. Check manual mods separately.\n'+names.join('\n')))return;
        await invoke('cmd_create_instance',{instance:copy});
        await reloadConfig();selectModsProfile(copy.id);renderModsPage();
      }catch(e){showToast(String(e),'error');}
    }));
    for(const warning of alerts){
      const message=document.createElement('p');message.textContent=warning;panel.append(message);
    }
    panel.append(packControls(inst),hotwireCard(inst));
    const all = action(actionLabel('Check all updates'),async () => {
      all.disabled = true;
      try {
        const changes=await availableUpdates(inst);
        if (!panel.isConnected) return;
        if (!changes.size) { showToast('No updates for enabled managed mods.', 'info'); return; }
        if (!confirm('Update in '+inst.name+'?\n'+[...changes.values()].map(v=>primary(v).filename).join('\n'))) return;
        if (await saveModVersions(inst,changes)) { await reloadConfig(); renderModsPage(); }
      } catch (e) { showToast(String(e),'error'); }
      finally { all.disabled=false; }
    });
    const report=document.createElement('div');
    report.style.whiteSpace='pre-wrap';
    report.style.overflowWrap='anywhere';
    report.setAttribute('role','status');
    const check=action(actionLabel('Check dependencies'),async()=>{
      check.disabled=true;
      report.textContent='Checking enabled Modrinth versions…';
      try{
        const results=await inspectDependencies(inst);
        report.textContent=['Declared dependencies only. Manual JARs and Hotwire need separate checks.',
          ...(results.length?results:['No dependency entries found.'])].join('\n');
      }catch(e){report.textContent=String(e);}
      finally{check.disabled=false;}
    });
    panel.firstElementChild!.append(all,check);
    panel.append(report);
  }
  for (const path of inst.custom_mods ?? []) {
    const row = document.createElement('div');
    row.className = 'listing-row';
    const name = document.createElement('div');
    name.className = 'result-copy';
    name.textContent = path.split(/[\\/]/).pop() ?? path;
    name.title = path;
    const disabled = inst.disabled_mods?.includes(path);
    const metadata = receipt(path);
    if (metadata?.project === 'AANobbMI' && hasHud(inst.loader, inst.version)) {
      name.textContent += disabled ? ' · Companion off' : ' · Perch companion linked';
    }
    const toggle = action(disabled ? 'Enable' : 'Disable', async () => {
      toggle.disabled = true;
      try {
        await mutateMods(inst, paths => paths, path);
        if (panel.isConnected) renderModsPage();
      } catch (e) { showToast(String(e), 'error'); }
      finally { toggle.disabled = false; }
    });
    row.append(name, toggle, action(actionLabel('Remove'), async () => {
      try {
        await mutateMods(inst, paths => paths.filter(p => p !== path));
        if (panel.isConnected) renderModsPage();
      } catch (e) { showToast(String(e), 'error'); }
    }));
    const terms = document.createElement('small');
    terms.textContent = metadata ? 'License · ' + licenseLabel(metadata.license) : 'Local file · Check author terms';
    name.append(terms);
    if (metadata && metadata.project !== HOTWIRE) {
      const update = action(actionLabel('Check update'), async () => {
        update.disabled = true;
        try {
          const builds = await compatible(inst, metadata.project);
          const next = builds.find(b => b.version_type === 'release' &&
            Date.parse(b.date_published) > Date.parse(metadata.published));
          if (!next) { update.textContent = 'Up to date'; return; }
          if (panel.isConnected && await applyPlan(inst, metadata.project, next)) await renderModsPage();
        } catch (e) { showToast(String(e), 'error'); }
        finally { update.disabled = false; }
      });
      row.append(update);
      let previous:string|null=null;
      try { previous=localStorage.getItem(rollbackKey(inst,metadata.project)); } catch {}
      if (previous && previous!==metadata.version) {
        const undo=action(actionLabel('Roll back'),async ()=>{
          undo.disabled=true;
          try {
            const prior=(await compatible(inst,metadata.project)).find(b=>b.id===previous);
            if (!prior) throw Error('Previous version is no longer available for this profile.');
            if (!panel.isConnected || !confirm('Restore '+primary(prior).filename+' in '+inst.name+'?')) return;
            if (await saveModVersions(inst,new Map([[metadata.project,prior]]))) {
              await reloadConfig();
              renderModsPage();
            }
          } catch (e) { showToast(String(e),'error'); }
          finally { undo.disabled=false; }
        });
        row.append(undo);
      }
    }
    panel.append(row);
  }
  if (!inst.custom_mods?.length) panel.append(action(actionLabel('Browse mods'), () => { activeTab='browse'; renderModsPage(); }));
}

const performanceMods = [
  { id: 'g96Z4WVZ', name: 'BadOptimizations', purpose: 'Client update and rendering optimizations', recommended: false },
  { id: 'PtjYWJkn', name: 'Sodium Extra', purpose: 'Additional Sodium graphics controls', recommended: false },
  { id: 'x1hIzbuY', name: 'FastQuit', purpose: 'Background world saving. Wait before closing Minecraft.', recommended: false },
  { id: 'DynYZEae', name: 'Exordium', purpose: 'Reduced GUI updates. Check HUD responsiveness.', recommended: false },
  { id: 'RSeLon5O', name: 'Particle Core', purpose: 'Particle processing. Test with adaptive target off first.', recommended: false },
  { id: 'l6YH9Als', name: 'spark', purpose: 'Optional profiler for diagnostics', recommended: false },

  { id: 'AANobbMI', name: 'Sodium', purpose: 'Chunk rendering', recommended: true },
  { id: 'gvQqBUqZ', name: 'Lithium', purpose: 'Game logic and integrated server ticks', recommended: true },
  { id: 'uXXizFIs', name: 'FerriteCore', purpose: 'Memory use', recommended: true },
  { id: '5ZwdcRci', name: 'ImmediatelyFast', purpose: 'HUD and immediate rendering', recommended: true },
  { id: 'NNAgCjsB', name: 'Entity Culling', purpose: 'Skip hidden entities and block entities', recommended: true },
  { id: '51shyZVL', name: 'More Culling', purpose: 'Skip hidden faces and foliage', recommended: false },
  { id: 'ONZm0H7Y', name: 'Better Block Entities', purpose: 'Batch static chests and other block entities with Sodium', recommended: false },
  { id: 'LQ3K71Q1', name: 'Dynamic FPS', purpose: 'Reduce background power use', recommended: false },
  { id: 'fQEb0iXm', name: 'Krypton', purpose: 'Networking', recommended: false },
  { id: 'KuNKN7d2', name: 'Noisium', purpose: 'World generation on older releases', recommended: false },
  { id: 'nmDcB62a', name: 'ModernFix', purpose: 'Memory and loading on compatible releases', recommended: false },
  { id: 'VSNURh3q', name: 'C2ME', purpose: 'Experimental parallel chunk processing. Test on a world copy.', recommended: false },
];

async function performancePlan(inst: Instance, projects: string[]): Promise<Plan> {
  if (inst.loader !== 'Fabric') throw new Error('Choose a Fabric profile.');
  const selected = performanceMods.filter(mod => projects.includes(mod.id));
  if (!selected.length) throw new Error('Select at least one mod.');
  const releases = new Map<string,Build[]>();
  // Bound metadata requests even when every optional project is selected.
  for (let i=0; i<selected.length; i+=4) {
    await Promise.all(selected.slice(i,i+4).map(async mod => {
      const builds = (await compatible(inst, mod.id)).filter(v => v.version_type === 'release');
      if (!builds.length) throw new Error('No stable ' + mod.name + ' build for ' + inst.version + '. Deselect it to continue.');
      releases.set(mod.id, builds);
    }));
  }
  const plan: Plan = new Map();
  // BBE sometimes requires an exact Sodium build. Resolve that constraint before adding Sodium.
  const bbe = releases.get('ONZm0H7Y')?.[0];
  const sodiumPin = bbe?.dependencies.find(d => d.dependency_type === 'required' && d.project_id === 'AANobbMI')?.version_id;
  for (const {id} of selected) {
    const versions = releases.get(id)!;
    const required = id === 'AANobbMI' ? sodiumPin : undefined;
    const root = required ? versions.find(v => v.id === required) : versions[0];
    if (!root) throw new Error('Better Block Entities needs a different Sodium release. Deselect it to continue.');
    await resolvePlan(inst, id, root, plan);
  }
  for (const path of inst.custom_mods) {
    if (receipt(path) || inst.disabled_mods?.includes(path)) continue;
    const name = (path.split(/[\\/]/).pop() || '').toLowerCase().replace(/[-_ ]/g, '');
    const match = performanceMods.find(mod => plan.has(mod.id) &&
      (name.startsWith(mod.name.toLowerCase().replace(/ /g, '')) ||
       (mod.id === 'ONZm0H7Y' && /^bbe(fabric|[0-9])/.test(name))));
    if (match) throw new Error('Local ' + match.name + ' JAR detected. Deselect it or remove the local copy first.');
  }
  return plan;
}

function renderTuning(panel: HTMLElement, inst: Instance) {
  const saved = readPerformance(inst.id, inst.version);
  const card = document.createElement('section');
  card.className = 'perch-tuning';
  card.innerHTML = '<h2>Frame settings</h2><div class="tuning-fields"></div><p role="status"></p><div class="tuning-actions"></div>';
  const fields = card.querySelector('.tuning-fields')!;
  const info = card.querySelector('p')!;
  function picker(title: string, values: readonly (string|number)[], names: string[], current: string|number) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.className = 'select-field';
    values.forEach((v,i) => select.add(new Option(names[i], String(v), false, v === current)));
    label.append(title,select);
    fields.append(label);
    return select;
  }
  const preset = picker('Graphics',presets,['Custom','Maximum FPS','Competitive','Balanced','Quality','Survival','Exploration','Megabase','Creative','Shaders','Laptop','Low-End'],saved.preset);
  const target = picker('Adaptive target',targets,targets.map(v => v ? v + ' FPS' : 'Off · no target'),saved.target);
  const backend = ['26.2','26.3','26.4','26.4.1'].includes(inst.version)
    ? picker('Graphics API',backends,['Game default','OpenGL','Vulkan'],saved.backend) : undefined;
  const jfr = picker('F8 diagnostics', ['off','on'], ['CSV only','CSV + local JFR'], saved.jfr ? 'on' : 'off');
  const distance=picker('Adaptive render distance',['off','on'],['Keep current distance','Reduce by up to 6 chunks under sustained load'],saved.distance?'on':'off');
  const battery=picker('Low battery at launch',['off','on'],['No change','Cap at 60 FPS below 26%'],saved.battery?'on':'off');
  const descriptions: Record<string,string> = {
    'survival':'14 chunks · 8 simulation · 100% entity distance · shadows on.',
    'exploration':'18 chunks · 5 simulation · 75% entity distance · shadows off.',
    'megabase':'10 chunks · 6 simulation · 75% entity distance · shadows off.',
    'creative':'20 chunks · 6 simulation · 100% entity distance · shadows on.',
    'shaders':'10 chunks · 6 simulation · 100% entity distance · shadows off.',
    'laptop':'8 chunks · 5 simulation · 75% entity distance · shadows off.',
    'low-end':'4 chunks · 5 simulation · 50% entity distance · shadows off.',

    custom:'Keep current Minecraft video settings.',
    maximum:'6 chunks · 5 simulation · 50% entity distance · minimal particles · shadows and clouds off · no blend.',
    competitive:'8 chunks · 5 simulation · 75% entity distance · minimal particles · shadows and clouds off · no blend.',
    balanced:'12 chunks · 8 simulation · 100% entity distance · fewer particles · shadows on · fast clouds · blend 2.',
    quality:'20 chunks · 12 simulation · 125% entity distance · all particles · shadows on · fancy clouds · blend 5.'
  };
  function describe() {
    info.textContent = descriptions[preset.value] +
      (preset.value === 'custom' ? '' : ' This overwrites these video settings at every launch. Custom stops applying changes.') +
      (backend?.value === 'vulkan' ? ' Requires compatible drivers and mods. Select OpenGL here if startup fails.' : '');
  }
  card.onchange = describe;
  describe();
  const suggest = action(actionLabel('Suggest from hardware'), async () => {
    try {
      const ram = await invoke<number>('cmd_get_system_ram');
      preset.value = suggestedPreset(ram, navigator.hardwareConcurrency || 4);
      describe();
      info.textContent += ' Based on RAM and CPU threads. Suggested heap ' + heapGuide(ram) + '. Memory stays unchanged.';
      if(!inst.game_dir && typeof historyReport==='function'){
        try{
          const rows=await invoke<[string,string][]>('cmd_profile_tools',{id:inst.id,action:'runs',name:''});
          const report=historyReport(rows);
          const latest=report.runs[0];
          if(latest?.game!==inst.version || !latest.gpu || !report.calibrated || !card.isConnected)return;
          target.value=String(report.calibrated);
          if(backend && ['opengl','vulkan'].includes(report.recommendation))backend.value=report.recommendation;
          info.textContent+=' Preview for the last measured GPU ('+latest.gpu+'): '+report.calibrated+' FPS. Save to apply.';
        }catch{ /* Hardware-only suggestions are still available. */ }
      }
    } catch { showToast('Hardware details unavailable.', 'error'); }
  });
  const save = action(actionLabel('Save frame settings'), () => {
    if(distance.value==='on' && !Number(target.value)){
      showToast('Choose a frame target for adaptive distance.','error');return;
    }
    try {
      localStorage.setItem('perch.performance.' + inst.id, JSON.stringify({
        distance:distance.value==='on',battery:battery.value==='on',jfr:jfr.value === 'on', preset:preset.value, target:Number(target.value), backend:backend?.value ?? 'default'
      }));
      showToast('Saved for the next launch of ' + inst.name, 'success');
    } catch { showToast('Unable to save frame settings.', 'error'); }
  });
  save.classList.add('download');
  const restore = action(actionLabel('Last successful settings'), () => {
    try {
      const last = JSON.parse(localStorage.getItem('perch.exits.'+inst.id+'.'+inst.version+'.good') || 'null');
      if (!last || !presets.includes(last.preset) || !targets.includes(last.target) || !backends.includes(last.backend))
        throw new Error();
      preset.value=last.preset;
      target.value=String(last.target);
      jfr.value=last.jfr===true?'on':'off';
      distance.value=last.distance===true?'on':'off';
      battery.value=last.battery===true?'on':'off';
      if (backend) backend.value=last.backend;
      describe();
      info.textContent += ' Review these settings and save to restore.';
    } catch { showToast('No successful session recorded for this game version.', 'info'); }
  });
  const history=document.createElement('div');
  const review=action('Analyze F8 history',async()=>{
    try {
      const records=await invoke<[string,string][]>('cmd_profile_tools',{id:inst.id,action:'runs',name:''});
      const report=historyReport(records);
      const first=report.runs[0];
      history.replaceChildren();
      if(!first){history.textContent='No F8 results in this profile.';return;}
      const text=document.createElement('p');
      text.textContent=(first.gpu || 'GPU unavailable')+' · '+first.game+' · Latest '+first.sample.fps.toFixed(1)+' FPS, P99 '+first.sample.p99.toFixed(2)+' ms'+
        (first.allocated?' · Allocated '+first.allocated+' MiB/s':'')+
        (report.flags.length?' · Review '+report.flags.join(', ')+' against three matching runs'+(report.baseline?' from '+report.baseline:'')+'.':'');
      history.append(text);
      if(first.game===inst.version && report.calibrated){
        history.append(action('Preview measured target · '+report.calibrated+' FPS',()=>{
          target.value=String(report.calibrated);
          describe();
          info.textContent+=' Estimated from three matching F8 captures using 1% lows, P99 and 10% average FPS headroom. Save to apply.';
        }));
      }
      if(backend){
        const hint=document.createElement('p');
        hint.textContent='OpenGL '+report.gl+'/3 · Vulkan '+report.vk+'/3. Repeat the same route at identical settings. '+
          (report.recommendation==='tie'?'No clear winner.':report.recommendation?'Lower P99 with '+report.recommendation+'.':'Record three runs per API, starting at the same block and angle with matching settings. Older CSVs lack scene data.');
        history.append(hint);
        if(first.game===inst.version && ['vulkan','opengl'].includes(report.recommendation))
          history.append(action('Preview recommended API',()=>{backend.value=report.recommendation;describe();}));
      }
    } catch(e){history.textContent=String(e);}
  });
  card.querySelector('.tuning-actions')!.append(suggest,restore,review,save);
  card.append(history);
  const help = document.createElement('p');
  help.textContent = 'The target adjusts effects and HUD refresh without limiting FPS. Press F8 in a world for a 15s warmup and 60s test. Results go to perch-benchmarks in the game folder. Optional JFR traces include local paths and JVM details. Keep traces private.';
  card.append(help);
  panel.append(card);
}

function renderPerformance(inst: Instance) {
  const panel = document.getElementById('tab-performance')!;
  if (inst.loader !== 'Fabric') {
    panel.textContent = 'Select a Fabric profile to use performance mods.';
    return;
  }
  if (hasHud(inst.loader, inst.version)) renderTuning(panel,inst);
  compareRuns(panel);
  const header = document.createElement('p');
  header.textContent = 'Choose optional Modrinth mods for ' + inst.name + ' · Fabric ' + inst.version +
    '. Review the compatible releases before installing. Changes apply on the next launch.';
  panel.append(header);
  const projects = installedProjects(inst);
  const checks = performanceMods.map(mod => {
    const row = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = mod.id;
    const installed = projects.get(mod.id);
    check.checked = mod.recommended && !installed;
    const name = document.createElement('strong');
    name.textContent = mod.name;
    const purpose = document.createElement('span');
    purpose.textContent = installed ? (inst.disabled_mods?.includes(installed) ? 'Disabled' : 'Installed') +
      ' · ' + mod.purpose : mod.purpose;
    if (mod.id === 'AANobbMI' && hasHud(inst.loader, inst.version)) {
      purpose.textContent += ' · Includes adaptive Perch HUD refresh. Follows Sodium after restart.';
    }
    row.append(check, name, purpose);
    panel.append(row);
    return check;
  });
  const result = document.createElement('p');
  result.setAttribute('role', 'status');
  const review = action('Review and install', async () => {
    review.disabled = recommended.disabled = true;
    checks.forEach(c => c.disabled = true);
    result.textContent = 'Checking stable releases and dependencies…';
    try {
      const plan = await performancePlan(inst, checks.filter(c => c.checked).map(c => c.value));
      if (!panel.isConnected || !panel.closest('.page.active')) return;
      result.textContent = 'Review the file list to continue.';
      if (!await installPlan(inst, plan, true)) {
        result.textContent = 'Cancelled. Your profile is unchanged.';
        return;
      }
      showToast('Performance mods ready for the next launch.', 'success');
      if (panel.isConnected) await renderModsPage();
    } catch (e) {
      result.textContent = String(e);
    } finally {
      review.disabled = recommended.disabled = false;
      checks.forEach(c => c.disabled = false);
    }
  });
  review.classList.add('download');
  const recommended = action('Select recommended', () => {
    checks.forEach((box,i) => { box.checked = performanceMods[i].recommended && !projects.has(box.value); });
  });
  const actions = document.createElement('div');
  actions.className = 'tuning-actions';
  actions.append(review,recommended);
  panel.append(actions, result);
}
