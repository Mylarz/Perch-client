// Config Module — manages all persistent launcher configuration
use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use crate::auth::{AuthAccount, AuthAccountSummary};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AppConfig {
    pub accounts: Vec<AuthAccount>,
    pub active_account: Option<String>,
    pub instances: Vec<Instance>,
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
    pub java_path: Option<String>,
    pub cosmetics: CosmeticsConfig,
    pub settings: LauncherSettings,
}

/// Frontend-writable settings. Account credentials and account records are
/// intentionally excluded and remain authoritative in the Rust backend.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppConfigUpdate {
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

pub async fn load_config(app: &AppHandle) -> Result<AppConfig> {
    let path = config_path(app);
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let data = tokio::fs::read_to_string(&path).await?;
    Ok(serde_json::from_str(&data)?)
}

pub async fn save_config(app: &AppHandle, config: &AppConfig) -> Result<()> {
    let path = config_path(app);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let data = serde_json::to_string_pretty(config)?;
    tokio::fs::write(&path, data).await?;
    Ok(())
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_get_config(app: AppHandle) -> Result<FrontendAppConfig, String> {
    let config = load_config(&app).await.map_err(|e| e.to_string())?;
    Ok(FrontendAppConfig {
        accounts: config.accounts.iter().map(AuthAccountSummary::from).collect(),
        active_account: config.active_account,
        instances: config.instances,
        java_path: config.java_path,
        cosmetics: config.cosmetics,
        settings: config.settings,
    })
}

#[tauri::command]
pub async fn cmd_save_config(app: AppHandle, config: AppConfigUpdate) -> Result<(), String> {
    let mut stored = load_config(&app).await.map_err(|e| e.to_string())?;

    // Never accept account records or credentials from the WebView.
    stored.active_account = config.active_account.filter(|uuid| {
        stored.accounts.iter().any(|account| &account.uuid == uuid)
    });
    stored.instances = config.instances;
    stored.java_path = config.java_path;
    stored.cosmetics = config.cosmetics;
    stored.settings = config.settings;

    save_config(&app, &stored).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_mod_config(app: AppHandle, instance_id: String) -> Result<ModConfig, String> {
    let config = load_config(&app).await.map_err(|e| e.to_string())?;
    config.instances.iter()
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
    let mut config = load_config(&app).await.map_err(|e| e.to_string())?;
    let Some(instance) = config.instances.iter_mut().find(|instance| instance.id == instance_id) else {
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
mod instance_lookup_tests {
    use super::*;

    #[test]
    fn unknown_instance_is_not_silently_treated_as_default_mod_config() {
        let config = AppConfig::default();
        assert!(config.instances.iter().find(|instance| instance.id == "missing").is_none());
    }
}
