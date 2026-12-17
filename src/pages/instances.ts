// Instances Page — Create, edit, delete game instances
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { showToast } from '../utils/toast';
import type { Instance, LoaderType, VersionManifest } from '../types';

let versions: VersionManifest | null = null;
let systemRamMb: number = 16384; // updated once on first load

export async function renderInstancesPage() {
  const container = document.getElementById('page-instances')!;

  if (!versions) {
    try {
      versions = await invoke<VersionManifest>('cmd_get_versions');
    } catch {
      versions = { latest: { release: '1.20.4', snapshot: '1.20.4' }, versions: [] };
    }
  }

  // Fetch system RAM once so we can cap the RAM input to what the machine actually has
  try {
    systemRamMb = await invoke<number>('cmd_get_system_ram');
  } catch {
    systemRamMb = 16384;
  }

  const instances = appConfig?.instances ?? [];

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Profiles</h1>
      <div class="page-subtitle">Manage your Minecraft profiles</div>
    </div>

    <div class="instance-grid" id="instance-grid">
      ${instances.map(inst => renderInstanceCard(inst)).join('')}
      <div class="btn-new-instance" id="btn-new-instance">
        <span class="plus-icon">+</span>
        <span>New profile</span>
      </div>
    </div>
  `;

  // Bind events
  document.getElementById('btn-new-instance')?.addEventListener('click', () => openInstanceModal(null));

  instances.forEach(inst => {
    document.getElementById(`inst-edit-${inst.id}`)?.addEventListener('click', e => {
      e.stopPropagation();
      openInstanceModal(inst);
    });
    document.getElementById(`inst-delete-${inst.id}`)?.addEventListener('click', async e => {
      e.stopPropagation();
      if (confirm(`Delete instance "${inst.name}"?`)) {
        try {
          await invoke('cmd_delete_instance', { id: inst.id });
          await reloadConfig();
          renderInstancesPage();
          showToast('Instance deleted', 'info');
        } catch (err: any) {
          showToast('Delete failed: ' + err, 'error');
        }
      }
    });
  });
}

function renderInstanceCard(inst: Instance) {
  const loaderClass = inst.loader.toLowerCase();
  const modCount    = inst.custom_mods?.length ?? 0;

  return `
    <div class="instance-card">
      <div class="instance-card-head">
        <div class="instance-name">${inst.name}</div>
        <div class="instance-meta">
          <span class="badge badge-${loaderClass}">${inst.loader}</span>
          <span class="badge badge-version">${inst.version}</span>
        </div>
      </div>
      <div class="instance-card-body">
        <div class="instance-stat">${inst.memory_mb} MB RAM &nbsp;·&nbsp; ${modCount} custom mods</div>
        <div class="instance-actions">
          <button class="btn btn-secondary" id="inst-edit-${inst.id}">Edit</button>
          <button class="btn btn-danger"    id="inst-delete-${inst.id}">Delete</button>
        </div>
      </div>
    </div>
  `;
}

export async function editFromHome(existing: Instance | null, onSaved: (id: string) => void) {
  if (!versions?.versions.length) {
    try { versions = await invoke<VersionManifest>('cmd_get_versions'); }
    catch { showToast('Versions unavailable. Check your connection and retry.', 'error'); return; }
  }
  try { systemRamMb = await invoke<number>('cmd_get_system_ram'); } catch { /* use initial limit */ }
  if (!versions?.versions.length) { showToast('No versions available. Retry later.', 'error'); return; }
  openInstanceModal(existing, onSaved);
}

function openInstanceModal(existing: Instance | null, onSaved?: (id: string) => void) {
  const versionOptions = (versions?.versions ?? [])
    .filter(v => v.type === 'release')
    .filter((v, index) => index < 40 || v.id === existing?.version)
    .map(v => `<option value="${v.id}" ${existing?.version === v.id ? 'selected' : ''}>${v.id}</option>`)
    .join('');

  const currentOption = existing && !(versions?.versions ?? []).some(v => v.type === 'release' && v.id === existing.version)
    ? new Option(existing.version, existing.version, true, true) : null;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:520px">
      <div class="modal-title">${existing ? 'Edit profile' : 'New profile'}</div>
      <div class="modal-subtitle">Choose a version, loader and memory limit</div>

      <div class="form-group">
        <label class="form-label">Profile name</label>
        <input class="input-field" id="inst-name" type="text" placeholder="My Instance"
          value="${(existing?.name ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" />
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="form-group">
          <label class="form-label">Minecraft Version</label>
          <select class="select-field input-field" id="inst-version">
            ${versionOptions}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Loader</label>
          <select class="select-field input-field" id="inst-loader">
            <option value="Fabric"  ${existing?.loader === 'Fabric'  ? 'selected' : ''}>Fabric</option>
            <option value="Forge"   ${existing?.loader === 'Forge'   ? 'selected' : ''}>Forge</option>
            <option value="Vanilla" ${existing?.loader === 'Vanilla' ? 'selected' : ''}>Vanilla</option>
          </select>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">RAM (MB)
          <span style="font-weight:400;opacity:0.55;font-size:11px">— system total: ${systemRamMb.toLocaleString()} MB</span>
        </label>
        <input class="input-field" id="inst-ram" type="number" min="512" max="${systemRamMb}" step="256"
          value="${Math.min(existing?.memory_mb ?? 2048, systemRamMb)}" />
      </div>

      <div class="form-group">
        <label class="form-label">Extra JVM Arguments <span style="font-weight:400;opacity:0.6">(optional)</span></label>
        <input class="input-field" id="inst-jvmargs" type="text"
          placeholder="-Xss4M -Dfml.ignoreInvalidMinecraftCertificates=true"
          value="${existing?.java_args ?? ''}" />
      </div>

      <div class="modal-footer">
        <button class="btn btn-secondary" id="btn-inst-cancel">Cancel</button>
        <button class="btn btn-primary"   id="btn-inst-save">
          ${existing ? 'Save Changes' : 'Create Instance'}
        </button>
      </div>
    </div>
  `;

  if (currentOption) overlay.querySelector<HTMLSelectElement>('#inst-version')?.add(currentOption, 0);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  const close = () => {
    overlay.classList.remove('open');
    setTimeout(() => overlay.remove(), 300);
  };

  document.getElementById('btn-inst-cancel')?.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  document.getElementById('btn-inst-save')?.addEventListener('click', async () => {
    const name      = (document.getElementById('inst-name')    as HTMLInputElement).value.trim();
    const version   = (document.getElementById('inst-version') as HTMLSelectElement).value;
    const loader    = (document.getElementById('inst-loader')  as HTMLSelectElement).value as LoaderType;
    const memory_mb = Math.min(
      Math.max(512, parseInt((document.getElementById('inst-ram') as HTMLInputElement).value) || 2048),
      systemRamMb
    );
    const java_args = (document.getElementById('inst-jvmargs') as HTMLInputElement).value.trim() || null;

    if (!name) {
      showToast('Instance name is required', 'error');
      return;
    }

    const instance: Instance = {
      id:             existing?.id ?? crypto.randomUUID(),
      name,
      version,
      loader,
      loader_version: null,
      game_dir:       existing?.game_dir ?? null,
      mods: existing?.mods ?? {
        free_camera:     true,
        cps_counter:     true,
        combo_counter:   true,
        reach_display:   true,
        fullbright:      false,
        keystrokes_hud:  true,
        fps_tps_display: true,
      },
      keybinds: existing?.keybinds ?? {
        free_camera:         'key.keyboard.f5',
        fullbright:          'key.keyboard.f6',
        combo_counter_reset: 'key.keyboard.r',
      },
      java_args,
      memory_mb,
      custom_mods: existing?.custom_mods ?? [],
    };

    try {
      if (existing) {
        await invoke('cmd_update_instance', { instance });
        showToast('Instance updated', 'success');
      } else {
        await invoke('cmd_create_instance', { instance });
        showToast('Instance created', 'success');
      }
      await reloadConfig();
      close();
      if (onSaved) onSaved(instance.id);
      else renderInstancesPage();
    } catch (err: any) {
      showToast('Failed: ' + err, 'error');
    }
  });
}
