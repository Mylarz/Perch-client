// Settings Page
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { AppConfigUpdate, LauncherSettings } from '../types';

export async function renderSettingsPage() {
  const container = document.getElementById('page-settings')!;
  const settings = appConfig?.settings ?? {
    close_on_launch: false,
    auto_update: true,
    discord_rpc: false,
    theme: 'default',
    discord_app_id: '',
  };
  const javaPath = appConfig?.java_path ?? '';
  const accounts = appConfig?.accounts ?? [];

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Settings</h1>
      <div class="page-subtitle">Launcher configuration</div>
    </div>

    <div style="max-width:640px;display:flex;flex-direction:column;gap:0">
      <div class="settings-card">
        <div class="settings-card-head">
          <div class="settings-head-icon">☕</div>
          <div class="settings-head-title">Java Runtime</div>
        </div>
        <div class="settings-card-body">
          <div class="form-group">
            <label class="form-label" for="java-path">Java Executable Path</label>
            <div style="display:flex;gap:8px">
              <input class="input-field" id="java-path" type="text"
                placeholder="Leave empty to auto-detect" style="flex:1" />
              <button class="btn btn-secondary" id="btn-detect-java">Auto-Detect</button>
            </div>
          </div>
          <div id="java-results"></div>
        </div>
      </div>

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
              <input type="checkbox" id="setting-close">
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Auto Updates</div>
              <div class="settings-row-sub">Automatically download launcher and mod updates</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-autoupdate">
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Discord Rich Presence</div>
              <div class="settings-row-sub">Show current Minecraft session in your Discord status, works instantly, no setup needed</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-discord">
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
      </div>

      <div class="settings-card">
        <div class="settings-card-head">
          <div class="settings-head-icon">◈</div>
          <div class="settings-head-title">Accounts</div>
        </div>
        <div class="settings-card-body" id="account-list"></div>
      </div>

      <div style="display:flex;justify-content:flex-end;padding-top:4px">
        <button class="btn btn-primary" id="btn-save-settings" style="padding:10px 32px">
          Save Settings
        </button>
      </div>
    </div>
  `;

  const javaPathInput = document.getElementById('java-path') as HTMLInputElement;
  javaPathInput.value = javaPath;
  (document.getElementById('setting-close') as HTMLInputElement).checked = settings.close_on_launch;
  (document.getElementById('setting-autoupdate') as HTMLInputElement).checked = settings.auto_update;
  (document.getElementById('setting-discord') as HTMLInputElement).checked = settings.discord_rpc;

  const accountList = document.getElementById('account-list')!;
  if (accounts.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-family:var(--font-mono);font-size:12px;color:var(--text-muted);padding:8px 0';
    empty.textContent = 'No accounts. Use the sidebar login button.';
    accountList.appendChild(empty);
  } else {
    for (const account of accounts) {
      const item = document.createElement('div');
      item.className = 'account-list-item';

      const avatar = document.createElement('div');
      avatar.className = 'account-list-avatar';
      avatar.textContent = account.username.charAt(0).toUpperCase() || '?';

      const details = document.createElement('div');
      details.style.cssText = 'flex:1;min-width:0';
      const username = document.createElement('div');
      username.style.cssText = 'font-weight:600;font-size:13px';
      username.textContent = account.username;
      const uuid = document.createElement('div');
      uuid.style.cssText = 'font-family:var(--font-mono);font-size:10px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      uuid.textContent = account.uuid;
      details.append(username, uuid);

      const remove = document.createElement('button');
      remove.className = 'btn btn-danger';
      remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        try {
          await invoke('cmd_remove_account', { uuid: account.uuid });
          await reloadConfig();
          renderSettingsPage();
          showToast('Account removed', 'info');
        } catch (error) {
          showToast('Remove failed: ' + error, 'error');
        }
      });

      item.append(avatar, details, remove);
      accountList.appendChild(item);
    }
  }

  document.getElementById('btn-detect-java')?.addEventListener('click', async () => {
    const button = document.getElementById('btn-detect-java') as HTMLButtonElement;
    button.textContent = 'Detecting…';
    button.disabled = true;

    try {
      const installs = await invoke<Array<{ path: string; version: string; vendor: string }>>('cmd_detect_java');
      const results = document.getElementById('java-results')!;
      results.replaceChildren();

      if (installs.length === 0) {
        const message = document.createElement('p');
        message.style.cssText = 'font-family:var(--font-mono);font-size:11px;color:var(--error);margin-top:8px';
        message.textContent = 'No Java found. Blossom will auto-download Java 21 on launch.';
        results.appendChild(message);
      } else {
        const list = document.createElement('div');
        list.style.marginTop = '10px';

        for (const install of installs) {
          const item = document.createElement('div');
          item.className = 'java-result-item';
          item.title = 'Click to use this Java';
          item.addEventListener('click', () => {
            javaPathInput.value = install.path;
          });

          const version = document.createElement('span');
          version.style.cssText = 'font-family:var(--font-mono);font-size:10px;color:var(--accent-bright);white-space:nowrap';
          version.textContent = `JDK ${install.version}`;

          const path = document.createElement('span');
          path.style.cssText = 'font-family:var(--font-mono);font-size:10px;color:var(--text-muted);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
          path.textContent = install.path;

          const vendor = document.createElement('span');
          vendor.style.cssText = 'font-size:10px;color:var(--text-muted);white-space:nowrap';
          vendor.textContent = install.vendor;

          item.append(version, path, vendor);
          list.appendChild(item);
        }
        results.appendChild(list);
      }
    } catch (error) {
      showToast('Java detection failed: ' + error, 'error');
    } finally {
      button.textContent = 'Auto-Detect';
      button.disabled = false;
    }
  });

  document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
    const updatedSettings: LauncherSettings = {
      close_on_launch: (document.getElementById('setting-close') as HTMLInputElement).checked,
      auto_update: (document.getElementById('setting-autoupdate') as HTMLInputElement).checked,
      discord_rpc: (document.getElementById('setting-discord') as HTMLInputElement).checked,
      theme: 'default',
      discord_app_id: '',
    };

    const config: AppConfigUpdate = {
      active_account: appConfig!.active_account,
      instances: appConfig!.instances,
      cosmetics: appConfig!.cosmetics,
      settings: updatedSettings,
      java_path: javaPathInput.value.trim() || null,
    };

    try {
      await invoke('cmd_save_config', { config });
      await reloadConfig();
      showToast('Settings saved', 'success');
    } catch (error) {
      showToast('Save failed: ' + error, 'error');
    }
  });
}
