// Escaping helpers for building HTML strings safely.
// Anything that is not a hard-coded literal (instance names, Modrinth text, file paths,
// error messages, ...) must go through esc() before it is placed into innerHTML or an attribute.

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only allow image URLs from hosts we expect; anything else returns ''. */
export function safeImageUrl(url: unknown, allowedHosts: string[] = ['cdn.modrinth.com']): string {
  if (typeof url !== 'string') return '';
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && allowedHosts.includes(u.hostname)) return u.toString();
  } catch {
    /* not a URL */
  }
  return '';
}
