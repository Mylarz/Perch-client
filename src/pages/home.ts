import { historyReport } from '../benchmarks';
import { showToast } from '../utils/toast';
import { preferences } from '../preferences';
import { actionLabel, modWarnings, presets, targets, backends, readPerformance, hasHud, hudRequirement } from '../hud';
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

let playTime: {id:string,start:number}|undefined;
let session: { key:string; time:number; settings:ReturnType<typeof readPerformance> } | undefined;

function readRecovery(key:string,version:string):ReturnType<typeof readPerformance>|undefined{
  try {
    const saved=JSON.parse(localStorage.getItem(key+'.good')||'null');
    if(!saved || !presets.includes(saved.preset) || !targets.includes(saved.target) ||
      !backends.includes(saved.backend))return;
    return {preset:saved.preset,target:saved.target,backend:['26.2','26.3','26.4','26.4.1'].includes(version)?saved.backend:'default',
      distance:false,jfr:false,battery:false};
  }catch{return;}
}

async function reviewRun(id:string){
  try{
    const rows=await invoke<[string,string][]>('cmd_profile_tools',{id,action:'runs',name:''});
    const report=historyReport(rows);
    if(!report.flags.length)return;
    const k='perch.reviewed.'+id;
    if(localStorage.getItem(k)===report.runs[0].file)return;
    localStorage.setItem(k,report.runs[0].file);
    showToast('F8 regression vs three matching runs: '+report.flags.join(', ')+'. Review frame settings.','info');
  }catch{ /* Unmanaged profiles have no local report. */ }
}

