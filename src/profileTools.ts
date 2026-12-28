import { invoke } from '@tauri-apps/api/core';
import { actionLabel, readPerformance, presets, backends, targets } from './hud';
import type { Instance } from './types';
import { mountModal } from './utils/modal';
import { showToast } from './utils/toast';

type Report={recordings?:number,backups?:string[],history?:[number,string[]][],usage:[string,number][],stages:[string,number][],screenshots:string[],resources:string[],shaders:string[],hints:string[],truncated:boolean};
const switches=['free_camera','cps_counter','combo_counter','reach_display','fullbright','keystrokes_hud','fps_tps_display'] as const;
const bindings=['menu','free_camera','fullbright','combo_counter_reset'] as const;

export function supportSummary(p:Instance,r:Report) {
  return {
    perch:'1.1.0-rc.1',game:p.version,loader:p.loader,memoryMiB:p.memory_mb,
    mods:p.custom_mods.length,disabled:p.disabled_mods?.length??0,
    performance:readPerformance(p.id,p.version),launchMs:r.stages,hints:r.hints
  };
}

export function cleanCopy(p:Instance,id:string):Instance{
  return {...p,id,name:Array.from(p.name).slice(0,49).join('')+' (clean)',
    java_args:null,game_dir:null,loader_version:null,custom_mods:[],disabled_mods:[],
    mods:{...p.mods,free_camera:false,fullbright:false,reach_display:false}};
}

export function portable(p:Instance) {
  return {format:'perch-settings-1',name:p.name,loader:p.loader,version:p.version,memory_mb:p.memory_mb,
    mods:Object.fromEntries(switches.map(k=>[k,p.mods[k]])),keybinds:Object.fromEntries(bindings.map(k=>[k,p.keybinds[k]])),
    automatic:(()=>{try{return localStorage.getItem('perch.autoMemory.'+p.id)==='true';}catch{return false;}})(),
    performance:{...readPerformance(p.id,p.version),jfr:false}};
}

export function parseSettings(text:string,id:string) {
  if(text.length>32768) throw Error('Settings file exceeds 32 KB.');
  const p=JSON.parse(text);
  const t=p?.performance;
  if(p?.format!=='perch-settings-1' || typeof p.name!=='string' || !p.name.trim() ||
    !['Vanilla','Fabric'].includes(p.loader) || typeof p.version!=='string' || !/^\d+\.\d+(\.\d+)?$/.test(p.version) ||
    !Number.isInteger(p.memory_mb) || p.memory_mb<512 || p.memory_mb>131072 ||
    !switches.every(k=>typeof p.mods?.[k]==='boolean') ||
    !bindings.every(k=>typeof p.keybinds?.[k]==='string' && /^[a-zA-Z0-9._-]{0,80}$/.test(p.keybinds[k])) ||
    !t || !presets.includes(t.preset) || !targets.includes(t.target) || !backends.includes(t.backend))
    throw Error('Invalid Perch settings file.');
  const instance:Instance={id,name:p.name.trim().slice(0,51)+' (import)',version:p.version,loader:p.loader,
    loader_version:null,game_dir:null,java_args:null,memory_mb:p.memory_mb,custom_mods:[],disabled_mods:[],
    mods:Object.fromEntries(switches.map(k=>[k,p.mods[k]])) as Instance['mods'],
    keybinds:Object.fromEntries(bindings.map(k=>[k,p.keybinds[k]])) as Instance['keybinds']};
  return {instance,automatic:p.automatic===true,performance:{preset:t.preset,target:t.target,backend:t.backend,battery:t.battery===true,distance:t.distance===true && t.target>0,jfr:false}};
}
export function backupSettings(instances:Instance[]) {
  try {
    for(const p of instances){
      const key='perch.snapshot.'+p.id;
      const next=JSON.stringify(portable(p));
      const last=localStorage.getItem(key);
      if(last===next) continue;
      if(last) localStorage.setItem(key+'.previous',last);
      localStorage.setItem(key,next);
    }
  } catch { /* Local backups are optional. */ }
}

