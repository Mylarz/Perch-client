import { mountPreferences } from '../preferences';
import '../styles/preferences.css';
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { AppConfigUpdate } from '../types';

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


  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Settings</h1>
      <div class="page-subtitle"><span id="pref-status" role="status">Preferences save automatically on this device</span></div>
    </div>

    <div class="pref-layout">
      <aside>
        <nav aria-label="Settings sections"></nav>
        <button id="reset-prefs">Reset preferences</button>
      </aside>
      <div class="pref-panels"></div>
    </div>
    <div id="native-settings">
      <details class="settings-card" style="padding:16px">
        <summary>Downloads and world backups</summary>
        <p>Limits apply to asset and managed file transfers. Metadata and Java downloads are separate.</p>
        <label>Combined bandwidth <select id="perch-bandwidth" class="input-field"></select></label>
        <label>Parallel asset downloads <select id="perch-workers" class="input-field"></select></label>
        <label>Recent backups per profile <select id="perch-retain" class="input-field"></select></label>
        <p>Older backups move into the older folder on the next backup. No files are deleted and no space is reclaimed.</p>
        <button id="apply-limits" class="btn btn-secondary">Apply limits</button>
      </details>
      <details class="settings-card" style="padding:16px">
        <summary>Signed updates and rollback</summary>
        <p>Download from GitHub and open the containing folder after verification. Includes release candidates. Close Perch and back up profiles before running setup. Earlier releases require the same signing certificate and version information.</p>
        <button id="signed-new" class="btn btn-secondary">Get newer build</button>
        <button id="signed-old" class="btn btn-secondary">Get previous build</button>
        <p id="signed-result" role="status"></p>
      </details>
      <p>Use Save Settings to apply Java, launch and Discord changes.</p>
      <details class="settings-card" style="padding:16px">
        <summary>About Perch 1.1.0 RC 1 · Privacy and support</summary>
        <p>PerchClient project · Independent launcher for Minecraft Java Edition. A licensed account is required. Check server rules before using mods.</p>
        <p>Profiles, preferences, screenshots and benchmarks stay on this computer unless you share them. Microsoft, Xbox and Minecraft services handle sign-in and ownership checks. Your login code is copied to the system clipboard when allowed. Never share a login code.</p>
        <p>Game setup and mod browsing contact external download services including Mojang, Fabric and Modrinth. Remote images, Discord and optional integrations contact their respective providers when used.</p>
        <p>Removing a profile keeps its files on disk. Archive and restore profiles under Instances. Installed mods run on your computer. Only use trusted sources.</p>
        <p>Public bugs only · github.com/Mylarz/blossom-client-releases/issues. Never post account data, raw logs, addresses, screenshots with identifying details or profiler traces there.</p>
        <p>Licenses · resources/THIRD-PARTY-NOTICES.txt inside your installation folder. Optional signed downloads contact GitHub. Installation is manual.</p>
      </details>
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
          <div class="settings-head-title">Launch &amp; Discord</div>
        </div>
        <div class="settings-card-body">
          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Minimize on Launch</div>
              <div class="settings-row-sub">Hide launcher to tray when the game starts</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-close" aria-label="Minimize on launch">
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <div class="settings-row-label">Discord Rich Presence</div>
              <div class="settings-row-sub">Show your current Minecraft session on Discord</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setting-discord" aria-label="Discord Rich Presence">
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

  mountPreferences(container);
  const buttons=['signed-new','signed-old'].map(id=>document.getElementById(id) as HTMLButtonElement);
  const status=document.getElementById('signed-result')!;
  buttons.forEach((b,i)=>b.onclick=async()=>{
    buttons.forEach(x=>x.disabled=true);
    status.textContent='Checking release and signature…';
    try{status.textContent=await invoke<string>('cmd_signed_update',{rollback:i===1,reveal:true});}
    catch(e){status.textContent=String(e);}
    finally{buttons.forEach(x=>x.disabled=false);}
  });
  const javaPathInput = document.getElementById('java-path') as HTMLInputElement;
  javaPathInput.value = javaPath;
  let limits={workers:16,bandwidth:0,retain:0};
  try{limits={...limits,...JSON.parse(localStorage.getItem('perch.limits')||'{}')};}catch{}
  for(const key of ['workers','bandwidth','retain'] as const){
    const select=container.querySelector<HTMLSelectElement>('#perch-'+key)!;
    for(const n of key==='workers'?[16,8,4,2]:key==='retain'?[0,3,5,10,20]:[0,2,5,10,25,50]){
      select.add(new Option(n?String(n)+(key==='bandwidth'?' MiB/s':''):'Unlimited',String(n),false,n===limits[key]));
    }
    select.onchange=()=>{limits[key]=Number(select.value);};
  }
  container.querySelector<HTMLButtonElement>('#apply-limits')!.onclick=async()=>{
    try{await invoke('cmd_local_limits',limits);localStorage.setItem('perch.limits',JSON.stringify(limits));showToast('Limits applied','success');}
    catch(e){showToast(String(e),'error');}
  };
  (document.getElementById('setting-close') as HTMLInputElement).checked = settings.close_on_launch;
  (document.getElementById('setting-discord') as HTMLInputElement).checked = settings.discord_rpc;

  refreshAccounts();

  document.getElementById('btn-detect-java')?.addEventListener('click', async () => {
    const button = document.getElementById('btn-detect-java') as HTMLButtonElement;
    button.textContent = 'Detecting…';
    button.disabled = true;

    try {
      const installs = await invoke<Array<{ path: string; version: string; vendor: string }>>('cmd_detect_java');
      if (!button.isConnected) return;
      const results = document.getElementById('java-results')!;
      results.replaceChildren();

      if (installs.length === 0) {
        const message = document.createElement('p');
        message.style.cssText = 'font-family:var(--font-mono);font-size:11px;color:var(--error);margin-top:8px';
        message.textContent = 'No Java found. Perch will download the runtime required by your version.';
        results.appendChild(message);
      } else {
        const list = document.createElement('div');
        list.style.marginTop = '10px';

        for (const install of installs) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'java-result-item';
          item.title = 'Click to use this Java';
          item.addEventListener('click', () => {
            javaPathInput.value = install.path;
            javaPathInput.focus();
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

  const save = document.getElementById('btn-save-settings') as HTMLButtonElement;
  save.addEventListener('click', async () => {
    if (save.disabled) return;
    save.disabled = true;
    save.textContent = 'Saving…';
    const config: AppConfigUpdate = {
      kind: 'settings',
      close_on_launch: (document.getElementById('setting-close') as HTMLInputElement).checked,
      auto_update: settings.auto_update,
      discord_rpc: (document.getElementById('setting-discord') as HTMLInputElement).checked,
      java_path: javaPathInput.value.trim() || null,
    };

    try {
      await invoke('cmd_save_config', { config });
      await reloadConfig();
      showToast('Settings saved', 'success');
    } catch (error) {
      showToast('Save failed: ' + error, 'error');
    } finally {
      save.disabled = false;
      save.textContent = 'Save Settings';
    }
  });
}

export function refreshAccounts() {
  const accounts = appConfig?.accounts ?? [];
  const accountList = document.getElementById('account-list')!;
  accountList.replaceChildren();
  if (accounts.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-family:var(--font-mono);font-size:12px;color:var(--text-muted);padding:8px 0';
    empty.textContent = 'Use the account button at the top to sign in.';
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
      uuid.className = 'account-uuid';
      uuid.style.cssText = 'font-family:var(--font-mono);font-size:10px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      uuid.textContent = account.uuid;
      details.append(username, uuid);

      const remove = document.createElement('button');
      remove.className = 'btn btn-danger';
      remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        if (remove.disabled || !confirm('Remove ' + account.username + ' from Perch on this device?')) return;
        remove.disabled = true;
        try {
          await invoke('cmd_remove_account', { uuid: account.uuid });
          await reloadConfig();
          refreshAccounts();
          showToast('Account removed', 'info');
        } catch (error) {
          remove.disabled = false;
          showToast('Remove failed: ' + error, 'error');
        }
      });

      item.append(avatar, details, remove);
      accountList.appendChild(item);
    }
  }
}
