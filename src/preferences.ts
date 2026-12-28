import { hudVersions } from './hud';

type Choice = [string, string];
type Field = [string, string, string, boolean | Choice[]];
const groups: [string, Field[]][] = [
  ['Startup', [
    ['start', 'Opening page', 'Where Perch opens on startup.', [['home','Play'],['instances','Profiles'],['mods','Mods'],['cosmetics','Capes'],['settings','Settings']]],
    ['signedUpdates','Download signed updates at startup','Once daily, check GitHub for newer Perch releases including release candidates. Requires a signed build. You choose when to install.',false],
    ['confirmPlay', 'Confirm before playing', 'Check the profile and game version before launch.', false],
    ['shortcuts', 'Keyboard shortcuts', 'Use Ctrl + 1 through 5 to switch tabs and Ctrl + , for Settings.', false],
    ['doubleClick', 'Double-click to maximize', 'Double-click an empty area of the title bar to resize Perch.', true],
  ]],
  ['New profiles', [
    ['version', 'Minecraft version', 'Initial release for new profiles. Existing profiles stay unchanged.', ['26.1.2', ...hudVersions.filter(v => v !== '26.1.2').reverse()].map(v => [v,v] as Choice)],
    ['loader', 'Mod loader', 'Fabric includes Perch modules on supported releases.', [['Fabric','Fabric'],['Vanilla','Vanilla']]],
    ['ram', 'Memory allocation', 'Starting RAM for new profiles, limited by detected system memory.', [['2048','2 GB'],['3072','3 GB'],['4096','4 GB'],['6144','6 GB'],['8192','8 GB']]],
  ]],
  ['Appearance', [
    ['extras','Extra launcher controls','Show recovery launch, queue controls, profile tools and search fields. Ctrl+K always opens commands.',false],
    ['tone', 'Accent color', 'Applies to navigation, controls and the Play screen.', [['iris','Iris'],['mint','Mint'],['sky','Sky'],['amber','Amber'],['rose','Rose'],['silver','Silver']]],
    ['intro','Opening animation','Show the Perch logo when the launcher opens. Reduce motion overrides this.',true],
    ['motion','Reduce motion','Skip launcher animations and transitions.',false],
    ['contrast','Stronger borders','Increase the contrast of cards and input outlines.',false],
    ['uuid','Show account IDs','Display UUIDs under account names in Settings.',true],
  ]],
  ['Play screen', [
    ['rail','Tips sidebar','Show the Perch module shortcut on wide screens.',true],
    ['art','Perch artwork','Show the logo and orbit lines behind the game version.',true],
    ['tags','Profile details','Show the loader and memory under the version.',true],
    ['performance','Performance mods','Show the performance mod shortcut below Play.',true],
    ['quick','Quick profiles','Show the profile list below Play. The profile picker stays available.',true],
  ]],
  ['Notifications', [
    ['position','Notification corner','Choose where messages appear.', [['br','Bottom right'],['bl','Bottom left'],['tr','Top right'],['tl','Top left']]],
    ['duration','Display time','Errors stay visible for at least four seconds.', [['4000','4 seconds'],['2000','2 seconds'],['7000','7 seconds'],['10000','10 seconds']]],
    ['success','Success messages','Show confirmations after successful actions.',true],
    ['info','Information messages','Show general updates, including when a game ends. Errors always appear.',true],
  ]],
];

const storageKey = 'perch.preferences.v1';
export function parsePreferences(raw: string | null): Record<string,string> {
  let saved: Record<string,unknown> = {};
  try { saved = JSON.parse(raw || '{}') ?? {}; } catch { /* use defaults */ }
  const result: Record<string,string> = {};
  for (const [, fields] of groups) {
    for (const [key,,, spec] of fields) {
      const values = typeof spec === 'boolean' ? [String(spec), String(!spec)] : spec.map(([id]) => id);
      const value = saved[key];
      result[key] = typeof value === 'string' && values.includes(value) ? value : values[0];
    }
  }
  return result;
}

export const preferences = parsePreferences(null);
function applyPreferences(next: Record<string,string>) {
  Object.assign(preferences, next);
  for (const [key,value] of Object.entries(next)) document.documentElement.dataset['pref' + key[0].toUpperCase() + key.slice(1)] = value;
}

export function loadPreferences() {
  try { applyPreferences(parsePreferences(localStorage.getItem(storageKey))); }
  catch { applyPreferences(parsePreferences(null)); }
}

