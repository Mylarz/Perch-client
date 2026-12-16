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

  try {
    systemRamMb = await invoke<number>('cmd_get_system_ram');
  } catch {
    systemRamMb = 16384;
  }

  const instances = appConfig?.instances ?? [];
  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Instances</h1>
      <div class="page-subtitle">Manage your Minecraft instances</div>
    </div>
    <div class="instance-grid" id="instance-grid">
      <div class="btn-new-instance" id="btn-new-instance">
        <span class="plus-icon">+</span>
        <span>New Instance</span>
      </div>
    </div>
  `;

  const grid = document.getElementById('instance-grid')!;
  for (const instance of instances) {
    grid.insertBefore(renderInstanceCard(instance), grid.lastElementChild);
  }

  document.getElementById('btn-new-instance')?.addEventListener('click', () => openInstanceModal(null));

  for (const instance of instances) {
    document.getElementById(`inst-edit-${instance.id}`)?.addEventListener('click', event => {
      event.stopPropagation();
      openInstanceModal(instance);
    });

    document.getElementById(`inst-delete-${instance.id}`)?.addEventListener('click', async event => {
      event.stopPropagation();
      if (!confirm(`Delete instance "${instance.name}"?`)) return;

      try {
        await invoke('cmd_delete_instance', { id: instance.id });
        await reloadConfig();
        renderInstancesPage();
        showToast('Instance deleted', 'info');
      } catch (error) {
        showToast('Delete failed: ' + error, 'error');
      }
    });
  }
}

function renderInstanceCard(instance: Instance): HTMLElement {
  const loaderClass = instance.loader.toLowerCase();
  const modCount = Object.values(instance.mods).filter(Boolean).length;

  const card = document.createElement('div');
  card.className = 'instance-card';

  const head = document.createElement('div');
  head.className = 'instance-card-head';
  const name = document.createElement('div');
  name.className = 'instance-name';
  name.textContent = instance.name;

  const meta = document.createElement('div');
  meta.className = 'instance-meta';
  const loader = document.createElement('span');
  loader.className = `badge badge-${loaderClass}`;
  loader.textContent = instance.loader;
  const version = document.createElement('span');
  version.className = 'badge badge-version';
  version.textContent = instance.version;
  meta.append(loader, version);
  head.append(name, meta);

  const body = document.createElement('div');
  body.className = 'instance-card-body';
  const stats = document.createElement('div');
  stats.className = 'instance-stat';
  stats.textContent = `${instance.memory_mb} MB RAM · ${modCount} modules`;

  const actions = document.createElement('div');
  actions.className = 'instance-actions';
  const edit = document.createElement('button');
  edit.className = 'btn btn-secondary';
  edit.id = `inst-edit-${instance.id}`;
  edit.textContent = 'Edit';
  const remove = document.createElement('button');
  remove.className = 'btn btn-danger';
  remove.id = `inst-delete-${instance.id}`;
  remove.textContent = 'Delete';
  actions.append(edit, remove);
  body.append(stats, actions);
  card.append(head, body);
  return card;
}

function openInstanceModal(existing: Instance | null) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:520px">
      <div class="modal-title" id="instance-modal-title"></div>
      <div class="modal-subtitle">Configure your instance settings</div>

      <div class="form-group">
        <label class="form-label" for="inst-name">Instance Name</label>
        <input class="input-field" id="inst-name" type="text" placeholder="My Instance" />
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="form-group">
          <label class="form-label" for="inst-version">Minecraft Version</label>
          <select class="select-field input-field" id="inst-version"></select>
        </div>
        <div class="form-group">
          <label class="form-label" for="inst-loader">Loader</label>
          <select class="select-field input-field" id="inst-loader">
            <option value="Fabric">Fabric</option>
            <option value="Forge">Forge</option>
            <option value="Vanilla">Vanilla</option>
          </select>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="inst-ram">RAM (MB)
          <span id="inst-ram-total" style="font-weight:400;opacity:0.55;font-size:11px"></span>
        </label>
        <input class="input-field" id="inst-ram" type="number" min="512" step="256" />
      </div>

      <div class="form-group">
        <label class="form-label" for="inst-jvmargs">Extra JVM Arguments <span style="font-weight:400;opacity:0.6">(optional)</span></label>
        <input class="input-field" id="inst-jvmargs" type="text"
          placeholder="-Xss4M -Dfml.ignoreInvalidMinecraftCertificates=true" />
      </div>

      <div class="modal-footer">
        <button class="btn btn-secondary" id="btn-inst-cancel">Cancel</button>
        <button class="btn btn-primary" id="btn-inst-save"></button>
      </div>
    </div>
  `;

  const title = overlay.querySelector('#instance-modal-title')!;
  title.textContent = existing ? 'Edit Instance' : 'New Instance';

  const nameInput = overlay.querySelector('#inst-name') as HTMLInputElement;
  nameInput.value = existing?.name ?? '';

  const versionSelect = overlay.querySelector('#inst-version') as HTMLSelectElement;
  const availableVersions = (versions?.versions ?? []).filter(version => version.type === 'release').slice(0, 40);
  for (const version of availableVersions) {
    const option = document.createElement('option');
    option.value = version.id;
    option.textContent = version.id;
    option.selected = existing?.version === version.id;
    versionSelect.appendChild(option);
  }

  const loaderSelect = overlay.querySelector('#inst-loader') as HTMLSelectElement;
  loaderSelect.value = existing?.loader ?? 'Fabric';

  const ramInput = overlay.querySelector('#inst-ram') as HTMLInputElement;
  ramInput.max = String(systemRamMb);
  ramInput.value = String(Math.min(existing?.memory_mb ?? 2048, systemRamMb));
  const ramTotal = overlay.querySelector('#inst-ram-total')!;
  ramTotal.textContent = ` · system total: ${systemRamMb.toLocaleString()} MB`;

  const javaArgsInput = overlay.querySelector('#inst-jvmargs') as HTMLInputElement;
  javaArgsInput.value = existing?.java_args ?? '';

  const saveButton = overlay.querySelector('#btn-inst-save') as HTMLButtonElement;
  saveButton.textContent = existing ? 'Save Changes' : 'Create Instance';

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  const close = () => {
    overlay.classList.remove('open');
    setTimeout(() => overlay.remove(), 300);
  };

  overlay.querySelector('#btn-inst-cancel')?.addEventListener('click', close);
  overlay.addEventListener('click', event => {
    if (event.target === overlay) close();
  });

  saveButton.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    const version = versionSelect.value;
    const loader = loaderSelect.value as LoaderType;
    const memory_mb = Math.min(
      Math.max(512, parseInt(ramInput.value) || 2048),
      systemRamMb
    );
    const java_args = javaArgsInput.value.trim() || null;

    if (!name) {
      showToast('Instance name is required', 'error');
      return;
    }

    const instance: Instance = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      version,
      loader,
      loader_version: null,
      game_dir: existing?.game_dir ?? null,
      mods: existing?.mods ?? {
        free_camera: true,
        cps_counter: true,
        combo_counter: true,
        reach_display: true,
        fullbright: false,
        keystrokes_hud: true,
        fps_tps_display: true,
      },
      keybinds: existing?.keybinds ?? {
        menu: 'key.keyboard.right.shift',
        free_camera: 'key.keyboard.f5',
        fullbright: 'key.keyboard.f6',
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
      renderInstancesPage();
    } catch (error) {
      showToast('Failed: ' + error, 'error');
    }
  });
}
