// Microsoft OAuth2 Authentication Module
// Uses the Microsoft device-code OAuth2 flow for Minecraft account auth

use anyhow::{anyhow, Result};
use reqwest::{Client, Response, StatusCode};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use crate::config;

// TODO(roadmap Auth plan): replace with Perch's own Azure app once Mojang has approved it.
// Release builds must not ship a third-party client ID.
const MS_CLIENT_ID: &str = "00000000402b5328";
const MS_AUTH_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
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
struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: String,
    #[serde(default)]
    verification_uri_complete: Option<String>,
    expires_in: u64,
    interval: u64,
}

// Every field is optional on purpose: while the user has not finished signing in,
// Microsoft answers HTTP 400 with only `error` / `error_description` and no tokens.
#[derive(Debug, Deserialize)]
struct TokenResponse {
    #[serde(default)]
    access_token: Option<String>,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    error: Option<String>,
    #[serde(default)]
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

/// Turns a non-2xx response into a readable error, otherwise parses the JSON body.
async fn parse_json<T: DeserializeOwned>(res: Response, step: &str) -> Result<T> {
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        let snippet: String = body.chars().take(300).collect();
        return Err(anyhow!("{} failed (HTTP {}): {}", step, status.as_u16(), snippet));
    }
    res.json::<T>()
        .await
        .map_err(|e| anyhow!("{}: unexpected response ({})", step, e))
}

/// Friendly text for the XSTS `XErr` codes that regular players actually hit.
fn xsts_error_message(code: Option<u64>) -> String {
    match code {
        Some(2148916233) => "This Microsoft account has no Xbox profile yet. Sign in once at xbox.com to create one, then try again.".to_string(),
        Some(2148916235) => "Xbox Live is not available in your country/region.".to_string(),
        Some(2148916236) | Some(2148916237) => "This account needs adult verification on the Xbox website before it can sign in.".to_string(),
        Some(2148916238) => "This is a child account. An adult must add it to a Microsoft Family before it can play.".to_string(),
        Some(other) => format!("Xbox sign-in was rejected (code {}).", other),
        None => "Xbox sign-in was rejected.".to_string(),
    }
}

pub struct AuthManager;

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

        parse_json(res, "Requesting login code").await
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

        let deadline = Instant::now() + Duration::from_secs(expires_in);
        let mut wait = interval.max(1);

        loop {
            if Instant::now() >= deadline {
                return Err(anyhow!("The login code expired. Please try again."));
            }
            tokio::time::sleep(Duration::from_secs(wait)).await;

            let res = http
                .post(format!("{}/token", MS_AUTH_URL))
                .form(&params)
                .send()
                .await?;

            let token: TokenResponse = res
                .json()
                .await
                .map_err(|e| anyhow!("Unexpected response from Microsoft ({})", e))?;

            match token.error.as_deref() {
                None => {
                    let access = token
                        .access_token
                        .ok_or_else(|| anyhow!("Microsoft returned no access token"))?;
                    return Ok((access, token.refresh_token.unwrap_or_default()));
                }
                Some("authorization_pending") => continue,
                Some("slow_down") => {
                    wait += 5;
                    continue;
                }
                Some("authorization_declined") => {
                    return Err(anyhow!("Login was declined."));
                }
                Some("expired_token") => {
                    return Err(anyhow!("The login code expired. Please try again."));
                }
                Some(other) => {
                    return Err(anyhow!(
                        "Microsoft login error: {} {}",
                        other,
                        token.error_description.unwrap_or_default()
                    ));
                }
            }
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

        let res = http.post(XBOX_AUTH_URL).json(&xbox_body).send().await?;
        let xbox_res: XboxAuthResponse = parse_json(res, "Xbox Live sign-in").await?;

        let uhs = xbox_res.display_claims.xui.first()
            .ok_or_else(|| anyhow!("No Xbox UHS"))?.uhs.clone();

        // Step 2: XSTS token
        let xsts_body = serde_json::json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbox_res.token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        });

        let res = http.post(XSTS_AUTH_URL).json(&xsts_body).send().await?;
        if res.status() == StatusCode::UNAUTHORIZED {
            #[derive(Deserialize)]
            struct XErrBody {
                #[serde(rename = "XErr")]
                xerr: Option<u64>,
            }
            let body = res.text().await.unwrap_or_default();
            let code = serde_json::from_str::<XErrBody>(&body).ok().and_then(|e| e.xerr);
            return Err(anyhow!("{}", xsts_error_message(code)));
        }
        let xsts_res: XboxAuthResponse = parse_json(res, "Xbox security token").await?;

        // Step 3: Minecraft token
        let mc_body = serde_json::json!({
            "identityToken": format!("XBL3.0 x={};{}", uhs, xsts_res.token)
        });

        let res = http.post(MC_AUTH_URL).json(&mc_body).send().await?;
        if res.status() == StatusCode::FORBIDDEN {
            return Err(anyhow!(
                "Minecraft services rejected this app (HTTP 403). The app registration may not be approved by Mojang yet."
            ));
        }
        let mc_res: MinecraftAuthResponse = parse_json(res, "Minecraft login").await?;

        // Step 4: Get profile
        let res = http
            .get(MC_PROFILE_URL)
            .bearer_auth(&mc_res.access_token)
            .send()
            .await?;
        if res.status() == StatusCode::NOT_FOUND {
            return Err(anyhow!(
                "This account doesn't own Minecraft: Java Edition (no profile found)."
            ));
        }
        let profile: MinecraftProfile = parse_json(res, "Minecraft profile").await?;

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
        let params = [
            ("grant_type", "refresh_token"),
            ("client_id", MS_CLIENT_ID),
            ("refresh_token", &account.refresh_token),
        ];

        let token: TokenResponse = http
            .post(format!("{}/token", MS_AUTH_URL))
            .form(&params)
            .send()
            .await?
            .json()
            .await
            .map_err(|e| anyhow!("Unexpected response from Microsoft ({})", e))?;

        if let Some(err) = &token.error {
            return Err(anyhow!(
                "Refresh error: {} {}",
                err,
                token.error_description.clone().unwrap_or_default()
            ));
        }

        let access = token
            .access_token
            .ok_or_else(|| anyhow!("Microsoft returned no access token"))?;
        let refresh = token.refresh_token.unwrap_or(account.refresh_token.clone());
        Self::full_auth_flow(http, &access, &refresh).await
    }
}

