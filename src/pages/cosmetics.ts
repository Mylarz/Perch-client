// Cosmetics Page — Per-account cape URL or local file upload
import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { AppConfigUpdate } from '../types';

export async function renderCosmeticsPage() {
  const container = document.getElementById('page-cosmetics')!;
  const accounts = appConfig?.accounts ?? [];
  const activeUuid = appConfig?.active_account ?? accounts[0]?.uuid ?? '';
  const capes = appConfig?.cosmetics?.capes ?? {};

  if (accounts.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Cosmetics</h1>
        <div class="page-subtitle">Custom cape per account, rendered in-game via Fabric mixin</div>
      </div>
      <div class="empty-state">
        <div class="empty-icon">✿</div>
        <div class="empty-title">No accounts added</div>
        <div class="empty-sub">Login via the sidebar first.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Cosmetics</h1>
      <div class="page-subtitle">Custom cape per account, rendered in-game via Fabric mixin</div>
    </div>

    <div class="cosmetics-grid">
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="settings-card">
          <div class="settings-card-head">
            <div class="settings-head-icon">◈</div>
            <div class="settings-head-title">Account</div>
          </div>
          <div class="settings-card-body">
            <div class="form-group" style="margin-bottom:0">
              <label class="form-label" for="cape-account-select">Select account</label>
              <div class="select-wrapper">
                <select class="select-field" id="cape-account-select"></select>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-card">
          <div class="settings-card-head">
            <div class="settings-head-icon">🌸</div>
            <div class="settings-head-title">Cape Source</div>
          </div>
          <div class="settings-card-body">
            <div class="form-group">
              <label class="form-label" for="cape-url-input">Image URL</label>
              <div style="display:flex;gap:8px">
                <input class="input-field" id="cape-url-input" type="text"
                  placeholder="https://example.com/my-cape.png" style="flex:1" />
                <button class="btn btn-secondary" id="btn-preview-url">Preview</button>
              </div>
            </div>

            <div style="text-align:center;margin:10px 0;font-family:var(--font-mono);font-size:11px;color:var(--text-muted)">
              — or —
            </div>

            <button class="btn btn-secondary" id="btn-upload-cape" style="width:100%;justify-content:center">
              📁 Upload Local File
            </button>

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

        <div style="display:flex;gap:10px">
          <button class="btn btn-primary" id="btn-save-cape" style="flex:1;justify-content:center">Save Cape</button>
          <button class="btn btn-danger" id="btn-remove-cape">Remove</button>
        </div>
      </div>

      <div>
        <div class="cape-preview-card" id="cape-preview-panel">
          <div id="cape-preview-inner"></div>
          <div class="cape-label">Live Preview</div>
        </div>
      </div>
    </div>
  `;

  const accountSelect = document.getElementById('cape-account-select') as HTMLSelectElement;
  for (const account of accounts) {
    const option = document.createElement('option');
    option.value = account.uuid;
    option.textContent = account.username;
    option.selected = account.uuid === activeUuid;
    accountSelect.appendChild(option);
  }

  const urlInput = document.getElementById('cape-url-input') as HTMLInputElement;
  urlInput.value = capes[activeUuid] ?? '';
  updatePreview(urlInput.value);

  accountSelect.addEventListener('change', () => {
    const url = appConfig?.cosmetics.capes[accountSelect.value] ?? '';
    urlInput.value = url;
    updatePreview(url);
  });

  document.getElementById('btn-preview-url')?.addEventListener('click', () => {
    updatePreview(urlInput.value.trim());
  });

  document.getElementById('btn-upload-cape')?.addEventListener('click', async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: 'Image', extensions: ['png', 'jpg', 'gif'] }],
      });
      if (selected && typeof selected === 'string') {
        const fileUrl = `asset://localhost/${selected.replace(/\\\\/g, '/')}`;
        urlInput.value = selected;
        updatePreview(fileUrl);
        showToast('File selected, click Save Cape to apply', 'info');
      }
    } catch (error) {
      showToast('File open failed: ' + error, 'error');
    }
  });

  document.getElementById('btn-save-cape')?.addEventListener('click', () => saveCape(false));
  document.getElementById('btn-remove-cape')?.addEventListener('click', () => saveCape(true));
}

function createCapePlaceholder(iconText: string, message: string): HTMLElement {
  const placeholder = document.createElement('div');
  placeholder.className = 'cape-placeholder';

  const icon = document.createElement('div');
  icon.className = 'cape-ph-icon';
  icon.textContent = iconText;

  const text = document.createElement('div');
  text.className = 'cape-ph-text';
  text.textContent = message;

  placeholder.append(icon, text);
  return placeholder;
}

function renderCapePreviewContent(url: string | null): HTMLElement {
  if (!url) return createCapePlaceholder('✿', 'No cape set');

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return createCapePlaceholder('✗', 'Invalid image URL');
  }

  const isHttps = parsed.protocol === 'https:';
  const isLocalAsset = parsed.protocol === 'asset:' && parsed.hostname === 'localhost';
  if (!isHttps && !isLocalAsset) {
    return createCapePlaceholder('✗', 'Only HTTPS images and local assets are supported');
  }

  const image = document.createElement('img');
  image.className = 'cape-img';
  image.alt = 'Cape preview';
  image.src = parsed.href;
  image.addEventListener('error', () => {
    const parent = image.parentElement;
    if (parent) parent.replaceChildren(createCapePlaceholder('✗', 'Invalid image'));
  }, { once: true });
  return image;
}

function updatePreview(url: string) {
  const inner = document.getElementById('cape-preview-inner');
  if (inner) inner.replaceChildren(renderCapePreviewContent(url || null));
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
  } catch (error) {
    showToast('Save failed: ' + error, 'error');
  }
}
