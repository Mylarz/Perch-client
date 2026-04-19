// Mods Page — Toggle bundled mods + keybind editor per instance
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, ModConfig, KeybindConfig } from '../types';

const MOD_META: Record<keyof ModConfig, { name: string; desc: string; icon: string }> = {
  free_camera:     { name: 'FreeCamera',       desc: 'Detach camera for free-look without moving your player', icon: '◎' },
  cps_counter:     { name: 'CPS Counter',      desc: 'HUD overlay: clicks per second (L+R separate)',          icon: '⟳' },
  combo_counter:   { name: 'Combo Counter',    desc: 'Tracks consecutive hits — displays your combo streak',    icon: '⚡' },
  reach_display:   { name: 'Reach Display',    desc: 'Real-time exact reach distance to block/entity',          icon: '⬚' },
  fullbright:      { name: 'Fullbright',        desc: 'Gamma override — see everything without torches',         icon: '☀' },
  keystrokes_hud:  { name: 'Keystrokes HUD',   desc: 'WASD + LMB/RMB visualizer on-screen',                    icon: '⌨' },
  fps_tps_display: { name: 'FPS/TPS Display',  desc: 'Live FPS and server TPS shown in your HUD',              icon: '◈' },
};

const KEYBIND_META: Record<keyof KeybindConfig, { name: string }> = {
  free_camera:         { name: 'Toggle FreeCamera' },
  fullbright:          { name: 'Toggle Fullbright' },
  combo_counter_reset: { name: 'Reset Combo Counter' },
};

let selectedInstanceId: string | null = null;
let listeningFor: string | null = null;

export async function renderModsPage() {
  const container = document.getElementById('page-mods')!;
  const instances = appConfig?.instances ?? [];
  selectedInstanceId = instances[0]?.id ?? null;

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="title-icon">◉</span> Mods</h1>
      <div class="page-subtitle">Configure bundled mods per instance</div>
    </div>

    ${instances.length === 0 ? `
      <div style="text-align:center;padding:60px 0;color:var(--text-muted);font-family:var(--font-mono);font-size:13px">
        No instances found. Create one in the Instances tab first.
      </div>
    ` : `
      <!-- Instance picker -->
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:24px">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.1em">Instance:</span>
        <select class="select-field" id="mod-instance-select">
          ${instances.map(i => `<option value="${i.id}">${i.name} · ${i.version}</option>`).join('')}
        </select>
        <button class="btn btn-primary" id="btn-save-mods" style="margin-left:auto">Save Changes</button>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px">
        <!-- Mod toggles -->
        <div>
          <div class="panel-title" style="margin-bottom:12px">Modules</div>
          <div id="mod-toggles"></div>
        </div>

        <!-- Keybind editor -->
        <div>
          <div class="panel-title" style="margin-bottom:12px">Keybinds</div>
          <div id="keybind-editor"></div>
          <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);margin-top:8px">
            Click a key to rebind. Press any key to assign.
          </div>
        </div>
      </div>
    `}
  `;

  if (instances.length === 0) return;

  const select = document.getElementById('mod-instance-select') as HTMLSelectElement;
  select.addEventListener('change', () => {
    selectedInstanceId = select.value;
    refreshModUI();
  });

  document.getElementById('btn-save-mods')?.addEventListener('click', saveMods);

  refreshModUI();
}

function getSelectedInstance(): Instance | null {
  return appConfig?.instances.find(i => i.id === selectedInstanceId) ?? null;
}

function refreshModUI() {
  const inst = getSelectedInstance();
  if (!inst) return;

  renderToggles(inst.mods);
  renderKeybinds(inst.keybinds);
}

function renderToggles(mods: ModConfig) {
  const container = document.getElementById('mod-toggles')!;
  container.innerHTML = (Object.keys(MOD_META) as (keyof ModConfig)[]).map(key => {
    const meta = MOD_META[key];
    const enabled = mods[key];
    return `
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-name">
            <span style="color:var(--accent);margin-right:6px">${meta.icon}</span>${meta.name}
          </div>
          <div class="toggle-desc">${meta.desc}</div>
        </div>
        <label class="toggle-switch">
          <input type="checkbox" id="mod-toggle-${key}" ${enabled ? 'checked' : ''}>
          <span class="toggle-slider"></span>
        </label>
      </div>
    `;
  }).join('');
}

function renderKeybinds(keybinds: KeybindConfig) {
  const container = document.getElementById('keybind-editor')!;
  container.innerHTML = (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).map(key => {
    const meta = KEYBIND_META[key];
    const current = keybinds[key];
    const displayKey = formatKeyName(current);
    return `
      <div class="keybind-row">
        <span class="keybind-name">${meta.name}</span>
        <button class="keybind-key" id="keybind-${key}" data-binding="${key}" data-value="${current}">
          ${displayKey}
        </button>
      </div>
    `;
  }).join('');

  // Attach keybind listeners
  (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).forEach(key => {
    const btn = document.getElementById(`keybind-${key}`)!;
    btn.addEventListener('click', () => startListening(key, btn));
  });
}

function startListening(key: string, btn: HTMLElement) {
  if (listeningFor) return; // Already listening
  listeningFor = key;
  btn.textContent = '[ press key ]';
  btn.classList.add('listening');

  const handler = (e: KeyboardEvent) => {
    e.preventDefault();
    const keyId = `key.keyboard.${e.code.toLowerCase().replace('key', '').replace('digit', '')}`;
    btn.dataset.value = keyId;
    btn.textContent = formatKeyName(keyId);
    btn.classList.remove('listening');
    listeningFor = null;
    document.removeEventListener('keydown', handler);
  };

  document.addEventListener('keydown', handler);
}

function formatKeyName(keyId: string): string {
  return keyId
    .replace('key.keyboard.', '')
    .toUpperCase()
    .replace('SPACE', 'SPACE')
    .replace('LEFT', 'L-')
    .replace('RIGHT', 'R-');
}

async function saveMods() {
  const inst = getSelectedInstance();
  if (!inst) return;

  // Collect toggle states
  const mods: ModConfig = {} as ModConfig;
  (Object.keys(MOD_META) as (keyof ModConfig)[]).forEach(key => {
    const el = document.getElementById(`mod-toggle-${key}`) as HTMLInputElement;
    mods[key] = el?.checked ?? false;
  });

  // Collect keybind states
  const keybinds: KeybindConfig = {} as KeybindConfig;
  (Object.keys(KEYBIND_META) as (keyof KeybindConfig)[]).forEach(key => {
    const el = document.getElementById(`keybind-${key}`) as HTMLButtonElement;
    keybinds[key] = el?.dataset.value ?? inst.keybinds[key];
  });

  const updated: Instance = { ...inst, mods, keybinds };

  try {
    await invoke('cmd_update_instance', { instance: updated });
    await reloadConfig();
    showToast('Mod config saved', 'success');
  } catch (e: any) {
    showToast('Save failed: ' + e, 'error');
  }
}
