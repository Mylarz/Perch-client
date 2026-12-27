import { modVersionEditor, saveModVersions } from './mods';
import { preferences } from '../preferences';
import { readPerformance, hasHud, hudRequirement } from '../hud';
// Instances Page — Create, edit, delete game instances
import { invoke } from '@tauri-apps/api/core';
import { appConfig, reloadConfig } from '../main';
import { mountModal } from '../utils/modal';
import { showToast } from '../utils/toast';
import type { Instance, LoaderType, VersionManifest } from '../types';

let versions: VersionManifest | null = null;
let systemRamMb: number = 16384; // updated once on first load

const defaultVersion = '26.1.2';

function releaseOptions(manifest: VersionManifest | null, current?: string): string[] {
  const ids = new Set<string>();
  for (const { id, type } of manifest?.versions ?? []) {
    if (type !== 'release' || !/^\d+\.\d+(?:\.\d+)?$/.test(id)) continue;
    const [major, minor] = id.split('.').map(Number);
    // Earlier releases need separate extraction of native classifiers.
    if (major > 1 || (major === 1 && minor >= 19)) ids.add(id);
  }
  ids.add(defaultVersion);
  if (current) ids.add(current);
  return [...ids];
}

export async function renderInstancesPage() {
  const container = document.getElementById('page-instances')!;

  const instances = appConfig?.instances ?? [];
  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Instances</h1>
      <div class="page-subtitle">Manage your Minecraft instances</div>
    </div>
    <div class="instance-grid" id="instance-grid">
      <button type="button" class="btn-new-instance" id="btn-new-instance">
        <span class="plus-icon">+</span>
        <span>New Instance</span>
      </button>
    </div>
  `;

  const grid = document.getElementById('instance-grid')!;
  for (const instance of instances) {
    grid.insertBefore(renderInstanceCard(instance), grid.lastElementChild);
  }

  document.getElementById('btn-new-instance')?.addEventListener('click', () => prepareEditor(null, container));

  for (const instance of instances) {
    document.getElementById(`inst-edit-${instance.id}`)?.addEventListener('click', event => {
      event.stopPropagation();
      void prepareEditor(instance, container);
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
  const modules = hasHud(instance.loader, instance.version)
    ? Object.values(instance.mods).filter(Boolean).length + ' modules'
    : 'No bundled HUD';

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
  stats.textContent = `${instance.memory_mb} MB RAM · ${modules}`;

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
  const duplicate = document.createElement('button');
  duplicate.className = 'btn btn-secondary';
  duplicate.textContent = 'Duplicate';
  duplicate.title = 'Copy settings and mod references into a new profile without copying worlds';
  duplicate.onclick = async () => {
    duplicate.disabled = true;
    try {
      const copy = { ...instance, id: crypto.randomUUID(), game_dir: null,
        name: instance.name.slice(0, 50).trimEnd() + ' (copy)' };
      await invoke('cmd_create_instance', {instance: copy});
      try {
        localStorage.setItem('perch.performance.'+copy.id,JSON.stringify(readPerformance(instance.id,instance.version)));
      } catch { showToast('Graphics preferences were not copied.', 'info'); }
      await reloadConfig();
      await renderInstancesPage();
      showToast('Profile copied. Worlds stay in the original profile.', 'success');
    } catch (error) {
      showToast('Copy failed: ' + error, 'error');
    } finally { duplicate.disabled = false; }
  };
  actions.append(edit, duplicate, remove);
  body.append(stats, actions);
  card.append(head, body);
  return card;
}

let loading: Promise<void> | undefined;
let ramLoaded = false;
let editorRequest = 0;

async function loadOptions() {
  await Promise.all([
    versions ? undefined : invoke<VersionManifest>('cmd_get_versions')
      .then(result => { versions = result; })
      .catch(() => showToast('Version list unavailable. Reopen the editor to retry.', 'error')),
    ramLoaded ? undefined : invoke<number>('cmd_get_system_ram')
      .then(ram => { systemRamMb = ram; ramLoaded = true; })
      .catch(() => { systemRamMb = 16384; }),
  ]);
}

async function prepareEditor(profile: Instance | null, page: HTMLElement, onSaved?: (id: string) => void) {
  const request = ++editorRequest;
  const origin = page.firstElementChild;
  loading ??= loadOptions().finally(() => { loading = undefined; });
  await loading;
  if (request !== editorRequest || page.firstElementChild !== origin ||
      !page.classList.contains('active') || document.querySelector('.modal-overlay')) return;
  openInstanceModal(profile, onSaved);
}

export function editFromHome(profile: Instance | null, onSaved: (id: string) => void) {
  return prepareEditor(profile, document.getElementById('page-home')!, onSaved);
}

async function mergeProfileEdits(original: Instance, edited: Instance) {
  const config = await invoke<{instances: Instance[]}>('cmd_get_config');
  const latest = config.instances.find(item => item.id === original.id);
  if (!latest) throw new Error('This profile was removed.');
  const fields = ['name', 'version', 'loader', 'loader_version', 'memory_mb', 'java_args'] as const;
  if (fields.some(key => latest[key] !== original[key])) {
    throw new Error('Profile settings changed. Reopen the editor and try again.');
  }
  const instance = { ...latest, name: edited.name, version: edited.version, loader: edited.loader,
    loader_version: edited.loader_version, memory_mb: edited.memory_mb, java_args: edited.java_args };
  return { instance, expected: latest };
}

function openInstanceModal(existing: Instance | null, onSaved?: (id: string) => void) {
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
  for (const id of releaseOptions(versions, existing?.version ?? preferences.version)) {
    const label = id === versions?.latest.release ? id + ' (latest release)' : id;
    versionSelect.add(new Option(label, id, false, id === (existing?.version ?? preferences.version)));
  }

  const loaderSelect = overlay.querySelector('#inst-loader') as HTMLSelectElement;
  loaderSelect.value = existing?.loader ?? preferences.loader;

  const hint = document.createElement('small');
  hint.style.color = 'var(--text-muted)';
  const separate = document.createElement('label');
  const fresh = document.createElement('input');
  fresh.type = 'checkbox';
  fresh.checked = true;
  separate.append(fresh, ' Create a separate profile with fresh worlds and mods');
  const footer = overlay.querySelector('.modal-footer')!;
  footer.before(separate);
  const mods = existing?.custom_mods.length && existing.loader === 'Fabric'
    ? modVersionEditor(existing, footer) : null;
  const targetChanged = () => !!existing &&
    (existing.version !== versionSelect.value || existing.loader !== loaderSelect.value);
  const saveButton = overlay.querySelector('#btn-inst-save') as HTMLButtonElement;
  const updateHint = () => {
    if (mods) mods.section.hidden = targetChanged();
    separate.hidden = !targetChanged();
    const reuse = targetChanged() && !fresh.checked;
    saveButton.textContent = !existing || (targetChanged() && fresh.checked)
      ? 'Create Instance' : 'Save Changes';
    hint.textContent = hasHud(loaderSelect.value, versionSelect.value)
      ? 'Includes Perch modules and Fabric API.'
      : 'Launcher only. ' + hudRequirement;
    if (reuse) hint.textContent += ' Back up worlds and check mods before switching.';
  };
  fresh.addEventListener('change', updateHint);
  loaderSelect.after(hint);
  loaderSelect.addEventListener('change', updateHint);
  versionSelect.addEventListener('change', updateHint);
  updateHint();

  const ramInput = overlay.querySelector('#inst-ram') as HTMLInputElement;
  ramInput.max = String(systemRamMb);
  ramInput.value = String(Math.min(existing?.memory_mb ?? Number(preferences.ram), systemRamMb));
  const ramTotal = overlay.querySelector('#inst-ram-total')!;
  ramTotal.textContent = ` · system total: ${systemRamMb.toLocaleString()} MB`;

  const javaArgsInput = overlay.querySelector('#inst-jvmargs') as HTMLInputElement;
  javaArgsInput.value = existing?.java_args ?? '';

  const cancel = overlay.querySelector<HTMLButtonElement>('#btn-inst-cancel')!;
  const close = mountModal(overlay, 'instance-modal-title', nameInput, () => {
    if (!saveButton.disabled) close();
  });
  cancel.addEventListener('click', close);

  saveButton.addEventListener('click', async () => {
    if (saveButton.disabled || overlay.inert) return;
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

    if (!name || Array.from(name).length > 64) {
      nameInput.focus();
      showToast('Choose a name with 1 to 64 characters', 'error');
      return;
    }

    const fork = targetChanged() && fresh.checked;
    const instance: Instance = {
      id: fork ? crypto.randomUUID() : existing?.id ?? crypto.randomUUID(),
      name: fork && name === existing?.name
        ? Array.from(name).slice(0, 40).join('') + ' ' + version + ' ' + loader : name,
      version,
      loader,
      loader_version: existing?.loader === loader && existing.version === version
        ? existing.loader_version : null,
      game_dir: fork ? null : existing?.game_dir ?? null,
      mods: existing?.mods ?? {
        free_camera: false,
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
      custom_mods: fork ? [] : existing?.custom_mods ?? [],
      disabled_mods: fork ? [] : existing?.disabled_mods ?? [],
    };

    cancel.disabled = saveButton.disabled = true;
    try {
      if (existing && !fork) {
        const merged = await mergeProfileEdits(existing, instance);
        if (mods?.changes.size && !targetChanged()) {
          if (!await saveModVersions(merged.instance, new Map(mods.changes), existing)) {
            cancel.disabled = saveButton.disabled = false;
            return;
          }
        } else await invoke('cmd_update_instance', merged);
        showToast('Instance updated', 'success');
      } else {
        await invoke('cmd_create_instance', { instance });
        showToast('Instance created', 'success');
      }
      await reloadConfig();
      close();
      if (onSaved) onSaved(instance.id);
      else await renderInstancesPage();
    } catch (error) {
      cancel.disabled = saveButton.disabled = false;
      showToast('Failed: ' + error, 'error');
    }
  });
}
