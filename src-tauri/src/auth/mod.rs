// Microsoft OAuth2 Authentication Module
// Uses the Microsoft device-code OAuth2 flow for Minecraft account auth

use crate::config;
use anyhow::{anyhow, bail, Result};
use futures_util::StreamExt;
use reqwest::{Client, Response};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;
use url::Url;

// Public native application identifier. No client secret is used.
const PERCH_APP_ID: &str = "97ce59b6-3b85-4ec0-8f16-202b5cfd025e";
const BUILD_ID: Option<&str> = option_env!("PERCH_MS_CLIENT_ID");

fn registration(built: Option<&str>) -> Result<String> {
    let id = built
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .unwrap_or(PERCH_APP_ID);
    let parsed = uuid::Uuid::parse_str(id)
        .map_err(|_| anyhow!("Invalid Microsoft application ID in this build."))?;
    if parsed.is_nil() || id.len() != 36 {
        bail!("Invalid Microsoft application ID in this build.");
    }
    Ok(parsed.to_string())
}

const MS_AUTH_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const XBOX_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_AUTH_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";
const MAX_AUTH_RESPONSE_BYTES: u64 = 64 * 1024;
const MAX_DEVICE_AUTH_SECONDS: u64 = 1800;

static AUTH_ACTIVE: AtomicBool = AtomicBool::new(false);
static AUTH_CANCEL_SIGNAL: OnceLock<watch::Sender<bool>> = OnceLock::new();

