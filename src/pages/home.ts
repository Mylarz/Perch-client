// Home / Play Page
import { invoke } from '@tauri-apps/api/core';
import { appConfig } from '../main';
import { showToast } from '../utils/toast';
import type { VersionManifest, LaunchOptions } from '../types';

let selectedInstanceId: string | null = null;
let versions: VersionManifest | null = null;

// Instance names are user-typed, so escape them before putting them in innerHTML.
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Entry point ────────────────────────────────────────────────────
export async function renderHomePage() {
  const container = document.getElementById('page-home')!;

  if (!versions) {
    try {
      versions = await invoke<VersionManifest>('cmd_get_versions');
    } catch {
      versions = { latest: { release: '1.21.4', snapshot: '1.21.4' }, versions: [] };
    }
  }

  const instances = appConfig?.instances ?? [];
  const accounts  = appConfig?.accounts  ?? [];

  // Preserve selection across re-renders
  if (!selectedInstanceId || !instances.find(i => i.id === selectedInstanceId)) {
    selectedInstanceId = instances[0]?.id ?? null;
  }

  const activeInstance = instances.find(i => i.id === selectedInstanceId) ?? instances[0] ?? null;
  const noInstances    = instances.length === 0;
  const noAccounts     = accounts.length === 0;

  // Build release versions list for dropdown (top 30)
  const releaseVersions = (versions?.versions ?? [])
    .filter(v => v.type === 'release')
    .slice(0, 30);

  container.innerHTML = `
    <!-- ── Hero ────────────────────────────────────────────────── -->
    <div class="play-hero">
      <div class="hero-bg"></div>
      <div class="hero-overlay"></div>
      <div class="hero-content">

        <div class="hero-left">
          <div class="hero-eyebrow">Ready to play</div>

          <div class="hero-title-row">
            <div class="hero-version">${activeInstance?.version ?? versions?.latest?.release ?? '1.21.4'}</div>

            ${releaseVersions.length > 0 ? `
              <div class="hero-version-badge" id="hero-version-badge">
                <span>${activeInstance?.version ?? versions?.latest?.release ?? '1.21.4'}</span>
                <span class="chevron">▾</span>
                <div class="version-dropdown" id="version-dropdown">
                  ${releaseVersions.map(v => `
                    <div class="version-dd-item ${v.id === (activeInstance?.version ?? '') ? 'selected' : ''}"
                         data-version="${v.id}">
                      ${v.id}
                      ${v.id === versions?.latest?.release ? '<span style="color:var(--pink);font-size:9px">LATEST</span>' : ''}
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>

          <div class="hero-loader-row">
            ${activeInstance
              ? `<span class="hero-loader-badge">${esc(activeInstance.loader)}</span>
                 <span class="hero-loader-badge">${activeInstance.memory_mb} MB</span>`
              : `<span class="hero-loader-badge">No instance selected</span>`
            }
          </div>
        </div>

      </div>
    </div>

    <!-- ── Launch button (floats with padding on sides) ────────── -->
    <div class="launch-btn-wrap">
      <button class="btn-launch-main" id="btn-launch"
        ${noInstances || noAccounts ? 'disabled' : ''}>
        ${noInstances ? 'CREATE AN INSTANCE FIRST' : noAccounts ? 'LOGIN TO PLAY' : 'LAUNCH'}
      </button>
    </div>

    <!-- ── Selectors row ────────────────────────────────────────── -->
    <div class="launch-selectors">
      <div class="select-wrapper">
        <select class="select-field" id="select-instance">
          ${noInstances
            ? '<option value="">— No instances —</option>'
            : instances.map(i =>
                `<option value="${i.id}" ${i.id === selectedInstanceId ? 'selected' : ''}>${esc(i.name)} · ${i.version}</option>`
              ).join('')
          }
        </select>
      </div>
      <div class="select-wrapper">
        <select class="select-field" id="select-account">
          ${noAccounts
            ? '<option value="">— Not logged in —</option>'
            : accounts.map(a =>
                `<option value="${a.uuid}" ${a.uuid === appConfig?.active_account ? 'selected' : ''}>${esc(a.username)}</option>`
              ).join('')
          }
        </select>
      </div>
    </div>

    <!-- ── Progress (hidden until launch) ───────────────────────── -->
    <div class="launch-progress" id="progress-section">
      <div class="lp-header">
        <span class="lp-status" id="launch-status">Initializing…</span>
        <span class="lp-pct"    id="progress-pct">0%</span>
      </div>
      <div class="lp-file" id="progress-label"></div>
      <div class="lp-bar">
        <div class="lp-fill" id="progress-fill" style="width:0%"></div>
      </div>
    </div>

    <!-- ── Your instances (real data) ───────────────────────────── -->
    <div class="play-bottom-grid" style="grid-template-columns:1fr">
      <div class="servers-card">
        <div class="servers-card-head">Your instances</div>
        ${noInstances
          ? `<div class="server-row">
               <div class="server-info">
                 <div class="server-name-text">No instances yet</div>
                 <div class="server-addr">Create one in the Instances tab</div>
               </div>
             </div>`
          : instances.map(i => `
              <div class="server-row" data-instance="${i.id}">
                <div class="server-info">
                  <div class="server-name-text">${esc(i.name)}</div>
                  <div class="server-addr">${esc(i.loader)} · ${i.version}</div>
                </div>
                <div class="server-players">${i.id === selectedInstanceId ? 'Selected' : ''}</div>
              </div>
            `).join('')
        }
      </div>
    </div>
  `;

  // ── Instance selector ──────────────────────────────────────────
  const selectInstance = document.getElementById('select-instance') as HTMLSelectElement;
  selectInstance?.addEventListener('change', () => {
    selectedInstanceId = selectInstance.value;
    const inst = instances.find(i => i.id === selectedInstanceId);
    // Update hero version display
    const heroVer = container.querySelector<HTMLElement>('.hero-version');
    if (heroVer && inst) heroVer.textContent = inst.version;
  });

  // ── Instance list rows ─────────────────────────────────────────
  container.querySelectorAll<HTMLElement>('[data-instance]').forEach(row => {
    row.addEventListener('click', () => {
      selectedInstanceId = row.dataset.instance ?? null;
      void renderHomePage();
    });
  });

  // ── Version badge dropdown ─────────────────────────────────────
  const badge   = document.getElementById('hero-version-badge');
  const dropdown = document.getElementById('version-dropdown');

  if (badge && dropdown) {
    badge.addEventListener('click', (e) => {
      e.stopPropagation();
      badge.classList.toggle('open');
      dropdown.classList.toggle('open');
    });

    document.addEventListener('click', () => {
      badge.classList.remove('open');
      dropdown.classList.remove('open');
    }, { once: false });

    dropdown.querySelectorAll<HTMLElement>('.version-dd-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        // TODO: picking a version here does nothing yet; the version lives on the instance.
        badge.classList.remove('open');
        dropdown.classList.remove('open');
      });
    });
  }

  // ── Launch button ──────────────────────────────────────────────
  document.getElementById('btn-launch')?.addEventListener('click', handleLaunch);
}

