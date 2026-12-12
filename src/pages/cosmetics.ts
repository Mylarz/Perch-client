// Cosmetics Page — Per-account cape URL or local file upload
import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { AppConfigUpdate } from '../types';

export async function renderCosmeticsPage() {
  const container = document.getElementById('page-cosmetics')!;
  const accounts  = appConfig?.accounts ?? [];
  const activeUuid = appConfig?.active_account ?? accounts[0]?.uuid ?? '';
  const capes      = appConfig?.cosmetics?.capes ?? {};

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Cosmetics</h1>
      <div class="page-subtitle">Custom cape per account — rendered in-game via Fabric mixin</div>
    </div>

    ${accounts.length === 0 ? `
      <div class="empty-state">
        <div class="empty-icon">✿</div>
        <div class="empty-title">No accounts added</div>
        <div class="empty-sub">Login via the sidebar first.</div>
      </div>
    ` : `
      <div class="cosmetics-grid">

        <!-- Left: configuration -->
        <div style="display:flex;flex-direction:column;gap:16px">

          <!-- Account selector -->
          <div class="settings-card">
            <div class="settings-card-head">
              <div class="settings-head-icon">◈</div>
              <div class="settings-head-title">Account</div>
            </div>
            <div class="settings-card-body">
              <div class="form-group" style="margin-bottom:0">
                <label class="form-label">Select account</label>
                <div class="select-wrapper">
                  <select class="select-field" id="cape-account-select">
                    ${accounts.map(a =>
                      `<option value="${a.uuid}" ${a.uuid === activeUuid ? 'selected' : ''}>${a.username}</option>`
                    ).join('')}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <!-- Cape source -->
          <div class="settings-card">
            <div class="settings-card-head">
              <div class="settings-head-icon">🌸</div>
              <div class="settings-head-title">Cape Source</div>
            </div>
            <div class="settings-card-body">
              <div class="form-group">
                <label class="form-label">Image URL</label>
                <div style="display:flex;gap:8px">
                  <input class="input-field" id="cape-url-input" type="text"
                    placeholder="https://example.com/my-cape.png"
                    value="${capes[activeUuid] ?? ''}"
                    style="flex:1" />
                  <button class="btn btn-secondary" id="btn-preview-url">Preview</button>
                </div>
              </div>

              <div style="text-align:center;margin:10px 0;font-family:var(--font-mono);font-size:11px;color:var(--text-muted)">
                — or —
              </div>

              <button class="btn btn-secondary" id="btn-upload-cape" style="width:100%;justify-content:center">
                📁 Upload Local File
              </button>

              <!-- Requirements -->
              <div style="margin-top:14px;padding:12px 14px;background:rgba(168,85,247,0.04);
                border:1px solid rgba(168,85,247,0.14);border-radius:var(--radius-md)">
                <div style="font-size:10px;font-family:var(--font-mono);color:var(--text-muted);line-height:1.9">
                  <span style="color:var(--accent-bright);font-weight:700">Cape Requirements</span><br>
                  Format: PNG, transparent background<br>
                  Size: 64×32 px (classic) or 64×64 px<br>
                  Visible locally + to other Blossom users.
                </div>
              </div>
            </div>
          </div>

          <!-- Actions -->
          <div style="display:flex;gap:10px">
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
          <div class="cape-preview-card" id="cape-preview-panel">
            <div id="cape-preview-inner">
              ${renderCapePreviewContent(capes[activeUuid] ?? null)}
            </div>
            <div class="cape-label">Live Preview</div>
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
    const url  = appConfig?.cosmetics.capes[uuid] ?? '';
    (document.getElementById('cape-url-input') as HTMLInputElement).value = url;
    updatePreview(url);
  });

  // Preview on button click
  document.getElementById('btn-preview-url')?.addEventListener('click', () => {
    const url = (document.getElementById('cape-url-input') as HTMLInputElement).value.trim();
    updatePreview(url);
  });

  // Upload local file
  document.getElementById('btn-upload-cape')?.addEventListener('click', async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters:  [{ name: 'Image', extensions: ['png', 'jpg', 'gif'] }],
      });
      if (selected && typeof selected === 'string') {
        const fileUrl = `asset://localhost/${selected.replace(/\\/g, '/')}`;
        (document.getElementById('cape-url-input') as HTMLInputElement).value = selected;
        updatePreview(fileUrl);
        showToast('File selected — click Save Cape to apply', 'info');
      }
    } catch (e: any) {
      showToast('File open failed: ' + e, 'error');
    }
  });

  document.getElementById('btn-save-cape')?.addEventListener('click',   () => saveCape(false));
  document.getElementById('btn-remove-cape')?.addEventListener('click', () => saveCape(true));
}

function renderCapePreviewContent(url: string | null) {
  if (!url) {
    return `
      <div class="cape-placeholder">
        <div class="cape-ph-icon">✿</div>
        <div class="cape-ph-text">No cape set</div>
      </div>`;
  }
  return `<img class="cape-img" src="${url}" alt="Cape preview"
    onerror="this.parentElement.innerHTML='<div class=cape-placeholder><div class=cape-ph-icon>✗</div><div class=cape-ph-text>Invalid image</div></div>'" />`;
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

  const config: AppConfigUpdate = {
    active_account: appConfig.active_account,
    instances: appConfig.instances,
    java_path: appConfig.java_path,
    cosmetics: { capes: { ...(appConfig.cosmetics?.capes ?? {}) } },
    settings: appConfig.settings,
  };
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
