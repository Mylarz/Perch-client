import {open as chooseDirectory} from '@tauri-apps/plugin-dialog';
import { profileTools, importButton } from "../profileTools";
import { modVersionEditor, saveModVersions } from './mods';
import { preferences } from '../preferences';
import { actionLabel, readPerformance, hasHud, hudRequirement } from '../hud';
// Instances Page — Create, edit, delete game instances
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { mountModal } from '../utils/modal';
import { showToast } from '../utils/toast';
import type { Instance, LoaderType, VersionManifest } from '../types';

let versions: VersionManifest | null = null;
let systemRamMb: number = 16384; // updated once on first load

const defaultVersion = '26.1.2';

function releaseOptions(manifest: VersionManifest | null, current?: string): string[] {
  const ids = new Set<string>();
  for (const { id, type } of manifest?.versions ?? []) {
    if (type !== 'release' || !/^\d+\.\d+(?:\.\d+)?$/.test(id)) continue;
    const [major, minor] = id.split('.').map(Number);
    // Earlier releases need separate extraction of native classifiers.
    if (major > 1 || (major === 1 && minor >= 19)) ids.add(id);
  }
  ids.add(defaultVersion);
  if (current) ids.add(current);
  return [...ids];
}

function pinned(id:string){
  try{return localStorage.getItem('perch.favorite.'+id)==='1';}catch{return false;}
}

function comparison(p:Instance){
  const perf=readPerformance(p.id,p.version);
  return [p.version,p.loader,p.memory_mb+' MiB',p.custom_mods.length+' installed, '+(p.disabled_mods?.length??0)+' disabled',
    Object.entries(p.mods).filter(([,on])=>on).map(([k])=>k.replaceAll('_',' ')).join(', ')||'None',
    perf.preset,perf.backend,perf.target?String(perf.target):'Off'];
}

type LocalGame={key:string,label:string,version:string|null,fabric:boolean};
function discover(container:HTMLElement){
  const area=document.createElement('details'),label=document.createElement('summary');
  label.textContent='Copy worlds from Minecraft or Prism';area.append(label);
  const items=document.createElement('div');area.append(items);
  area.ontoggle=async()=>{
    if(!area.open)return;
    items.textContent='Looking for local saves…';
    try{
      const games=await invoke<LocalGame[]>('cmd_local_games');
      items.textContent=games.length?'Close the source game first. Only saves are copied. Verify the game version before opening worlds.':'No default installations with saves found.';
      for(const game of games){
        const button=document.createElement('button');button.className='btn btn-secondary';
        button.textContent=game.label+' · '+(game.version??'Choose version');
        button.onclick=()=>prepareEditor(null,container,undefined,game);
        items.append(button);
      }
    }catch{items.textContent='Unable to list local installations.';}
  };
  return area;
}

