// Home / Play Page — Feather-style layout
import { invoke } from '@tauri-apps/api/core';
import { appConfig } from '../main';
import { showToast } from '../utils/toast';
import type { LaunchOptions } from '../types';

let selectedInstanceId: string | null = null;
let launchState: 'idle' | 'starting' | 'running' = 'idle';
let attempt = 0;

export function resetLaunch() {
  attempt++;
  launchState = 'idle';
  syncLaunchControls();
}

function syncLaunchControls() {
  const button = document.getElementById('btn-launch') as HTMLButtonElement | null;
  if (!button) return;
  const busy = launchState !== 'idle';
  const empty = !appConfig?.instances.length;
  const signedOut = !appConfig?.accounts.length;
  button.disabled = busy || empty || signedOut;
  button.textContent = launchState === 'starting' ? 'LAUNCHING…'
    : launchState === 'running' ? 'RUNNING…'
    : empty ? 'CREATE AN INSTANCE FIRST' : signedOut ? 'LOGIN TO PLAY' : 'LAUNCH';
  for (const id of ['select-instance', 'select-account']) {
    const select = document.getElementById(id) as HTMLSelectElement | null;
    if (select) select.disabled = busy;
  }
  document.getElementById('progress-section')?.classList.toggle('visible', launchState === 'starting');
}

const SERVER_EXAMPLES = [
  { icon: '⚔', name: 'Hypixel', addr: 'mc.hypixel.net' },
  { icon: '🌸', name: 'CubeCraft', addr: 'play.cubecraft.net' },
];

