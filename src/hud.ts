export const hudVersions = ['1.21.11', '26.1', '26.1.1', '26.1.2', '26.2'];
export const hudRequirement = 'Perch modules require Fabric ' + hudVersions.join(', ') + '.';

export function hasHud(loader: string, version: string): boolean {
  return loader === 'Fabric' && hudVersions.includes(version);
}
