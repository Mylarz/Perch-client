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
    distance:raw?.distance===true,
    battery:raw?.battery===true,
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

// No network calls at launch. Only warn about relationships recorded at install.
export function modWarnings(inst:{custom_mods?:string[],disabled_mods?:string[],version:string,loader:string}){
  type Metadata={project:string,version:string,games?:string[],dependencies?:{dependency_type:string,project_id?:string,version_id?:string}[]};
  const items:Metadata[]=[];
  for(const path of inst.custom_mods??[]){
    if(inst.disabled_mods?.includes(path))continue;
    try{
      const data=JSON.parse(localStorage.getItem('perch.mod.'+path)||'null');
      if(typeof data?.project==='string' && typeof data.version==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(data.project))items.push(data);
    }catch{ /* Local JARs without catalog metadata remain usable. */ }
  }
  const projects=new Map(items.map(item=>[item.project,item.version]));
  const versions=new Set(items.map(item=>item.version));
  const warnings=new Set<string>();
  const seen=new Set<string>();
  for(const item of items){
    if(seen.has(item.project))warnings.add('Duplicate project '+item.project);
    seen.add(item.project);
    if(Array.isArray(item.games)&&item.games.length&&!item.games.includes(inst.version))
      warnings.add(item.project+' does not list Minecraft '+inst.version);
    if(!Array.isArray(item.dependencies))continue;
    for(const d of item.dependencies){
      if(!d || (!d.project_id&&!d.version_id))continue;
      const present=d.project_id?projects.has(d.project_id):versions.has(d.version_id!);
      const exact=!d.version_id||(d.project_id?projects.get(d.project_id)===d.version_id:versions.has(d.version_id));
      if(d.dependency_type==='incompatible'&&present&&exact)warnings.add('Conflict declared by '+item.project);
      if(d.dependency_type==='required'&&present&&!exact)warnings.add('Dependency version mismatch for '+item.project);
    }
  }
  return [...warnings];
}

const germanActions: Record<string,string> = {
  "Create Instance":"Instanz erstellen",
  "Save Changes":"Änderungen speichern",
  "Profiles": "Profile",
  "Manage": "Verwalten",
  "New profile": "Neues Profil",
  "Edit profile": "Profil bearbeiten",
  "Minecraft version": "Minecraft-Version",
  "Memory": "Speicher",
  "Modules": "Module",
  "Performance": "Leistung",
  "Play as": "Spielen als",
  "Recovery launch": "Wiederherstellungsstart",
  "Welcome to Perch": "Willkommen bei Perch",
  "Add mods": "Mods hinzufügen",
  "Instance Name": "Name der Instanz",
  "Minecraft Version": "Minecraft-Version",
  "Edit": "Bearbeiten",
  "Archive": "Archivieren",
  "Duplicate": "Duplizieren",
  "Tools": "Werkzeuge",
  "Choose game folder": "Spielordner wählen",
  "Use default": "Standard verwenden",
  "Cancel": "Abbrechen",
  "Size RAM at launch from enabled mods and system RAM": "RAM beim Start anhand aktiver Mods und verfügbarem Speicher zuweisen",
  "Open folder": "Ordner öffnen",
  "Open recordings": "Aufnahmen öffnen",
  "Create clean profile": "Leeres Profil erstellen",
  "Check local files": "Lokale Dateien prüfen",
  "Export settings": "Einstellungen exportieren",
  "Sync from settings file": "Einstellungen aus Datei übernehmen",
  "Restore previous as copy": "Letzten Stand als Kopie wiederherstellen",
  "Repair game files": "Spieldateien reparieren",
  "Benchmarks folder": "Benchmark-Ordner",
  "Close": "Schließen",
  "View on Modrinth": "Auf Modrinth ansehen",
  "Find Replay Mod": "Replay Mod suchen",
  "Load more": "Mehr laden",
  "Retry": "Erneut versuchen",
  "Install": "Installieren",
  "Change version": "Version ändern",
  "Import .mrpack": ".mrpack importieren",
  "Export .mrpack": ".mrpack exportieren",
  "Add JAR from disk": "Lokale JAR hinzufügen",
  "Check all updates": "Alle Updates prüfen",
  "Check dependencies": "Abhängigkeiten prüfen",
  "Remove": "Entfernen",
  "Check update": "Update prüfen",
  "Roll back": "Zurücksetzen",
  "Browse mods": "Mods durchsuchen",
  "Suggest from hardware": "Hardware-Empfehlung",
  "Save frame settings": "Bildrateneinstellungen speichern",
  "Last successful settings": "Letzte funktionierende Einstellungen"
};
export function actionLabel(label:string):string {
  return typeof document!=='undefined' && document.documentElement?.lang==='de' && Object.prototype.hasOwnProperty.call(germanActions,label)
    ? germanActions[label] : label;
}
