// Keep the launcher controls out of the tab order while a dialog is open.
export function mountModal(overlay: HTMLElement, titleId: string, initial: HTMLElement, cancel: () => void) {
  const app = document.getElementById('app')!;
  const previous = document.activeElement;
  const panel = overlay.querySelector<HTMLElement>('.modal')!;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', titleId);
  document.body.appendChild(overlay);
  app.inert = true;
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      cancel();
    }
  });
  overlay.addEventListener('click', event => {
    if (event.target === overlay) cancel();
  });
  requestAnimationFrame(() => {
    if (overlay.inert) return;
    overlay.classList.add('open');
    initial.focus();
  });
  return () => {
    if (overlay.inert) return;
    overlay.inert = true;
    overlay.classList.remove('open');
    app.inert = false;
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    setTimeout(() => overlay.remove(), 300);
  };
}
