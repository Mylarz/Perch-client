// Perch Client — Main TypeScript SPA Entry Point
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { renderHomePage } from './pages/home';
import { renderInstancesPage } from './pages/instances';
import { renderModsPage } from './pages/mods';
import { renderCosmeticsPage } from './pages/cosmetics';
import { renderSettingsPage } from './pages/settings';
import { showToast } from './utils/toast';
import type { AppConfig } from './types';

// ── State ─────────────────────────────────────────────────────────────────────
let currentPage = 'home';
export let appConfig: AppConfig | null = null;

const AUTH_OVERLAY_ID = 'auth-modal-overlay';

// ── Routing ───────────────────────────────────────────────────────────────────
const PAGES: Record<string, () => Promise<void>> = {
  home:      async () => renderHomePage(),
  instances: async () => renderInstancesPage(),
  mods:      async () => renderModsPage(),
  cosmetics: async () => renderCosmeticsPage(),
  settings:  async () => renderSettingsPage(),
};

export function navigateTo(page: string) {
  if (page === currentPage) return;
  if (!Object.prototype.hasOwnProperty.call(PAGES, page)) return; // unknown page name

  // Deactivate old page and tab
  document.getElementById(`page-${currentPage}`)?.classList.remove('active');
  document.querySelector(`.top-tab[data-page="${currentPage}"]`)?.classList.remove('active');
  // Also clear active from settings gear if it was active
  if (currentPage === 'settings') {
    document.getElementById('btn-settings')?.classList.remove('active');
  }

  currentPage = page;

  // Activate new page
  document.getElementById(`page-${page}`)?.classList.add('active');

  // Activate matching tab (only Play/Mods/Skins/Instances tabs, not Settings)
  const tab = document.querySelector(`.top-tab[data-page="${page}"]`);
  if (tab) {
    tab.classList.add('active');
  } else if (page === 'settings') {
    // Settings has a gear icon button, not a tab — highlight it
    document.getElementById('btn-settings')?.classList.add('active');
  }

  PAGES[page]().catch((e) => {
    console.error(`Rendering page "${page}" failed:`, e);
    showToast(`Could not load this page: ${e}`, 'error');
  });
}

// ── Window controls ─────────────────────────────────────────────────────────────────
function setupWindowControls() {
  document.getElementById('btn-minimize')?.addEventListener('click', () =>
    invoke('cmd_minimize_window')
  );
  document.getElementById('btn-maximize')?.addEventListener('click', () =>
    invoke('cmd_maximize_window')
  );
  document.getElementById('btn-close')?.addEventListener('click', () =>
    invoke('cmd_close_to_tray')
  );

  // Window drag — data-tauri-drag-region only covers truly-empty pixels;
  // with buttons/tabs filling the whole bar there is no empty space.
  // Use startDragging() on mousedown of the topbar, skipping interactive elements.
  const topbar = document.getElementById('topbar');
  if (topbar) {
    topbar.addEventListener('mousedown', async (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, a, .account-badge, #account-badge')) return;
      try {
        await getCurrentWindow().startDragging();
      } catch { /* non-fatal */ }
    });
  }
}

// ── Navigation ────────────────────────────────────────────────────────────────────
function setupNavigation() {
  // Top tabs (Play / Mods / Skins / Instances)
  document.querySelectorAll<HTMLElement>('.top-tab[data-page]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      navigateTo(el.dataset.page!);
    });
  });

  // Settings gear button
  document.getElementById('btn-settings')?.addEventListener('click', () => {
    navigateTo('settings');
  });

  // Account badge → auth modal
  document.getElementById('account-badge')?.addEventListener('click', () => {
    openAuthModal();
  });
}

// ── Config ───────────────────────────────────────────────────────────────────────
export async function reloadConfig() {
  try {
    appConfig = await invoke<AppConfig>('cmd_get_config');
    updateAccountDisplay();
  } catch (e) {
    console.error('Config load failed:', e);
    showToast(`Could not load your saved data: ${e}`, 'error', 8000);
  }
}

function updateAccountDisplay() {
  if (!appConfig) return;
  const activeUuid = appConfig.active_account;
  const account    = appConfig.accounts.find(a => a.uuid === activeUuid);
  const nameEl     = document.getElementById('account-name')!;
  const avatarEl   = document.getElementById('account-avatar')!;

  if (account) {
    nameEl.textContent   = account.username;
    avatarEl.textContent = account.username[0].toUpperCase();
  } else {
    nameEl.textContent   = 'Not logged in';
    avatarEl.textContent = '?';
  }
}

// ── Auth modal ───────────────────────────────────────────────────────────────────
function closeAuthModal() {
  const overlay = document.getElementById(AUTH_OVERLAY_ID);
  if (!overlay) return;
  overlay.classList.remove('open');
  setTimeout(() => overlay.remove(), 300);
}

