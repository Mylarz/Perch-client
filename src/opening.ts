import { preferences } from './preferences';

export function playOpening() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const brand = document.querySelector<HTMLImageElement>('.perch-brand img');
  if (!brand || preferences.intro !== 'true' || preferences.motion === 'true' ||
      reduced.matches || document.hidden || document.querySelector('.perch-opening')) return;

  const overlay = document.createElement('div');
  overlay.className = 'perch-opening';
  overlay.setAttribute('aria-hidden', 'true');
  const mark = brand.cloneNode(false) as HTMLImageElement;
  const orbit = document.createElement('div');
  orbit.className = 'opening-orbit';
  const word = document.createElement('span');
  word.textContent = 'Perch';
  overlay.append(orbit, word, mark);

  // The target follows the actual top bar, including zoom and compact layouts.
  const box = brand.getBoundingClientRect();
  overlay.style.setProperty('--dock-x', box.left + box.width / 2 - innerWidth / 2 + 'px');
  overlay.style.setProperty('--dock-y', box.top + box.height / 2 - innerHeight / 2 + 'px');
  overlay.style.setProperty('--dock-scale', String(box.width / 96));

  const events = new AbortController();
  const options = { signal: events.signal, capture: true };
  const dismiss = () => {
    events.abort();
    clearTimeout(fallback);
    overlay.remove();
  };
  const fallback = window.setTimeout(dismiss, 1100);
  for (const event of ['pointerdown', 'keydown', 'wheel', 'resize', 'pagehide']) {
    window.addEventListener(event, dismiss, options);
  }
  reduced.addEventListener('change', dismiss, options);
  document.addEventListener('visibilitychange', dismiss, options);
  mark.addEventListener('animationend', dismiss, options);
  mark.addEventListener('animationcancel', dismiss, options);
  document.body.append(overlay);
}
