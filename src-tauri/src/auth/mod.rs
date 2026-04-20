use anyhow::{anyhow, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;
use crate::config;

const MS_CLIENT_ID: &str = "000000004C12AE6F";
const MS_TOKEN_URL: &str = "https://login.live.com/oauth20_token.srf";
const MS_REDIRECT_URI: &str = "https://login.live.com/oauth20_desktop.srf";
const XBOX_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_AUTH_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthAccount {
    pub uuid: String,
    pub username: String,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: u64,
    pub xuid: String,
    pub active: bool,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    refresh_token: Option<String>,
    #[allow(dead_code)]
    expires_in: Option<u64>,
    error: Option<String>,
    error_description: Option<String>,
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

impl AuthManager {
    fn build_auth_url() -> url::Url {
        let mut auth_url =
            url::Url::parse("https://login.live.com/oauth20_authorize.srf").unwrap();
        auth_url
            .query_pairs_mut()
            .append_pair("client_id", MS_CLIENT_ID)
            .append_pair("response_type", "code")
            .append_pair("redirect_uri", MS_REDIRECT_URI)
            .append_pair("scope", "XboxLive.signin offline_access")
            .append_pair("display", "touch")
            .append_pair("cobrandid", "8058f65d-ce06-4c30-9559-473c9275a65c");
        auth_url
    }

    async fn exchange_code(http: &Client, code: &str) -> Result<(String, String)> {
        let params = [
            ("client_id", MS_CLIENT_ID),
            ("code", code),
            ("grant_type", "authorization_code"),
            ("redirect_uri", MS_REDIRECT_URI),
        ];

        let body = http
            .post(MS_TOKEN_URL)
            .form(&params)
            .send()
            .await?
            .text()
            .await?;

        let token: TokenResponse = serde_json::from_str(&body).map_err(|e| {
            anyhow!(
                "Token parse error: {} — body: {}",
                e,
                &body[..body.len().min(400)]
            )
        })?;

        if let Some(err) = &token.error {
            return Err(anyhow!(
                "{}: {}",
                err,
                token.error_description.as_deref().unwrap_or("")
            ));
        }

        Ok((
            token.access_token.ok_or_else(|| anyhow!("No access_token in response"))?,
            token.refresh_token.unwrap_or_default(),
        ))
    }

    async fn refresh_ms_tokens(http: &Client, refresh_token: &str) -> Result<(String, String)> {
        let params = [
            ("client_id", MS_CLIENT_ID),
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_token),
        ];

        let body = http
            .post(MS_TOKEN_URL)
            .form(&params)
            .send()
            .await?
            .text()
            .await?;

        let token: TokenResponse = serde_json::from_str(&body)
            .map_err(|e| anyhow!("Refresh parse error: {}", e))?;

        if let Some(err) = &token.error {
            return Err(anyhow!(
                "{}: {}",
                err,
                token.error_description.as_deref().unwrap_or("")
            ));
        }

        Ok((
            token.access_token.ok_or_else(|| anyhow!("No access_token"))?,
            token
                .refresh_token
                .unwrap_or_else(|| refresh_token.to_string()),
        ))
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
            .json()
            .await?;

        // Step 4: Get profile
        let profile: MinecraftProfile = http
            .get(MC_PROFILE_URL)
            .bearer_auth(&mc_res.access_token)
            .send()
            .await?
            .json()
            .await?;

        let expires_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)?
            .as_secs()
            + mc_res.expires_in;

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
        let (access, refresh) =
            Self::refresh_ms_tokens(http, &account.refresh_token).await?;
        Self::full_auth_flow(http, &access, &refresh).await
    }
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_start_auth(app: AppHandle) -> Result<(), String> {
    // Destroy any leftover auth window from a previous attempt
    if let Some(existing) = app.get_webview_window("msa-auth") {
        let _ = existing.destroy();
    }

    let auth_url = AuthManager::build_auth_url();

    let (tx, rx) = oneshot::channel::<Result<String, String>>();
    let tx = Arc::new(Mutex::new(Some(tx)));
    let tx_nav = tx.clone();

    WebviewWindowBuilder::new(&app, "msa-auth", WebviewUrl::External(auth_url))
        .title("Sign in with Microsoft")
        .inner_size(490.0, 680.0)
        .center()
        // Allow all navigation in the auth window; intercept only the redirect URI
        .on_navigation(move |url| {
            if url.as_str().starts_with(MS_REDIRECT_URI) {
                let result = url
                    .query_pairs()
                    .find(|(k, _)| k == "code")
                    .map(|(_, v)| Ok(v.into_owned()))
                    .unwrap_or_else(|| {
                        let err = url
                            .query_pairs()
                            .find(|(k, _)| k == "error")
                            .map(|(_, v)| v.into_owned())
                            .unwrap_or_else(|| "Login was cancelled or failed".to_string());
                        Err(err)
                    });

                if let Ok(mut guard) = tx_nav.lock() {
                    if let Some(sender) = guard.take() {
                        let _ = sender.send(result);
                    }
                }
                return false; // Block navigation to the redirect URL itself
            }
            true // Allow all other navigation (Microsoft redirects through multiple domains)
        })
        .build()
        .map_err(|e| e.to_string())?;

    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        let auth_result = match rx.await {
            Ok(r) => r,
            Err(_) => return, // Window closed without completing auth — no-op
        };

        // Destroy the auth window now that we have what we need
        if let Some(win) = app_clone.get_webview_window("msa-auth") {
            let _ = win.destroy();
        }

        let code = match auth_result {
            Ok(c) => c,
            Err(e) => {
                let _ = app_clone.emit("auth_error", format!("Login cancelled: {}", e));
                return;
            }
        };

        let http = Client::builder()
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
            .build()
            .unwrap();

        tracing::info!("Got auth code, exchanging for tokens...");
        match AuthManager::exchange_code(&http, &code).await {
            Ok((ms_access, ms_refresh)) => {
                tracing::info!("Got MS tokens, running Minecraft auth flow...");
                match AuthManager::full_auth_flow(&http, &ms_access, &ms_refresh).await {
                    Ok(mut account) => {
                        let mut cfg = match config::load_config(&app_clone).await {
                            Ok(c) => c,
                            Err(_) => config::AppConfig::default(),
                        };
                        account.active = true;
                        cfg.accounts.retain(|a| a.uuid != account.uuid);
                        cfg.accounts.push(account.clone());
                        cfg.active_account = Some(account.uuid.clone());

                        if let Err(e) = config::save_config(&app_clone, &cfg).await {
                            let _ = app_clone
                                .emit("auth_error", format!("Failed to save account: {}", e));
                        } else {
                            tracing::info!("Auth complete for {}", account.username);
                            let _ = app_clone.emit("auth_success", ());
                        }
                    }
                    Err(e) => {
                        tracing::error!("Auth flow failed: {}", e);
                        let _ = app_clone
                            .emit("auth_error", format!("Authentication failed: {}", e));
                    }
                }
            }
            Err(e) => {
                tracing::error!("Token exchange failed: {}", e);
                let _ = app_clone
                    .emit("auth_error", format!("Token exchange failed: {}", e));
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn cmd_get_accounts(app: AppHandle) -> Result<Vec<AuthAccount>, String> {
    let config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    Ok(config.accounts)
}

#[tauri::command]
pub async fn cmd_remove_account(app: AppHandle, uuid: String) -> Result<(), String> {
    let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    config.accounts.retain(|a| a.uuid != uuid);
    config::save_config(&app, &config)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_refresh_account(app: AppHandle, uuid: String) -> Result<AuthAccount, String> {
    let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    let account = config
        .accounts
        .iter()
        .find(|a| a.uuid == uuid)
        .cloned()
        .ok_or("Account not found")?;

    let http = Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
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
    Ok(refreshed)
}
