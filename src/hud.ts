export const hudVersions = ['1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11', '26.1', '26.1.1', '26.1.2', '26.2', '26.3', '26.4', '26.4.1'];
export const hudRequirement = 'Perch modules require Fabric 1.21.6 to 1.21.11, 26.1, 26.1.1, 26.1.2, 26.2, 26.3, 26.4 or 26.4.1.';

export function hasHud(loader: string, version: string): boolean {
  return loader === 'Fabric' && hudVersions.includes(version);
}

export const presets = ['custom','maximum','competitive','balanced','quality','survival','exploration','megabase','creative','shaders','laptop','low-end'] as const;
export const targets = [0,60,120,144,165,240] as const;
export const backends = ['default','opengl','vulkan'] as const;

export function readPerformance(id: string, version: string) {
  let raw;
  try { raw = JSON.parse(localStorage.getItem('perch.performance.' + id) || 'null'); } catch { raw = null; }
  return {
    jfr: raw?.jfr === true,
    preset: presets.find(v => v === raw?.preset) ?? 'custom',
    target: targets.find(v => v === raw?.target) ?? 0,
    backend: ['26.2','26.3','26.4','26.4.1'].includes(version) ? backends.find(v => v === raw?.backend) ?? 'default' : 'default'
  };
}

export function suggestedPreset(memory: number, threads: number) {
  if (memory <= 8192 || threads <= 4) return 'maximum';
  if (memory < 16384 || threads < 8) return 'competitive';
  return 'balanced';
}

export function heapGuide(mib: number) {
  if (mib <= 8192) return '2 GB light / 3 GB modded';
  if (mib <= 16384) return '3 to 4 GB light / 5 to 6 GB modded';
  if (mib <= 32768) return '4 GB light / 6 to 8 GB modded';
  return '4 GB light / 8 to 12 GB for heavy packs';
}
