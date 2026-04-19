// Cosmetics Page — Per-account cape URL or local file upload
import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';

export async function renderCosmeticsPage() {
  const container = document.getElementById('page-cosmetics')!;
  const accounts = appConfig?.accounts ?? [];
  const activeUuid = appConfig?.active_account ?? accounts[0]?.uuid ?? '';
  const capes = appConfig?.cosmetics?.capes ?? {};

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="title-icon">◈</span> Cosmetics</h1>
      <div class="page-subtitle">Custom cape per account — rendered in-game via Fabric mixin</div>
    </div>

    ${accounts.length === 0 ? `
      <div style="text-align:center;padding:60px 0;color:var(--text-muted);font-family:var(--font-mono);font-size:13px">
        No accounts added. Login in the sidebar first.
      </div>
    ` : `
      <div class="cosmetics-grid">
        <!-- Left: config panel -->
        <div>
          <!-- Account selector -->
          <div class="form-group" style="margin-bottom:20px">
            <label class="form-label">Account</label>
            <select class="select-field input-field" id="cape-account-select">
              ${accounts.map(a => `<option value="${a.uuid}" ${a.uuid === activeUuid ? 'selected' : ''}>${a.username}</option>`).join('')}
            </select>
          </div>

          <!-- Cape URL input -->
          <div class="form-group">
            <label class="form-label">Cape Image URL</label>
            <div style="display:flex;gap:8px">
              <input class="input-field" id="cape-url-input" type="text"
                placeholder="https://example.com/my-cape.png"
                value="${capes[activeUuid] ?? ''}"
                style="flex:1" />
              <button class="btn btn-secondary" id="btn-preview-url">Preview</button>
            </div>
          </div>

          <!-- OR local file -->
          <div style="text-align:center;margin:12px 0;font-family:var(--font-mono);font-size:11px;color:var(--text-muted)">
            — or —
          </div>

          <button class="btn btn-secondary" id="btn-upload-cape" style="width:100%;justify-content:center;gap:8px">
            <span>📁</span> Upload Local File
          </button>

          <!-- Requirements hint -->
          <div style="margin-top:16px;padding:12px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius-md)">
            <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);line-height:1.8">
              <span style="color:var(--accent);font-weight:600">Cape Requirements</span><br>
              Format: PNG, transparent background<br>
              Size: 64×32 px (classic) or 64×64 px<br>
              The cape is rendered only on your local client<br>
              and visible to other Blossom users on the same server.
            </div>
          </div>

          <!-- Action buttons -->
          <div style="display:flex;gap:10px;margin-top:20px">
            <button class="btn btn-primary" id="btn-save-cape" style="flex:1;justify-content:center">
              Save Cape
            </button>
            <button class="btn btn-danger" id="btn-remove-cape">
              Remove
            </button>
          </div>
        </div>

        <!-- Right: preview -->
        <div>
          <div class="cape-preview" id="cape-preview-panel">
            <div id="cape-preview-inner">
              ${renderCapePreviewContent(capes[activeUuid] ?? null)}
            </div>
          </div>
          <div style="text-align:center;margin-top:8px;font-family:var(--font-mono);font-size:10px;color:var(--text-muted)">
            LIVE PREVIEW — actual rendering may vary
          </div>
        </div>
      </div>
    `}
  `;

  if (accounts.length === 0) return;

  // Account switch → refresh URL field and preview
  const accountSelect = document.getElementById('cape-account-select') as HTMLSelectElement;
  accountSelect?.addEventListener('change', () => {
    const uuid = accountSelect.value;
    const url = appConfig?.cosmetics.capes[uuid] ?? '';
    (document.getElementById('cape-url-input') as HTMLInputElement).value = url;
    updatePreview(url);
  });

  // Preview on URL change
  document.getElementById('btn-preview-url')?.addEventListener('click', () => {
    const url = (document.getElementById('cape-url-input') as HTMLInputElement).value.trim();
    updatePreview(url);
  });

  // Upload local file
  document.getElementById('btn-upload-cape')?.addEventListener('click', async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: 'Image', extensions: ['png', 'jpg', 'gif'] }],
      });
      if (selected && typeof selected === 'string') {
        // Convert to a file:// URL for preview
        const fileUrl = `asset://localhost/${selected.replace(/\\/g, '/')}`;
        (document.getElementById('cape-url-input') as HTMLInputElement).value = selected;
        updatePreview(fileUrl);
        showToast('File selected — click Save Cape to apply', 'info');
      }
    } catch (e: any) {
      showToast('File open failed: ' + e, 'error');
    }
  });

  // Save
  document.getElementById('btn-save-cape')?.addEventListener('click', () => saveCape(false));

  // Remove
  document.getElementById('btn-remove-cape')?.addEventListener('click', () => saveCape(true));
}

function renderCapePreviewContent(url: string | null) {
  if (!url) {
    return `
      <div class="cape-placeholder">
        <span class="icon">◈</span>
        <span>No cape set</span>
      </div>
    `;
  }
  return `<img class="cape-img" src="${url}" alt="Cape preview" onerror="this.parentElement.innerHTML='<div class=cape-placeholder><span class=icon>✗</span><span>Invalid image</span></div>'" />`;
}

function updatePreview(url: string) {
  const inner = document.getElementById('cape-preview-inner');
  if (inner) inner.innerHTML = renderCapePreviewContent(url || null);
}

async function saveCape(remove: boolean) {
  const accountSelect = document.getElementById('cape-account-select') as HTMLSelectElement;
  const uuid = accountSelect?.value;
  if (!uuid || !appConfig) return;

  const url = remove
    ? ''
    : (document.getElementById('cape-url-input') as HTMLInputElement).value.trim();

  // Update config
  const config = { ...appConfig };
  if (!config.cosmetics) config.cosmetics = { capes: {} };
  if (remove || !url) {
    delete config.cosmetics.capes[uuid];
  } else {
    config.cosmetics.capes[uuid] = url;
  }

  try {
    await invoke('cmd_save_config', { config });
    await reloadConfig();
    showToast(remove ? 'Cape removed' : 'Cape saved!', 'success');
    if (remove) updatePreview('');
  } catch (e: any) {
    showToast('Save failed: ' + e, 'error');
  }
}
