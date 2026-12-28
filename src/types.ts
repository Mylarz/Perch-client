// Shared TypeScript types (mirrors Rust structs)

export interface AuthAccount {
  uuid: string;
  username: string;
  expires_at: number;
  xuid: string;
  active: boolean;
}

export type LoaderType = 'Fabric' | 'Forge' | 'Vanilla';

export interface ModConfig {
  free_camera: boolean;
  cps_counter: boolean;
  combo_counter: boolean;
  reach_display: boolean;
  fullbright: boolean;
  keystrokes_hud: boolean;
  fps_tps_display: boolean;
}

export interface KeybindConfig {
  menu: string;
  free_camera: string;
  fullbright: string;
  combo_counter_reset: string;
}

export interface Instance {
  id: string;
  name: string;
  version: string;
  loader: LoaderType;
  loader_version: string | null;
  game_dir: string | null;
  mods: ModConfig;
  keybinds: KeybindConfig;
  java_args: string | null;
  memory_mb: number;
  /** Paths to user-added .jar mods */
  custom_mods: string[];
  disabled_mods?: string[];
}

export interface CosmeticsConfig {
  capes: Record<string, string>;
}

export interface LauncherSettings {
  close_on_launch: boolean;
  auto_update: boolean;
  discord_rpc: boolean;
  theme: string;
  discord_app_id: string;
}

export interface AppConfig {
  accounts: AuthAccount[];
  active_account: string | null;
  instances: Instance[];
  archived?: Instance[];
  java_path: string | null;
  cosmetics: CosmeticsConfig;
  settings: LauncherSettings;
}

export type AppConfigUpdate =
  | ({ kind: 'settings'; java_path: string | null } &
      Pick<LauncherSettings, 'close_on_launch' | 'auto_update' | 'discord_rpc'>)
  | { kind: 'cape'; uuid: string; source: string | null };

export interface VersionEntry {
  id: string;
  type: string;
  url: string;
  sha1: string;
}

export interface VersionManifest {
  latest: { release: string; snapshot: string };
  versions: VersionEntry[];
}

export interface LaunchOptions {
  recovery?: boolean;
  auto_memory?: boolean;
  performance?: ReturnType<typeof import('./hud').readPerformance>;
  instance_id: string;
  account_uuid: string;
  close_launcher: boolean;
}
