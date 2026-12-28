// Config Module — manages all persistent launcher configuration
use crate::auth::{AuthAccount, AuthAccountSummary};
use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use tauri::{AppHandle, Manager};
use tokio::io::AsyncWriteExt;
use tokio::sync::OwnedMutexGuard;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AppConfig {
    pub accounts: Vec<AuthAccount>,
    pub active_account: Option<String>,
    pub instances: Vec<Instance>,
    #[serde(default)]
    pub archived: Vec<Instance>,
    pub java_path: Option<String>,
    pub cosmetics: CosmeticsConfig,
    pub settings: LauncherSettings,
}

/// Configuration data safe to serialize to the frontend.
#[derive(Debug, Clone, Serialize)]
pub struct FrontendAppConfig {
    pub accounts: Vec<AuthAccountSummary>,
    pub active_account: Option<String>,
    pub instances: Vec<Instance>,
    pub archived: Vec<Instance>,
    pub java_path: Option<String>,
    pub cosmetics: CosmeticsConfig,
    pub settings: LauncherSettings,
}

/// Only fields edited by the selected form may cross the write boundary.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AppConfigUpdate {
    Settings {
        java_path: Option<String>,
        close_on_launch: bool,
        auto_update: bool,
        discord_rpc: bool,
    },
    Cape {
        uuid: String,
        source: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub version: String,
    pub loader: LoaderType,
    pub loader_version: Option<String>,
    pub game_dir: Option<String>,
    pub mods: ModConfig,
    pub keybinds: KeybindConfig,
    pub java_args: Option<String>,
    pub memory_mb: u32,
    /// Paths to user-added .jar mods to copy into mods/ on launch
    #[serde(default)]
    pub custom_mods: Vec<String>,
    #[serde(default)]
    pub disabled_mods: Vec<String>,
}

