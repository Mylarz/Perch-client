import { historyReport } from '../benchmarks';
import { showToast } from '../utils/toast';
import { preferences } from '../preferences';
import { modWarnings, presets, targets, backends, readPerformance, hasHud, hudRequirement } from '../hud';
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
      <div class="play-column">
        <div class="play-hero">
          <div class="orbit-art" aria-hidden="true"><img src="/perch.svg" alt=""></div>
          <div class="play-details">
            <div class="eyebrow" id="play-caption"></div>
            <h1></h1>
            <div class="play-tags"><span id="loader-name"></span><span id="ram-size"></span></div>
          </div>
          <div class="hero-tools">
            <button id="perch-edit" title="Edit profile" aria-label="Edit profile">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></svg>
            </button>
            <button id="profile-mods" aria-label="Manage mods">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>
              <span></span>
            </button>
          </div>
        </div>
        <div class="play-controls">
          <button id="btn-launch"></button>
          <button id="perch-recovery" type="button" class="recovery-action">Recovery launch</button>
          <div class="play-pickers">
            <label class="profile-picker">Profile<select id="perch-profiles" aria-label="Switch profile"></select></label>
            <label class="play-as">Account<select id="select-account" aria-label="Play as"></select></label>
          </div>
          <p id="perch-state" role="status"></p>
          <div id="progress-section" class="launch-progress" role="status">
            <span id="launch-status">Starting…</span> <span id="progress-pct"></span>
            <div id="progress-label"></div>
            <div class="lp-bar"><div class="lp-fill" id="progress-fill"></div></div>
          </div>
        </div>
        <div class="play-bottom">
          <button id="open-performance">
            <span class="eyebrow">Performance</span>
            <strong>Browse performance mods <span aria-hidden="true">↗</span></strong>
          </button>
          <div class="quick-profiles">
            <button id="all-profiles">Profiles <span>Manage ↗</span></button>
            <div id="quick-list"></div>
          </div>
        </div>
      </div>
      <aside class="play-rail">
        <img src="/perch.svg" alt="">
        <div class="rail-note">
          <img src="/perch.svg" alt="">
          <strong>Perch Client</strong>
          <p id="perch-tip"></p>
          <button id="rail-action"></button>
        </div>
      </aside>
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
  root.querySelector('h1')!.textContent = current?.version ?? 'Welcome';
  root.querySelector('#loader-name')!.textContent = current?.loader ?? 'Minecraft';
  let automatic=false;
  try{automatic=!!current && localStorage.getItem('perch.autoMemory.'+current.id)==='true';}catch{}
  root.querySelector('#ram-size')!.textContent = automatic?'Auto RAM':current ? current.memory_mb + ' MB' : 'Java Edition';
  picker.title = current?.name ?? 'Create your first profile';
  const performance = root.querySelector<HTMLButtonElement>('#open-performance')!;
  const rail = root.querySelector<HTMLButtonElement>('#rail-action')!;
  const fabric = current?.loader === 'Fabric';
  const bundled = current && hasHud(current.loader, current.version);
  root.querySelector('#perch-tip')!.textContent = bundled
    ? 'Open the in-game menu to move widgets and customize your HUD.'
    : hudRequirement;
  rail.textContent = bundled ? 'Modules ↗' : 'Profiles ↗';
  rail.onclick = () => {
    if (!bundled) return navigateTo('instances');
    selectModsProfile(selected, 'modules');
    navigateTo('mods');
  };
  if (!fabric) performance.querySelector('strong')!.textContent = 'Manage Fabric profiles ↗';
  performance.onclick = () => {
    if (!fabric) return navigateTo('instances');
    selectModsProfile(selected, 'performance');
    navigateTo('mods');
  };
  root.querySelector<HTMLButtonElement>('#all-profiles')!.onclick = () => navigateTo('instances');
  const list = root.querySelector<HTMLElement>('#quick-list')!;
  const quick = [current, ...profiles.filter(p => p !== current).slice(0, 2)];
  for (const profile of quick) {
    if (!profile) continue;
    const row = document.createElement('button');
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    name.textContent = profile.name;
    detail.textContent = profile.loader + ' · ' + profile.version;
    row.append(name, detail);
    row.title = profile.name;
    row.disabled = profile === current || phase !== 'idle';
    if (profile === current) row.setAttribute('aria-current', 'true');
    row.onclick = () => choose(profile.id);
    list.append(row);
  }
  if (!current) list.textContent = 'Create a profile to get started.';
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

  function update() {
    const busy = phase !== 'idle';
    performance.disabled = rail.disabled = summary.disabled = button.disabled = edit.disabled = busy;
    list.querySelectorAll<HTMLButtonElement>('button:not([aria-current])').forEach(row => row.disabled = busy);
    root.querySelector('#play-caption')!.textContent = phase === 'starting' ? 'Launching'
      : phase === 'running' ? 'In game' : !current ? 'Perch Client' : !user ? 'Sign in to play'
      : message ? 'Launch failed' : 'Ready to play';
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
      root.querySelector('#play-caption')!.textContent=phase==='starting'?'Spiel startet':phase==='running'?'Im Spiel':!current?'Perch Client':!user?'Zum Spielen anmelden':message?'Start fehlgeschlagen':'Spielbereit';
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