export async function renderHomePage() {
  const container = document.getElementById('page-home')!;

  const instances = appConfig?.instances ?? [];
  const accounts = appConfig?.accounts ?? [];

  if (!selectedInstanceId || !instances.find(instance => instance.id === selectedInstanceId)) {
    selectedInstanceId = instances[0]?.id ?? null;
  }

  const activeInstance = instances.find(instance => instance.id === selectedInstanceId) ?? instances[0] ?? null;
  const noInstances = instances.length === 0;
  const noAccounts = accounts.length === 0;
  const displayVersion = activeInstance?.version ?? 'No instance';

  container.innerHTML = `
    <div class="play-hero">
      <div class="hero-bg"></div>
      <div class="hero-overlay"></div>
      <div class="hero-content">
        <div class="hero-left">
          <div class="hero-eyebrow">Ready to play</div>
          <div class="hero-title-row">
            <div class="hero-version" id="hero-version"></div>
          </div>
          <div class="hero-loader-row" id="hero-loader-row"></div>
        </div>

        <div class="hero-side-icons">
          <div class="hero-side-icon" title="Friends">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
          </div>
          <div class="hero-side-icon" title="Discord">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z"/>
            </svg>
          </div>
          <div class="hero-side-icon" title="Console">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>
            </svg>
          </div>
        </div>
      </div>
    </div>

    <div class="launch-btn-wrap">
      <button class="btn-launch-main" id="btn-launch"></button>
    </div>

    <div class="launch-selectors">
      <div class="select-wrapper">
        <select class="select-field" id="select-instance"></select>
      </div>
      <div class="select-wrapper">
        <select class="select-field" id="select-account"></select>
      </div>
    </div>

    <div class="launch-progress" id="progress-section">
      <div class="lp-header">
        <span class="lp-status" id="launch-status">Initializing…</span>
        <span class="lp-pct" id="progress-pct">0%</span>
      </div>
      <div class="lp-file" id="progress-label"></div>
      <div class="lp-bar">
        <div class="lp-fill" id="progress-fill" style="width:0%"></div>
      </div>
    </div>

    <div class="play-bottom-grid">
      <div class="news-card">
        <div class="news-img-art"><span class="news-badge">Tip</span></div>
        <div class="news-body">
          <div class="news-title">Open the Perch menu in game with Right Shift</div>
          <div class="news-date">Default shortcut · Customize in Mods on Fabric</div>
        </div>
      </div>

      <div class="servers-card">
        <div class="servers-card-head">Example servers</div>
        <div id="partner-server-list"></div>
      </div>
    </div>
  `;

  const heroVersion = document.getElementById('hero-version')!;
  heroVersion.textContent = displayVersion;
  const loaderRow = document.getElementById('hero-loader-row')!;
  const loaderBadge = document.createElement('span');
  loaderBadge.className = 'hero-loader-badge';
  loaderBadge.textContent = activeInstance?.loader ?? 'No instance selected';
  loaderRow.appendChild(loaderBadge);
  const memoryBadge = document.createElement('span');
  if (activeInstance) {
    memoryBadge.className = 'hero-loader-badge';
    memoryBadge.style.cssText = 'background:rgba(244,114,182,0.1);border-color:rgba(244,114,182,0.25);color:var(--pink)';
    memoryBadge.textContent = `${activeInstance.memory_mb} MB`;
    loaderRow.appendChild(memoryBadge);
  }

  const selectInstance = document.getElementById('select-instance') as HTMLSelectElement;
  if (noInstances) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '— No instances —';
    selectInstance.appendChild(option);
  } else {
    for (const instance of instances) {
      const option = document.createElement('option');
      option.value = instance.id;
      option.textContent = `${instance.name} · ${instance.version}`;
      option.selected = instance.id === selectedInstanceId;
      selectInstance.appendChild(option);
    }
  }

  const selectAccount = document.getElementById('select-account') as HTMLSelectElement;
  if (noAccounts) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '— Not logged in —';
    selectAccount.appendChild(option);
  } else {
    for (const account of accounts) {
      const option = document.createElement('option');
      option.value = account.uuid;
      option.textContent = account.username;
      option.selected = account.uuid === appConfig?.active_account;
      selectAccount.appendChild(option);
    }
  }

  const serverList = document.getElementById('partner-server-list')!;
  for (const server of SERVER_EXAMPLES) {
    const row = document.createElement('div');
    row.className = 'server-row';
    const icon = document.createElement('div');
    icon.className = 'server-icon-wrap';
    icon.textContent = server.icon;
    const info = document.createElement('div');
    info.className = 'server-info';
    const name = document.createElement('div');
    name.className = 'server-name-text';
    name.textContent = server.name;
    const address = document.createElement('div');
    address.className = 'server-addr';
    address.textContent = server.addr;
    info.append(name, address);
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn btn-secondary';
    copy.textContent = 'Copy IP';
    copy.setAttribute('aria-label', 'Copy address for ' + server.name);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(server.addr);
        showToast('Copied ' + server.addr, 'success');
      } catch {
        showToast('Copy this address: ' + server.addr, 'error');
      }
    });
    row.append(icon, info, copy);
    serverList.appendChild(row);
  }

  selectInstance?.addEventListener('change', () => {
    selectedInstanceId = selectInstance.value;
    const instance = instances.find(item => item.id === selectedInstanceId);
    if (instance) {
      heroVersion.textContent = instance.version;
      loaderBadge.textContent = instance.loader;
      memoryBadge.textContent = `${instance.memory_mb} MB`;
    }
  });

  syncLaunchControls();
  document.getElementById('btn-launch')?.addEventListener('click', handleLaunch);
}

async function handleLaunch() {
  if (launchState !== 'idle') return;
  const accountId = (document.getElementById('select-account') as HTMLSelectElement)?.value;

  if (!selectedInstanceId || !accountId) {
    showToast('Select an instance and account first', 'error');
    return;
  }

  const current = ++attempt;
  launchState = 'starting';
  syncLaunchControls();
  const status = document.getElementById('launch-status');
  if (status) status.textContent = 'Initializing…';
  const fill = document.getElementById('progress-fill') as HTMLElement;
  const label = document.getElementById('progress-label');
  const percent = document.getElementById('progress-pct');
  if (fill) fill.style.width = '0%';
  if (label) label.textContent = '';
  if (percent) percent.textContent = '0%';

  const options: LaunchOptions = {
    instance_id: selectedInstanceId,
    account_uuid: accountId,
    close_launcher: appConfig?.settings.close_on_launch ?? false,
  };

  try {
    await invoke('cmd_launch_game', { opts: options });
    if (attempt !== current) return;
    launchState = 'running';
    syncLaunchControls();
  } catch (error) {
    showToast('Launch failed: ' + error, 'error');
    if (attempt === current) resetLaunch();
  }
}
