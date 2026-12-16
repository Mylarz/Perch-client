import { drawIsland } from '../island';
import { invoke } from '@tauri-apps/api/core';
import { appConfig, navigateTo } from '../main';
import { showToast } from '../utils/toast';
import type { LaunchOptions } from '../types';

let selectedInstanceId: string | null = null;
let selectedAccountId: string | null = null;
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
  const forge = appConfig?.instances.find(i => i.id === selectedInstanceId)?.loader === 'Forge';
  button.disabled = busy || !appConfig;
  const switcher = document.querySelector<HTMLButtonElement>('#switch-instance');
  if (switcher) switcher.disabled = busy;
  button.textContent = launchState === 'starting' ? 'Launching…'
    : launchState === 'running' ? 'Running'
    : !appConfig ? 'Unavailable' : empty ? 'Create instance' : forge ? 'Change loader'
    : signedOut ? 'Sign in' : 'Launch';
  document.querySelectorAll<HTMLButtonElement>('.instance-choice').forEach(el => el.disabled = busy);
  const account = document.getElementById('select-account') as HTMLSelectElement | null;
  if (account) account.disabled = busy;
  document.getElementById('progress-section')?.classList.toggle('visible', launchState === 'starting');
}

const SERVERS = [
  { name: 'Hypixel', addr: 'mc.hypixel.net', mark: 'H' },
  { name: 'CubeCraft', addr: 'play.cubecraft.net', mark: 'C' },
];

function memory(mb: number) {
  return mb % 1024 === 0 ? (mb / 1024) + ' GB' : mb + ' MB';
}