async function openAuthModal() {
  if (document.getElementById(AUTH_OVERLAY_ID)) return; // already open

  const isLoggedIn = !!appConfig?.active_account;
  const overlay = document.createElement('div');
  overlay.id = AUTH_OVERLAY_ID;
  overlay.className = 'modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-title">${isLoggedIn ? 'Add Account' : 'Microsoft Login'}</div>
      <div class="modal-subtitle">${isLoggedIn ? 'Sign in with another Microsoft account' : 'Sign in with your Microsoft account to play'}</div>
      <div data-step="start">
        <p style="color:var(--text-secondary);font-size:13px;margin-bottom:16px;line-height:1.6">
          Click below to generate a device code. You'll be redirected to Microsoft to sign in.
        </p>
        <button class="btn btn-primary" data-action="start" style="width:100%;justify-content:center">
          Generate Login Code
        </button>
      </div>
      <div data-step="code" style="display:none">
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:8px">
          Go to <strong style="color:var(--pink)" data-role="url">the Microsoft sign-in page</strong> and enter:
        </p>
        <div class="device-code-box">
          <div class="device-code" data-role="code">——————</div>
          <div class="device-code-hint">Waiting for authentication <span class="spinner"></span></div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-action="cancel">Cancel</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  // Everything is looked up inside this overlay so nothing can clash with other elements.
  const stepStart = overlay.querySelector<HTMLElement>('[data-step="start"]')!;
  const stepCode  = overlay.querySelector<HTMLElement>('[data-step="code"]')!;

  overlay.querySelector('[data-action="cancel"]')?.addEventListener('click', closeAuthModal);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeAuthModal(); });

  overlay.querySelector('[data-action="start"]')?.addEventListener('click', async () => {
    try {
      stepStart.style.display = 'none';
      stepCode.style.display  = 'block';

      const result = await invoke<{
        user_code: string;
        verification_url: string;
        device_code: string;
        interval: number;
      }>('cmd_start_auth');

      const codeEl = overlay.querySelector<HTMLElement>('[data-role="code"]');
      const urlEl  = overlay.querySelector<HTMLElement>('[data-role="url"]');
      if (codeEl) codeEl.textContent = result.user_code;
      // Show the address Microsoft actually returned instead of a hard-coded one
      if (urlEl && result.verification_url) {
        urlEl.textContent = result.verification_url.replace(/^https?:\/\//, '');
      }
    } catch (e: any) {
      showToast('Auth failed: ' + e, 'error');
      closeAuthModal();
    }
  });
}

// ── Event listeners ─────────────────────────────────────────────────────────────────
async function setupEventListeners() {
  await listen('launch_status', (event) => {
    const statusEl = document.getElementById('launch-status');
    if (statusEl) statusEl.textContent = event.payload as string;
  });

  await listen('download_progress', (event: any) => {
    const { downloaded, total, file } = event.payload;
    const pct   = total > 0 ? Math.round((downloaded / total) * 100) : 0;
    const fill  = document.getElementById('progress-fill')  as HTMLElement;
    const label = document.getElementById('progress-label');
    const pctEl = document.getElementById('progress-pct');
    if (fill)  fill.style.width  = `${pct}%`;
    if (label) label.textContent = file;
    if (pctEl) pctEl.textContent = `${pct}%`;
  });

  // Payload is the JVM exit code (null if it was killed by a signal)
  await listen('game_exited', (event) => {
    const code = event.payload as number | null;
    const btn = document.getElementById('btn-launch') as HTMLButtonElement;
    if (btn) { btn.disabled = false; btn.textContent = 'LAUNCH'; }
    const prog = document.getElementById('progress-section');
    if (prog) prog.classList.remove('visible');
    if (code === 0 || code === null || code === undefined) {
      showToast('Game session ended', 'info');
    } else {
      showToast(
        `Minecraft exited with code ${code}. Details are in the instance's logs folder (perch-stderr.log).`,
        'error',
        10000
      );
    }
    reloadConfig();
  });

  await listen('auth_success', async () => {
    closeAuthModal();
    await reloadConfig();
    await PAGES['home']();
    showToast('Microsoft Login Successful!', 'success');
  });

  await listen('auth_error', (event) => {
    closeAuthModal();
    showToast('Login failed: ' + (event.payload as string), 'error');
  });
}

// ── Bootstrap ──────────────────────────────────────────────────────────────────────
async function init() {
  setupWindowControls();
  setupNavigation();
  await reloadConfig();
  await setupEventListeners();
  await PAGES['home']();
}

document.addEventListener('DOMContentLoaded', init);