impl Default for Instance {
    fn default() -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            name: "New Instance".to_string(),
            version: "26.1.2".to_string(),
            loader: LoaderType::Fabric,
            loader_version: None,
            game_dir: None,
            mods: ModConfig::default(),
            keybinds: KeybindConfig::default(),
            java_args: None,
            memory_mb: 2048,
            custom_mods: Vec::new(),
            disabled_mods: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub enum LoaderType {
    #[default]
    Fabric,
    Forge,
    Vanilla,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModConfig {
    pub free_camera: bool,
    pub cps_counter: bool,
    pub combo_counter: bool,
    pub reach_display: bool,
    pub fullbright: bool,
    pub keystrokes_hud: bool,
    pub fps_tps_display: bool,
}

impl Default for ModConfig {
    fn default() -> Self {
        Self {
            free_camera: false,
            cps_counter: true,
            combo_counter: true,
            reach_display: true,
            fullbright: false,
            keystrokes_hud: true,
            fps_tps_display: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct KeybindConfig {
    pub menu: String,
    pub free_camera: String,
    pub fullbright: String,
    pub combo_counter_reset: String,
}

impl Default for KeybindConfig {
    fn default() -> Self {
        Self {
            menu: "key.keyboard.right.shift".to_string(),
            free_camera: "key.keyboard.unknown".to_string(),
            fullbright: "key.keyboard.f6".to_string(),
            combo_counter_reset: "key.keyboard.r".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CosmeticsConfig {
    /// Per-account cape URLs: account_uuid -> cape_url
    pub capes: std::collections::HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LauncherSettings {
    pub close_on_launch: bool,
    pub auto_update: bool,
    pub discord_rpc: bool,
    pub theme: String,
    /// Discord Application ID for Rich Presence (get from discord.com/developers)
    #[serde(default)]
    pub discord_app_id: String,
}

impl Default for LauncherSettings {
    fn default() -> Self {
        Self {
            close_on_launch: false,
            auto_update: true,
            discord_rpc: false,
            theme: "default".to_string(),
            discord_app_id: String::new(),
        }
    }
}

const MAX_INSTANCES: usize = 64;
const MAX_CUSTOM_MODS_PER_INSTANCE: usize = 128;

pub fn validate_instance(instance: &Instance) -> Result<()> {
    uuid::Uuid::parse_str(&instance.id).map_err(|_| anyhow::anyhow!("Invalid instance ID"))?;

    if instance.name.trim().is_empty()
        || instance.name.chars().count() > 64
        || instance.name.chars().any(char::is_control)
    {
        bail!("Instance name must contain 1 to 64 printable characters");
    }

    validate_component(&instance.version, "Minecraft version")?;
    if let Some(loader_version) = &instance.loader_version {
        validate_component(loader_version, "loader version")?;
    }

    if !(512..=131_072).contains(&instance.memory_mb) {
        bail!("Instance RAM must be between 512 MiB and 128 GiB");
    }

    if let Some(java_args) = &instance.java_args {
        if java_args.len() > 4096 || java_args.chars().any(char::is_control) {
            bail!("Java arguments are too long or contain control characters");
        }
    }

    if let Some(game_dir) = &instance.game_dir {
        if game_dir.len() > 2048
            || game_dir.chars().any(char::is_control)
            || !Path::new(game_dir).is_absolute()
        {
            bail!("Custom game directory must be an absolute path");
        }
    }

    if instance.custom_mods.len() > MAX_CUSTOM_MODS_PER_INSTANCE {
        bail!("Too many custom mod files");
    }
    if instance.disabled_mods.len() > instance.custom_mods.len()
        || instance
            .disabled_mods
            .iter()
            .any(|path| !instance.custom_mods.contains(path))
    {
        bail!("Disabled mods must belong to this profile");
    }
    let mut names = HashSet::new();
    for path in &instance.custom_mods {
        let path_ref = Path::new(path);
        if path.len() > 2048
            || path.chars().any(char::is_control)
            || !path_ref.is_absolute()
            || !path_ref
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("jar"))
        {
            bail!("Custom mod paths must be absolute JAR file paths");
        }
        let name = path_ref.file_name().unwrap_or_default().to_string_lossy();
        if name.eq_ignore_ascii_case("perch-client-mod.jar") {
            bail!("The bundled Perch mod name is reserved");
        }
        if !names.insert(name.to_ascii_lowercase()) {
            bail!("Two custom mods have the same file name: {name}");
        }
    }

    validate_keybind(&instance.keybinds.menu)?;
    validate_keybind(&instance.keybinds.free_camera)?;
    validate_keybind(&instance.keybinds.fullbright)?;
    validate_keybind(&instance.keybinds.combo_counter_reset)?;
    Ok(())
}

pub fn swap_profiles(config: &mut AppConfig, active: &str, archived: &str) -> Result<()> {
    let a = config
        .instances
        .iter_mut()
        .find(|p| p.id == active)
        .ok_or_else(|| anyhow::anyhow!("Active profile changed"))?;
    let b = config
        .archived
        .iter_mut()
        .find(|p| p.id == archived)
        .ok_or_else(|| anyhow::anyhow!("Archived profile changed"))?;
    validate_instance(b)?;
    std::mem::swap(a, b);
    Ok(())
}
pub fn move_profile(config: &mut AppConfig, id: &str, restore: bool) -> Result<()> {
    let (from, to) = if restore {
        (&mut config.archived, &mut config.instances)
    } else {
        (&mut config.instances, &mut config.archived)
    };
    let index = from
        .iter()
        .position(|p| p.id == id)
        .ok_or_else(|| anyhow::anyhow!("Profile not found"))?;
    if to.len() >= MAX_INSTANCES {
        bail!("Destination has reached the 64 profile limit")
    }
    if to.iter().any(|p| p.id == id) {
        bail!("Duplicate profile ID")
    }
    if restore {
        validate_instance(&from[index])?;
    }
    to.push(from.remove(index));
    Ok(())
}

pub fn validate_instances(instances: &[Instance]) -> Result<()> {
    if instances.len() > MAX_INSTANCES {
        bail!("Too many launcher instances");
    }

    let mut ids = HashSet::with_capacity(instances.len());
    for instance in instances {
        validate_instance(instance)?;
        if !ids.insert(instance.id.as_str()) {
            bail!("Duplicate instance ID");
        }
    }
    Ok(())
}

fn apply_update(config: &mut AppConfig, update: AppConfigUpdate) -> Result<()> {
    match update {
        AppConfigUpdate::Settings {
            java_path,
            close_on_launch,
            auto_update,
            discord_rpc,
        } => {
            config.java_path = java_path;
            config.settings.close_on_launch = close_on_launch;
            config.settings.auto_update = auto_update;
            config.settings.discord_rpc = discord_rpc;
        }
        AppConfigUpdate::Cape { uuid, source } => {
            if !config.accounts.iter().any(|account| account.uuid == uuid) {
                bail!("Account no longer exists");
            }
            if let Some(source) = source {
                config.cosmetics.capes.insert(uuid, source);
            } else {
                config.cosmetics.capes.remove(&uuid);
            }
        }
    }
    validate_preferences(config)
}

fn validate_preferences(config: &AppConfig) -> Result<()> {
    if let Some(java_path) = &config.java_path {
        if java_path.len() > 2048
            || java_path.chars().any(char::is_control)
            || !Path::new(java_path).is_absolute()
        {
            bail!("Java executable path must be absolute");
        }
    }

    if config.cosmetics.capes.len() > 64 {
        bail!("Too many cape entries");
    }
    for (account_id, cape_source) in &config.cosmetics.capes {
        uuid::Uuid::parse_str(account_id)
            .map_err(|_| anyhow::anyhow!("Invalid cape account ID"))?;
        if cape_source.len() > 2048 || cape_source.chars().any(char::is_control) {
            bail!("Cape source is too long or contains control characters");
        }
        if cape_source.contains("://") {
            let url = url::Url::parse(cape_source)?;
            if url.scheme() != "https"
                || url.host_str().is_none()
                || !url.username().is_empty()
                || url.password().is_some()
            {
                bail!("Remote cape sources must use HTTPS");
            }
        } else if !Path::new(cape_source).is_absolute() {
            bail!("Local cape sources must be absolute paths");
        }
    }

    if config.settings.theme != "default" {
        bail!("Unsupported theme");
    }
    if config.settings.discord_app_id.len() > 32
        || !config
            .settings
            .discord_app_id
            .chars()
            .all(|ch| ch.is_ascii_digit())
    {
        bail!("Invalid Discord application ID");
    }
    Ok(())
}

fn validate_component(value: &str, label: &str) -> Result<()> {
    if value.is_empty()
        || value.len() > 128
        || value == "."
        || value == ".."
        || !value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+'))
    {
        bail!("Invalid {} path component", label);
    }
    Ok(())
}

fn validate_keybind(value: &str) -> Result<()> {
    let Some(key) = value
        .strip_prefix("key.keyboard.")
        .or_else(|| value.strip_prefix("key.mouse."))
    else {
        bail!("Invalid keybind identifier");
    };
    if key.is_empty()
        || key.len() > 48
        || !key
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_'))
    {
        bail!("Invalid keybind identifier");
    }
    Ok(())
}

static CONFIG_MUTATION_LOCK: OnceLock<Arc<tokio::sync::Mutex<()>>> = OnceLock::new();

pub async fn acquire_config_lock() -> OwnedMutexGuard<()> {
    CONFIG_MUTATION_LOCK
        .get_or_init(|| Arc::new(tokio::sync::Mutex::new(())))
        .clone()
        .lock_owned()
        .await
}

// Windows stores config and instances under the application ID. Keep upgrades
// in place so absolute paths to worlds, Java and managed mods remain valid.
// Only recognize the exact previous ID, never arbitrary sibling config files.
#[cfg(windows)]
fn existing_storage(current: PathBuf) -> Result<PathBuf> {
    use sha2::{Digest, Sha256};
    const PREVIOUS_ID_SHA256: &str =
        "8ef1218822c98baabe84626cae5c9003b0dcdecd93f995beca71966e519266df";
    if current.join("config.json").try_exists()? {
        return Ok(current);
    }
    if let Some(parent) = current.parent().filter(|dir| dir.is_dir()) {
        for entry in std::fs::read_dir(parent)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if name.starts_with("com.")
                && name.ends_with(".client")
                && hex::encode(Sha256::digest(name.as_bytes())) == PREVIOUS_ID_SHA256
                && crate::launcher::tools::directory(&entry.path())
                && crate::launcher::tools::regular(&entry.path().join("config.json"))
            {
                return Ok(entry.path());
            }
        }
    }
    Ok(current)
}

pub(crate) fn storage_dir(app: &AppHandle) -> Result<PathBuf> {
    #[cfg(windows)]
    {
        static ROOT: OnceLock<PathBuf> = OnceLock::new();
        if let Some(root) = ROOT.get() {
            return Ok(root.clone());
        }
        let root = existing_storage(app.path().app_data_dir()?)?;
        Ok(ROOT.get_or_init(|| root).clone())
    }
    #[cfg(not(windows))]
    Ok(app.path().app_data_dir()?)
}

fn config_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(storage_dir(app)?.join("config.json"))
}

#[cfg(windows)]
fn replace_config_file(temp: &Path, destination: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };

    let source_wide: Vec<u16> = temp
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let destination_wide: Vec<u16> = destination
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let result = unsafe {
        MoveFileExW(
            source_wide.as_ptr(),
            destination_wide.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if result == 0 {
        return Err(std::io::Error::last_os_error().into());
    }
    Ok(())
}

#[cfg(not(windows))]
fn replace_config_file(temp: &Path, destination: &Path) -> Result<()> {
    std::fs::rename(temp, destination)?;
    Ok(())
}

pub async fn ensure_config_dir(app: &AppHandle) -> Result<()> {
    let dir = storage_dir(app)?;
    tokio::fs::create_dir_all(&dir).await?;
    Ok(())
}

// Readers also take the lock because legacy credential migration rewrites config.
pub async fn read_metadata(app: &AppHandle) -> Result<AppConfig> {
    let _guard = acquire_config_lock().await;
    load_config(app).await
}

/// Caller holds the config lock. Only launch and token refresh need credential reads.
pub async fn load_config(app: &AppHandle) -> Result<AppConfig> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let data = tokio::fs::read_to_string(&path).await?;
    let mut config: AppConfig = serde_json::from_str(&data)?;

    // Move legacy plaintext credentials into the OS store before removing them
    // from config.json. If the credential store fails, the original file stays intact.
    if config
        .accounts
        .iter()
        .any(|a| !a.access_token.is_empty() || !a.refresh_token.is_empty())
    {
        save_config(app, &config).await?;
        for account in &mut config.accounts {
            account.access_token.clear();
            account.refresh_token.clear();
        }
    }

    Ok(config)
}

pub async fn save_config(app: &AppHandle, config: &AppConfig) -> Result<()> {
    let path = config_path(app)?;
    let parent = path
        .parent()
        .ok_or_else(|| anyhow::anyhow!("Config path has no parent directory"))?;
    tokio::fs::create_dir_all(parent).await?;

    // Save secrets before writing metadata, so a keyring failure never erases
    // the only remaining copy of an account credential.
    for account in &config.accounts {
        crate::auth::store_account_credentials(account)?;
    }

    let data = serde_json::to_string_pretty(config)?;
    let temp_path = parent.join(format!(".config-{}.tmp", uuid::Uuid::new_v4()));
    let result: Result<()> = async {
        let mut temp_file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .await?;
        temp_file.write_all(data.as_bytes()).await?;
        temp_file.sync_all().await?;
        drop(temp_file);
        replace_config_file(&temp_path, &path)?;
        Ok(())
    }
    .await;

    if result.is_err() {
        let _ = tokio::fs::remove_file(&temp_path).await;
    }
    result
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_get_config(app: AppHandle) -> Result<FrontendAppConfig, String> {
    let config = read_metadata(&app).await.map_err(|e| e.to_string())?;
    Ok(FrontendAppConfig {
        accounts: config
            .accounts
            .iter()
            .map(AuthAccountSummary::from)
            .collect(),
        active_account: config.active_account,
        instances: config.instances,
        archived: config.archived,
        java_path: config.java_path,
        cosmetics: config.cosmetics,
        settings: config.settings,
    })
}

#[tauri::command]
pub async fn cmd_save_config(app: AppHandle, config: AppConfigUpdate) -> Result<(), String> {
    let _guard = acquire_config_lock().await;
    let mut stored = load_config(&app).await.map_err(|e| e.to_string())?;

    apply_update(&mut stored, config).map_err(|e| e.to_string())?;

    save_config(&app, &stored).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_mod_config(app: AppHandle, instance_id: String) -> Result<ModConfig, String> {
    let config = read_metadata(&app).await.map_err(|e| e.to_string())?;
    config
        .instances
        .iter()
        .find(|instance| instance.id == instance_id)
        .map(|instance| instance.mods.clone())
        .ok_or_else(|| "Instance not found".to_string())
}

#[tauri::command]
pub async fn cmd_save_mod_config(
    app: AppHandle,
    instance_id: String,
    mods: ModConfig,
) -> Result<(), String> {
    let _guard = acquire_config_lock().await;
    let mut config = load_config(&app).await.map_err(|e| e.to_string())?;
    let Some(instance) = config
        .instances
        .iter_mut()
        .find(|instance| instance.id == instance_id)
    else {
        return Err("Instance not found".to_string());
    };
    instance.mods = mods;
    save_config(&app, &config).await.map_err(|e| e.to_string())
}
#[cfg(test)]
mod security_tests {
    use super::*;

    #[test]
    fn frontend_config_update_rejects_account_records() {
        let input = serde_json::json!({
            "accounts": [{
                "uuid": "attacker-controlled",
                "access_token": "must-not-be-accepted",
                "refresh_token": "must-not-be-accepted"
            }],
            "active_account": null,
            "instances": [],
            "java_path": null,
            "cosmetics": { "capes": {} },
            "settings": {
                "close_on_launch": false,
                "auto_update": true,
                "discord_rpc": false,
                "theme": "default",
                "discord_app_id": ""
            }
        });

        assert!(serde_json::from_value::<AppConfigUpdate>(input).is_err());
    }
}

#[cfg(test)]
mod credential_serialization_tests {
    use super::*;
    use crate::auth::AuthAccount;

    #[test]
    fn config_serialization_never_contains_account_tokens() {
        let mut config = AppConfig::default();
        config.accounts.push(AuthAccount {
            client_id: String::new(),
            uuid: "test-account".to_string(),
            username: "test-player".to_string(),
            access_token: "access-secret-value".to_string(),
            refresh_token: "refresh-secret-value".to_string(),
            expires_at: 123,
            xuid: "test-xuid".to_string(),
            active: true,
        });

        let serialized = serde_json::to_string(&config).unwrap();
        assert!(!serialized.contains("access_token"));
        assert!(!serialized.contains("refresh_token"));
        assert!(!serialized.contains("access-secret-value"));
        assert!(!serialized.contains("refresh-secret-value"));
    }
}

#[cfg(test)]
mod instance_validation_tests {
    use super::*;

    #[test]
    fn default_instance_passes_validation() {
        assert!(validate_instance(&Instance::default()).is_ok());
    }

    #[test]
    fn rejects_invalid_ids_versions_and_memory() {
        let instance = Instance {
            id: "../outside".to_string(),
            ..Default::default()
        };
        assert!(validate_instance(&instance).is_err());

        let instance = Instance {
            version: "../outside".to_string(),
            ..Default::default()
        };
        assert!(validate_instance(&instance).is_err());

        let instance = Instance {
            memory_mb: 128,
            ..Default::default()
        };
        assert!(validate_instance(&instance).is_err());
    }

    #[test]
    fn rejects_unsafe_keybinds_and_custom_mod_paths() {
        let instance = Instance {
            keybinds: KeybindConfig {
                free_camera: "../../command".to_string(),
                ..Default::default()
            },
            ..Default::default()
        };
        assert!(validate_instance(&instance).is_err());

        let instance = Instance {
            custom_mods: vec!["relative/mod.jar".to_string()],
            ..Default::default()
        };
        assert!(validate_instance(&instance).is_err());
    }

    #[test]
    fn swap_when_archive_and_active_full() {
        let mut cfg = AppConfig::default();
        for _ in 0..64 {
            cfg.instances.push(Instance::default());
            cfg.archived.push(Instance::default());
        }
        let a = cfg.instances[0].id.clone();
        let b = cfg.archived[0].id.clone();
        swap_profiles(&mut cfg, &a, &b).unwrap();
        assert_eq!(cfg.archived[0].id, a);
        assert_eq!(cfg.instances[0].id, b);
    }
    #[test]
    fn archive_round_trip_preserves_identity_and_legacy_settings() {
        let mut cfg = AppConfig::default();
        let item = Instance::default();
        cfg.instances.push(item.clone());
        move_profile(&mut cfg, &item.id, false).unwrap();
        assert!(cfg.instances.is_empty());
        assert!(move_profile(&mut cfg, &item.id, false).is_err());
        let mut cfg: AppConfig =
            serde_json::from_slice(&serde_json::to_vec(&cfg).unwrap()).unwrap();
        move_profile(&mut cfg, &item.id, true).unwrap();
        assert_eq!(cfg.instances, vec![item]);
        let mut old = serde_json::to_value(cfg).unwrap();
        old.as_object_mut().unwrap().remove("archived");
        assert!(serde_json::from_value::<AppConfig>(old)
            .unwrap()
            .archived
            .is_empty());
    }
    #[test]
    fn rejects_duplicate_instance_ids() {
        let first = Instance::default();
        let second = first.clone();
        assert!(validate_instances(&[first, second]).is_err());
    }
}

#[cfg(test)]
mod app_config_validation_tests {
    use super::*;

    #[test]
    fn settings_preserve_other_preferences() {
        let mut config = AppConfig::default();
        config.settings.discord_app_id = "123".into();
        let id = "b8ff9330-ccfb-40b6-81b0-1800cd25395e".to_string();
        config.active_account = Some(id.clone());
        let cape = "https://example.com/cape.png".to_string();
        config.cosmetics.capes.insert(id.clone(), cape.clone());
        let update = AppConfigUpdate::Settings {
            java_path: None,
            close_on_launch: true,
            auto_update: false,
            discord_rpc: true,
        };
        apply_update(&mut config, update).unwrap();
        assert!(config.settings.close_on_launch);
        assert_eq!(config.settings.discord_app_id, "123");
        assert_eq!(config.cosmetics.capes[&id], cape);
        assert_eq!(config.active_account, Some(id));
    }

    #[test]
    fn cape_patch_rejects_unrelated_fields_and_removed_accounts() {
        let mut patch = serde_json::json!({
            "kind": "cape",
            "uuid": "b8ff9330-ccfb-40b6-81b0-1800cd25395e",
            "source": null
        });
        let update = serde_json::from_value(patch.clone()).unwrap();
        assert!(apply_update(&mut AppConfig::default(), update).is_err());
        patch["active_account"] = serde_json::Value::Null;
        assert!(serde_json::from_value::<AppConfigUpdate>(patch).is_err());
    }

    #[test]
    fn legacy_bindings_keep_custom_keys_and_gain_menu() {
        let legacy = r#"{"fullbright":"key.keyboard.g"}"#;
        let keys: KeybindConfig = serde_json::from_str(legacy).unwrap();
        assert_eq!(keys.fullbright, "key.keyboard.g");
        assert_eq!(keys.menu, "key.keyboard.right.shift");
    }

    #[test]
    fn rejects_http_cape_sources_and_relative_java_paths() {
        let mut config = AppConfig::default();
        config.cosmetics.capes.insert(
            "b8ff9330-ccfb-40b6-81b0-1800cd25395e".to_string(),
            "http://example.com/cape.png".to_string(),
        );
        assert!(validate_preferences(&config).is_err());

        let config = AppConfig {
            java_path: Some("java.exe".to_string()),
            ..Default::default()
        };
        assert!(validate_preferences(&config).is_err());
    }

    #[test]
    fn accepts_default_frontend_settings() {
        assert!(validate_preferences(&AppConfig::default()).is_ok());
    }
}
