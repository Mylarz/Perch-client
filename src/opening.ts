import { preferences } from './preferences';

export function playOpening() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (preferences.intro !== 'true' || preferences.motion === 'true' ||
      reduced.matches || document.hidden || document.querySelector('.perch-opening')) return;

  const overlay = document.createElement('div');
  overlay.className = 'perch-opening';
  overlay.setAttribute('aria-hidden', 'true');
  const mark = document.createElement('span');
  mark.textContent = 'Perch';
  overlay.append(mark);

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