export async function renderHomePage() {
  const container = document.getElementById('page-home')!;
  const instances = appConfig?.instances ?? [];
  const accounts = appConfig?.accounts ?? [];
  const active = instances.find(i => i.id === selectedInstanceId) ?? instances[0];
  selectedInstanceId = active?.id ?? null;
  const account = accounts.find(a => a.uuid === selectedAccountId)
    ?? accounts.find(a => a.uuid === appConfig?.active_account) ?? accounts[0];
  selectedAccountId = account?.uuid ?? null;

  container.innerHTML = `
    <section class="play-hero" aria-label="Game launch">
        <button id="servers" popovertarget="server-menu">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg>
          Server addresses
        </button>
      <div class="sky-art" aria-hidden="true">
        <div class="orbit"></div>
        <canvas width="900" height="960"></canvas>
      </div>
      <div class="game-kicker"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 2 2 7.5 12 13l10-5.5zM2 7.5v10L12 23l10-5.5v-10M12 13v10"/></svg>Minecraft Java Edition</div>
      <h1 id="game-title"></h1>
      <div id="game-info"></div>
      <div class="launch-actions">
        <button id="btn-launch"></button>
        <button id="switch-instance" popovertarget="picker">
          Switch instance
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.7" aria-hidden="true"><path d="m4 10 4-4 4 4"/></svg>
        </button>
        <select id="select-account" aria-label="Launch account"></select>
      </div>
    </section>
    <div class="launch-progress" id="progress-section" role="status">
      <div class="lp-header">
        <span class="lp-status" id="launch-status">Initializing…</span>
        <span class="lp-pct" id="progress-pct">0%</span>
      </div>
      <div class="lp-file" id="progress-label"></div>
      <div class="lp-bar"><div class="lp-fill" id="progress-fill"></div></div>
    </div>
    <section popover class="shelf" id="picker" aria-label="Switch instance">
      <div class="list-heading">
        <h2>Instances</h2>
        <button id="manage-instances">Manage <span aria-hidden="true">↗</span></button>

      </div>
      <div id="instance-list" aria-label="Choose instance"></div>
    </section>
    <section popover id="server-menu" aria-label="Server addresses">
      <div id="server-list"></div>
    </section>`;

  drawIsland(container.querySelector('canvas')!);
  const select = document.getElementById('select-account') as HTMLSelectElement;
  for (const a of accounts) select.add(new Option(a.username, a.uuid, false, a.uuid === selectedAccountId));
  select.hidden = accounts.length < 2;
  select.addEventListener('change', () => { selectedAccountId = select.value; });
  const title = document.getElementById('game-title')!;
  const info = document.getElementById('game-info')!;
  const list = document.getElementById('instance-list')!;

  const picker = document.getElementById('picker')!;
  const trigger = document.getElementById('switch-instance')!;
  trigger.hidden = !instances.length;
  picker.addEventListener('toggle', () => {
    if (picker.matches(':popover-open')) {
      list.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    }
  });

  function updateSelection() {
    const current = instances.find(i => i.id === selectedInstanceId);
    title.textContent = current?.name ?? (appConfig ? 'Welcome to Perch' : 'Settings unavailable');
    title.title = title.textContent;
    info.textContent = current
      ? [current.version, current.loader, memory(current.memory_mb) + ' RAM'].join('   ·   ')
      : appConfig ? 'Create your first instance to get started.' : 'Restart Perch to reload your settings.';
    list.querySelectorAll('button').forEach(row =>
      row.setAttribute('aria-pressed', String(row.dataset.id === selectedInstanceId)));
    syncLaunchControls();
  }

  for (const instance of instances) {
    const row = document.createElement('button');
    row.className = 'instance-choice';
    row.dataset.id = instance.id;
    row.innerHTML = `<svg class="block-icon" width="38" height="38" viewBox="0 0 36 36" aria-hidden="true">
      <path fill="#9d6841" d="M2 10v17l16 8V18Z"/><path fill="#6c4637" d="M18 18v17l16-8V10Z"/>
      <path fill="#754933" d="M5 19l4 2v4l-4-2zm7 8 4 2v3l-4-2z"/>
      <path fill="#b47e57" d="M21 25l4-2v4l-4 2zm7-3 3-2v4l-3 2z"/>
      <path fill="#62964a" d="M2 10v6l4 2v-2l5 3v3l4 2v-3l3 2v-5Z"/>
      <path fill="#446f3a" d="M18 18v6l5-3v-2l4-2v3l4-2v-3l3-1v-4Z"/>
      <path fill="#9ed364" d="M2 10l16-8 16 8-16 8Z"/>
      <path fill="#78af4e" d="M9 10l4-2 4 2-4 2zm9-4 4-2 4 2-4 2zm1 7 5-3 4 2-5 3z"/>
    </svg><span class="row-copy"><strong></strong><small></small></span><span class="chosen-mark" aria-hidden="true"></span>`;
    row.querySelector('strong')!.textContent = instance.name;
    row.querySelector('small')!.textContent = [instance.loader, instance.version, memory(instance.memory_mb)].join(' · ');
    row.addEventListener('click', () => {
      selectedInstanceId = instance.id;
      updateSelection();
      picker.hidePopover();
      trigger.focus();
    });
    list.appendChild(row);
  }
  if (!instances.length) list.textContent = 'Your saved instances will appear here.';
  updateSelection();
  document.getElementById('manage-instances')!.onclick = () => {
    picker.hidePopover();
    navigateTo('instances');
  };
  document.getElementById('btn-launch')!.onclick = () => {
    if (!instances.length || instances.find(i => i.id === selectedInstanceId)?.loader === 'Forge') {
      navigateTo('instances');
    } else if (!accounts.length) {
      document.getElementById('account-badge')?.click();
    } else {
      void handleLaunch();
    }
  };

  const servers = document.getElementById('server-list')!;
  for (const server of SERVERS) {
    const row = document.createElement('div');
    row.className = 'server-row';
    row.innerHTML = `<span class="server-mark" aria-hidden="true"></span>
      <span class="row-copy"><strong></strong><small></small></span>
      <button class="copy-ip" title="Copy server address">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <rect x="8" y="8" width="13" height="13" rx="3"/><path d="M5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2"/>
        </svg>Copy IP
      </button>`;
    row.querySelector('.server-mark')!.textContent = server.mark;
    row.querySelector('strong')!.textContent = server.name;
    row.querySelector('small')!.textContent = server.addr;
    const copy = row.querySelector('button')!;
    copy.setAttribute('aria-label', 'Copy address for ' + server.name);
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(server.addr);
        showToast('Copied ' + server.addr, 'success');
      } catch {
        showToast('Select the address to copy it manually.', 'info');
      }
    };
    servers.appendChild(row);
  }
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
