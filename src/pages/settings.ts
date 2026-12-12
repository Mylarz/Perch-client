// Settings Page
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { AppConfigUpdate, LauncherSettings } from '../types';

export async function renderSettingsPage() {
  const container = document.getElementById('page-settings')!;
  const settings  = appConfig?.settings ?? {
    close_on_launch: false,
    auto_update:     true,
    discord_rpc:     false,
    theme:           'default',
    discord_app_id:  '',
  };

  const javaPath = appConfig?.java_path ?? '';

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Settings</h1>
      <div class="page-subtitle">Launcher configuration</div>
    </div>

    <div style="max-width:640px;display:flex;flex-direction:column;gap:0">

      <!-- Java Runtime -->
      <div class="settings-card">
        <div class="settings-card-head">
          <div class="settings-head-icon">☕</div>
          <div class="settings-head-title">Java Runtime</div>
        </div>
        <div class="settings-card-body">
          <div class="form-group">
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
      </div>

      <!-- Launcher Behavior -->
      <div class="settings-card">
        <div class="settings-card-head">
          <div class="settings-head-icon">⚙</div>
          <div class="settings-head-title">Launcher Behavior</div>
        </div>
        <div class="settings-card-body">
          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Minimize on Launch</div>
              <div class="settings-row-sub">Hide launcher to tray when the game starts</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-close" ${settings.close_on_launch ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Auto Updates</div>
              <div class="settings-row-sub">Automatically download launcher and mod updates</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-autoupdate" ${settings.auto_update ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Discord Rich Presence</div>
              <div class="settings-row-sub">Show current Minecraft session in your Discord status — works instantly, no setup needed</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-discord" ${settings.discord_rpc ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
      </div>

      <!-- Accounts -->
      <div class="settings-card">
        <div class="settings-card-head">
          <div class="settings-head-icon">◈</div>
          <div class="settings-head-title">Accounts</div>
        </div>
        <div class="settings-card-body">
          ${(appConfig?.accounts ?? []).length === 0
            ? `<div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);padding:8px 0">
                No accounts. Use the sidebar login button.
               </div>`
            : (appConfig?.accounts ?? []).map(a => `
              <div class="account-list-item">
                <div class="account-list-avatar">${a.username[0].toUpperCase()}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:600;font-size:13px">${a.username}</div>
                  <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);
                    white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${a.uuid}</div>
                </div>
                <button class="btn btn-danger" data-uuid="${a.uuid}" id="btn-remove-${a.uuid}">
                  Remove
                </button>
              </div>`).join('')
          }
        </div>
      </div>

      <!-- Save -->
      <div style="display:flex;justify-content:flex-end;padding-top:4px">
        <button class="btn btn-primary" id="btn-save-settings" style="padding:10px 32px">
          Save Settings
        </button>
      </div>

    </div>
  `;

  // Java auto-detect
  document.getElementById('btn-detect-java')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-detect-java') as HTMLButtonElement;
    btn.textContent = 'Detecting…';
    btn.disabled    = true;

    try {
      const installs = await invoke<Array<{ path: string; version: string; vendor: string }>>('cmd_detect_java');
      const resultsEl = document.getElementById('java-results')!;
      if (installs.length === 0) {
        resultsEl.innerHTML = `
          <p style="font-family:var(--font-mono);font-size:11px;color:var(--error);margin-top:8px">
            No Java found. Blossom will auto-download Java 21 on launch.
          </p>`;
      } else {
        resultsEl.innerHTML = `<div style="margin-top:10px">` + installs.map(j => `
          <div class="java-result-item"
            onclick="document.getElementById('java-path').value='${j.path.replace(/\\/g, '\\\\')}'"
            title="Click to use this Java">
            <span style="font-family:var(--font-mono);font-size:10px;color:var(--accent-bright);white-space:nowrap">
              JDK ${j.version}
            </span>
            <span style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);
              flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${j.path}</span>
            <span style="font-size:10px;color:var(--text-muted);white-space:nowrap">${j.vendor}</span>
          </div>`).join('') + `</div>`;
      }
    } catch (e: any) {
      showToast('Java detection failed: ' + e, 'error');
    } finally {
      btn.textContent = 'Auto-Detect';
      btn.disabled    = false;
    }
  });

  // Remove account buttons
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

  // Save settings
  document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
    const updatedSettings: LauncherSettings = {
      close_on_launch: (document.getElementById('setting-close')      as HTMLInputElement).checked,
      auto_update:     (document.getElementById('setting-autoupdate') as HTMLInputElement).checked,
      discord_rpc:     (document.getElementById('setting-discord')    as HTMLInputElement).checked,
      theme:           'default',
      discord_app_id:  '', // always use built-in Minecraft Discord app ID
    };

    const javaPathVal = (document.getElementById('java-path') as HTMLInputElement).value.trim();

    const config: AppConfigUpdate = {
      active_account: appConfig!.active_account,
      instances: appConfig!.instances,
      cosmetics: appConfig!.cosmetics,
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
