// Config Module — manages all persistent launcher configuration
use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tokio::sync::{Mutex, MutexGuard};
use crate::auth::AuthAccount;

/// Serialises every read-modify-write of config.json so two commands can't overwrite each other.
/// Take it with `config::lock().await`, then load -> change -> save, then drop it.
/// Never hold it across network calls.
static CONFIG_LOCK: Mutex<()> = Mutex::const_new(());

pub async fn lock() -> MutexGuard<'static, ()> {
    CONFIG_LOCK.lock().await
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AppConfig {
    pub accounts: Vec<AuthAccount>,
    pub active_account: Option<String>,
    pub instances: Vec<Instance>,
    pub java_path: Option<String>,
    pub cosmetics: CosmeticsConfig,
    pub settings: LauncherSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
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
}

impl Default for Instance {
    fn default() -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            name: "New Instance".to_string(),
            version: "1.20.4".to_string(),
            loader: LoaderType::Fabric,
            loader_version: None,
            game_dir: None,
            mods: ModConfig::default(),
            keybinds: KeybindConfig::default(),
            java_args: None,
            memory_mb: 2048,
            custom_mods: Vec::new(),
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

#[derive(Debug, Clone, Serialize, Deserialize)]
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
            free_camera: true,
            cps_counter: true,
            combo_counter: true,
            reach_display: true,
            fullbright: false,
            keystrokes_hud: true,
            fps_tps_display: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeybindConfig {
    pub free_camera: String,
    pub fullbright: String,
    pub combo_counter_reset: String,
}

impl Default for KeybindConfig {
    fn default() -> Self {
        Self {
            free_camera: "key.keyboard.f5".to_string(),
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

fn config_path(app: &AppHandle) -> PathBuf {
    app.path().app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("config.json")
}

pub async fn ensure_config_dir(app: &AppHandle) -> Result<()> {
    let dir = app.path().app_config_dir()?;
    tokio::fs::create_dir_all(&dir).await?;
    Ok(())
}

/// Loads the config. If config.json is unreadable it is NEVER replaced by defaults here:
/// we keep a copy of the broken file, fall back to the last good backup if there is one,
/// and otherwise return an error so callers can't overwrite the user's data with an empty config.
pub async fn load_config(app: &AppHandle) -> Result<AppConfig> {
    let path = config_path(app);
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let data = tokio::fs::read_to_string(&path).await?;
    match serde_json::from_str::<AppConfig>(&data) {
        Ok(c) => Ok(c),
        Err(e) => {
            let corrupt = path.with_extension("json.corrupt");
            let _ = tokio::fs::copy(&path, &corrupt).await;
            let backup = path.with_extension("json.bak");
            if let Ok(bak) = tokio::fs::read_to_string(&backup).await {
                if let Ok(c) = serde_json::from_str::<AppConfig>(&bak) {
                    tracing::warn!("config.json unreadable ({}); restored from backup", e);
                    return Ok(c);
                }
            }
            Err(anyhow!(
                "Config file is unreadable ({}). A copy was kept at {:?}.",
                e,
                corrupt
            ))
        }
    }
}

/// Atomic save: write a temp file, keep the previous file as .bak, then rename into place.
pub async fn save_config(app: &AppHandle, config: &AppConfig) -> Result<()> {
    let path = config_path(app);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let data = serde_json::to_string_pretty(config)?;
    let tmp = path.with_extension("json.tmp");
    tokio::fs::write(&tmp, data).await?;
    if path.exists() {
        let _ = tokio::fs::copy(&path, path.with_extension("json.bak")).await;
    }
    tokio::fs::rename(&tmp, &path).await?;
    Ok(())
}

/// The webview never needs login tokens, so they are blanked before anything is sent to it.
pub fn redact_tokens(mut config: AppConfig) -> AppConfig {
    for a in &mut config.accounts {
        a.access_token.clear();
        a.refresh_token.clear();
    }
    config
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_get_config(app: AppHandle) -> Result<AppConfig, String> {
    load_config(&app)
        .await
        .map(redact_tokens)
        .map_err(|e| e.to_string())
}

/// Only launcher settings, Java path and cosmetics are taken from the webview.
/// Accounts, tokens and instances are owned by the backend, so a stale snapshot in the UI
/// can never overwrite a refreshed token, a new account or a new instance.
#[tauri::command]
pub async fn cmd_save_config(app: AppHandle, config: AppConfig) -> Result<(), String> {
    let _guard = lock().await;
    let mut current = load_config(&app).await.map_err(|e| e.to_string())?;
    current.java_path = config.java_path;
    current.cosmetics = config.cosmetics;
    current.settings = config.settings;
    save_config(&app, &current).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_mod_config(app: AppHandle, instance_id: String) -> Result<ModConfig, String> {
    let config = load_config(&app).await.map_err(|e| e.to_string())?;
    let instance = config.instances.iter()
        .find(|i| i.id == instance_id)
        .map(|i| i.mods.clone())
        .unwrap_or_default();
    Ok(instance)
}

#[tauri::command]
pub async fn cmd_save_mod_config(
    app: AppHandle,
    instance_id: String,
    mods: ModConfig,
) -> Result<(), String> {
    let _guard = lock().await;
    let mut config = load_config(&app).await.map_err(|e| e.to_string())?;
    if let Some(instance) = config.instances.iter_mut().find(|i| i.id == instance_id) {
        instance.mods = mods;
    }
    save_config(&app, &config).await.map_err(|e| e.to_string())
}