// ── Launch handler ─────────────────────────────────────────────────
async function handleLaunch() {
  const btn       = document.getElementById('btn-launch') as HTMLButtonElement;
  const accountId = (document.getElementById('select-account') as HTMLSelectElement)?.value;

  if (!selectedInstanceId || !accountId) {
    showToast('Select an instance and account first', 'error');
    return;
  }

  btn.disabled    = true;
  btn.textContent = 'LAUNCHING…';

  const progressSection = document.getElementById('progress-section')!;
  progressSection.classList.add('visible');

  const fill  = document.getElementById('progress-fill')  as HTMLElement;
  const label = document.getElementById('progress-label');
  const pct   = document.getElementById('progress-pct');
  if (fill)  fill.style.width  = '0%';
  if (label) label.textContent = '';
  if (pct)   pct.textContent   = '0%';

  const opts: LaunchOptions = {
    instance_id:    selectedInstanceId,
    account_uuid:   accountId,
    close_launcher: appConfig?.settings.close_on_launch ?? false,
  };

  try {
    await invoke('cmd_launch_game', { opts });
    showToast('Game launched!', 'success');
    btn.textContent = 'RUNNING…';
  } catch (e: any) {
    showToast('Launch failed: ' + e, 'error');
    btn.disabled    = false;
    btn.textContent = 'LAUNCH';
    progressSection.classList.remove('visible');
  }
}
