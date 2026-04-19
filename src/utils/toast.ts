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
  toast.innerHTML = `
    <span style="color:var(--${type === 'success' ? 'success' : type === 'error' ? 'error' : 'info'});font-family:var(--font-mono);font-weight:700">
      ${icons[type]}
    </span>
    <span>${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slide-out 200ms ease forwards';
    setTimeout(() => toast.remove(), 200);
  }, duration);
}
