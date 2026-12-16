// Instances Page — Create, edit, delete game instances
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { openInstanceMods } from './mods';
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
      showToast('Version list unavailable. Reopen Instances to retry.', 'error');
    }
  }

  try {
    systemRamMb = await invoke<number>('cmd_get_system_ram');
  } catch {
    systemRamMb = 16384;
  }

  const instances = appConfig?.instances ?? [];
  container.innerHTML = `
    <div class="page-header library-header">
      <h1 class="page-title">Instances</h1>
      <label class="search-bar" ${instances.length ? '' : 'hidden'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
        </svg>
        <input type="search" class="search-input" id="instance-search" aria-label="Search instances by name, loader or version" placeholder="Name, loader or version">
      </label>
      <button class="btn btn-primary" id="btn-new-instance"><span aria-hidden="true">+</span> New instance</button>
    </div>
    <div class="instance-grid" id="instance-grid"></div>
    <div class="empty-state" id="library-empty" role="status" hidden>
      <div class="empty-title">${instances.length ? 'No matching instances' : 'Set up your first instance'}</div>
      <div class="empty-sub">${instances.length ? 'Try another name, loader or version.' : 'Choose New instance to pick a Minecraft version and loader.'}</div>
    </div>
  `;

  const grid = document.getElementById('instance-grid')!;
  const empty = document.getElementById('library-empty')!;
  const search = document.getElementById('instance-search') as HTMLInputElement;
  const cards = instances.map(instance => {
    const card = renderInstanceCard(instance);
    grid.appendChild(card);
    return { card, terms: [instance.name, instance.loader, instance.version].join(' ').toLowerCase() };
  });
  function filterCards() {
    const query = search.value.trim().toLowerCase();
    for (const { card, terms } of cards) card.hidden = !terms.includes(query);
    empty.hidden = cards.some(({ card }) => !card.hidden);
    grid.hidden = !empty.hidden;
  }
  search.addEventListener('input', filterCards);
  filterCards();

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
  const supportsModules = instance.loader === 'Fabric' && instance.version === '26.1.2';
  const count = supportsModules ? Object.values(instance.mods).filter(Boolean).length : (instance.custom_mods?.length ?? 0);
  const unit = supportsModules ? 'active module' : 'custom mod';
  const ram = instance.memory_mb % 1024 ? instance.memory_mb + ' MB' : instance.memory_mb / 1024 + ' GB';

  const card = document.createElement('div');
  card.className = 'instance-card';

  const head = document.createElement('div');
  head.className = 'instance-card-head';
  const name = document.createElement('div');
  name.className = 'instance-name';
  name.textContent = name.title = instance.name;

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
  head.classList.add('landscape-' + loaderClass);

  const body = document.createElement('div');
  body.className = 'instance-card-body';
  const stats = document.createElement('div');
  stats.className = 'instance-stat';
  stats.textContent = `${ram} RAM · ${count} ${unit}${count === 1 ? '' : 's'}`;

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
  const mods = document.createElement('button');
  mods.className = 'btn btn-secondary';
  mods.textContent = 'Mods';
  mods.addEventListener('click', () => openInstanceMods(instance.id));
  for (const action of [edit, mods, remove]) {
    action.setAttribute('aria-label', action.textContent + ' ' + instance.name);
  }
  actions.append(edit, mods, remove);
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
            <option value="Forge" disabled>Forge (unavailable)</option>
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
          placeholder="-Xss4M" />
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
  if (existing && !availableVersions.some(v => v.id === existing.version)) {
    versionSelect.add(new Option(existing.version, existing.version, true, true));
  }
  for (const version of availableVersions) {
    const option = document.createElement('option');
    option.value = version.id;
    option.textContent = version.id;
    option.selected = existing?.version === version.id;
    versionSelect.appendChild(option);
  }

  const loaderSelect = overlay.querySelector('#inst-loader') as HTMLSelectElement;
  loaderSelect.value = existing?.loader ?? 'Fabric';

  const hint = document.createElement('small');
  hint.style.color = 'var(--text-muted)';
  const updateHint = () => {
    hint.textContent = loaderSelect.value === 'Fabric' && versionSelect.value === '26.1.2'
      ? 'Includes Perch modules and Fabric API.'
      : 'Bundled Perch modules require Fabric 26.1.2.';
  };
  loaderSelect.after(hint);
  loaderSelect.addEventListener('change', updateHint);
  versionSelect.addEventListener('change', updateHint);
  updateHint();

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
    const memory_mb = ramInput.valueAsNumber;
    if (!version || loader === 'Forge') {
      showToast('Choose a Minecraft version and a supported loader.', 'error');
      return;
    }
    if (!Number.isInteger(memory_mb) || memory_mb < 512 || memory_mb > systemRamMb) {
      showToast(`Choose between 512 and ${systemRamMb} MB of RAM.`, 'error');
      return;
    }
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
      loader_version: existing?.loader === loader && existing.version === version
        ? existing.loader_version : null,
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

    saveButton.disabled = true;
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
      saveButton.disabled = false;
      showToast('Failed: ' + error, 'error');
    }
  });
}
