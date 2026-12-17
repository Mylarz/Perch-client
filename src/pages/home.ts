import { invoke } from '@tauri-apps/api/core';
import { appConfig, navigateTo } from '../main';
import { editFromHome } from './instances';
import { selectModsProfile } from './mods';
import type { LaunchOptions } from '../types';

let account = '';
let lastActive = '';
let phase: 'idle' | 'starting' | 'running' = 'idle';
let generation = 0;
let message = '';
let selected = '';
try { selected = localStorage.getItem('perch.profile') || ''; } catch { /* session only */ }

export function endSession() {
  generation++;
  phase = 'idle';
  message = '';
  renderHomePage();
}

export async function renderHomePage() {
  const root = document.getElementById('page-home')!;
  // Keep the live download DOM when returning from another tab.
  if (phase === 'starting' && root.querySelector('#btn-launch:disabled')) return;
  const profiles = appConfig?.instances ?? [];
  const users = appConfig?.accounts ?? [];
  const active = appConfig?.active_account ?? '';
  if (active !== lastActive) {
    lastActive = active;
    account = active;
    message = '';
  }
  const current = profiles.find(p => p.id === selected) ?? profiles[0];
  const user = users.find(a => a.uuid === account)
    ?? users.find(a => a.uuid === active) ?? users[0];
  selected = current?.id ?? '';
  account = user?.uuid ?? '';
  root.innerHTML = `
    <section class="flight">
      <h1><img src="/perch.png" alt="">Perch</h1>
      <div class="console-bar">
        <label class="play-as">Play as <select id="select-account"></select></label>
        <div class="flight-actions">
          <label class="profile-picker">
            <strong><span></span></strong>
            <small></small>
            <select id="perch-profiles" aria-label="Switch profile"></select>
          </label>
          <button title="Edit profile" aria-label="Edit profile" id="perch-edit">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></svg>
          </button>
          <button id="profile-mods">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5"/></svg>
            <span></span>
          </button>
          <button id="btn-launch"></button>
        </div>
        <p id="perch-state" role="status"></p>
        <div id="progress-section" class="launch-progress" role="status">
          <span id="launch-status">Starting…</span> <span id="progress-pct"></span>
          <div id="progress-label"></div>
          <div class="lp-bar"><div class="lp-fill" id="progress-fill"></div></div>
        </div>
      </div>
    </section>`;
  const picker = root.querySelector<HTMLSelectElement>('#perch-profiles')!;
  const options = root.querySelector<HTMLElement>('.profile-picker')!;
  const userSelect = root.querySelector<HTMLSelectElement>('#select-account')!;
  const button = root.querySelector<HTMLButtonElement>('#btn-launch')!;
  const edit = root.querySelector<HTMLButtonElement>('#perch-edit')!;
  const state = root.querySelector<HTMLElement>('#perch-state')!;
  const progress = root.querySelector<HTMLElement>('#progress-section')!;
  function choose(id: string) {
    selected = id;
    try { localStorage.setItem('perch.profile', id); } catch { /* session only */ }
    message = '';
    renderHomePage();
    root.querySelector<HTMLSelectElement>('#perch-profiles')?.focus({preventScroll:true});
  }
  if (root.classList.contains('active')) selectModsProfile(selected);
  root.querySelector<HTMLElement>('.play-as')!.hidden = users.length < 2;
  options.querySelector('strong span')!.textContent = current?.name ?? 'Welcome';
  picker.title = current?.name ?? "";
  options.querySelector('small')!.textContent = current ? 'Minecraft ' + current.version + ' · ' + current.loader : '';
  profiles.forEach(p => picker.add(new Option([p.name, p.version, p.loader].join(' · '), p.id)));
  if (!profiles.length) picker.add(new Option('Your first profile', ''));
  picker.value = selected;
  picker.onchange = () => choose(picker.value);
  users.forEach(a => userSelect.add(new Option(a.username, a.uuid)));
  userSelect.value = account;
  if (!users.length) userSelect.add(new Option('Signed out', ''));
  const summary = root.querySelector<HTMLButtonElement>('#profile-mods')!;
  const files = current?.custom_mods ?? [];
  const disabled = new Set(current?.disabled_mods);
  const enabled = files.filter(path => !disabled.has(path)).length;
  summary.hidden = !current;
  summary.querySelector('span')!.textContent = files.length
    ? files.length + (files.length === 1 ? ' mod' : ' mods')
    : 'Add mods';
  if (enabled < files.length) summary.querySelector('span')!.textContent = enabled + '/' + files.length + ' enabled';
  summary.title = files.length ? 'Manage installed mods' : 'Browse mods';
  summary.onclick = () => {
    if (!current) return;
    selectModsProfile(current.id, files.length ? 'installed' : 'browse');
    navigateTo('mods');
  };
  options.classList.toggle('switchable', profiles.length > 1);
  function update() {
    const busy = phase !== 'idle';
    summary.disabled = button.disabled = edit.disabled = busy;
    picker.disabled = busy || profiles.length < 2;
    edit.hidden = !current;
    userSelect.disabled = busy || !users.length;
    state.textContent = message;
    state.hidden = !message;
    button.classList.toggle('play', !busy && !!current && !!user && !message);
    button.textContent = phase === 'starting' ? 'Starting…' : phase === 'running'
      ? 'Running' : !current ? 'Create profile' : !user ? 'Sign in' : message ? 'Retry' : 'Play';
    progress.classList.toggle('visible', phase === 'starting');
  }
  update();
  userSelect.onchange = () => { account = userSelect.value; message = ''; update(); };
  edit.onclick = async () => {
    await editFromHome(current ?? null, choose);
  };
  button.onclick = async () => {
    if (phase !== 'idle') return;
    if (!selected) return editFromHome(null, choose);
    if (!account) return document.getElementById('account-badge')?.click();
    const opts: LaunchOptions = {
      instance_id: selected, account_uuid: account,
      close_launcher: appConfig?.settings.close_on_launch ?? false
    };
    const attempt = ++generation;
    phase = 'starting';
    message = '';
    progress.querySelector('#launch-status')!.textContent = 'Starting…';
    progress.querySelector('#progress-label')!.textContent = '';
    progress.querySelector('#progress-pct')!.textContent = '';
    progress.querySelector<HTMLElement>('#progress-fill')!.style.width = '0%';
    update();
    try {
      await invoke('cmd_launch_game', { opts });
      if (attempt !== generation) return;
      phase = 'running';
    } catch (error) {
      if (attempt !== generation) return;
      phase = 'idle';
      message = 'Launch failed. ' + String(error);
    }
    renderHomePage();
    if (message) root.querySelector<HTMLButtonElement>('#btn-launch')?.focus();
  };
}
