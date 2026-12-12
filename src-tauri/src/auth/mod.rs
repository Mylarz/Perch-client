// Microsoft OAuth2 Authentication Module
// Uses the Microsoft device-code OAuth2 flow for Minecraft account auth

use crate::config;
use anyhow::{anyhow, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

const MS_CLIENT_ID: &str = "00000000402b5328"; // Xbox Live client ID (public)
const MS_AUTH_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const XBOX_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_AUTH_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthAccount {
    pub uuid: String,
    pub username: String,
    #[serde(default, skip_serializing)]
    pub access_token: String,
    #[serde(default, skip_serializing)]
    pub refresh_token: String,
    pub expires_at: u64,
    pub xuid: String,
    pub active: bool,
}

/// Safe account metadata for the frontend. Authentication tokens never cross
/// the Rust/WebView boundary.
#[derive(Debug, Clone, Serialize)]
pub struct AuthAccountSummary {
    pub uuid: String,
    pub username: String,
    pub expires_at: u64,
    pub xuid: String,
    pub active: bool,
}

impl From<&AuthAccount> for AuthAccountSummary {
    fn from(account: &AuthAccount) -> Self {
        Self {
            uuid: account.uuid.clone(),
            username: account.username.clone(),
            expires_at: account.expires_at,
            xuid: account.xuid.clone(),
            active: account.active,
        }
    }
}

#[derive(Debug, Deserialize)]
struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    #[serde(default)]
    access_token: String,
    refresh_token: Option<String>,
    #[serde(default)]
    expires_in: u64,
    #[serde(default)]
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct XboxAuthResponse {
    #[serde(rename = "Token")]
    token: String,
    #[serde(rename = "DisplayClaims")]
    display_claims: XboxDisplayClaims,
}

#[derive(Debug, Deserialize)]
struct XboxDisplayClaims {
    xui: Vec<XboxXui>,
}

#[derive(Debug, Deserialize)]
struct XboxXui {
    uhs: String,
}

#[derive(Debug, Deserialize)]
struct MinecraftAuthResponse {
    access_token: String,
    expires_in: u64,
}

#[derive(Debug, Deserialize)]
struct MinecraftProfile {
    id: String,
    name: String,
}

pub struct AuthManager;

static AUTH_TASK: OnceLock<Mutex<Option<tokio::task::AbortHandle>>> = OnceLock::new();

fn auth_task_slot() -> &'static Mutex<Option<tokio::task::AbortHandle>> {
    AUTH_TASK.get_or_init(|| Mutex::new(None))
}

const KEYRING_SERVICE: &str = "perch-client";

fn validate_verification_uri(value: &str) -> Result<()> {
    let url = url::Url::parse(value)?;
    if url.scheme() != "https"
        || url.host_str() != Some("microsoft.com")
        || url.path() != "/devicelogin"
        || url.port_or_known_default() != Some(443)
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(anyhow!(
            "Microsoft returned an unexpected device verification URL"
        ));
    }
    Ok(())
}

fn credential_entry(uuid: &str, kind: &str) -> Result<keyring::Entry> {
    keyring::Entry::new(KEYRING_SERVICE, &format!("{uuid}:{kind}"))
        .map_err(|error| anyhow!("Credential store unavailable: {error}"))
}

pub(crate) fn store_account_credentials(account: &AuthAccount) -> Result<()> {
    if !account.access_token.is_empty() {
        credential_entry(&account.uuid, "access")?
            .set_password(&account.access_token)
            .map_err(|error| anyhow!("Could not store Minecraft access token: {error}"))?;
    }
    if !account.refresh_token.is_empty() {
        credential_entry(&account.uuid, "refresh")?
            .set_password(&account.refresh_token)
            .map_err(|error| anyhow!("Could not store Microsoft refresh token: {error}"))?;
    }
    Ok(())
}