export function mountPreferences(root: HTMLElement) {
  const de=document.documentElement.lang==='de';
  const translate=(s:string)=>de?(germanLabels[s]??s.replace(/^(\d+) seconds$/,'$1 Sekunden')):s;
  if(de){
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(walk.nextNode()){
      const n=walk.currentNode;
      const label=n.textContent?.trim()??'';
      if(Object.prototype.hasOwnProperty.call(germanLabels,label))n.textContent=n.textContent!.replace(label,translate(label));
    }
  }
  const menu = root.querySelector('nav')!;
  const panels = root.querySelector('.pref-panels')!;
  const status = root.querySelector<HTMLElement>('#pref-status')!;
  const controls = new Map<string, HTMLInputElement | HTMLSelectElement>();
  function sync() {
    controls.forEach((control,key) => {
      if (control instanceof HTMLInputElement) control.checked = preferences[key] === 'true';
      else control.value = preferences[key];
    });
  }
  function save(next: Record<string,string>) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      applyPreferences(next);
      status.textContent = de?'Auf diesem Gerät gespeichert':'Saved on this device';
    } catch { status.textContent = de?'Speicher nicht verfügbar. Änderung verworfen.':'Storage unavailable. Change not saved.'; }
    sync();
  }
  function activate(index: number) {
    Array.from(menu.children).forEach((el,i) => el.setAttribute('aria-pressed',String(i === index)));
    Array.from(panels.children).forEach((el,i) => { (el as HTMLElement).hidden = i !== index; });
    document.getElementById('content')?.scrollTo(0,0);
  }
  groups.forEach(([title,fields],index) => {
    const button = document.createElement('button');
    button.textContent = translate(title);
    button.onclick = () => activate(index);
    menu.append(button);
    const panel = document.createElement('section');
    panel.className = 'settings-card';
    panel.innerHTML = '<h2 class="settings-card-head"></h2><div class="settings-card-body"></div>';
    panel.querySelector('h2')!.textContent = translate(title);
    for (const [key,en,help,spec] of fields) {
      const [label,description]=de && germanFields[key]?germanFields[key]:[en,help];
      const row = document.createElement('label');
      row.className = 'settings-row';
      row.innerHTML = '<span class="settings-row-info"><span class="settings-row-label"></span><span class="settings-row-sub"></span></span>';
      row.querySelector('.settings-row-label')!.textContent = label;
      row.querySelector('.settings-row-sub')!.textContent = description;
      let control: HTMLInputElement | HTMLSelectElement;
      if (typeof spec === 'boolean') {
        const toggle = document.createElement('span');
        toggle.className = 'toggle-switch';
        toggle.innerHTML = '<input type="checkbox"><span class="toggle-slider"></span>';
        control = toggle.querySelector('input')!;
        row.append(toggle);
      } else {
        control = document.createElement('select');
        for (const [id,name] of spec) control.add(new Option(translate(name),id));
        row.append(control);
      }
      control.id = 'pref-' + key;
      control.setAttribute('aria-label',label);
      controls.set(key,control);
      control.onchange = () => save({...preferences,[key]:control instanceof HTMLInputElement ? String(control.checked) : control.value});
      panel.querySelector('.settings-card-body')!.append(row);
    }
    panels.append(panel);
  });
  const advanced = document.createElement('button');
  advanced.textContent = de?'Java und Konten':'Java & accounts';
  advanced.onclick = () => activate(groups.length);
  menu.append(advanced);
  panels.append(root.querySelector('#native-settings')!);
  root.querySelector<HTMLButtonElement>('#reset-prefs')!.onclick = () => {
    if (confirm('Reset launcher preferences? Java, accounts, Discord, minimize behavior and existing profiles will stay unchanged.')) save(parsePreferences(null));
  };
  const search=document.createElement('input');
  search.type='search';search.placeholder=de?'Einstellungen suchen':'Search settings';search.className='input-field launcher-extra';
  search.setAttribute('aria-label',search.placeholder);
  menu.parentElement!.prepend(search);
  const filter=()=>{
    const q=search.value.trim().toLowerCase();
    for(const panel of Array.from(panels.children) as HTMLElement[]){
      const title=panel.querySelector('h2')?.textContent?.toLowerCase()??'';
      const rows=panel.querySelectorAll<HTMLElement>('.settings-row');
      let any=false;
      rows.forEach(row=>{
        const match=!q || title.includes(q) || row.textContent?.toLowerCase().includes(q);
        row.style.display=match?'':'none';if(match)any=true;
      });
      panel.hidden=rows.length?!any:!panel.textContent?.toLowerCase().includes(q);
    }
    if(!q)activate(0);
    else for(const child of Array.from(menu.children))child.setAttribute('aria-pressed','false');
  };
  search.oninput=filter;
  menu.addEventListener('click',()=>{if(search.value){search.value='';filter();}},true);
  sync();
  activate(0);
}

