// Home / Play Page — Feather-style layout
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, VersionManifest, LaunchOptions } from '../types';

let selectedInstanceId: string | null = null;
let versions: VersionManifest | null = null;

// ── Partner servers (static showcase) ─────────────────────────────
const PARTNER_SERVERS = [
  { icon: '⚔',  name: 'Hypixel',     addr: 'mc.hypixel.net',  players: '32k' },
  { icon: '🏝',  name: 'Mineplex',    addr: 'us.mineplex.com', players: '4k'  },
  { icon: '🌸',  name: 'CubeCraft',   addr: 'play.cubecraft.net', players: '8k' },
];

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
              ? `<span class="hero-loader-badge">${activeInstance.loader}</span>
                 <span class="hero-loader-badge" style="background:rgba(244,114,182,0.1);border-color:rgba(244,114,182,0.25);color:var(--pink)">
                   ${activeInstance.memory_mb} MB
                 </span>`
              : `<span class="hero-loader-badge">No instance selected</span>`
            }
          </div>
        </div>

        <!-- Side icons -->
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
                `<option value="${i.id}" ${i.id === selectedInstanceId ? 'selected' : ''}>${i.name} · ${i.version}</option>`
              ).join('')
          }
        </select>
      </div>
      <div class="select-wrapper">
        <select class="select-field" id="select-account">
          ${noAccounts
            ? '<option value="">— Not logged in —</option>'
            : accounts.map(a =>
                `<option value="${a.uuid}" ${a.uuid === appConfig?.active_account ? 'selected' : ''}>${a.username}</option>`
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

    <!-- ── Bottom content grid ──────────────────────────────────── -->
    <div class="play-bottom-grid">

      <!-- News card -->
      <div class="news-card">
        <div class="news-img-art">
          <span class="news-badge">Update</span>
        </div>
        <div class="news-body">
          <div class="news-title">Blossom v2 — Major UI redesign & performance improvements</div>
          <div class="news-date">April 2025</div>
        </div>
      </div>

      <!-- Partner servers -->
      <div class="servers-card">
        <div class="servers-card-head">Partner Servers</div>
        ${PARTNER_SERVERS.map(s => `
          <div class="server-row">
            <div class="server-icon-wrap">${s.icon}</div>
            <div class="server-info">
              <div class="server-name-text">${s.name}</div>
              <div class="server-addr">${s.addr}</div>
            </div>
            <div class="server-players">
              <div class="player-dot"></div>
              ${s.players}
            </div>
          </div>
        `).join('')}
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
        // This just changes the visual display; actual version is on the instance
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