fn auth_cancel_sender() -> &'static watch::Sender<bool> {
    AUTH_CANCEL_SIGNAL.get_or_init(|| watch::channel(false).0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthAccount {
    #[serde(default)]
    pub client_id: String,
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
pub struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    #[serde(default)]
    access_token: Option<String>,
    #[serde(default)]
    refresh_token: Option<String>,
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

const KEYRING_SERVICE: &str = "perch-client";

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

pub(crate) fn hydrate_account_credentials(account: &mut AuthAccount) -> Result<()> {
    account.access_token = read_credential(&account.uuid, "access")?;
    account.refresh_token = read_credential(&account.uuid, "refresh")?;
    Ok(())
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

pub struct AuthManager;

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
    pub async fn start_device_auth(http: &Client, id: &str) -> Result<DeviceCodeResponse> {
        let params = [
            ("client_id", id),
            ("scope", "XboxLive.signin offline_access"),
        ];

        let res = http
            .post(format!("{}/devicecode", MS_AUTH_URL))
            .form(&params)
            .send()
            .await?;

        let code: DeviceCodeResponse = read_auth_json(res, false).await?;
        if code.expires_in == 0 || code.expires_in > MAX_DEVICE_AUTH_SECONDS {
            bail!("Microsoft returned an invalid device-code expiry");
        }
        if !(1..=30).contains(&code.interval) {
            bail!("Microsoft returned an invalid device-code polling interval");
        }
        validate_verification_uri(&code.verification_uri)?;
        Ok(code)
    }

    pub async fn poll_device_auth(
        http: &Client,
        id: &str,
        device_code: &str,
        interval: u64,
        expires_in: u64,
        mut cancel: watch::Receiver<bool>,
    ) -> Result<(String, String)> {
        let params = [
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ("client_id", id),
            ("device_code", device_code),
        ];

        let deadline = Instant::now() + Duration::from_secs(expires_in);
        let mut poll_interval = interval.clamp(1, 30);

        loop {
            if *cancel.borrow() {
                bail!("Authentication cancelled");
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                bail!("Microsoft device authorization expired");
            }
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(poll_interval).min(remaining)) => {}
                changed = cancel.changed() => {
                    if changed.is_err() || *cancel.borrow() {
                        bail!("Authentication cancelled");
                    }
                }
            }

            if *cancel.borrow() {
                bail!("Authentication cancelled");
            }
            if Instant::now() >= deadline {
                bail!("Microsoft device authorization expired");
            }

            let res = tokio::select! {
                result = http
                    .post(format!("{}/token", MS_AUTH_URL))
                    .form(&params)
                    .send() => result?,
                changed = cancel.changed() => {
                    if changed.is_err() || *cancel.borrow() {
                        bail!("Authentication cancelled");
                    }
                    continue;
                }
            };

            let token: TokenResponse = read_auth_json(res, true).await?;

            if let Some(err) = &token.error {
                match err.as_str() {
                    "authorization_pending" => continue,
                    "slow_down" => {
                        poll_interval = (poll_interval + 5).min(30);
                        continue;
                    }
                    "authorization_declined" => bail!("Microsoft sign-in was declined"),
                    "expired_token" => bail!("Microsoft device authorization expired"),
                    _ => bail!("Microsoft declined the request. Check the app registration."),
                }
            }

            let access_token = token
                .access_token
                .ok_or_else(|| anyhow!("Microsoft returned no access token"))?;
            return Ok((access_token, token.refresh_token.unwrap_or_default()));
        }
    }

    pub async fn full_auth_flow(
        http: &Client,
        id: &str,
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

        let xbox_res: XboxAuthResponse = read_auth_json(
            http.post(XBOX_AUTH_URL).json(&xbox_body).send().await?,
            false,
        )
        .await?;

        // Step 2: XSTS token
        let xsts_body = serde_json::json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbox_res.token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        });

        let xsts_res: XboxAuthResponse = read_auth_json(
            http.post(XSTS_AUTH_URL).json(&xsts_body).send().await?,
            false,
        )
        .await?;

        // Use the hash issued for this relying party together with its XSTS token.
        let uhs = xsts_res
            .display_claims
            .xui
            .first()
            .filter(|claim| !claim.uhs.is_empty())
            .ok_or_else(|| anyhow!("Xbox returned no Minecraft user hash."))?
            .uhs
            .clone();

        // Step 3: Minecraft token
        let mc_body = serde_json::json!({
            "identityToken": format!("XBL3.0 x={};{}", uhs, xsts_res.token)
        });

        let mc_res: MinecraftAuthResponse =
            read_auth_json(http.post(MC_AUTH_URL).json(&mc_body).send().await?, false).await?;

        // Step 4: Get profile
        let profile: MinecraftProfile = read_auth_json(
            http.get(MC_PROFILE_URL)
                .bearer_auth(&mc_res.access_token)
                .send()
                .await?,
            false,
        )
        .await?;

        let expires_at =
            SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() + mc_res.expires_in;

        Ok(AuthAccount {
            client_id: id.to_string(),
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
        let registered = registration(BUILD_ID)?;
        if !account.client_id.eq_ignore_ascii_case(&registered) {
            bail!("The launcher registration changed. Sign in again.");
        }
        let id = registered.as_str();
        let params = [
            ("grant_type", "refresh_token"),
            ("client_id", id),
            ("refresh_token", &account.refresh_token),
        ];

        let response = http
            .post(format!("{}/token", MS_AUTH_URL))
            .form(&params)
            .send()
            .await?;
        let token: TokenResponse = read_auth_json(response, true).await?;

        if token.error.is_some() {
            bail!("Microsoft could not renew the session. Sign in again.");
        }

        let access_token = token
            .access_token
            .ok_or_else(|| anyhow!("Microsoft returned no access token"))?;
        let refresh = token.refresh_token.unwrap_or(account.refresh_token.clone());
        Self::full_auth_flow(http, id, &access_token, &refresh).await
    }
}

// --- Tauri Commands ---

#[derive(Serialize)]
pub struct DeviceCodeInfo {
    pub user_code: String,
    pub verification_url: String,
    pub expires_in: u64,
    pub interval: u64,
}

// The launcher attempts to copy the public user code before the browser takes focus.
#[tauri::command]
pub async fn cmd_open_device_login(url: String) -> Result<(), String> {
    if !AUTH_ACTIVE.load(Ordering::SeqCst) || *auth_cancel_sender().borrow() {
        return Err("Sign-in is no longer active".into());
    }
    validate_verification_uri(&url).map_err(|e| e.to_string())?;
    open::that(url).map_err(|_| "Open the Microsoft sign-in page manually.".to_owned())
}