fn read_credential(uuid: &str, kind: &str) -> Result<String> {
    match credential_entry(uuid, kind)?.get_password() {
        Ok(secret) => Ok(secret),
        Err(keyring::Error::NoEntry) => Ok(String::new()),
        Err(error) => Err(anyhow!(
            "Could not read {kind} token from credential store: {error}"
        )),
    }
}

/// Hydrates credentials from the OS store. Legacy plaintext credentials are
/// migrated first and signal that the config file must be rewritten.
pub(crate) fn hydrate_account_credentials(account: &mut AuthAccount) -> Result<bool> {
    let has_legacy_credentials =
        !account.access_token.is_empty() || !account.refresh_token.is_empty();

    // Migrate any legacy values before reading missing values from the OS store.
    // The old config remains untouched if a credential-store operation fails.
    if has_legacy_credentials {
        store_account_credentials(account)?;
    }

    if account.access_token.is_empty() {
        account.access_token = read_credential(&account.uuid, "access")?;
    }
    if account.refresh_token.is_empty() {
        account.refresh_token = read_credential(&account.uuid, "refresh")?;
    }

    Ok(has_legacy_credentials)
}

pub(crate) fn delete_account_credentials(uuid: &str) -> Result<()> {
    for kind in ["access", "refresh"] {
        match credential_entry(uuid, kind)?.delete_password() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(error) => return Err(anyhow!("Could not delete account credential: {error}")),
        }
    }
    Ok(())
}

fn set_active_account(config: &mut config::AppConfig, preferred_uuid: Option<String>) {
    let selected = preferred_uuid
        .filter(|uuid| config.accounts.iter().any(|account| &account.uuid == uuid))
        .or_else(|| config.accounts.first().map(|account| account.uuid.clone()));

    config.active_account = selected.clone();
    for account in &mut config.accounts {
        account.active = selected.as_deref() == Some(account.uuid.as_str());
    }
}

fn remove_account_from_config(config: &mut config::AppConfig, uuid: &str) -> bool {
    let original_len = config.accounts.len();
    let was_active = config.active_account.as_deref() == Some(uuid);
    config.accounts.retain(|account| account.uuid != uuid);

    if config.accounts.len() == original_len {
        return false;
    }

    let preferred = if was_active {
        config.accounts.first().map(|account| account.uuid.clone())
    } else {
        config.active_account.clone()
    };
    set_active_account(config, preferred);
    true
}

impl AuthManager {
    pub async fn start_device_auth(http: &Client) -> Result<DeviceCodeResponse> {
        let params = [
            ("client_id", MS_CLIENT_ID),
            ("scope", "XboxLive.signin offline_access"),
        ];

        let res = http
            .post(format!("{}/devicecode", MS_AUTH_URL))
            .form(&params)
            .send()
            .await?;

        let code: DeviceCodeResponse = res.error_for_status()?.json().await?;
        Ok(code)
    }

    pub async fn poll_device_auth(
        http: &Client,
        device_code: &str,
        interval: u64,
        expires_in: u64,
    ) -> Result<(String, String)> {
        let params = [
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ("client_id", MS_CLIENT_ID),
            ("device_code", device_code),
        ];

        let deadline = tokio::time::Instant::now() + Duration::from_secs(expires_in);
        let mut poll_interval = interval.max(1);
        loop {
            if tokio::time::Instant::now() >= deadline {
                return Err(anyhow!("Microsoft device code expired"));
            }
            tokio::time::timeout_at(
                deadline,
                tokio::time::sleep(Duration::from_secs(poll_interval)),
            )
            .await
            .map_err(|_| anyhow!("Microsoft device code expired"))?;

            let res = http
                .post(format!("{}/token", MS_AUTH_URL))
                .form(&params)
                .send()
                .await?;

            let status = res.status();
            let token: TokenResponse = res.json().await?;

            if let Some(err) = &token.error {
                match err.as_str() {
                    "authorization_pending" => continue,
                    "slow_down" => {
                        poll_interval = poll_interval.saturating_add(5);
                        continue;
                    }
                    "authorization_declined" => {
                        return Err(anyhow!("Microsoft sign-in was declined"))
                    }
                    "expired_token" => return Err(anyhow!("Microsoft device code expired")),
                    _ => return Err(anyhow!("Microsoft sign-in failed: {}", err)),
                }
            }
            if !status.is_success() {
                return Err(anyhow!("Microsoft token endpoint returned HTTP {}", status));
            }
            if token.access_token.is_empty() {
                return Err(anyhow!("Microsoft returned an empty access token"));
            }
            return Ok((token.access_token, token.refresh_token.unwrap_or_default()));
        }
    }