export function syncedSettings(p:Instance,text:string){
  const imported=parseSettings(text,p.id);
  if(imported.instance.version!==p.version || imported.instance.loader!==p.loader)
    throw Error('Use a profile with the same Minecraft version and loader.');
  return {...imported,instance:{...p,memory_mb:imported.instance.memory_mb,
    mods:imported.instance.mods,keybinds:imported.instance.keybinds}};
}
async function syncProfile(p:Instance,refresh:()=>Promise<void>){
  const input=document.createElement('input');input.type='file';input.accept='.json';
  input.onchange=async()=>{
    try{
      const file=input.files?.[0];if(!file)return;
      if(file.size>32768)throw Error('Settings file exceeds 32 KB.');
      const {instance,automatic,performance}=syncedSettings(p,await file.text());
      if(!confirm('Sync settings into '+p.name+'? Replace RAM, keybinds, module switches and video settings. Local mods, Java arguments and worlds stay unchanged.'))return;
      const key='perch.snapshot.'+p.id+'.previous';
      localStorage.setItem(key,JSON.stringify(portable(p)));
      await invoke('cmd_update_instance',{instance,expected:p});
      try{
        localStorage.setItem('perch.performance.'+p.id,JSON.stringify(performance));
        localStorage.setItem('perch.autoMemory.'+p.id,String(automatic));
        showToast('Profile settings synced.','success');
      }catch{showToast('Profile updated. Local graphics and automatic RAM storage failed.','error');}
      await refresh();
    }catch(e){showToast(String(e),'error');}
  };
  input.click();
}
export async function importSettings(text:string,refresh:()=>Promise<void>){
  const {instance,performance,automatic}=parseSettings(text,crypto.randomUUID());
  if(!confirm('Create '+instance.name+' for '+instance.loader+' '+instance.version+' with '+instance.memory_mb+' MiB? This imports launcher settings only.')) return;
  await invoke('cmd_create_instance',{instance});
  try {localStorage.setItem('perch.performance.'+instance.id,JSON.stringify(performance));localStorage.setItem('perch.autoMemory.'+instance.id,String(automatic));}
  catch {showToast('Created profile without video settings.','info');}
  await refresh();
}

function button(label:string,fn:()=>Promise<void>|void){
  const b=document.createElement('button');
  b.type='button'; b.className='btn btn-secondary'; b.textContent=label;
  b.onclick=async()=>{b.disabled=true; try{await fn();}catch(e){showToast(String(e),'error');}finally{b.disabled=false;}};
  return b;
}
export function importButton(refresh:()=>Promise<void>){
  return button('Import settings',()=>{
    const input=document.createElement('input'); input.type='file';input.accept='.json';
    input.onchange=async()=>{
      try{
        const file=input.files?.[0]; if(!file)return;
        if(file.size>32768)throw Error('Settings file exceeds 32 KB.');
        await importSettings(await file.text(),refresh);
      }catch(e){showToast(String(e),'error');}
    };
    input.click();
  });
}