export function endSession(render = true, success?: boolean) {
  if(playTime && success!==undefined){
    if(!success && typeof showToast==='function'){
      const id=playTime.id;
      void invoke<string[]>('cmd_profile_tools',{id,action:'diagnose',name:String(Math.floor(playTime.start/1000))})
        .then(hints=>{if(hints?.length)showToast('Possible cause from the latest log: '+hints.slice(0,2).join(' '),'error');})
        .catch(()=>{ /* Custom folders require manual log review. */ });
    }
    if(success && session && typeof historyReport==="function")void reviewRun(playTime.id);
    const key='perch.playtime.'+playTime.id;
    try{
      const duration=Math.max(0,Date.now()-playTime.start);
      localStorage.setItem(key,String((Number(localStorage.getItem(key))||0)+duration));
      const rows=JSON.parse(localStorage.getItem(key+'.history')||'[]');
      localStorage.setItem(key+'.history',JSON.stringify([[Date.now(),duration,success],...(Array.isArray(rows)?rows:[])].slice(0,30)));
    }catch{}
  }
  playTime=undefined;
  if (session && success!==undefined) {
    const {key,time,settings} = session;
    try {
      const early = !success && Date.now()-time < 120000;
      const count = Number(localStorage.getItem(key)) || 0;
      localStorage.setItem(key, String(early ? count+1 : 0));
      if (success) localStorage.setItem(key+'.good',JSON.stringify(settings));
    } catch { /* Storage is optional. */ }
  }
  session=undefined;
  generation++;
  phase = 'idle';
  message = '';
  if (render) renderHomePage();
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
      <aside class="quick-profiles" aria-label="Profiles">
        <div class="profile-heading">
          <h2>${actionLabel('Profiles')}</h2>
          <button id="all-profiles">${actionLabel('Manage')}</button>
        </div>
        <div id="quick-list"></div>
        <button id="new-profile">${actionLabel('New profile')}</button>
      </aside>
      <div class="play-details">
        <div class="play-content">
          <div id="play-caption" role="status"></div>
          <div class="selection">
            <div class="profile-picker">
              <h1></h1>
              <select id="perch-profiles" aria-label="Switch profile"></select>
            </div>
            <button id="perch-edit">${actionLabel('Edit profile')}</button>
          </div>
          <dl class="play-tags">
            <div><dt>${actionLabel('Minecraft version')}</dt><dd id="game-version"></dd></div>
            <div><dt>Loader</dt><dd id="loader-name"></dd></div>
            <div><dt>${actionLabel('Memory')}</dt><dd id="ram-size"></dd></div>
          </dl>
          <div class="profile-links">
            <button id="profile-mods"><span></span></button>
            <button id="rail-action" class="play-rail">${actionLabel('Modules')}</button>
            <button id="open-performance">${actionLabel('Performance')}</button>
          </div>
          <div class="launch-options">
            <label class="play-as">${actionLabel('Play as')} <select id="select-account" aria-label="Play as"></select></label>
            <button id="perch-recovery" type="button" class="recovery-action">${actionLabel('Recovery launch')}</button>
          </div>
          <p id="perch-state" role="status"></p>
          <div id="progress-section" class="launch-progress" role="status">
            <span id="launch-status">Starting…</span> <span id="progress-pct"></span>
            <div id="progress-label"></div>
            <div class="lp-bar"><div class="lp-fill" id="progress-fill"></div></div>
          </div>
          <button id="btn-launch"></button>
        </div>
      </div>
    </section>`;
  const picker = root.querySelector<HTMLSelectElement>('#perch-profiles')!;
  const userSelect = root.querySelector<HTMLSelectElement>('#select-account')!;
  const button = root.querySelector<HTMLButtonElement>('#btn-launch')!;
  const recovery=root.querySelector<HTMLButtonElement>('#perch-recovery')!;
  recovery.onclick=()=>launch(true);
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
  root.querySelector('h1')!.textContent = current?.name ?? actionLabel('Welcome to Perch');
  root.querySelector('#game-version')!.textContent = current?.version ?? '';
  root.querySelector<HTMLElement>('.play-tags')!.hidden = !current;
  root.querySelector<HTMLElement>('.play-as')!.hidden = users.length < 2;
  root.querySelector('#loader-name')!.textContent = current?.loader ?? 'Minecraft';
  let automatic=false;
  try{automatic=!!current && localStorage.getItem('perch.autoMemory.'+current.id)==='true';}catch{}
  root.querySelector('#ram-size')!.textContent = automatic?'Automatic':current ? (current.memory_mb % 1024 ? current.memory_mb + ' MB' : current.memory_mb/1024 + ' GB') : '';
  root.querySelector('h1')!.title = current?.name ?? '';
  picker.title = current?.name ?? 'Create your first profile';
  const performance = root.querySelector<HTMLButtonElement>('#open-performance')!;
  const rail = root.querySelector<HTMLButtonElement>('#rail-action')!;
  const fabric = current?.loader === 'Fabric';
  const bundled = current && hasHud(current.loader, current.version);
  rail.title = bundled
    ? 'Manage Perch modules for this profile.'
    : hudRequirement;
  rail.hidden = !bundled;
  rail.onclick = () => {
    if (!bundled) return navigateTo('instances');
    selectModsProfile(selected, 'modules');
    navigateTo('mods');
  };
  performance.hidden = !fabric;
  performance.onclick = () => {
    if (!fabric) return navigateTo('instances');
    selectModsProfile(selected, 'performance');
    navigateTo('mods');
  };
  root.querySelector<HTMLButtonElement>('#all-profiles')!.onclick = () => navigateTo('instances');
  const create = root.querySelector<HTMLButtonElement>('#new-profile')!;
  create.onclick = () => editFromHome(null,choose);
  create.hidden = !current;
  const list = root.querySelector<HTMLElement>('#quick-list')!;
  for (const profile of profiles) {
    const row = document.createElement('button');
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    name.textContent = profile.name;
    detail.textContent = profile.loader + ' · ' + profile.version;
    row.append(name, detail);
    row.title = profile.name;
    row.disabled = phase !== 'idle';
    if (profile === current) row.setAttribute('aria-current', 'true');
    row.onclick = () => {
      if (profile === current) return;
      const offset = list.scrollTop;
      choose(profile.id);
      root.querySelector<HTMLElement>('#quick-list')!.scrollTop = offset;
      root.querySelector<HTMLElement>('#quick-list [aria-current]')?.focus({preventScroll:true});
    };
    list.append(row);
  }
  if (!current) list.textContent = document.documentElement?.lang === 'de'
    ? 'Erstelle ein Profil und wähle deine Version und Mods.'
    : 'Create a profile to choose your Minecraft version and mods.';
  list.querySelector<HTMLElement>('[aria-current]')?.scrollIntoView?.({block:'nearest'});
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
    : actionLabel('Add mods');
  if (enabled < files.length) summary.querySelector('span')!.textContent = enabled + '/' + files.length + ' enabled';
  summary.setAttribute('aria-label', 'Manage mods, ' + summary.querySelector('span')!.textContent);
  summary.title = files.length ? 'Manage installed mods' : 'Browse mods';
  summary.onclick = () => {
    if (!current) return;
    selectModsProfile(current.id, files.length ? 'installed' : 'browse');
    navigateTo('mods');
  };

  function update() {
    const busy = phase !== 'idle';
    create.disabled = performance.disabled = rail.disabled = summary.disabled = button.disabled = edit.disabled = busy;
    list.querySelectorAll<HTMLButtonElement>('button').forEach(row => row.disabled = busy);
    root.querySelector('#play-caption')!.textContent = phase === 'starting' ? 'Launching'
      : phase === 'running' ? 'In game' : !current ? 'Perch Client' : !account ? 'Sign in to play'
      : message ? 'Launch failed' : 'Ready to play';
    root.querySelector('#play-caption')!.setAttribute('data-state', busy ? phase : message ? 'error' : current && account ? 'ready' : 'idle');
    picker.disabled = busy || profiles.length < 2;
    edit.hidden = !current;
    userSelect.disabled = busy || users.length < 2;
    state.textContent = message;
    state.hidden = !message;
    recovery.hidden = busy || !current || !!current.game_dir || !user;
    button.classList.toggle('play', !busy && !!current && !!user && !message);
    button.textContent = phase === 'starting' ? 'Starting…' : phase === 'running'
      ? 'Running' : !current ? 'Create profile' : !user ? 'Sign in' : message ? 'Retry' : 'Play';
    if(document.documentElement?.lang==='de'){
      button.textContent=phase==='starting'?'Startet…':phase==='running'?'Läuft':!current?'Profil erstellen':!user?'Anmelden':message?'Erneut versuchen':'Spielen';
      root.querySelector('#play-caption')!.textContent=phase==='starting'?'Spiel startet':phase==='running'?'Im Spiel':!current?'Perch Client':!account?'Zum Spielen anmelden':message?'Start fehlgeschlagen':'Spielbereit';
    }
    progress.classList.toggle('visible', phase === 'starting');
  }
  update();
  userSelect.onchange = () => { account = userSelect.value; message = ''; update(); };
  edit.onclick = async () => {
    await editFromHome(current ?? null, choose);
  };
  button.onclick = () => launch(false);
  async function launch(safe:boolean) {
    if (phase !== 'idle') return;
    if (!selected) return editFromHome(null, choose);
    if (!account) return document.getElementById('account-badge')?.click();
    if(safe && !confirm('Launch once without managed custom mods or extra Java flags? Manual JARs remain. Do not open a modded world with missing mods.'))return;
    const warnings=safe?[]:modWarnings(current!);
    if(warnings.length && !confirm('Mod compatibility warnings from local metadata. Review Installed mods before continuing.\n'+warnings.slice(0,6).join('\n')+'\nLaunch anyway?'))return;
    if (preferences.confirmPlay === 'true' && !confirm('Launch ' + current?.name + ' (' + current?.version + ')?')) return;
    const opts: LaunchOptions = {
      performance: current && hasHud(current.loader, current.version) ? readPerformance(selected, current.version) : undefined,
      auto_memory:automatic,recovery:safe,instance_id: selected, account_uuid: account,
      close_launcher: appConfig?.settings.close_on_launch ?? false
    };
    if(safe)opts.performance=undefined;
    if (opts.performance && current) {
      const key = 'perch.exits.' + current.id + '.' + current.version;
      try {
        const last=readRecovery(key,current.version);
        if(Number(localStorage.getItem(key))>=2 && last &&
           confirm('Two early crashes. Retry the last successful graphics settings with diagnostics and adaptive distance off?')){
          opts.performance=last;
        }else if (Number(localStorage.getItem(key)) >= 2 &&
            confirm('Two early crashes. Try conservative graphics and disable profiling for this launch? Installed mods stay active. This writes Minecraft video settings.')) {
          opts.performance = {preset:'maximum',target:0,jfr:false,battery:false,distance:false,backend:
            ['26.2','26.3','26.4','26.4.1'].includes(current.version) ? 'opengl' : 'default'};
        }
      } catch { /* Storage is optional. */ }
      session = {key,time:Date.now(),settings:opts.performance};
    }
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
      if (session) session.time=Date.now();
      playTime={id:opts.instance_id,start:Date.now()};
      phase = 'running';
    } catch (error) {
      if (attempt !== generation) return;
      phase = 'idle';
      session = undefined;
      message = 'Launch failed. ' + String(error);
    }
    renderHomePage();
    if (message) root.querySelector<HTMLButtonElement>('#btn-launch')?.focus();
  };
}