export async function renderInstancesPage() {
  const container = document.getElementById('page-instances')!;

  const instances = appConfig?.instances ?? [];
  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Profiles</h1>
      <div class="page-subtitle">Manage your Minecraft versions, mods and memory.</div>
    </div>
    <div class="instance-grid" id="instance-grid">
      <button type="button" class="btn-new-instance" id="btn-new-instance">
        <span class="plus-icon">+</span>
        <span>${actionLabel('New profile')}</span>
      </button>
    </div>
  `;

  const grid = document.getElementById('instance-grid')!;
  const imports = [importButton(refreshProfiles), discover(container)];
  for (const control of imports) control.classList.add('launcher-extra');
  container.querySelector('.page-header')?.append(...imports);
  const archived=appConfig?.archived??[];
  if(archived.length){
    const history=document.createElement('details');
    const summary=document.createElement('summary');
    summary.textContent='Archived profiles ('+archived.length+') · Files remain on disk';
    history.append(summary);
    const swap=document.createElement('select');
    swap.className='input-field';
    if(instances.length>=64){
      swap.setAttribute('aria-label','Profile to archive in exchange');
      swap.add(new Option('Choose an active profile to swap',''));
      for(const p of instances)swap.add(new Option(p.name+' · '+p.version,p.id));
      history.append(swap);
    }
    for(const item of archived){
      const restore=document.createElement('button');
      restore.className='btn btn-secondary';
      restore.textContent='Restore '+item.name+' · '+item.version;
      restore.onclick=async()=>{
        restore.disabled=true;
        try{
          if(instances.length>=64 && !swap.value)throw Error('Choose a profile to swap first.');
          if(swap.value && !confirm('Archive '+swap.selectedOptions[0].text+' and restore '+item.name+'? Worlds stay in place.'))return;
          await invoke('cmd_restore_instance',{id:item.id,swapId:swap.value||null});
          await refreshProfiles();
          showToast('Profile restored','info');
        }catch(e){showToast(String(e),'error');}finally{restore.disabled=false;}
      };
      history.append(restore);
    }
    grid.before(history);
  }
  const filter=document.createElement('input');
  filter.type='search';filter.className='input-field';
  filter.placeholder='Find a profile, version or loader';
  filter.setAttribute('aria-label',filter.placeholder);
  const bar=document.createElement('div');bar.className='profile-filter launcher-extra';bar.append(filter);
  const matches=document.createElement('span');matches.setAttribute('role','status');bar.append(matches);
  grid.before(bar);
  if(instances.length>1){
    const compare=document.createElement('details');
    const heading=document.createElement('summary');heading.textContent='Compare profiles';
    const table=document.createElement('table');
    compare.className='launcher-extra';
    compare.append(heading);
    const selects=[0,1].map(n=>{
      const select=document.createElement('select');select.className='input-field';
      select.setAttribute('aria-label','Profile '+(n+1));
      instances.forEach((v,i)=>select.add(new Option(v.name+' · '+v.version,String(i))));
      select.selectedIndex=n;compare.append(select);return select;
    });
    function update(){
      const [a,b]=selects.map(s=>comparison(instances[s.selectedIndex]));
      table.replaceChildren();
      ['Minecraft','Loader','Memory','Mods','Modules','Preset','Renderer','Adaptive FPS'].forEach((label,i)=>{
        const row=table.insertRow();
        for(const value of [label,a[i],b[i]])row.insertCell().textContent=value;
        if(a[i]!==b[i])row.className='diff';
      });
    }
    selects.forEach(s=>s.onchange=update);
    compare.ontoggle=()=>{if(compare.open)update();};
    compare.append(table);grid.before(compare);
  }
  const cards=instances.map(p=>({p,card:renderInstanceCard(p)}));
  const order=()=>{
    cards.sort((a,b)=>Number(pinned(b.p.id))-Number(pinned(a.p.id)));
    for (const {card} of cards)grid.insertBefore(card,grid.lastElementChild);
  };
  for (const {p,card} of cards){
    const star=document.createElement('button');
    star.className='btn btn-secondary launcher-extra';
    const sync=()=>{star.textContent=pinned(p.id)?'Unpin':'Pin';star.setAttribute('aria-pressed',String(pinned(p.id)));};
    sync();
    star.onclick=()=>{
      try{localStorage.setItem('perch.favorite.'+p.id,pinned(p.id)?'0':'1');sync();order();star.focus();}
      catch{showToast('Unable to save favorite','error');}
    };
    card.querySelector('.instance-actions')!.append(star);
  }
  order();
  filter.oninput=()=>{
    let count=0;
    for(const {p,card} of cards){
      const show=[p.name,p.loader,p.version].join(' ').toLowerCase().includes(filter.value.trim().toLowerCase());
      card.style.display=show?'':'none';
      if(show)count++;
    }
    matches.textContent=count+' of '+cards.length;
  };

  document.getElementById('btn-new-instance')?.addEventListener('click', () => prepareEditor(null, container));

  for (const instance of instances) {
    document.getElementById(`inst-edit-${instance.id}`)?.addEventListener('click', event => {
      event.stopPropagation();
      void prepareEditor(instance, container);
    });

    document.getElementById(`inst-delete-${instance.id}`)?.addEventListener('click', async event => {
      event.stopPropagation();
      if (!confirm(`Archive "${instance.name}"? Worlds and files stay on disk. Restore it from Archived profiles.`)) return;

      try {
        await invoke('cmd_delete_instance', { id: instance.id });
        await reloadConfig();
        renderInstancesPage();
        showToast('Profile archived', 'info');
      } catch (error) {
        showToast('Archive failed: ' + error, 'error');
      }
    });
  }
}

function renderInstanceCard(instance: Instance): HTMLElement {
  const loaderClass = instance.loader.toLowerCase();
  const modules = hasHud(instance.loader, instance.version)
    ? Object.values(instance.mods).filter(Boolean).length + ' modules'
    : 'No bundled HUD';

  const card = document.createElement('div');
  card.className = 'instance-card';

  const head = document.createElement('div');
  head.className = 'instance-card-head';
  const name = document.createElement('div');
  name.className = 'instance-name';
  name.textContent = instance.name;

  const meta = document.createElement('div');
  meta.className = 'instance-meta';
  const loader = document.createElement('span');
  loader.className = `badge badge-${loaderClass}`;
  loader.textContent = instance.loader;
  const version = document.createElement('span');
  version.className = 'badge badge-version';
  version.textContent = instance.version;
  meta.append(loader, version);
  head.append(name, meta);

  const body = document.createElement('div');
  body.className = 'instance-card-body';
  const stats = document.createElement('div');
  stats.className = 'instance-stat';
  stats.textContent = `${instance.memory_mb} MB RAM · ${modules}`;
  try{
    const minutes=Math.floor((Number(localStorage.getItem('perch.playtime.'+instance.id))||0)/60000);
    if(minutes) stats.textContent+=' · '+Math.floor(minutes/60)+'h '+minutes%60+'m';
  }catch{}

  const actions = document.createElement('div');
  actions.className = 'instance-actions';
  const edit = document.createElement('button');
  edit.className = 'btn btn-secondary';
  edit.id = `inst-edit-${instance.id}`;
  edit.textContent = actionLabel('Edit');
  const remove = document.createElement('button');
  remove.className = 'btn btn-danger';
  remove.id = `inst-delete-${instance.id}`;
  remove.textContent = actionLabel('Archive');
  const duplicate = document.createElement('button');
  duplicate.className = 'btn btn-secondary';
  duplicate.textContent = actionLabel('Duplicate');
  duplicate.title = 'Copy settings and mod references. Optionally include worlds.';
  duplicate.onclick = async () => {
    duplicate.disabled = true;
    try {
      const copy = { ...instance, id: crypto.randomUUID(), game_dir: null,
        name: instance.name.slice(0, 50).trimEnd() + ' (copy)' };
      const worlds=!instance.game_dir && confirm('Copy all saved worlds too? This needs additional disk space. Cancel copies only settings and mod references.');
      if(worlds){
        showToast('Copying worlds. Leave Minecraft closed.', 'info');
      }
      await invoke('cmd_create_instance', {instance: copy,copyFrom:worlds?instance.id:null});
      try {
        localStorage.setItem('perch.performance.'+copy.id,JSON.stringify(readPerformance(instance.id,instance.version)));
      } catch { showToast('Graphics preferences were not copied.', 'info'); }
      await reloadConfig();
      await renderInstancesPage();
      showToast(worlds?'Profile and available worlds copied.':'Profile copied. Worlds stay in the original profile.', 'success');
    } catch (error) {
      showToast('Copy failed: ' + error, 'error');
    } finally { duplicate.disabled = false; }
  };
  const tools=document.createElement('button'); tools.className='btn btn-secondary launcher-extra'; tools.textContent=actionLabel('Tools');
  tools.onclick=()=>profileTools(instance,refreshProfiles);
  actions.append(edit, duplicate, tools, remove);
  body.append(stats, actions);
  card.append(head, body);
  return card;
}

let loading: Promise<void> | undefined;
let ramLoaded = false;
let editorRequest = 0;

async function loadOptions() {
  await Promise.all([
    versions ? undefined : invoke<VersionManifest>('cmd_get_versions')
      .then(result => { versions = result; })
      .catch(() => showToast('Version list unavailable. Reopen the editor to retry.', 'error')),
    ramLoaded ? undefined : invoke<number>('cmd_get_system_ram')
      .then(ram => { systemRamMb = ram; ramLoaded = true; })
      .catch(() => { systemRamMb = 16384; }),
  ]);
}

async function prepareEditor(profile: Instance | null, page: HTMLElement, onSaved?: (id: string) => void, source?:LocalGame) {
  const request = ++editorRequest;
  const origin = page.firstElementChild;
  loading ??= loadOptions().finally(() => { loading = undefined; });
  await loading;
  if (request !== editorRequest || page.firstElementChild !== origin ||
      !page.classList.contains('active') || document.querySelector('.modal-overlay')) return;
  openInstanceModal(profile, onSaved,source);
}

export function editFromHome(profile: Instance | null, onSaved: (id: string) => void) {
  return prepareEditor(profile, document.getElementById('page-home')!, onSaved);
}

async function mergeProfileEdits(original: Instance, edited: Instance) {
  const config = await invoke<{instances: Instance[]}>('cmd_get_config');
  const latest = config.instances.find(item => item.id === original.id);
  if (!latest) throw new Error('This profile was removed.');
  const fields = ['name', 'version', 'loader', 'loader_version', 'memory_mb', 'java_args'] as const;
  if (fields.some(key => latest[key] !== original[key])) {
    throw new Error('Profile settings changed. Reopen the editor and try again.');
  }
  const instance = { ...latest, name: edited.name, version: edited.version, loader: edited.loader,
    loader_version: edited.loader_version, memory_mb: edited.memory_mb, java_args: edited.java_args };
  return { instance, expected: latest };
}

function openInstanceModal(existing: Instance | null, onSaved?: (id: string) => void, source?:LocalGame) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:520px">
      <div class="modal-title" id="instance-modal-title"></div>
      <div class="modal-subtitle">Configure your instance settings</div>

      <div class="form-group">
        <label class="form-label" for="inst-name">${actionLabel('Instance Name')}</label>
        <input class="input-field" id="inst-name" type="text" placeholder="My Instance" />
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="form-group">
          <label class="form-label" for="inst-version">${actionLabel('Minecraft Version')}</label>
          <select class="select-field input-field" id="inst-version"></select>
        </div>
        <div class="form-group">
          <label class="form-label" for="inst-loader">Loader</label>
          <select class="select-field input-field" id="inst-loader">
            <option value="Fabric">Fabric</option>
            <option value="Forge" disabled>Forge (unavailable)</option>
            <option value="Vanilla">Vanilla</option>
          </select>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="inst-ram">RAM (MB)
          <span id="inst-ram-total" style="font-weight:400;opacity:0.55;font-size:11px"></span>
        </label>
        <input class="input-field" id="inst-ram" type="number" min="512" step="256" />
        <label><input id="auto-memory" type="checkbox" /> ${actionLabel('Size RAM at launch from enabled mods and system RAM')}</label>
        <div id="custom-location" hidden>
          <button type="button" class="btn btn-secondary" id="choose-folder">${actionLabel('Choose game folder')}</button>
          <button type="button" class="btn btn-secondary" id="default-folder">${actionLabel('Use default')}</button>
          <p id="folder-status" style="overflow-wrap:anywhere"></p>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="inst-jvmargs">Extra JVM Arguments <span style="font-weight:400;opacity:0.6">(optional)</span></label>
        <input class="input-field" id="inst-jvmargs" type="text"
          placeholder="-Xss4M" />
      </div>

      <div class="modal-footer">
        <button class="btn btn-secondary" id="btn-inst-cancel">${actionLabel('Cancel')}</button>
        <button class="btn btn-primary" id="btn-inst-save"></button>
      </div>
    </div>
  `;

  const title = overlay.querySelector('#instance-modal-title')!;
  title.textContent = actionLabel(existing ? 'Edit profile' : 'New profile');

  const nameInput = overlay.querySelector('#inst-name') as HTMLInputElement;
  nameInput.value = existing?.name ?? source?.label.slice(0,40) ?? '';
  if(source)title.textContent='Copy saves from '+source.label;

  const versionSelect = overlay.querySelector('#inst-version') as HTMLSelectElement;
  for (const id of releaseOptions(versions, existing?.version ?? source?.version ?? preferences.version)) {
    const label = id === versions?.latest.release ? id + ' (latest release)' : id;
    versionSelect.add(new Option(label, id, false, id === (existing?.version ?? source?.version ?? preferences.version)));
  }

  const loaderSelect = overlay.querySelector('#inst-loader') as HTMLSelectElement;
  loaderSelect.value = existing?.loader ?? (source ? source.fabric?'Fabric':'Vanilla' : preferences.loader);

  const hint = document.createElement('small');
  hint.style.color = 'var(--text-muted)';
  const separate = document.createElement('label');
  const fresh = document.createElement('input');
  fresh.type = 'checkbox';
  fresh.checked = true;
  separate.append(fresh, ' Create a separate profile with fresh worlds and mods');
  const footer = overlay.querySelector('.modal-footer')!;
  footer.before(separate);
  const mods = existing?.custom_mods.length && existing.loader === 'Fabric'
    ? modVersionEditor(existing, footer) : null;
  const targetChanged = () => !!existing &&
    (existing.version !== versionSelect.value || existing.loader !== loaderSelect.value);
  const saveButton = overlay.querySelector('#btn-inst-save') as HTMLButtonElement;
  const updateHint = () => {
    if (mods) mods.section.hidden = targetChanged();
    separate.hidden = !targetChanged();
    const reuse = targetChanged() && !fresh.checked;
    saveButton.textContent = !existing || (targetChanged() && fresh.checked)
      ? actionLabel('Create Instance') : actionLabel('Save Changes');
    hint.textContent = hasHud(loaderSelect.value, versionSelect.value)
      ? 'Includes Perch modules and Fabric API.'
      : 'Launcher only. ' + hudRequirement;
    if (reuse) hint.textContent += ' Managed worlds will be backed up first. Check mods before switching.';
  };
  fresh.addEventListener('change', updateHint);
  loaderSelect.after(hint);
  loaderSelect.addEventListener('change', updateHint);
  versionSelect.addEventListener('change', updateHint);
  updateHint();

  let customRoot:string|null=null;
  const location=overlay.querySelector<HTMLElement>('#custom-location')!;
  location.hidden=!!existing||!!source;
  const folderStatus=location.querySelector<HTMLElement>('#folder-status')!;
  location.querySelector<HTMLButtonElement>('#choose-folder')!.onclick=async()=>{
    try{
      const path=await chooseDirectory({directory:true,multiple:false,title:'Choose a parent folder for a new Perch game directory'});
      if(typeof path==='string'){
        customRoot=path;
        folderStatus.textContent='New subfolder in '+path+'. Automatic backups and managed profile tools require the default location.';
      }
    }catch(e){showToast(String(e),'error');}
  };
  location.querySelector<HTMLButtonElement>('#default-folder')!.onclick=()=>{customRoot=null;folderStatus.textContent='Default location';};
  const autoMemory=overlay.querySelector<HTMLInputElement>('#auto-memory')!;
  try{autoMemory.checked=!!existing && localStorage.getItem('perch.autoMemory.'+existing.id)==='true';}catch{}
  const ramInput = overlay.querySelector('#inst-ram') as HTMLInputElement;
  ramInput.disabled=autoMemory.checked;
  autoMemory.onchange=()=>{ramInput.disabled=autoMemory.checked;};
  ramInput.max = String(systemRamMb);
  ramInput.value = String(Math.min(existing?.memory_mb ?? Number(preferences.ram), systemRamMb));
  const ramTotal = overlay.querySelector('#inst-ram-total')!;
  ramTotal.textContent = ` · system total: ${systemRamMb.toLocaleString()} MB`;

  const javaArgsInput = overlay.querySelector('#inst-jvmargs') as HTMLInputElement;
  javaArgsInput.value = existing?.java_args ?? '';

  const cancel = overlay.querySelector<HTMLButtonElement>('#btn-inst-cancel')!;
  const close = mountModal(overlay, 'instance-modal-title', nameInput, () => {
    if (!saveButton.disabled) close();
  });
  cancel.addEventListener('click', close);

  saveButton.addEventListener('click', async () => {
    if (saveButton.disabled || overlay.inert) return;
    const name = nameInput.value.trim();
    const version = versionSelect.value;
    const loader = loaderSelect.value as LoaderType;
    const memory_mb = ramInput.valueAsNumber;
    if (!version || loader === 'Forge') {
      showToast('Choose a Minecraft version and a supported loader.', 'error');
      return;
    }
    if (!Number.isInteger(memory_mb) || memory_mb < 512 || memory_mb > systemRamMb) {
      showToast(`Choose between 512 and ${systemRamMb} MB of RAM.`, 'error');
      return;
    }
    const java_args = javaArgsInput.value.trim() || null;

    if (!name || Array.from(name).length > 64) {
      nameInput.focus();
      showToast('Choose a name with 1 to 64 characters', 'error');
      return;
    }

    const fork = targetChanged() && fresh.checked;
    if(existing && !fork && targetChanged() &&
       !confirm('Change the existing profile? Opening a world in an older version risks permanent data loss. Perch will copy managed worlds to Backups first. Close all game windows before continuing.')) return;
    const instance: Instance = {
      id: fork ? crypto.randomUUID() : existing?.id ?? crypto.randomUUID(),
      name: fork && name === existing?.name
        ? Array.from(name).slice(0, 40).join('') + ' ' + version + ' ' + loader : name,
      version,
      loader,
      loader_version: existing?.loader === loader && existing.version === version
        ? existing.loader_version : null,
      game_dir: fork ? null : existing?.game_dir ?? null,
      mods: existing?.mods ?? {
        free_camera: false,
        cps_counter: true,
        combo_counter: true,
        reach_display: true,
        fullbright: false,
        keystrokes_hud: true,
        fps_tps_display: true,
      },
      keybinds: existing?.keybinds ?? {
        menu: 'key.keyboard.right.shift',
        free_camera: 'key.keyboard.unknown',
        fullbright: 'key.keyboard.f6',
        combo_counter_reset: 'key.keyboard.r',
      },
      java_args,
      memory_mb,
      custom_mods: fork ? [] : existing?.custom_mods ?? [],
      disabled_mods: fork ? [] : existing?.disabled_mods ?? [],
    };

    cancel.disabled = saveButton.disabled = true;
    try {
      if (existing && !fork) {
        const merged = await mergeProfileEdits(existing, instance);
        if (mods?.changes.size && !targetChanged()) {
          if (!await saveModVersions(merged.instance, new Map(mods.changes), existing)) {
            cancel.disabled = saveButton.disabled = false;
            return;
          }
        } else await invoke('cmd_update_instance', merged);
        showToast('Instance updated', 'success');
      } else {
        await invoke('cmd_create_instance', { instance,importKey:source?.key??null,customRoot });
        showToast('Instance created', 'success');
      }
      try{localStorage.setItem('perch.autoMemory.'+instance.id,String(autoMemory.checked));}catch{showToast('Unable to store automatic RAM preference.','error');}
      await reloadConfig();
      close();
      if (onSaved) onSaved(instance.id);
      else await renderInstancesPage();
    } catch (error) {
      cancel.disabled = saveButton.disabled = false;
      showToast('Failed: ' + error, 'error');
    }
  });
}

async function refreshProfiles(){await reloadConfig(); await renderInstancesPage();}
