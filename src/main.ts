import { setupCommands } from './commands';
import { backupSettings } from "./profileTools";
// Perch Client — Main TypeScript SPA Entry Point
import { playOpening } from './opening';
import { loadPreferences, preferences } from './preferences';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { renderHomePage, endSession } from './pages/home';
import { renderInstancesPage } from './pages/instances';
import { renderModsPage } from './pages/mods';
import { renderCosmeticsPage } from './pages/cosmetics';
import { mountModal } from './utils/modal';
import { renderSettingsPage, refreshAccounts } from './pages/settings';
import { showToast } from './utils/toast';
import type { AppConfig } from './types';

// ── State ─────────────────────────────────────────────────────────
let currentPage = 'home';
let ready = false;
let pendingPage: string | undefined;
export let appConfig: AppConfig | null = null;

// ── Routing ───────────────────────────────────────────────────────
const PAGES: Record<string, () => Promise<void>> = {
  home:      async () => renderHomePage(),
  instances: async () => renderInstancesPage(),
  mods:      async () => renderModsPage(),
  cosmetics: async () => renderCosmeticsPage(),
  settings:  async () => renderSettingsPage(),
};

// Keep one lens alive across navigations so interrupted transitions retarget smoothly.
function alignLens(bar: HTMLElement, tab: HTMLElement) {
  bar.style.setProperty('--lens-x', tab.offsetLeft + 'px');
  bar.style.setProperty('--lens-width', tab.offsetWidth + 'px');
}

function setupGlassBar() {
  const bar = document.querySelector<HTMLElement>('.top-tabs')!;
  const align = () => alignLens(bar, bar.querySelector<HTMLElement>('[aria-current="page"]')!);
  align();
  bar.classList.add('glass-ready');
  const resize = new ResizeObserver(align);
  resize.observe(bar);
  bar.querySelectorAll('.top-tab').forEach(tab => resize.observe(tab));
  requestAnimationFrame(() => bar.classList.add('glass-moving'));
}

let finishExit: (() => void) | undefined;

function hidePage(panel: HTMLElement, scroll: number, direction: number) {
  finishExit?.();
  if (preferences.motion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    panel.classList.remove('active');
    return;
  }
  // An interrupted entry should fade from its current frame.
  const frame = getComputedStyle(panel);
  const opacity = frame.opacity;
  const transform = frame.transform;
  panel.style.setProperty('--exit-opacity', opacity);
  panel.style.setProperty('--exit-transform', transform);
  panel.classList.remove('active');
  panel.inert = true;
  panel.style.setProperty('--exit-offset', -scroll + 'px');
  panel.style.setProperty('--exit-shift', -direction * 14 + 'px');
  panel.classList.add('leaving');
  const cleanup = () => {
    clearTimeout(timer);
    panel.classList.remove('leaving');
    panel.inert = false;
    panel.style.removeProperty('--exit-opacity');
    panel.style.removeProperty('--exit-transform');
    panel.style.removeProperty('--exit-offset');
    panel.style.removeProperty('--exit-shift');
    finishExit = undefined;
  };
  const timer = window.setTimeout(cleanup, 190);
  finishExit = cleanup;
}

