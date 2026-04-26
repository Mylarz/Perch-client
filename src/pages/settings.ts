// Settings Page
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { LauncherSettings } from '../types';

export async function renderSettingsPage() {
  const container = document.getElementById('page-settings')!;
  const settings = appConfig?.settings ?? {
    close_on_launch: false,
    auto_update: true,
    discord_rpc: false,
    theme: 'default',
  };

  const javaPath = appConfig?.java_path ?? '';

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="title-icon">⊹</span> Settings</h1>
      <div class="page-subtitle">Launcher configuration</div>
    </div>

    <div style="max-width:640px;display:flex;flex-direction:column;gap:20px">

      <!-- Java Runtime -->
      <div class="panel">
        <div class="panel-title">Java Runtime</div>
        <div class="form-group" style="margin-top:14px">
          <label class="form-label">Java Executable Path</label>
          <div style="display:flex;gap:8px">
            <input class="input-field" id="java-path" type="text"
              placeholder="Leave empty to auto-detect"
              value="${javaPath}" style="flex:1" />
            <button class="btn btn-secondary" id="btn-detect-java">Auto-Detect</button>
          </div>
        </div>
        <div id="java-results"></div>
      </div>

      <!-- Launcher Behavior -->
      <div class="panel">
        <div class="panel-title">Launcher Behavior</div>
        <div style="margin-top:14px;display:flex;flex-direction:column;gap:0">
          <div class="toggle-row">
            <div class="toggle-info">
              <div class="toggle-name">Minimize on Launch</div>
              <div class="toggle-desc">Hide launcher to tray when the game starts</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-close" ${settings.close_on_launch ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="toggle-row">
            <div class="toggle-info">
              <div class="toggle-name">Auto Updates</div>
              <div class="toggle-desc">Automatically download launcher and mod updates</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-autoupdate" ${settings.auto_update ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="toggle-row" style="margin-bottom:0">
            <div class="toggle-info">
              <div class="toggle-name">Discord Rich Presence</div>
              <div class="toggle-desc">Show current game session in Discord status</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-discord" ${settings.discord_rpc ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
      </div>

      <!-- Accounts -->
      <div class="panel">
        <div class="panel-title">Accounts</div>
        <div id="accounts-list" style="margin-top:14px">
          ${(appConfig?.accounts ?? []).length === 0
            ? `<p style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted)">No accounts. Use the sidebar login.</p>`
            : (appConfig?.accounts ?? []).map((a, i, arr) => `
              <div style="display:flex;align-items:center;gap:12px;padding:10px 0;${i < arr.length - 1 ? 'border-bottom:1px solid var(--border)' : ''}">
                <div class="account-avatar" style="flex-shrink:0">${a.username[0].toUpperCase()}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:600;font-size:13px;color:var(--text-primary)">${a.username}</div>
                  <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${a.uuid}</div>
                </div>
                <button class="btn btn-danger" id="btn-remove-${a.uuid}" style="font-size:11px;padding:4px 10px;flex-shrink:0">
                  Remove
                </button>
              </div>
            `).join('')
          }
        </div>
      </div>

      <!-- Save -->
      <div style="display:flex;justify-content:flex-end">
        <button class="btn btn-primary" id="btn-save-settings" style="padding:10px 28px">
          Save Settings
        </button>
      </div>

    </div>
  `;

  document.getElementById('btn-detect-java')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-detect-java') as HTMLButtonElement;
    btn.textContent = 'Detecting...';
    btn.disabled = true;

    try {
      const installs = await invoke<Array<{path:string;version:string;vendor:string}>>('cmd_detect_java');
      const resultsEl = document.getElementById('java-results')!;
      if (installs.length === 0) {
        resultsEl.innerHTML = `<p style="font-family:var(--font-mono);font-size:11px;color:var(--error);margin-top:8px">No Java found. Blossom will auto-download Java 21 on launch.</p>`;
      } else {
        resultsEl.innerHTML = `<div style="display:flex;flex-direction:column;gap:4px;margin-top:8px">` +
          installs.map(j => `
            <div style="display:flex;align-items:center;gap:10px;padding:7px 10px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius-sm);cursor:pointer"
                 onclick="document.getElementById('java-path').value='${j.path.replace(/\\/g, '\\\\')}'"
                 title="Click to use this Java">
              <span style="font-family:var(--font-mono);font-size:10px;color:var(--accent)">JDK ${j.version}</span>
              <span style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${j.path}</span>
              <span style="font-size:10px;color:var(--text-muted);flex-shrink:0">${j.vendor}</span>
            </div>
          `).join('') +
          `</div>`;
      }
    } catch (e: any) {
      showToast('Java detection failed: ' + e, 'error');
    } finally {
      btn.textContent = 'Auto-Detect';
      btn.disabled = false;
    }
  });

  (appConfig?.accounts ?? []).forEach(a => {
    document.getElementById(`btn-remove-${a.uuid}`)?.addEventListener('click', async () => {
      try {
        await invoke('cmd_remove_account', { uuid: a.uuid });
        await reloadConfig();
        renderSettingsPage();
        showToast('Account removed', 'info');
      } catch (e: any) {
        showToast('Remove failed: ' + e, 'error');
      }
    });
  });

  document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
    const updatedSettings: LauncherSettings = {
      close_on_launch: (document.getElementById('setting-close') as HTMLInputElement).checked,
      auto_update: (document.getElementById('setting-autoupdate') as HTMLInputElement).checked,
      discord_rpc: (document.getElementById('setting-discord') as HTMLInputElement).checked,
      theme: 'default',
    };

    const javaPathVal = (document.getElementById('java-path') as HTMLInputElement).value.trim();

    const config = {
      ...appConfig!,
      settings: updatedSettings,
      java_path: javaPathVal || null,
    };

    try {
      await invoke('cmd_save_config', { config });
      await reloadConfig();
      showToast('Settings saved', 'success');
    } catch (e: any) {
      showToast('Save failed: ' + e, 'error');
    }
  });
}