#[tauri::command]
pub async fn cmd_start_auth(app: AppHandle) -> Result<DeviceCodeInfo, String> {
    let id = registration(BUILD_ID).map_err(|e| e.to_string())?;
    if AUTH_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("An authentication flow is already active".to_string());
    }

    let cancel_sender = auth_cancel_sender();
    cancel_sender.send_replace(false);
    let cancel_receiver = cancel_sender.subscribe();

    let http = match Client::builder()
        .user_agent("PerchClient/1.1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::none())
        .build()
    {
        Ok(http) => http,
        Err(error) => {
            AUTH_ACTIVE.store(false, Ordering::SeqCst);
            return Err(error.to_string());
        }
    };

    let code = match AuthManager::start_device_auth(&http, &id).await {
        Ok(code) => code,
        Err(error) => {
            AUTH_ACTIVE.store(false, Ordering::SeqCst);
            return Err(error.to_string());
        }
    };

    if *cancel_receiver.borrow() {
        AUTH_ACTIVE.store(false, Ordering::SeqCst);
        return Err("Authentication cancelled".to_string());
    }

    let info = DeviceCodeInfo {
        user_code: code.user_code.clone(),
        verification_url: code.verification_uri.clone(),
        expires_in: code.expires_in,
        interval: code.interval,
    };

    let device_code = code.device_code.clone();
    let interval = code.interval;
    let expires_in = code.expires_in;
    let app_clone = app.clone();
    let http_clone = http.clone();
    tauri::async_runtime::spawn(async move {
        let cancel_flow = cancel_receiver.clone();
        match AuthManager::poll_device_auth(
            &http_clone,
            &id,
            &device_code,
            interval,
            expires_in,
            cancel_receiver,
        )
        .await
        {
            Ok((ms_access, ms_refresh)) => {
                tracing::info!("Completing Microsoft/Minecraft authentication flow...");
                let auth_result = tokio::select! {
                    result = AuthManager::full_auth_flow(&http_clone, &id, &ms_access, &ms_refresh) => result,
                    _ = wait_for_auth_cancel(cancel_flow.clone()) => Err(anyhow!("Authentication cancelled")),
                };
                match auth_result {
                    Ok(account) => {
                        if *cancel_flow.borrow() {
                            let _ = app_clone.emit("auth_error", "Login cancelled");
                            AUTH_ACTIVE.store(false, Ordering::SeqCst);
                            return;
                        }
                        let _guard = config::acquire_config_lock().await;
                        let mut stored = match config::load_config(&app_clone).await {
                            Ok(config) => config,
                            Err(error) => {
                                tracing::error!("Could not load config for auth save: {}", error);
                                let _ = app_clone
                                    .emit("auth_error", "Failed to save account configuration");
                                AUTH_ACTIVE.store(false, Ordering::SeqCst);
                                return;
                            }
                        };
                        stored
                            .accounts
                            .retain(|existing| existing.uuid != account.uuid);
                        stored.accounts.push(account.clone());
                        set_active_account(&mut stored, Some(account.uuid.clone()));

                        if let Err(error) = config::save_config(&app_clone, &stored).await {
                            tracing::error!("Auth config save failed: {}", error);
                            let _ = app_clone
                                .emit("auth_error", "Failed to save account configuration");
                        } else {
                            tracing::info!("Auth complete for {}", account.username);
                            let _ = app_clone.emit("auth_success", ());
                        }
                    }
                    Err(error) => {
                        tracing::error!("Full auth flow failed: {}", error);
                        let _ = app_clone.emit("auth_error", error.to_string());
                    }
                }
            }
            Err(error) => {
                tracing::info!("Device authentication ended: {}", error);
                let _ = app_clone.emit("auth_error", error.to_string());
            }
        }
        AUTH_ACTIVE.store(false, Ordering::SeqCst);
    });

    Ok(info)
}