export function navigateTo(page: string) {
  if (!ready) {
    if (Object.prototype.hasOwnProperty.call(PAGES, page)) pendingPage = page;
    return;
  }
  if (page === currentPage) return;

  const bar = document.querySelector<HTMLElement>('.top-tabs')!;
  const tabs = Array.from(bar.querySelectorAll<HTMLElement>('[data-page]'));
  const next = tabs.findIndex(t => t.dataset.page === page);
  if (next < 0) return;
  const previous = tabs.findIndex(t => t.dataset.page === currentPage);
  const content = document.getElementById('content')!;
  const direction = next > previous ? 1 : -1;
  hidePage(document.getElementById('page-' + currentPage)!, content.scrollTop, direction);
  alignLens(bar, tabs[next]);
  tabs.forEach((tab, i) => {
    tab.classList.toggle('active', i === next);
    if (i === next) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  const panel = document.getElementById('page-' + page)!;
  panel.style.setProperty('--from', direction * 22 + 'px');
  panel.classList.add('active');
  content.scrollTop = 0;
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
    if (e.detail === 2 && preferences.doubleClick === 'false') return;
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
let configRequest = 0;
let lastApplied = 0;
export async function reloadConfig() {
  const request = ++configRequest;
  try {
    const config = await invoke<AppConfig>('cmd_get_config');
    if (request < lastApplied) return;
    lastApplied = request;
    appConfig = config;
    backupSettings(config.instances);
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
  if (document.querySelector('.modal-overlay')) return;
  const isLoggedIn = !!appConfig?.active_account;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'auth-modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-title" id="auth-title">${isLoggedIn ? 'Add Account' : 'Microsoft Login'}</div>
      <div class="modal-subtitle">${isLoggedIn ? 'Sign in with another Microsoft account' : 'Sign in with your Microsoft account to play'}</div>
      <div id="auth-step-start">
        <p id="auth-hint" style="color:var(--text-secondary);font-size:13px;margin-bottom:16px;line-height:1.6">
          Perch copies your login code to the clipboard and opens Microsoft. Press Ctrl+V there to paste it.
        </p>
        <p id="auth-failure" role="alert" hidden style="color:#ffbfbf;margin-bottom:12px;user-select:text;overflow-wrap:anywhere"></p>
        <button class="btn btn-primary" id="btn-start-auth" style="width:100%;justify-content:center">
          Generate Login Code
        </button>
      </div>
      <div id="auth-step-code" style="display:none">
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:8px">
          <span id="auth-instructions" role="status">Enter this code at</span> <strong id="auth-address" style="user-select:text">Microsoft</strong>.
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

  const start = overlay.querySelector<HTMLButtonElement>('#btn-start-auth')!;
  const dismiss = mountModal(overlay, 'auth-title', start, () => close());

  let authStarted = false;
  const close = () => {
    if (authStarted) {
      void invoke('cmd_cancel_auth').catch(error => console.error('Could not cancel sign-in:', error));
      authStarted = false;
    }
    dismiss();
  };

  overlay.querySelector('#btn-auth-cancel')?.addEventListener('click', close);
  overlay.addEventListener('perch-login-success', () => {
    authStarted = false;
    dismiss();
  });

  const failure = overlay.querySelector<HTMLElement>('#auth-failure')!;
  const fail = (error: unknown) => {
    authStarted = false;
    overlay.querySelector<HTMLElement>('#auth-step-start')!.style.display = 'block';
    overlay.querySelector<HTMLElement>('#auth-step-code')!.style.display = 'none';
    failure.textContent = String(error);
    failure.hidden = false;
    start.textContent = 'Try again';
    start.focus();
  };
  overlay.addEventListener('perch-login-error', e => {
    if (authStarted) fail((e as CustomEvent).detail);
  });
  let attempt = 0;
  start.addEventListener('click', async () => {
    if (overlay.inert || start.disabled || authStarted) return;
    const current = ++attempt;
    failure.hidden = true;
    overlay.querySelector('#auth-copy')!.textContent = 'Copy code';
    const instructions = overlay.querySelector<HTMLElement>('#auth-instructions')!;
    instructions.textContent = 'Enter this code at';
    overlay.querySelector('#auth-address')!.textContent = 'Microsoft';
    overlay.querySelector<HTMLButtonElement>('#btn-auth-cancel')!.focus();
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
      }>('cmd_start_auth');
      if (!authStarted || current !== attempt || !overlay.isConnected) return;
      const code = overlay.querySelector<HTMLElement>('#auth-device-code')!;
      code.textContent = result.user_code;
      code.style.userSelect = 'text';
      overlay.querySelector<HTMLElement>('#auth-address')!.textContent = result.verification_url;
      const copy = overlay.querySelector<HTMLButtonElement>('#auth-copy')!;
      copy.disabled = false;
      const active = () => authStarted && current === attempt && overlay.isConnected && Date.now() < deadline;
      const copyCode = async (manual: boolean) => {
        if (!active()) return;
        try {
          await navigator.clipboard.writeText(result.user_code);
          if (!active()) return;
          copy.textContent = 'Copy again';
          instructions.textContent = 'Code copied. Press Ctrl+V at';
        } catch {
          if (!active()) return;
          if (manual) {
            window.getSelection()?.selectAllChildren(code);
            copy.textContent = 'Press Ctrl+C';
          }
          instructions.textContent = 'Copy the code manually and enter it at';
        }
      };
      copy.onclick = () => copyCode(true);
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
      // A pending clipboard permission prompt must never block login.
      await Promise.race([copyCode(false), new Promise(resolve => window.setTimeout(resolve, 1200))]);
      if (!active()) return;
      try {
        await invoke('cmd_open_device_login', {url: result.verification_url});
      } catch {
        if (active()) instructions.textContent = 'Open this address manually and enter the code at';
      }
    } catch (e: any) {
      if (authStarted && current === attempt) fail(e);
    }
  });
}

// ── Event listeners ───────────────────────────────────────────────
async function setupEventListeners() {
  await Promise.all([
    listen('launch_status', (event) => {
      const statusEl = document.getElementById('launch-status');
      if (statusEl) statusEl.textContent = event.payload as string;
    }),

    listen('download_progress', (event: any) => {
      const { downloaded, total, file } = event.payload;
      const ratio = total > 0 ? downloaded / total : 0;
      const pct = Number.isFinite(ratio) ? Math.round(Math.max(0, Math.min(1, ratio)) * 100) : 0;
      const fill  = document.getElementById('progress-fill')  as HTMLElement;
      const label = document.getElementById('progress-label');
      const pctEl = document.getElementById('progress-pct');
      if (fill)  fill.style.width  = `${pct}%`;
      if (label) label.textContent = file;
      if (pctEl) pctEl.textContent = `${pct}%`;
    }),

    listen<boolean>('game_exited', async event => {
      endSession(false,event.payload);
      if (event.payload) showToast('Game session ended', 'info');
      else showToast('Minecraft exited unexpectedly. Check the instance logs/latest.log file.', 'error');
      await reloadConfig();
      if (currentPage === 'home') await renderHomePage();
    }),

    listen('auth_success', async () => {
      const overlay = document.getElementById('auth-modal-overlay');
      overlay?.dispatchEvent(new Event('perch-login-success'));
      await reloadConfig();
      if (currentPage === 'settings') refreshAccounts();
      if (currentPage === 'home' || currentPage === 'cosmetics') await PAGES[currentPage]();
      showToast('Microsoft Login Successful!', 'success');
    }),

    listen('auth_error', (event) => {
      const overlay = document.getElementById('auth-modal-overlay');
      overlay?.dispatchEvent(new CustomEvent('perch-login-error', { detail: event.payload }));
    }),
  ]);
}

// ── Bootstrap ─────────────────────────────────────────────────────
async function init() {
  const updateVisibility = () => document.documentElement.classList.toggle('perch-hidden', document.hidden);
  document.addEventListener('visibilitychange', updateVisibility);
  updateVisibility();
  loadPreferences();
  playOpening();
  setupWindowControls();
  document.addEventListener('keydown', event => {
    if (preferences.shortcuts !== 'true' || !event.ctrlKey || event.altKey || event.shiftKey ||
        event.defaultPrevented || document.querySelector('[aria-modal="true"], .modal-overlay, dialog[open]') ||
        (event.target instanceof Element && event.target.closest('input:not([type=checkbox]), textarea, select, [contenteditable]'))) return;
    const target = event.key === ',' ? 'settings' : Object.keys(PAGES)[Number(event.key) - 1];
    if (target) {
      event.preventDefault();
      navigateTo(target);
    }
  });
  setupNavigation();
  setupCommands(navigateTo);
  const queue=document.createElement('button');
  queue.className='command-open';queue.disabled=true;
  const reflectQueue=(paused:boolean)=>{
    queue.textContent=paused?'Resume queue':'Pause queue';
    queue.setAttribute('aria-pressed',String(paused));
    queue.title='Asset and library queue. Active files finish before new work stops.';
    queue.disabled=false;
  };
  document.getElementById('publisher')?.prepend(queue);
  queue.onclick=async()=>{
    queue.disabled=true;
    try{reflectQueue(await invoke<boolean>('cmd_pause_queue',{paused:queue.getAttribute('aria-pressed')!=='true'}));}
    catch(e){queue.disabled=false;showToast(String(e),'error');}
  };
  void invoke<boolean>('cmd_pause_queue',{paused:null}).then(reflectQueue).catch(()=>queue.remove());
  window.addEventListener('perch-language',()=>{
    if(['home','settings','instances','mods'].includes(currentPage))void PAGES[currentPage]?.();
  });
  try{
    const saved=localStorage.getItem('perch.limits');
    if(saved)await invoke('cmd_local_limits',JSON.parse(saved));
  }catch{showToast('Transfer limits reset for this session.','info');}
  setupGlassBar();
  await Promise.all([reloadConfig(), setupEventListeners()]);
  ready = true;
  if(preferences.signedUpdates==='true'){
    try{
      const k='perch.lastUpdateCheck';
      if(Date.now()-(Number(localStorage.getItem(k))||0)>86400000){
        localStorage.setItem(k,String(Date.now()));
        void invoke<string>('cmd_signed_update',{rollback:false,reveal:false})
          .then(message=>{if(message.startsWith('Verified'))showToast(message+' Open Settings for the installer.','info');})
          .catch(e=>showToast(String(e),'error'));
      }
    }catch{ /* Check manually if local storage is unavailable. */ }
  }
  const start = pendingPage ?? preferences.start;
  if (start === 'home') await PAGES.home();
  else navigateTo(start);
}

document.addEventListener('DOMContentLoaded', init);
