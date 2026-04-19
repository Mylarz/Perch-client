// Home / Launch Page
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, VersionManifest, LaunchOptions } from '../types';

let selectedInstanceId: string | null = null;
let versions: VersionManifest | null = null;

export async function renderHomePage() {
  const container = document.getElementById('page-home')!;

  // Load versions list (cached after first load)
  if (!versions) {
    try {
      versions = await invoke<VersionManifest>('cmd_get_versions');
    } catch {
      versions = { latest: { release: '1.20.4', snapshot: '1.20.4' }, versions: [] };
    }
  }

  const instances = appConfig?.instances ?? [];
  selectedInstanceId = instances[0]?.id ?? null;

  container.innerHTML = `
    <div class="launch-hero">
      <div class="hero-title">BLOSSOM</div>
      <div class="hero-subtitle">High Performance Minecraft Client</div>
    </div>

    <div style="max-width:600px;margin:0 auto;">
      <!-- Instance & version selector -->
      <div class="launch-config">
        <select class="select-field" id="select-instance" style="flex:1">
          ${instances.length === 0
            ? '<option value="">— No instances —</option>'
            : instances.map(i => `<option value="${i.id}">${i.name} · ${i.version}</option>`).join('')
          }
        </select>
        <select class="select-field" id="select-account" style="min-width:140px">
          ${(appConfig?.accounts ?? []).length === 0
            ? '<option value="">— No accounts —</option>'
            : (appConfig?.accounts ?? []).map(a =>
                `<option value="${a.uuid}" ${a.uuid === appConfig?.active_account ? 'selected' : ''}>${a.username}</option>`
              ).join('')
          }
        </select>
      </div>

      <!-- Launch button -->
      <div style="display:flex;justify-content:center;margin:24px 0 20px;">
        <button class="btn-launch" id="btn-launch" ${instances.length === 0 || (appConfig?.accounts ?? []).length === 0 ? 'disabled' : ''}>
          LAUNCH
        </button>
      </div>

      <!-- Progress -->
      <div class="progress-container" id="progress-section" style="display:none">
        <div class="progress-label">
          <span id="progress-label" style="font-size:10px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:340px"></span>
          <span id="progress-pct" style="flex-shrink:0">0%</span>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" id="progress-fill" style="width:0%"></div>
        </div>
        <div class="status-text" id="launch-status">Initializing...</div>
      </div>

      <!-- Active instance info panel -->
      <div class="panel" id="instance-info-panel">
        <div class="panel-title">Active Instance</div>
        <div id="instance-info-body">${renderInstanceInfo(instances[0] ?? null)}</div>
      </div>
    </div>
  `;

  // Events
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
    return `<p style="color:var(--text-muted);font-family:var(--font-mono);font-size:12px;">No instance selected. Create one in the Instances tab.</p>`;
  }

  const loaderClass = inst.loader.toLowerCase();
  const mods = inst.mods;
  const activeModCount = Object.values(mods).filter(Boolean).length;

  return `
    <div style="display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap">
      <div style="flex:1;min-width:200px">
        <div style="font-size:16px;font-weight:700;margin-bottom:8px;">${inst.name}</div>
        <div class="instance-meta" style="margin-bottom:10px">
          <span class="badge badge-${loaderClass}">${inst.loader}</span>
          <span class="badge badge-version">${inst.version}</span>
        </div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted)">
          RAM: ${inst.memory_mb} MB &nbsp;·&nbsp; Mods: ${activeModCount}/7 active
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:4px">
        ${Object.entries(mods).map(([key, val]) => `
          <div style="font-family:var(--font-mono);font-size:10px;display:flex;align-items:center;gap:6px">
            <span style="color:${val ? 'var(--success)' : 'var(--text-muted)'}">
              ${val ? '●' : '○'}
            </span>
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

  const opts: LaunchOptions = {
    instance_id: selectedInstanceId,
    account_uuid: accountId,
    close_launcher: appConfig?.settings.close_on_launch ?? false,
  };

  try {
    await invoke('cmd_launch_game', { opts });
    showToast('Game launched successfully!', 'success');
    btn.textContent = 'RUNNING...';
  } catch (e: any) {
    showToast('Launch failed: ' + e, 'error');
    btn.disabled = false;
    btn.textContent = 'LAUNCH';
    progressSection.style.display = 'none';
  }
}
