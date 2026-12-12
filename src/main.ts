// Blossom Client — Main TypeScript SPA Entry Point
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

// ── State ─────────────────────────────────────────────────────────
let currentPage = 'home';
let activeAuthModal: HTMLElement | null = null;
export let appConfig: AppConfig | null = null;

// ── Routing ───────────────────────────────────────────────────────
const PAGES: Record<string, () => Promise<void>> = {
  home:      async () => renderHomePage(),
  instances: async () => renderInstancesPage(),
  mods:      async () => renderModsPage(),
  cosmetics: async () => renderCosmeticsPage(),
  settings:  async () => renderSettingsPage(),
};

export function navigateTo(page: string) {
  if (page === currentPage) return;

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

  // Activate matching tab (only Play/Mods/Skins/Servers tabs, not Settings)
  const tab = document.querySelector(`.top-tab[data-page="${page}"]`);
  if (tab) {
    tab.classList.add('active');
  } else if (page === 'settings') {
    // Settings has a gear icon button, not a tab — highlight it
    document.getElementById('btn-settings')?.classList.add('active');
  }

  PAGES[page]?.();
}

// ── Window controls ───────────────────────────────────────────────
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

// ── Navigation ────────────────────────────────────────────────────
function setupNavigation() {
  // Top tabs (Play / Mods / Skins / Servers)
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

// ── Config ────────────────────────────────────────────────────────
export async function reloadConfig() {
  try {
    appConfig = await invoke<AppConfig>('cmd_get_config');
    updateAccountDisplay();
  } catch (e) {
    console.error('Config load failed:', e);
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

// ── Auth modal ────────────────────────────────────────────────────
async function openAuthModal() {
  if (activeAuthModal?.isConnected) return;
  const isLoggedIn = !!appConfig?.active_account;
  const overlay = document.createElement('div');
  activeAuthModal = overlay;
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-title">${isLoggedIn ? 'Add Account' : 'Microsoft Login'}</div>
      <div class="modal-subtitle">${isLoggedIn ? 'Sign in with another Microsoft account' : 'Sign in with your Microsoft account to play'}</div>
      <div id="auth-step-start">
        <p style="color:var(--text-secondary);font-size:13px;margin-bottom:16px;line-height:1.6">
          Click below to generate a device code. You'll be redirected to Microsoft to sign in.
        </p>
        <button class="btn btn-primary" id="btn-start-auth" style="width:100%;justify-content:center">
          Generate Login Code
        </button>
      </div>
      <div id="auth-step-code" style="display:none">
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:8px">
          Go to <strong style="color:var(--pink)">microsoft.com/devicelogin</strong> and enter:
        </p>
        <div class="device-code-box">
          <div class="device-code" id="auth-device-code">——————</div>
          <div class="device-code-hint">Waiting for authentication <span class="spinner"></span></div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="btn-auth-cancel">Cancel</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  let authStarting = false;
  let authActive = false;
  let cancelAfterStart = false;

  const close = () => {
    if (authStarting) {
      cancelAfterStart = true;
    } else if (authActive) {
      authActive = false;
      void invoke('cmd_cancel_auth').catch(() => {});
    }
    overlay.classList.remove('open');
    setTimeout(() => {
      overlay.remove();
      if (activeAuthModal === overlay) activeAuthModal = null;
    }, 300);
  };

  document.getElementById('btn-auth-cancel')?.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  document.getElementById('btn-start-auth')?.addEventListener('click', async () => {
    try {
      authStarting = true;
      document.getElementById('auth-step-start')!.style.display = 'none';
      document.getElementById('auth-step-code')!.style.display  = 'block';

      const result = await invoke<{
        user_code: string;
        verification_url: string;
        interval: number;
      }>('cmd_start_auth');
      authStarting = false;
      authActive = true;
      if (cancelAfterStart || !overlay.isConnected) {
        authActive = false;
        await invoke('cmd_cancel_auth').catch(() => {});
        return;
      }
      document.getElementById('auth-device-code')!.textContent = result.user_code;
    } catch (e: any) {
      authStarting = false;
      showToast('Auth failed: ' + e, 'error');
      close();
    }
  });
}

// ── Event listeners ───────────────────────────────────────────────
async function setupEventListeners() {
  await listen('launch_status', (event) => {
    const statusEl = document.getElementById('launch-status');
    if (statusEl) statusEl.textContent = event.payload as string;
  });

  await listen('download_progress', (event: any) => {
    const { downloaded, total, file } = event.payload;
    const pct   = Math.round((downloaded / total) * 100);
    const fill  = document.getElementById('progress-fill')  as HTMLElement;
    const label = document.getElementById('progress-label');
    const pctEl = document.getElementById('progress-pct');
    if (fill)  fill.style.width  = `${pct}%`;
    if (label) label.textContent = file;
    if (pctEl) pctEl.textContent = `${pct}%`;
  });

  await listen('game_exited', (event) => {
    const btn = document.getElementById('btn-launch') as HTMLButtonElement;
    if (btn) { btn.disabled = false; btn.textContent = 'LAUNCH'; }
    const prog = document.getElementById('progress-section');
    if (prog) prog.classList.remove('visible');

    const result = event.payload as {
      success?: boolean;
      exit_code?: number | null;
      error?: string;
      log_path?: string;
    };
    if (result?.success) {
      showToast('Minecraft closed normally.', 'info');
    } else {
      const reason = result?.exit_code != null
        ? `exit code ${result.exit_code}`
        : (result?.error ?? 'unknown process error');
      const log = result?.log_path ? ` Log: ${result.log_path}` : '';
      showToast(`Minecraft stopped with ${reason}.${log}`, 'error');
    }
    reloadConfig();
  });

  await listen('auth_success', async () => {
    const overlay = activeAuthModal;
    if (overlay) {
      overlay.classList.remove('open');
      setTimeout(() => {
        overlay.remove();
        if (activeAuthModal === overlay) activeAuthModal = null;
      }, 300);
    }
    await reloadConfig();
    await PAGES['home']();
    showToast('Microsoft Login Successful!', 'success');
  });

  await listen('auth_error', (event) => {
    const overlay = activeAuthModal;
    if (overlay) {
      overlay.classList.remove('open');
      setTimeout(() => {
        overlay.remove();
        if (activeAuthModal === overlay) activeAuthModal = null;
      }, 300);
    }
    showToast('Login failed: ' + (event.payload as string), 'error');
  });
}

// ── Bootstrap ─────────────────────────────────────────────────────
async function init() {
  setupWindowControls();
  setupNavigation();
  await reloadConfig();
  await setupEventListeners();
  await PAGES['home']();
}

document.addEventListener('DOMContentLoaded', init);
