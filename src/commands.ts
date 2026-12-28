import {recentNotices} from './utils/toast';

export function setupCommands(go:(route:string)=>void){
  const read=()=>{try{return localStorage.getItem('perch.language')==='de';}catch{return false;}};
  let german=read();
  const routes=[['home','Play','Spielen'],['instances','Profiles','Profile'],['mods','Mods','Mods'],['cosmetics','Capes','Umhänge'],['settings','Settings','Einstellungen']];
  const localize=()=>{
    document.documentElement.lang=german?"de":"en";
    for(const [route,en,de] of routes){
      const tab=document.querySelector('[data-page="'+route+'"]');
      tab?.setAttribute('aria-label',german?de:en);
      const label=tab?.querySelector('span');
      if(label)label.textContent=german?de:en;
    }
  };
  localize();
  const launch=document.createElement('button');
  launch.className='command-open';launch.textContent='Ctrl+K';launch.title='Commands / Befehle';
  document.getElementById('publisher')?.prepend(launch);
  function open(){
    if(document.querySelector('[aria-modal="true"],.modal-overlay,dialog[open]'))return;
    const dialog=document.createElement('dialog');
    dialog.className='perch-commands';
    dialog.setAttribute('aria-label',german?'Befehle':'Commands');
    const q=document.createElement('input');q.type='search';q.className='input-field';
    q.placeholder=german?'Befehl suchen':'Find a command';
    q.setAttribute('aria-label',q.placeholder);
    const list=document.createElement('div');
    const add=(name:string,run:()=>void)=>{
      const b=document.createElement('button');b.type='button';b.textContent=name;
      b.onclick=()=>{dialog.close();run();};list.append(b);
    };
    for(const [route,en,de] of routes)add(german?de:en,()=>go(route));
    add(german?'Switch to English':'Deutsch aktivieren',()=>{
      german=!german;try{localStorage.setItem('perch.language',german?'de':'en');}catch{}
      localize();
      window.dispatchEvent(new Event('perch-language'));
    });
    const notices=document.createElement('details');
    const title=document.createElement('summary');
    title.textContent=(german?'Meldungen':'Recent notifications')+' ('+recentNotices.length+')';
    notices.append(title);
    for(const text of recentNotices){
      const p=document.createElement('p');p.textContent=text;notices.append(p);
    }
    add(german?'Meldungen löschen':'Clear notifications',()=>{recentNotices.length=0;});
    add(german?'Schließen':'Close',()=>{});
    q.oninput=()=>{for(const b of Array.from(list.querySelectorAll('button')))b.hidden=!b.textContent?.toLowerCase().includes(q.value.toLowerCase());};
    q.onkeydown=e=>{if(e.key==='Enter'||e.key==='ArrowDown'){
      const b=list.querySelector<HTMLButtonElement>('button:not([hidden])');
      if(e.key==='Enter')b?.click();else b?.focus();e.preventDefault();
    }};
    dialog.append(q,list,serverBook(german),notices);dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();q.focus();
  }
  launch.onclick=open;
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey && e.key.toLowerCase()==='k' && !e.repeat && !e.defaultPrevented){
      e.preventDefault();open();
    }
  });
}

function serverBook(de:boolean){
  const area=document.createElement('details'),title=document.createElement('summary');
  title.textContent=de?'Serveradressen':'Server addresses';
  const input=document.createElement('input');input.className='input-field';
  input.placeholder='play.example.org:25565';input.maxLength=255;input.setAttribute('aria-label',title.textContent);
  const rows=document.createElement('div'),status=document.createElement('p');status.role='status';
  const key='perch.serverShortcuts';
  type Entry={host:string,favorite:boolean};
  const valid=(host:string)=>{
    const m=/^([\w.-]{1,253})(?::(\d{1,5}))?$/.exec(host);
    return !!m&&(!m[2]||(+m[2]>0&&+m[2]<=65535));
  };
  let entries:Entry[]=[];
  try{entries=JSON.parse(localStorage.getItem(key)||'[]').filter((e:Entry)=>typeof e?.host==='string'&&valid(e.host)).slice(0,20);}catch{}
  const button=(label:string,run:()=>void)=>{
    const b=document.createElement('button');b.textContent=label;b.type='button';b.onclick=run;return b;
  };
  function render(){
    rows.replaceChildren();
    for(const entry of [...entries].sort((a,b)=>Number(b.favorite)-Number(a.favorite))){
      const line=document.createElement('div');
      line.append(button(entry.host,async()=>{
        try{await navigator.clipboard.writeText(entry.host);}
        catch{status.textContent=de?'Kopieren fehlgeschlagen':'Copy failed';return;}
        status.textContent=de?'Kopiert':'Address copied';
        entries=[entry,...entries.filter(e=>e!==entry)];save();
      }),button(entry.favorite?(de?'Lösen':'Unpin'):(de?'Anheften':'Pin'),()=>{entry.favorite=!entry.favorite;save();}),
      button(de?'Entfernen':'Remove',()=>{entries=entries.filter(e=>e!==entry);save();}));
      rows.append(line);
    }
  }
  function save(){
    try{localStorage.setItem(key,JSON.stringify(entries));}catch{status.textContent=de?'Speichern fehlgeschlagen':'Save failed';}
    render();
  }
  area.append(title,input,button(de?'Speichern':'Save address',()=>{
    const host=input.value.trim().toLowerCase();
    if(!valid(host)||entries.length>=20||entries.some(e=>e.host===host)){
      status.textContent=de?'Adresse prüfen. Maximal 20 Einträge.':'Check address, duplicates and the 20-entry limit.';return;
    }
    entries.unshift({host,favorite:false});input.value='';status.textContent='';save();
  }),status,rows);render();
  return area;
}
