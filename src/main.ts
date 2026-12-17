// Perch Client — Main TypeScript SPA Entry Point
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { renderHomePage, endSession } from './pages/home';
import { renderInstancesPage } from './pages/instances';
import { renderModsPage } from './pages/mods';
import { renderCosmeticsPage } from './pages/cosmetics';
import { renderSettingsPage } from './pages/settings';
import { showToast } from './utils/toast';
import type { AppConfig } from './types';

// ── State ─────────────────────────────────────────────────────────
let currentPage = 'home';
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

  const bar = document.querySelector<HTMLElement>('.top-tabs')!;
  const tabs = Array.from(bar.querySelectorAll<HTMLElement>('[data-page]'));
  const next = tabs.findIndex(t => t.dataset.page === page);
  if (next < 0) return;
  const previous = tabs.findIndex(t => t.dataset.page === currentPage);
  const old = document.getElementById('page-' + currentPage);
  old?.classList.remove('active', 'tab-change');
  bar.style.setProperty('--tab', String(next));
  tabs.forEach((tab, i) => {
    tab.classList.toggle('active', i === next);
    if (i === next) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  const panel = document.getElementById('page-' + page)!;
  panel.style.setProperty('--from', next > previous ? '46px' : '-46px');
  panel.classList.add('active', 'tab-change');
  document.getElementById('content')?.scrollTo(0, 0);
  currentPage = page;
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

  // One drag handler for the blank header and gaps between controls.
  document.getElementById('topbar')?.addEventListener('mousedown', e => {
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    if (e.target.closest('button, input, select, a, #account-badge, [role="button"]')) return;
    e.preventDefault();
    const action = e.detail === 2 ? invoke('cmd_maximize_window') : getCurrentWindow().startDragging();
    void action.catch(error => console.error('Window control failed', error));
  });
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
    avatarEl.textContent = account.username.charAt(0).toUpperCase() || '?';
  } else {
    nameEl.textContent   = 'Not logged in';
    avatarEl.textContent = '?';
  }
}