#[tauri::command]
pub async fn cmd_cancel_auth() -> Result<(), String> {
    if AUTH_ACTIVE.load(Ordering::SeqCst) {
        auth_cancel_sender()
            .send(true)
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn cmd_get_accounts(app: AppHandle) -> Result<Vec<AuthAccountSummary>, String> {
    let config = config::read_metadata(&app)
        .await
        .map_err(|e| e.to_string())?;
    Ok(config
        .accounts
        .iter()
        .map(AuthAccountSummary::from)
        .collect())
}

#[tauri::command]
pub async fn cmd_remove_account(app: AppHandle, uuid: String) -> Result<(), String> {
    uuid::Uuid::parse_str(&uuid).map_err(|_| "Invalid account ID".to_string())?;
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
    uuid::Uuid::parse_str(&uuid).map_err(|_| "Invalid account ID".to_string())?;
    let account = {
        let _guard = config::acquire_config_lock().await;
        let stored = config::load_config(&app).await.map_err(|e| e.to_string())?;
        let mut selected = stored
            .accounts
            .iter()
            .find(|account| account.uuid == uuid)
            .cloned()
            .ok_or("Account not found")?;
        hydrate_account_credentials(&mut selected).map_err(|e| e.to_string())?;
        selected
    };

    let http = Client::builder()
        .user_agent("PerchClient/1.1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let refreshed = AuthManager::refresh_account(&http, &account)
        .await
        .map_err(|e| e.to_string())?;

    let _guard = config::acquire_config_lock().await;
    let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    let stored_account = config
        .accounts
        .iter_mut()
        .find(|account| account.uuid == uuid)
        .ok_or("Account was removed while refresh was in progress")?;
    *stored_account = refreshed.clone();

    config::save_config(&app, &config)
        .await
        .map_err(|e| e.to_string())?;
    Ok(AuthAccountSummary::from(&refreshed))
}
#[cfg(test)]
mod security_tests {
    use super::*;

    #[test]
    fn account_summary_never_serializes_authentication_tokens() {
        let account = AuthAccount {
            client_id: String::new(),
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
            expires_in: 900,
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
            client_id: String::new(),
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
        let mut config = config::AppConfig {
            accounts: vec![account("first", false), account("second", true)],
            active_account: Some("second".to_string()),
            ..Default::default()
        };

        assert!(remove_account_from_config(&mut config, "second"));
        assert_eq!(config.active_account.as_deref(), Some("first"));
        assert!(config.accounts[0].active);
    }

    #[test]
    fn removing_non_active_account_preserves_active_selection() {
        let mut config = config::AppConfig {
            accounts: vec![account("first", false), account("second", true)],
            active_account: Some("second".to_string()),
            ..Default::default()
        };

        assert!(remove_account_from_config(&mut config, "first"));
        assert_eq!(config.active_account.as_deref(), Some("second"));
        assert!(config.accounts[0].active);
    }

    #[test]
    fn removing_last_account_clears_active_selection() {
        let mut config = config::AppConfig {
            accounts: vec![account("only", true)],
            active_account: Some("only".to_string()),
            ..Default::default()
        };

        assert!(remove_account_from_config(&mut config, "only"));
        assert!(config.accounts.is_empty());
        assert_eq!(config.active_account, None);
    }

    #[test]
    fn removing_unknown_account_returns_false() {
        let mut config = config::AppConfig {
            accounts: vec![account("known", true)],
            active_account: Some("known".to_string()),
            ..Default::default()
        };

        assert!(!remove_account_from_config(&mut config, "missing"));
        assert_eq!(config.active_account.as_deref(), Some("known"));
    }
}

async fn wait_for_auth_cancel(mut receiver: watch::Receiver<bool>) {
    loop {
        if *receiver.borrow() {
            return;
        }
        if receiver.changed().await.is_err() {
            return;
        }
    }
}

// Classify known errors without forwarding response text, tokens or identifiers.
fn minecraft_login_error(status: u16, body: &[u8]) -> String {
    let json = serde_json::from_slice::<serde_json::Value>(body).unwrap_or_default();
    let invalid_app = ["errorMessage", "message", "error"].iter().any(|key| {
        json[*key].as_str().is_some_and(|text| {
            let lower = text.to_ascii_lowercase();
            lower.contains("invalid app registration") || lower.contains("aka.ms/appreginfo")
        })
    });
    let reason = if invalid_app {
        "Invalid app registration. Perch needs Minecraft Java API approval. See https://aka.ms/AppRegInfo"
    } else if status == 401 {
        "Minecraft rejected the Xbox session. Generate a new login code and sign in again."
    } else {
        "Minecraft denied access. The response did not confirm an app registration problem."
    };
    format!("Minecraft login (HTTP {status}). {reason}")
}

async fn read_auth_json<T: DeserializeOwned>(
    response: Response,
    allow_error_status: bool,
) -> Result<T> {
    let status = response.status();
    let mc_denied = response.url().as_str() == MC_AUTH_URL && matches!(status.as_u16(), 401 | 403);
    if !allow_error_status && !status.is_success() && !mc_denied {
        let endpoint = response.url().as_str();
        if status.as_u16() == 400 && endpoint.ends_with("/devicecode") {
            bail!("Microsoft rejected the code request (400). Check the app ID, personal account support and public client flows in Entra.");
        }
        match (endpoint, status.as_u16()) {
            (_, 429) => bail!("Too many sign-in attempts. Wait a few minutes and retry."),
            (_, 500..=599) => bail!("Sign-in service unavailable. Try again later."),
            (MC_PROFILE_URL, 404) => {
                bail!(
                    "No Minecraft Java profile found. Check your account and Java Edition access."
                )
            }
            (XBOX_AUTH_URL, 401 | 403) => {
                bail!("Xbox sign-in failed. Check your Microsoft account and Xbox profile.")
            }
            (XSTS_AUTH_URL, 401 | 403) => {
                bail!("Xbox denied access. Check Xbox account and family settings.")
            }
            _ => bail!("Authentication service returned HTTP {}", status),
        }
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_AUTH_RESPONSE_BYTES)
    {
        bail!("Authentication response exceeded the size limit");
    }

    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if (body.len() as u64).saturating_add(chunk.len() as u64) > MAX_AUTH_RESPONSE_BYTES {
            bail!("Authentication response exceeded the size limit");
        }
        body.extend_from_slice(&chunk);
    }

    if mc_denied {
        bail!("{}", minecraft_login_error(status.as_u16(), &body));
    }
    serde_json::from_slice(&body).map_err(Into::into)
}

fn validate_verification_uri(value: &str) -> Result<()> {
    let url = Url::parse(value)?;
    let host = url.host_str().unwrap_or_default();
    let trusted_host = matches!(host, "microsoft.com" | "www.microsoft.com");

    if url.scheme() != "https"
        || url.port_or_known_default() != Some(443)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !matches!(url.path(), "/devicelogin" | "/link")
        || !trusted_host
    {
        bail!("Microsoft returned an untrusted device verification URL");
    }
    Ok(())
}

#[cfg(test)]
mod oauth_validation_tests {
    use super::*;

    #[test]
    fn minecraft_login_reports_explicit_registration_errors_without_raw_text() {
        let body = br#"{"errorMessage":"Invalid app registration, see private-value"}"#;
        let message = minecraft_login_error(403, body);
        assert!(message.contains("403"));
        assert!(message.contains("Invalid app registration"));
        assert!(!message.contains("private-value"));
    }

    #[test]
    fn minecraft_login_distinguishes_session_and_unexplained_denials() {
        let session = minecraft_login_error(401, b"");
        assert!(session.contains("401"));
        assert!(session.contains("Xbox session"));
        let denied = minecraft_login_error(403, b"<html>private-value</html>");
        assert!(denied.contains("403"));
        assert!(!denied.contains("Invalid app registration"));
        assert!(!denied.contains("private-value"));
    }

    #[test]
    fn default_build_uses_perch_registration() {
        assert_eq!(registration(None).unwrap(), PERCH_APP_ID);
        assert_eq!(registration(Some(" ")).unwrap(), PERCH_APP_ID);
    }

    #[test]
    fn registration_validates_build_overrides() {
        let id = "550e8400-e29b-41d4-a716-446655440000";
        assert!(registration(Some("bad-id")).is_err());
        assert!(registration(Some("00000000-0000-0000-0000-000000000000")).is_err());
        assert_eq!(registration(Some(id)).unwrap(), id);
    }

    #[test]
    fn only_trusted_microsoft_verification_urls_are_opened() {
        assert!(validate_verification_uri("https://microsoft.com/devicelogin").is_ok());
        assert!(validate_verification_uri("https://www.microsoft.com/link").is_ok());
        assert!(validate_verification_uri("http://microsoft.com/devicelogin").is_err());
        assert!(validate_verification_uri("https://microsoft.com.evil.example/link").is_err());
        assert!(validate_verification_uri("https://example.com/link").is_err());
        assert!(validate_verification_uri("https://microsoft.com/other").is_err());
        assert!(validate_verification_uri("https://other.microsoft.com/link").is_err());
    }
}
