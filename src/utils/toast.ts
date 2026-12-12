// Toast notification utility
let toastContainer: HTMLElement | null = null;

function getContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

export function showToast(message: string, type: 'success' | 'error' | 'info' = 'info', duration = 4000) {
  const container = getContainer();
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  const icons = { success: '✓', error: '✗', info: 'i' };
  const colorVar = type === 'success' ? 'success' : type === 'error' ? 'error' : 'info';

  // Built with DOM APIs + textContent so the message can never inject HTML.
  const icon = document.createElement('span');
  icon.style.cssText = `color:var(--${colorVar});font-family:var(--font-mono);font-weight:700`;
  icon.textContent = icons[type];

  const text = document.createElement('span');
  text.textContent = String(message);

  toast.append(icon, text);
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slide-out 200ms ease forwards';
    setTimeout(() => toast.remove(), 200);
  }, duration);
}