const germanFields:Record<string,[string,string]>={
  start:['Startseite','Diese Seite öffnet sich beim Start.'],
  signedUpdates:['Signierte Updates laden','Einmal täglich bei GitHub nach neuen Versionen und Freigabekandidaten suchen. Erfordert eine signierte Version. Du startest die Installation selbst.'],
  confirmPlay:['Spielstart bestätigen','Profil und Spielversion vor dem Start prüfen.'],
  shortcuts:['Tastenkürzel','Strg + 1 bis 5 wechselt die Seite. Strg + Komma öffnet die Einstellungen.'],
  doubleClick:['Doppelklick zum Maximieren','Doppelklick auf einen freien Bereich der Titelleiste ändert die Fenstergröße.'],
  version:['Minecraft-Version','Startversion für neue Profile. Bestehende Profile bleiben unverändert.'],
  loader:['Mod-Loader','Fabric enthält bei unterstützten Versionen die Perch-Module.'],
  ram:['Arbeitsspeicher','Vorgabe für neue Profile, begrenzt durch den verfügbaren Speicher.'],
  extras:['Zusätzliche Bedienelemente','Wiederherstellungsstart, Warteschlange, Profilwerkzeuge und Suchfelder anzeigen. Strg+K öffnet die Befehle.'],
  tone:['Akzentfarbe','Für Navigation, Bedienelemente und Startseite.'],
  intro:['Startanimation','Beim Öffnen das Logo zeigen. Reduzierte Bewegung hat Vorrang.'],
  motion:['Bewegung reduzieren','Animationen und Übergänge im Launcher überspringen.'],
  contrast:['Deutliche Umrandungen','Kontrast für Karten und Eingabefelder erhöhen.'],
  uuid:['Konto-IDs anzeigen','UUIDs in den Einstellungen unter den Kontonamen anzeigen.'],
  rail:['Seitenleiste','Auf breiten Bildschirmen die Verknüpfung zu den Modulen zeigen.'],
  art:['Perch-Grafik','Logo und Linien hinter der Spielversion zeigen.'],
  tags:['Profildetails','Loader und Speicher unter der Version anzeigen.'],
  performance:['Leistungsmods','Verknüpfung unter der Spielen-Schaltfläche anzeigen.'],
  quick:['Schnellauswahl','Profilliste unter der Spielen-Schaltfläche anzeigen. Die Profilauswahl bleibt verfügbar.'],
  position:['Benachrichtigungen','Position der Meldungen wählen.'],
  duration:['Anzeigedauer','Fehler bleiben mindestens vier Sekunden sichtbar.'],
  success:['Erfolgsmeldungen','Erfolgreiche Aktionen bestätigen.'],
  info:['Hinweise','Allgemeine Meldungen wie das Spielende anzeigen. Fehler werden immer angezeigt.']
};
const germanLabels:Record<string,string>={
  Startup:'Start',Appearance:'Darstellung',Notifications:'Meldungen','New profiles':'Neue Profile','Play screen':'Startseite',
  Play:'Spielen',Profiles:'Profile',Capes:'Umhänge',Settings:'Einstellungen',Mint:'Minze',Sky:'Himmelblau',Amber:'Bernstein',Silver:'Silber',
  'Bottom right':'Unten rechts','Bottom left':'Unten links','Top left':'Oben links','Top right':'Oben rechts',
  'Downloads and world backups':'Downloads und Weltsicherungen','Combined bandwidth':'Gesamtbandbreite',
  'Parallel asset downloads':'Parallele Downloads','Recent backups per profile':'Sicherungen je Profil','Apply limits':'Grenzen übernehmen',
  'Signed updates and rollback':'Signierte Updates und Rückkehr zur Vorversion','Get newer build':'Neuere Version laden',
  'Get previous build':'Vorversion laden','Java Runtime':'Java-Laufzeit','Java Executable Path':'Pfad zur Java-Datei',
  'Auto-Detect':'Automatisch erkennen','Launch & Discord':'Start und Discord','Minimize on Launch':'Beim Spielstart minimieren',
  'Hide launcher to tray when the game starts':'Launcher beim Spielstart im Infobereich ausblenden',
  Accounts:'Konten','Save Settings':'Einstellungen speichern','Reset preferences':'Vorgaben wiederherstellen',
  'Preferences save automatically on this device':'Die Einstellungen werden auf diesem Gerät automatisch gespeichert.',
  'Use Save Settings to apply Java, launch and Discord changes.':'Änderungen für Java, Spielstart und Discord bitte speichern.'
};
