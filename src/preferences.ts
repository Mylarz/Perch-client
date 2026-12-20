import { hudVersions } from './hud';

type Choice = [string, string];
type Field = [string, string, string, boolean | Choice[]];
const groups: [string, Field[]][] = [
  ['Startup', [
    ['start', 'Opening page', 'Where Perch opens on startup.', [['home','Play'],['instances','Profiles'],['mods','Mods'],['cosmetics','Capes'],['settings','Settings']]],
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
      status.textContent = 'Saved on this device';
    } catch { status.textContent = 'Storage unavailable. Change not saved.'; }
    sync();
  }
  function activate(index: number) {
    Array.from(menu.children).forEach((el,i) => el.setAttribute('aria-pressed',String(i === index)));
    Array.from(panels.children).forEach((el,i) => { (el as HTMLElement).hidden = i !== index; });
    document.getElementById('content')?.scrollTo(0,0);
  }
  groups.forEach(([title,fields],index) => {
    const button = document.createElement('button');
    button.textContent = title;
    button.onclick = () => activate(index);
    menu.append(button);
    const panel = document.createElement('section');
    panel.className = 'settings-card';
    panel.innerHTML = '<h2 class="settings-card-head"></h2><div class="settings-card-body"></div>';
    panel.querySelector('h2')!.textContent = title;
    for (const [key,label,description,spec] of fields) {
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
        for (const [id,name] of spec) control.add(new Option(name,id));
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
  advanced.textContent = 'Java & accounts';
  advanced.onclick = () => activate(groups.length);
  menu.append(advanced);
  panels.append(root.querySelector('#native-settings')!);
  root.querySelector<HTMLButtonElement>('#reset-prefs')!.onclick = () => {
    if (confirm('Reset launcher preferences? Java, accounts, Discord, minimize behavior and existing profiles will stay unchanged.')) save(parsePreferences(null));
  };
  sync();
  activate(0);
}