// ── Auth modal ────────────────────────────────────────────────────
async function openAuthModal() {
  if (document.getElementById('auth-modal-overlay')) return;
  const isLoggedIn = !!appConfig?.active_account;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'auth-modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-title">${isLoggedIn ? 'Add Account' : 'Microsoft Login'}</div>
      <div class="modal-subtitle">${isLoggedIn ? 'Sign in with another Microsoft account' : 'Sign in with your Microsoft account to play'}</div>
      <div id="auth-step-start">
        <div id="auth-setup" hidden style="font-size:13px;line-height:1.55;margin-bottom:16px">
          <strong>Set up Microsoft sign-in</strong>
          <p style="margin:6px 0 12px;color:var(--text-secondary)">
            This test build needs Perch’s own Microsoft Entra registration.
            Use a personal-account app with public client flows enabled.
            Enter only the public ID from your own registration. Never enter a secret or password.
          </p>
          <label for="auth-app-id">Application (client) ID</label>
          <input id="auth-app-id" class="form-input" autocomplete="off" spellcheck="false"
            maxlength="38" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            style="display:block;width:100%;margin-top:5px;padding:10px;background:#17171a;color:white;border:1px solid #555;border-radius:8px">
        </div>
        <p id="auth-hint" style="color:var(--text-secondary);font-size:13px;margin-bottom:16px;line-height:1.6">
          Checking Microsoft sign-in settings…
        </p>
        <p id="auth-failure" role="alert" hidden style="color:#ffbfbf;margin-bottom:12px;user-select:text;overflow-wrap:anywhere"></p>
        <button class="btn btn-primary" id="btn-start-auth" disabled style="width:100%;justify-content:center">
          Generate Login Code
        </button>
      </div>
      <div id="auth-step-code" style="display:none">
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:8px">
          Enter this code at <strong id="auth-address">Microsoft</strong>.
        </p>
        <div class="device-code-box">
          <div class="device-code" id="auth-device-code">——————</div>
          <button type="button" class="btn btn-secondary" id="auth-copy" disabled>Copy code</button>
          <div class="device-code-hint" id="auth-expiry">Requesting a code…</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="btn-auth-cancel">Cancel</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  let authStarted = false;
  const close = () => {
    if (authStarted) {
      void invoke('cmd_cancel_auth').catch(error => console.error('Could not cancel sign-in:', error));
      authStarted = false;
    }
    overlay.classList.remove('open');
    setTimeout(() => overlay.remove(), 300);
  };

  overlay.querySelector('#btn-auth-cancel')?.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  const start = overlay.querySelector<HTMLButtonElement>('#btn-start-auth')!;
  const setup = overlay.querySelector<HTMLElement>('#auth-setup')!;
  const appId = overlay.querySelector<HTMLInputElement>('#auth-app-id')!;
  const failure = overlay.querySelector<HTMLElement>('#auth-failure')!;
  const hint = overlay.querySelector<HTMLElement>('#auth-hint')!;
  const fail = (error: unknown) => {
    authStarted = false;
    overlay.querySelector<HTMLElement>('#auth-step-start')!.style.display = 'block';
    overlay.querySelector<HTMLElement>('#auth-step-code')!.style.display = 'none';
    failure.textContent = String(error);
    failure.hidden = false;
  };
  overlay.addEventListener('perch-login-error', e => {
    if (authStarted) fail((e as CustomEvent).detail);
  });
  const update = () => {
    const id = appId.value.trim();
    const valid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) && /[1-9a-f]/i.test(id);
    start.disabled = !setup.hidden && !valid;
    hint.textContent = start.disabled
      ? 'A valid public application ID is required to request a code.'
      : 'Generate a code to open Microsoft sign-in in your browser.';
  };
  try {
    setup.hidden = await invoke<boolean>('cmd_auth_configured');
    if (!setup.hidden) {
      try { appId.value = localStorage.getItem('perch.publicAppId') || ''; } catch { /* optional */ }
      appId.addEventListener('input', update);
    }
    update();
  } catch {
    hint.textContent = 'Could not load Microsoft settings. Restart Perch and try again.';
    return;
  }
  let attempt = 0;
  start.addEventListener('click', async () => {
    if (start.disabled || authStarted) return;
    const current = ++attempt;
    failure.hidden = true;
    const clientId = setup.hidden ? null : appId.value.trim();
    overlay.querySelector<HTMLElement>('#auth-device-code')!.textContent = '——————';
    overlay.querySelector<HTMLElement>('#auth-expiry')!.textContent = 'Requesting a code…';
    overlay.querySelector<HTMLButtonElement>('#auth-copy')!.disabled = true;
    try {
      authStarted = true;
      overlay.querySelector<HTMLElement>('#auth-step-start')!.style.display = 'none';
      overlay.querySelector<HTMLElement>('#auth-step-code')!.style.display = 'block';

      const result = await invoke<{
        user_code: string;
        verification_url: string;
        expires_in: number;
        interval: number;
      }>('cmd_start_auth', { clientId });
      if (!authStarted || current !== attempt || !overlay.isConnected) return;
      if (clientId) {
        try { localStorage.setItem('perch.publicAppId', clientId); } catch { /* optional */ }
      }
      const code = overlay.querySelector<HTMLElement>('#auth-device-code')!;
      code.textContent = result.user_code;
      code.style.userSelect = 'text';
      overlay.querySelector<HTMLElement>('#auth-address')!.textContent = result.verification_url;
      const copy = overlay.querySelector<HTMLButtonElement>('#auth-copy')!;
      copy.disabled = false;
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(result.user_code);
          copy.textContent = 'Copied';
        } catch {
          window.getSelection()?.selectAllChildren(code);
          copy.textContent = 'Press Ctrl+C';
        }
      };
      const expiry = overlay.querySelector<HTMLElement>('#auth-expiry')!;
      const deadline = Date.now() + result.expires_in * 1000;
      function countdown() {
        if (!overlay.isConnected || !authStarted || current !== attempt) return;
        const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        expiry.textContent = seconds
          ? 'Expires in ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
          : 'Code expired. Cancel and generate a new code.';
        copy.disabled = !seconds;
        if (seconds) window.setTimeout(countdown, 1000);
      }
      countdown();
    } catch (e: any) {
      if (authStarted && current === attempt) fail(e);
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
    const ratio = total > 0 ? downloaded / total : 0;
    const pct = Number.isFinite(ratio) ? Math.round(Math.max(0, Math.min(1, ratio)) * 100) : 0;
    const fill  = document.getElementById('progress-fill')  as HTMLElement;
    const label = document.getElementById('progress-label');
    const pctEl = document.getElementById('progress-pct');
    if (fill)  fill.style.width  = `${pct}%`;
    if (label) label.textContent = file;
    if (pctEl) pctEl.textContent = `${pct}%`;
  });

  await listen<boolean>('game_exited', event => {
    endSession();
    if (event.payload) showToast('Game session ended', 'info');
    else showToast('Minecraft exited unexpectedly. Check the instance logs/latest.log file.', 'error');
    reloadConfig();
  });

  await listen('auth_success', async () => {
    const overlay = document.getElementById('auth-modal-overlay');
    if (overlay) {
      overlay.classList.remove('open');
      setTimeout(() => overlay.remove(), 300);
    }
    await reloadConfig();
    await PAGES['home']();
    showToast('Microsoft Login Successful!', 'success');
  });

  await listen('auth_error', (event) => {
    const overlay = document.getElementById('auth-modal-overlay');
    overlay?.dispatchEvent(new CustomEvent('perch-login-error', { detail: event.payload }));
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
