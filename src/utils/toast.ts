import { preferences } from '../preferences';
export const recentNotices:string[]=[];
let toastContainer: HTMLElement | null = null;

function getContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

export function showToast(message: string, type: 'success' | 'error' | 'info' = 'info', duration = Number(preferences.duration)) {
  if (type !== 'error' && preferences[type] === 'false') return;
  if (type === 'error') duration = Math.max(duration, 4000);
  recentNotices.unshift(new Date().toLocaleTimeString()+' · '+message.slice(0,240));
  if(recentNotices.length>25)recentNotices.pop();
  const container = getContainer();
  const toast = document.createElement('div');
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.className = `toast ${type}`;

  const icons = { success: '✓', error: '✗', info: 'i' };
  const icon = document.createElement('span');
  icon.style.color = `var(--${type})`;
  icon.style.fontFamily = 'var(--font-mono)';
  icon.style.fontWeight = '700';
  icon.textContent = icons[type];

  const text = document.createElement('span');
  // Toast messages often include provider errors or remote values. Treat them as text.
  text.textContent = message;

  toast.append(icon, text);
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slide-out 200ms ease forwards';
    setTimeout(() => toast.remove(), 200);
  }, duration);
}
