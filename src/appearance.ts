import { showToast } from './utils/toast';

const palettes = [
  ['Meadow', '#c4f57a', '#447b79'],
  ['Glacier', '#8ad9ff', '#274b71'],
  ['Grove', '#90efc3', '#16564d'],
  ['Iris', '#c4afff', '#503783'],
  ['Ember', '#ffba82', '#753c38'],
  ['Rose', '#ffadd8', '#672e59'],
];
const defaults = { accent: palettes[0][1], sky: palettes[0][2], glass: true, blur: 20 };
const storageKey = 'perch.appearance.v1';
const theme = { ...defaults };
const valid = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function apply() {
  const root = document.documentElement;
  // Keep the user's hue, lifting dark accents until dark labels remain legible.
  const rgb = [1,3,5].map(i => parseInt(theme.accent.slice(i,i+2),16));
  const luminance = () => rgb.reduce((sum,c,i) => sum + [.2126,.7152,.0722][i] *
    (c <= 10 ? c/3294.6 : ((c/255+.055)/1.055)**2.4), 0);
  while (luminance() < .45) rgb.forEach((v,i) => rgb[i] = Math.min(255,v+5));
  root.style.setProperty('--tone', rgb.join(','));
  root.style.setProperty('--sky', theme.sky);
  root.style.setProperty('--radius-frost', theme.blur + 'px');
  root.classList.toggle('solid', !theme.glass);
}

export function loadAppearance() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    if (valid(saved.accent)) theme.accent = saved.accent;
    if (Number.isInteger(saved.blur) && saved.blur >= 2 && saved.blur <= 40) theme.blur = saved.blur;
    if (valid(saved.sky)) theme.sky = saved.sky;
    if (typeof saved.glass === 'boolean') theme.glass = saved.glass;
  } catch { /* Defaults also work in a storage-restricted webview. */ }
  apply();
}

export function appearancePanel(host: HTMLElement) {
  host.innerHTML = `
    <div><h2>Appearance</h2><p id="appearance-status">Saved automatically on this device. Dark accents are lightened for readability.</p></div>
    <div class="palette" role="group" aria-label="Color presets"></div>
    <label>Accent <input type="color" id="accent-color"></label>
    <label>Sky <input type="color" id="sky-color"></label>
    <label><input id="glass" type="checkbox"> Frosted glass</label>
    <label>Blur <input type="range" min="2" max="40" id="frost-radius"><output for="frost-radius"></output></label>
    <button class="btn btn-secondary" id="reset-theme">Reset</button>`;
  const accent = host.querySelector<HTMLInputElement>('#accent-color')!;
  const sky = host.querySelector<HTMLInputElement>('#sky-color')!;
  const glass = host.querySelector<HTMLInputElement>('#glass')!;
  const radius = host.querySelector<HTMLInputElement>('#frost-radius')!;
  const readout = host.querySelector<HTMLOutputElement>('output')!;
  radius.oninput = () => { theme.blur=radius.valueAsNumber; update(); };
  const buttons = palettes.map(([name, color, background]) => {
    const button = document.createElement('button');
    button.title = name;
    button.setAttribute('aria-label', name);
    button.style.background = `linear-gradient(120deg,${color} 50%,${background} 50%)`;
    button.onclick = () => { theme.accent=color; theme.sky=background; update(); };
    host.querySelector('.palette')!.append(button);
    return button;
  });
  function update(save = true) {
    accent.value=theme.accent;
    sky.value=theme.sky;
    glass.checked=theme.glass;
    radius.disabled=!theme.glass;
    radius.value=String(theme.blur);
    readout.value=theme.glass ? theme.blur+'px' : 'Off';
    buttons.forEach((button,i) => button.setAttribute('aria-pressed',
      String(theme.accent===palettes[i][1] && theme.sky===palettes[i][2])));
    if (!save) return;
    apply();
    try { localStorage.setItem(storageKey, JSON.stringify(theme)); }
    catch {
      host.querySelector('#appearance-status')!.textContent='Storage unavailable. Changes last for this session.';
    }
  }
  accent.oninput = () => { theme.accent=accent.value; update(); };
  sky.oninput = () => { theme.sky=sky.value; update(); };
  glass.onchange = () => { theme.glass=glass.checked; update(); };
  host.querySelector<HTMLButtonElement>('#reset-theme')!.onclick = () => {
    Object.assign(theme,defaults);
    update();
    showToast('Appearance reset', 'info');
  };
  update(false);
}
