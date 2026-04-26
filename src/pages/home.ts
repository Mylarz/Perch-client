// Home / Launch Page
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, VersionManifest, LaunchOptions } from '../types';

let selectedInstanceId: string | null = null;
let versions: VersionManifest | null = null;

export async function renderHomePage() {
  const container = document.getElementById('page-home')!;

  if (!versions) {
    try {
      versions = await invoke<VersionManifest>('cmd_get_versions');
    } catch {
      versions = { latest: { release: '1.20.4', snapshot: '1.20.4' }, versions: [] };
    }
  }

  const instances = appConfig?.instances ?? [];
  selectedInstanceId = instances[0]?.id ?? null;
  const hasAccount = (appConfig?.accounts ?? []).length > 0;
  const canLaunch = instances.length > 0 && hasAccount;

  container.innerHTML = `
    <div class="launch-hero">
      <div class="hero-title">BLOSSOM</div>
      <div class="hero-subtitle">High Performance Minecraft Client</div>
    </div>

    <div style="max-width:580px;margin:0 auto;display:flex;flex-direction:column;gap:20px">

      <!-- Selectors row -->
      <div class="launch-config">
        <select class="select-field" id="select-instance" style="flex:1;min-width:0">
          ${instances.length === 0
            ? '<option value="">— No instances —</option>'
            : instances.map(i => `<option value="${i.id}">${i.name} · ${i.version}</option>`).join('')
          }
        </select>
        <select class="select-field" id="select-account" style="min-width:140px;flex-shrink:0">
          ${(appConfig?.accounts ?? []).length === 0
            ? '<option value="">— No accounts —</option>'
            : (appConfig?.accounts ?? []).map(a =>
                `<option value="${a.uuid}" ${a.uuid === appConfig?.active_account ? 'selected' : ''}>${a.username}</option>`
              ).join('')
          }
        </select>
      </div>

      <!-- Launch button -->
      <div style="display:flex;justify-content:center">
        <button class="btn-launch" id="btn-launch" ${canLaunch ? '' : 'disabled'}>
          LAUNCH
        </button>
      </div>

      <!-- Progress -->
      <div class="progress-container" id="progress-section" style="display:none">
        <div class="progress-label">
          <span id="progress-label" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:400px"></span>
          <span id="progress-pct" style="flex-shrink:0;margin-left:8px">0%</span>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" id="progress-fill" style="width:0%"></div>
        </div>
        <div class="status-text" id="launch-status"></div>
      </div>

      <!-- Active instance info -->
      <div class="panel" id="instance-info-panel">
        <div class="panel-title">Active Instance</div>
        <div id="instance-info-body">${renderInstanceInfo(instances[0] ?? null)}</div>
      </div>

    </div>
  `;

  const selectInstance = document.getElementById('select-instance') as HTMLSelectElement;
  selectInstance?.addEventListener('change', () => {
    selectedInstanceId = selectInstance.value;
    const inst = instances.find(i => i.id === selectedInstanceId);
    document.getElementById('instance-info-body')!.innerHTML = renderInstanceInfo(inst ?? null);
  });

  document.getElementById('btn-launch')?.addEventListener('click', handleLaunch);
}

function renderInstanceInfo(inst: Instance | null) {
  if (!inst) {
    return `<p style="color:var(--text-muted);font-family:var(--font-mono);font-size:12px;">
      No instance selected. Create one in the Instances tab.
    </p>`;
  }

  const loaderClass = inst.loader.toLowerCase();
  const mods = inst.mods;
  const activeModCount = Object.values(mods).filter(Boolean).length;
  const totalMods = Object.keys(mods).length;

  return `
    <div style="display:flex;align-items:flex-start;gap:20px;flex-wrap:wrap">
      <div style="flex:1;min-width:180px">
        <div style="font-size:15px;font-weight:700;color:var(--text-primary);margin-bottom:8px">${inst.name}</div>
        <div class="instance-meta" style="margin-bottom:10px">
          <span class="badge badge-${loaderClass}">${inst.loader}</span>
          <span class="badge badge-version">${inst.version}</span>
        </div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);display:flex;flex-direction:column;gap:3px">
          <span>${inst.memory_mb} MB RAM</span>
          <span>${activeModCount}/${totalMods} modules active</span>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px 20px">
        ${Object.entries(mods).map(([key, val]) => `
          <div style="font-family:var(--font-mono);font-size:10px;display:flex;align-items:center;gap:5px">
            <span style="color:${val ? 'var(--accent)' : 'var(--text-muted)'}">●</span>
            <span style="color:${val ? 'var(--text-secondary)' : 'var(--text-muted)'}">
              ${key.replace(/_/g, ' ')}
            </span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

async function handleLaunch() {
  const btn = document.getElementById('btn-launch') as HTMLButtonElement;
  const accountId = (document.getElementById('select-account') as HTMLSelectElement)?.value;

  if (!selectedInstanceId || !accountId) {
    showToast('Select an instance and account first', 'error');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'LAUNCHING...';

  const progressSection = document.getElementById('progress-section')!;
  progressSection.style.display = 'block';

  const fill = document.getElementById('progress-fill') as HTMLElement;
  const pctEl = document.getElementById('progress-pct');
  const labelEl = document.getElementById('progress-label');
  if (fill) fill.style.width = '0%';
  if (pctEl) pctEl.textContent = '0%';
  if (labelEl) labelEl.textContent = '';

  const opts: LaunchOptions = {
    instance_id: selectedInstanceId,
    account_uuid: accountId,
    close_launcher: appConfig?.settings.close_on_launch ?? false,
  };

  try {
    await invoke('cmd_launch_game', { opts });
    showToast('Game launched!', 'success');
    btn.textContent = 'RUNNING...';
  } catch (e: any) {
    showToast('Launch failed: ' + e, 'error');
    btn.disabled = false;
    btn.textContent = 'LAUNCH';
    progressSection.style.display = 'none';
  }
}