// --- Tauri Commands ---

#[derive(Serialize)]
pub struct DeviceCodeInfo {
    pub user_code: String,
    pub verification_url: String,
    pub device_code: String,
    pub interval: u64,
}

#[tauri::command]
pub async fn cmd_start_auth(app: AppHandle) -> Result<DeviceCodeInfo, String> {
    let http = Client::builder()
        .user_agent("PerchClient/1.0")
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let code = AuthManager::start_device_auth(&http)
        .await
        .map_err(|e| e.to_string())?;

    // Open browser for user (pre-filled link when Microsoft provides one)
    let open_url = code
        .verification_uri_complete
        .clone()
        .unwrap_or_else(|| code.verification_uri.clone());
    let _ = open::that(&open_url);

    let info = DeviceCodeInfo {
        user_code: code.user_code.clone(),
        verification_url: code.verification_uri.clone(),
        device_code: code.device_code.clone(),
        interval: code.interval,
    };

    // Spawn background polling task
    let dc = code.device_code.clone();
    let interval = code.interval;
    let expires_in = code.expires_in;
    let app_clone = app.clone();
    let http_clone = http.clone();
    tauri::async_runtime::spawn(async move {
        match AuthManager::poll_device_auth(&http_clone, &dc, interval, expires_in).await {
            Ok((ms_access, ms_refresh)) => {
                tracing::info!("Got MS tokens, completing Minecraft auth flow...");
                match AuthManager::full_auth_flow(&http_clone, &ms_access, &ms_refresh).await {
                    Ok(mut account) => {
                        let _guard = config::lock().await;
                        // If the saved config can't be read we stop here. We must NOT continue
                        // with an empty default config: saving it would erase every account
                        // and instance the user has.
                        let mut config = match config::load_config(&app_clone).await {
                            Ok(c) => c,
                            Err(e) => {
                                tracing::error!("Auth: cannot read config: {}", e);
                                let _ = app_clone.emit(
                                    "auth_error",
                                    format!("Could not read your saved data: {}", e),
                                );
                                return;
                            }
                        };
                        account.active = true;

                        config.accounts.retain(|a| a.uuid != account.uuid);
                        config.accounts.push(account.clone());
                        config.active_account = Some(account.uuid.clone());

                        if let Err(e) = config::save_config(&app_clone, &config).await {
                            tracing::error!("Auth config save failed: {}", e);
                            let _ = app_clone.emit("auth_error", format!("Failed to save account: {}", e));
                        } else {
                            tracing::info!("Auth complete for {}", account.username);
                            let _ = app_clone.emit("auth_success", ());
                        }
                    }
                    Err(e) => {
                        tracing::error!("Full auth flow failed: {}", e);
                        let _ = app_clone.emit("auth_error", e.to_string());
                    }
                }
            }
            Err(e) => {
                tracing::error!("Auth poll failed: {}", e);
                let _ = app_clone.emit("auth_error", e.to_string());
            }
        }
    });

    Ok(info)
}

/// Tokens are never sent to the webview.
#[tauri::command]
pub async fn cmd_get_accounts(app: AppHandle) -> Result<Vec<AuthAccount>, String> {
    let config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    Ok(config::redact_tokens(config).accounts)
}

#[tauri::command]
pub async fn cmd_remove_account(app: AppHandle, uuid: String) -> Result<(), String> {
    let _guard = config::lock().await;
    let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
    config.accounts.retain(|a| a.uuid != uuid);
    if config.active_account.as_deref() == Some(uuid.as_str()) {
        config.active_account = config.accounts.first().map(|a| a.uuid.clone());
    }
    config::save_config(&app, &config).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_refresh_account(app: AppHandle, uuid: String) -> Result<AuthAccount, String> {
    // Read the account first, do the slow network work without holding the config lock
    let account = {
        let config = config::load_config(&app).await.map_err(|e| e.to_string())?;
        config.accounts.iter().find(|a| a.uuid == uuid)
            .cloned()
            .ok_or("Account not found")?
    };

    let http = Client::builder()
        .user_agent("PerchClient/1.0")
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let refreshed = AuthManager::refresh_account(&http, &account)
        .await
        .map_err(|e| e.to_string())?;

    {
        let _guard = config::lock().await;
        let mut config = config::load_config(&app).await.map_err(|e| e.to_string())?;
        for acc in &mut config.accounts {
            if acc.uuid == uuid {
                *acc = refreshed.clone();
            }
        }
        config::save_config(&app, &config).await.map_err(|e| e.to_string())?;
    }

    // Return without tokens
    let mut out = refreshed;
    out.access_token.clear();
    out.refresh_token.clear();
    Ok(out)
}