    pub async fn full_auth_flow(
        http: &Client,
        ms_access_token: &str,
        ms_refresh_token: &str,
    ) -> Result<AuthAccount> {
        // Step 1: Xbox Live auth
        let xbox_body = serde_json::json!({
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": format!("d={}", ms_access_token)
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        });

        let xbox_res: XboxAuthResponse = http
            .post(XBOX_AUTH_URL)
            .json(&xbox_body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        let uhs = xbox_res
            .display_claims
            .xui
            .first()
            .ok_or_else(|| anyhow!("No Xbox UHS"))?
            .uhs
            .clone();

        // Step 2: XSTS token
        let xsts_body = serde_json::json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbox_res.token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        });

        let xsts_res: XboxAuthResponse = http
            .post(XSTS_AUTH_URL)
            .json(&xsts_body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        // Step 3: Minecraft token
        let mc_body = serde_json::json!({
            "identityToken": format!("XBL3.0 x={};{}", uhs, xsts_res.token)
        });

        let mc_res: MinecraftAuthResponse = http
            .post(MC_AUTH_URL)
            .json(&mc_body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        // Step 4: Get profile
        let profile: MinecraftProfile = http
            .get(MC_PROFILE_URL)
            .bearer_auth(&mc_res.access_token)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        let expires_at =
            SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() + mc_res.expires_in;

        Ok(AuthAccount {
            uuid: profile.id,
            username: profile.name,
            access_token: mc_res.access_token,
            refresh_token: ms_refresh_token.to_string(),
            expires_at,
            xuid: uhs,
            active: true,
        })
    }

    pub async fn refresh_account(http: &Client, account: &AuthAccount) -> Result<AuthAccount> {
        if account.refresh_token.trim().is_empty() {
            return Err(anyhow!(
                "No Microsoft refresh token is available. Sign in again."
            ));
        }

        let params = [
            ("grant_type", "refresh_token"),
            ("client_id", MS_CLIENT_ID),
            ("refresh_token", &account.refresh_token),
        ];

        let response = http
            .post(format!("{}/token", MS_AUTH_URL))
            .form(&params)
            .send()
            .await?;
        let status = response.status();
        let token: TokenResponse = response.json().await?;

        if let Some(err) = &token.error {
            return Err(anyhow!("Refresh error: {}", err));
        }

        if !status.is_success() {
            return Err(anyhow!(
                "Microsoft refresh endpoint returned HTTP {}",
                status
            ));
        }
        if token.access_token.is_empty() {
            return Err(anyhow!("Microsoft returned an empty access token"));
        }
        let refresh = token.refresh_token.unwrap_or(account.refresh_token.clone());
        if refresh.is_empty() {
            return Err(anyhow!(
                "Microsoft did not return a usable refresh token. Sign in again."
            ));
        }
        Self::full_auth_flow(http, &token.access_token, &refresh).await
    }
}

// --- Tauri Commands ---

#[derive(Serialize)]
pub struct DeviceCodeInfo {
    pub user_code: String,
    pub verification_url: String,
    pub interval: u64,
}

#[tauri::command]
pub async fn cmd_start_auth(app: AppHandle) -> Result<DeviceCodeInfo, String> {
    let http = Client::builder()
        .user_agent("BlossomClient/1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let code = AuthManager::start_device_auth(&http)
        .await
        .map_err(|e| e.to_string())?;

    // Only open Microsoft's expected device-login page. Never pass an arbitrary
    // API-provided URL to the operating system's URL handler.
    validate_verification_uri(&code.verification_uri).map_err(|error| error.to_string())?;
    let _ = open::that(&code.verification_uri);

    let info = DeviceCodeInfo {
        user_code: code.user_code.clone(),
        verification_url: code.verification_uri.clone(),
        interval: code.interval,
    };

    // Spawn background polling task
    let dc = code.device_code.clone();
    let interval = code.interval;
    let expires_in = code.expires_in;
    let app_clone = app.clone();
    let http_clone = http.clone();
    let task = tauri::async_runtime::spawn(async move {
        match AuthManager::poll_device_auth(&http_clone, &dc, interval, expires_in).await {
            Ok((ms_access, ms_refresh)) => {
                tracing::info!("Got MS tokens, completing Minecraft auth flow...");
                match AuthManager::full_auth_flow(&http_clone, &ms_access, &ms_refresh).await {
                    Ok(mut account) => {
                        let _guard = config::acquire_config_lock().await;
                        let mut config = match config::load_config(&app_clone).await {
                            Ok(config) => config,
                            Err(error) => {
                                tracing::error!(
                                    "Could not load existing configuration after login: {}",
                                    error
                                );
                                let _ = app_clone.emit(
                                    "auth_error",
                                    format!(
                                        "Could not safely save the signed-in account: {}",
                                        error
                                    ),
                                );
                                return;
                            }
                        };
                        config.accounts.retain(|a| a.uuid != account.uuid);
                        config.accounts.push(account.clone());
                        set_active_account(&mut config, Some(account.uuid.clone()));

                        if let Err(e) = config::save_config(&app_clone, &config).await {
                            tracing::error!("Auth config save failed: {}", e);
                            let _ = app_clone
                                .emit("auth_error", format!("Failed to save account: {}", e));
                        } else {
                            tracing::info!("Auth complete for {}", account.username);
                            let _ = app_clone.emit("auth_success", ());
                        }
                    }
                    Err(e) => {
                        tracing::error!("Full auth flow failed: {}", e);
                        let _ =
                            app_clone.emit("auth_error", format!("Authentication failed: {}", e));
                    }
                }
            }
            Err(e) => {
                tracing::error!("Auth poll failed: {}", e);
                let _ = app_clone.emit(
                    "auth_error",
                    format!("Login timed out or was cancelled: {}", e),
                );
            }
        }
    });
    *auth_task_slot()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(task.abort_handle());

    Ok(info)
}

#[tauri::command]
pub async fn cmd_cancel_auth() -> Result<(), String> {
    if let Some(task) = auth_task_slot()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .take()
    {
        task.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn cmd_get_accounts(app: AppHandle) -> Result<Vec<AuthAccountSummary>, String> {
    let config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    Ok(config
        .accounts
        .iter()
        .map(AuthAccountSummary::from)
        .collect())
}

#[tauri::command]
pub async fn cmd_remove_account(app: AppHandle, uuid: String) -> Result<(), String> {
    let _guard = config::acquire_config_lock().await;
    let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    if !remove_account_from_config(&mut config, &uuid) {
        return Err("Account not found".to_string());
    }
    config::save_config(&app, &config)
        .await
        .map_err(|e| e.to_string())?;
    delete_account_credentials(&uuid).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_refresh_account(
    app: AppHandle,
    uuid: String,
) -> Result<AuthAccountSummary, String> {
    let _guard = config::acquire_config_lock().await;
    let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    let account = config
        .accounts
        .iter()
        .find(|a| a.uuid == uuid)
        .cloned()
        .ok_or("Account not found")?;

    let http = Client::builder()
        .user_agent("BlossomClient/1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let refreshed = AuthManager::refresh_account(&http, &account)
        .await
        .map_err(|e| e.to_string())?;

    for acc in &mut config.accounts {
        if acc.uuid == uuid {
            *acc = refreshed.clone();
        }
    }

    config::save_config(&app, &config)
        .await
        .map_err(|e| e.to_string())?;
    Ok(AuthAccountSummary::from(&refreshed))
}
#[cfg(test)]
mod security_tests {
    use super::*;

    #[test]
    fn only_opens_the_expected_microsoft_device_login_page() {
        assert!(validate_verification_uri("https://microsoft.com/devicelogin").is_ok());
        assert!(validate_verification_uri("http://microsoft.com/devicelogin").is_err());
        assert!(
            validate_verification_uri("https://microsoft.com.evil.example/devicelogin").is_err()
        );
        assert!(validate_verification_uri("https://example.com/devicelogin").is_err());
        assert!(validate_verification_uri("file:///C:/Windows/win.ini").is_err());
    }

    #[test]
    fn account_summary_never_serializes_authentication_tokens() {
        let account = AuthAccount {
            uuid: "test-uuid".into(),
            username: "test-player".into(),
            access_token: "access-secret-value".into(),
            refresh_token: "refresh-secret-value".into(),
            expires_at: 123,
            xuid: "test-xuid".into(),
            active: true,
        };

        let serialized = serde_json::to_string(&AuthAccountSummary::from(&account)).unwrap();
        assert!(!serialized.contains("access_token"));
        assert!(!serialized.contains("refresh_token"));
        assert!(!serialized.contains("access-secret-value"));
        assert!(!serialized.contains("refresh-secret-value"));
    }

    #[test]
    fn device_code_response_does_not_serialize_device_code() {
        let response = DeviceCodeInfo {
            user_code: "ABCD-EFGH".into(),
            verification_url: "https://example.com/device".into(),
            interval: 5,
        };

        let serialized = serde_json::to_string(&response).unwrap();
        assert!(!serialized.contains("device_code"));
    }
}

#[cfg(test)]
mod account_state_tests {
    use super::*;

    fn account(uuid: &str, active: bool) -> AuthAccount {
        AuthAccount {
            uuid: uuid.to_string(),
            username: uuid.to_string(),
            access_token: "access".to_string(),
            refresh_token: "refresh".to_string(),
            expires_at: 0,
            xuid: "xuid".to_string(),
            active,
        }
    }

    #[test]
    fn removing_active_account_selects_a_remaining_account() {
        let mut config = config::AppConfig::default();
        config.accounts = vec![account("first", false), account("second", true)];
        config.active_account = Some("second".to_string());

        assert!(remove_account_from_config(&mut config, "second"));
        assert_eq!(config.active_account.as_deref(), Some("first"));
        assert!(config.accounts[0].active);
    }

    #[test]
    fn removing_non_active_account_preserves_active_selection() {
        let mut config = config::AppConfig::default();
        config.accounts = vec![account("first", false), account("second", true)];
        config.active_account = Some("second".to_string());

        assert!(remove_account_from_config(&mut config, "first"));
        assert_eq!(config.active_account.as_deref(), Some("second"));
        assert!(config.accounts[0].active);
    }

    #[test]
    fn removing_last_account_clears_active_selection() {
        let mut config = config::AppConfig::default();
        config.accounts = vec![account("only", true)];
        config.active_account = Some("only".to_string());

        assert!(remove_account_from_config(&mut config, "only"));
        assert!(config.accounts.is_empty());
        assert_eq!(config.active_account, None);
    }

    #[test]
    fn removing_unknown_account_returns_false() {
        let mut config = config::AppConfig::default();
        config.accounts = vec![account("known", true)];
        config.active_account = Some("known".to_string());

        assert!(!remove_account_from_config(&mut config, "missing"));
        assert_eq!(config.active_account.as_deref(), Some("known"));
    }
}
