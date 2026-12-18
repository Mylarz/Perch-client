export const hudVersions = ['1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11', '26.1', '26.1.1', '26.1.2', '26.2'];
export const hudRequirement = 'Perch modules require Fabric 1.21.6 to 1.21.11, 26.1, 26.1.1, 26.1.2 or 26.2.';

export function hasHud(loader: string, version: string): boolean {
  return loader === 'Fabric' && hudVersions.includes(version);
}