export function profileTools(p:Instance,refresh:()=>Promise<void>){
  const overlay=document.createElement('div');
  overlay.className='modal-overlay';
  overlay.innerHTML='<div class="modal profile-tools"><h2 id="tools-title"></h2><p>Settings include module switches, keybinds, memory and video preferences. Worlds, accounts, Java arguments, paths and mod files stay local.</p><div class="tool-buttons"></div><section aria-live="polite"></section></div>';
  const main=overlay.querySelector('section')!;
  const buttons=overlay.querySelector('.tool-buttons')!;
  overlay.querySelector('h2')!.textContent=p.name+' · Tools';
  const close=button(actionLabel('Close'),()=>dismiss());
  const dismiss=mountModal(overlay,'tools-title',close,()=>dismiss());
  const call=<T>(action:string,name='')=>invoke<T>('cmd_profile_tools',{id:p.id,action,name});
  function line(value:string){
    const row=document.createElement('p');row.textContent=value;main.append(row);return row;
  }
  async function report(){
    main.textContent='Checking files…';
    const r=await call<Report>('summary');
    main.replaceChildren();
    const diagnostics=document.createElement('details');
    const title=document.createElement('summary');title.textContent='Review support report';
    const preview=document.createElement('pre');
    preview.style.whiteSpace='pre-wrap';
    preview.textContent=JSON.stringify(supportSummary(p,r),null,2);
    diagnostics.append(title,preview,button('Copy report',async()=>{
      await navigator.clipboard.writeText(preview.textContent??'');
      showToast('Report copied. Nothing sent.','success');
    }));
    main.append(diagnostics);
    try{
      const key='perch.playtime.'+p.id+'.history';
      const data=JSON.parse(localStorage.getItem(key)||'[]');
      if(Array.isArray(data)&&data.length){
        const sessions=document.createElement('details'),head=document.createElement('summary');
        head.textContent='Recent sessions · duration and exit status';sessions.append(head);
        const max=Math.max(1,...data.slice(0,30).map(s=>Number(s[1])||0));
        for(const [stamp,ms,ok] of data.slice(0,30)){
          const bar=document.createElement('meter'),row=document.createElement('p');
          row.textContent=new Date(stamp).toLocaleString()+' · '+Math.round(ms/60000)+' min · '+(ok?'Normal exit':'Unexpected exit')+' ';
          bar.max=max;bar.value=ms;bar.setAttribute('aria-label','Duration in milliseconds');
          row.append(bar);sessions.append(row);
        }
        sessions.append(button('Clear session history',()=>{localStorage.removeItem(key);sessions.remove();}));
        main.append(sessions);
      }
    }catch{ /* History is optional. */ }
    const worlds=document.createElement('details');
    const label=document.createElement('summary');label.textContent='Worlds and backups';
    const help=document.createElement('p');
    help.textContent='Close Minecraft before copying. To recover a world, copy its folder from a backup into Saves under a new name. Backups stay on this drive.';
    worlds.append(label,help,button('Open saves',async()=>{await call('worlds');}),
      button('Open backups',async()=>{await call('backups');}),
      button('Back up worlds',async()=>{
        if(!confirm('Make an additional full copy of all worlds on this drive?'))return;
        const bytes=await call<number>('backup');
        await report();
        showToast(bytes?'Worlds backed up · '+(bytes/1048576).toFixed(1)+' MiB':'No world data to copy.','info');
      }));
    if(r.backups?.length){
      const select=document.createElement('select');select.className='input-field';
      select.setAttribute('aria-label','Saved world backup');
      for(const name of r.backups){
        const date=new Date(Number(name.split('-')[1])*1000);
        select.add(new Option(date.toLocaleString()+' · '+name.slice(-6),name));
      }
      worlds.append(select,button('Restore worlds as new profile',async()=>{
        if(!confirm('Copy all worlds into a separate profile? Choose their original Minecraft version before opening them.'))return;
        const instance={...p,id:crypto.randomUUID(),name:Array.from(p.name).slice(0,49).join('')+' (restore)'};
        await invoke('cmd_create_instance',{instance,copyFrom:p.id,backupName:select.value});
        dismiss();await refresh();
      }));
    }
    main.append(worlds);
    line('Last launch in this session');
    line(r.stages.map(([k,v])=>k+' '+v+' ms').join(' · ') || 'No launch recorded yet.');
    line('Latest log hints');
    line(r.hints.join(' ') || 'No matching error patterns in the latest log.');
    if(r.history?.length){
      const crashes=document.createElement('details');
      const heading=document.createElement('summary');heading.textContent='Recent crash reports · local hints only';
      crashes.append(heading);
      for(const [stamp,notes] of r.history){
        const row=document.createElement('p');
        row.textContent=new Date(stamp*1000).toLocaleString()+' · '+(notes.join(' ')||'No recognized error pattern.');
        crashes.append(row);
      }
      main.append(crashes);
    }
    line('Storage · '+(r.truncated?'partial scan':'profile and shared files'));
    line(r.usage.map(([k,v])=>k+' '+(v/1048576).toFixed(1)+' MiB').join(' · '));
    for(const [key,title,action] of [['resources','Resource packs','toggleResources'],['shaders','Shader packs','toggleShaders']] as const){
      const pane=document.createElement('details'),head=document.createElement('summary');
      head.textContent=title+' ('+r[key].length+')';pane.append(head,button(actionLabel('Open folder'),async()=>{await call(key);}));
      for(const name of r[key]){
        const row=document.createElement('p');row.textContent=name+' ';
        const off=name.endsWith('.zip.perch-disabled');
        if(off || name.endsWith('.zip'))row.append(button(off?'Restore ZIP':'Disable ZIP',async()=>{
          if(!confirm('Rename '+name+'? Select restored packs in Minecraft.'))return;
          await call(action,name);await report();
        }));
        pane.append(row);
      }
      main.append(pane);
    }
    const grid=document.createElement('div');grid.className='tool-gallery';
    if(p.loader==='Fabric'){
      line('Replay Mod recordings · '+(r.recordings??0)).append(button(actionLabel('Open recordings'),async()=>{await call('replays');}));
    }
    line('Recent screenshots').append(button(actionLabel('Open folder'),async()=>{await call('screenshots');}));
    main.append(grid);
    for(const filename of r.screenshots) {
      const item=button(filename,async()=>{
        const img=document.createElement('img');img.alt=filename;
        img.src='data:image/png;base64,'+await call<string>('image',filename);
        await img.decode();
        item.replaceChildren(img);
        item.onclick=()=>editScreenshot(img);
        item.setAttribute('aria-label','Edit a copy of '+filename);
        editScreenshot(img);
      });
      item.title=filename;
      grid.append(item);
    }
  }
  buttons.append(close,button(actionLabel('Create clean profile'),async()=>{
    if(!confirm('Create a separate profile without custom mods, JVM arguments, worlds or graphics overrides? The original stays unchanged. Fabric still includes Perch.'))return;
    await invoke('cmd_create_instance',{instance:cleanCopy(p,crypto.randomUUID())});
    dismiss();await refresh();
  }),button(actionLabel('Check local files'),async()=>{
    const r=await call<{issues:string[],unused:[number,number]|null}>('audit');
    main.prepend(Object.assign(document.createElement('p'),{textContent:
      (r.issues.join(' · ') || 'Core game files present.')+
      ' File presence only. Sign-in, loader resolution and Java downloads may require internet.'+
      (r.unused?' Unreferenced by installed indexes: '+r.unused[0]+' asset files ('+(r.unused[1]/1048576).toFixed(1)+' MiB).':'')}));
  }),button(actionLabel('Export settings'),()=>{
    const a=document.createElement('a');a.download='perch-settings.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(portable(p),null,2)],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }),button(actionLabel('Sync from settings file'),()=>syncProfile(p,async()=>{dismiss();await refresh();})),button(actionLabel('Restore previous as copy'),async()=>{
    const last=localStorage.getItem('perch.snapshot.'+p.id+'.previous');
    if(!last)throw Error('No earlier settings saved for this profile.');
    await importSettings(last,refresh);
  }),button(actionLabel('Repair game files'),async()=>{
    if(!confirm('Check Minecraft libraries, client and assets and download missing or damaged files?'))return;
    await call('repair');showToast('Game file repair finished.','success');
  }),button(actionLabel('Benchmarks folder'),async()=>{await call('benchmarks');}));
  void report().catch(e=>{main.textContent=String(e);});
}

function editScreenshot(image:HTMLImageElement){
  const dialog=document.createElement('dialog'),canvas=document.createElement('canvas');
  dialog.className='perch-commands shot-editor';
  dialog.setAttribute('aria-label','Edit screenshot copy');
  const crop=document.createElement('select');
  crop.setAttribute('aria-label','Center crop');
  for(const [name,value] of [['Original',0],['16:9',16/9],['Square',1],['Portrait 4:5',.8]] as const)crop.add(new Option(name,String(value)));
  const brightness=document.createElement('input');
  brightness.type='range';brightness.min='50';brightness.max='150';brightness.value='100';
  brightness.setAttribute('aria-label','Brightness');
  function paint(out:HTMLCanvasElement,limit:number){
    const ratio=Number(crop.value)||image.naturalWidth/image.naturalHeight;
    const w=Math.min(image.naturalWidth,image.naturalHeight*ratio),h=w/ratio;
    const scale=Math.min(1,limit/Math.max(w,h));
    out.width=Math.max(1,Math.round(w*scale));out.height=Math.max(1,Math.round(h*scale));
    const ctx=out.getContext('2d')!;
    ctx.filter='brightness('+brightness.value+'%)';
    ctx.drawImage(image,(image.naturalWidth-w)/2,(image.naturalHeight-h)/2,w,h,0,0,out.width,out.height);
  }
  crop.onchange=brightness.oninput=()=>paint(canvas,900);
  const copy=button('Copy edited PNG',async()=>{
    const full=document.createElement('canvas');paint(full,8192);
    const png=await new Promise<Blob>((resolve,reject)=>full.toBlob(b=>b?resolve(b):reject(Error('PNG export failed'))));
    await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
    copy.textContent='Copied. Paste into your image editor.';
  });
  dialog.append(canvas,'Center crop ',crop,' Brightness ',brightness,copy,button(actionLabel('Close'),()=>dialog.close()));
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);paint(canvas,900);dialog.showModal();
}
