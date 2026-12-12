// Modrinth API integration — search, fetch versions, download mods

use anyhow::Result;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://api.modrinth.com/v2";
const USER_AGENT: &str = "BlossomClient/1.0 (github.com/blossom-client)";

/// Only Modrinth's own CDN may serve mod files. The webview supplies the URL, so never trust it blindly.
const ALLOWED_DOWNLOAD_HOSTS: &[&str] = &["cdn.modrinth.com"];
const MAX_MOD_BYTES: u64 = 256 * 1024 * 1024;

// ─── API types ──────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModrinthHit {
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub icon_url: Option<String>,
    pub downloads: u64,
    pub follows: u32,
    pub categories: Vec<String>,
    pub versions: Vec<String>,
    pub latest_version: Option<String>,
    pub client_side: Option<String>,
    pub server_side: Option<String>,
    pub color: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResponse {
    pub hits: Vec<ModrinthHit>,
    pub total_hits: u64,
    pub offset: u64,
    pub limit: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModrinthVersion {
    pub id: String,
    pub name: String,
    pub version_number: String,
    pub game_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub files: Vec<ModrinthFile>,
    pub dependencies: Vec<serde_json::Value>,
    pub date_published: String,
    pub downloads: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModrinthFile {
    pub url: String,
    pub filename: String,
    pub primary: bool,
    pub hashes: ModrinthHashes,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModrinthHashes {
    pub sha1: String,
    pub sha512: String,
}

// ─── Input validation ──────────────────────────────────────────────────────────────────────

/// Version strings, loader names and project ids: letters, digits, '.', '-', '_' only.
fn clean_token(s: &str, what: &str) -> Result<String, String> {
    if !s.is_empty()
        && s.len() <= 64
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        Ok(s.to_string())
    } else {
        Err(format!("Invalid {}", what))
    }
}

/// A plain .jar file name — no directories, no traversal, no Windows-illegal characters.
fn safe_filename(name: &str) -> Result<String, String> {
    let bad_char = name.chars().any(|c| {
        c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
    });
    if name.is_empty()
        || name.len() > 150
        || name.starts_with('.')
        || name.contains("..")
        || bad_char
        || !name.to_ascii_lowercase().ends_with(".jar")
    {
        return Err(format!("Rejected unsafe file name: {}", name));
    }
    Ok(name.to_string())
}

fn validate_download_url(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|e| format!("Bad download URL: {}", e))?;
    if parsed.scheme() != "https" {
        return Err("Only https downloads are allowed".to_string());
    }
    match parsed.host_str() {
        Some(h) if ALLOWED_DOWNLOAD_HOSTS.contains(&h) => Ok(()),
        other => Err(format!("Download host not allowed: {:?}", other)),
    }
}

fn clean_sha1(sha1: &str) -> Result<String, String> {
    let s = sha1.trim().to_ascii_lowercase();
    if s.len() == 40 && s.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(s)
    } else {
        Err("A valid SHA-1 is required to download a mod".to_string())
    }
}

fn http_client(timeout_secs: u64) -> Result<Client, String> {
    Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| e.to_string())
}

// ─── Tauri commands ──────────────────────────────────────────────────────────────────────────

/// Search Modrinth for mods compatible with a given MC version + loader.
#[tauri::command]
pub async fn cmd_search_modrinth(
    query: String,
    game_version: String,
    loader: String,
    offset: u64,
) -> Result<SearchResponse, String> {
    let game_version = clean_token(&game_version, "game version")?;
    let loader = clean_token(&loader.to_lowercase(), "loader")?;
    let http = http_client(20)?;

    // Build facets: project_type=mod + game version + loader
    let facets = format!(
        r#"[["project_type:mod"],["versions:{}"],["categories:{}"]]"#,
        game_version, loader
    );

    let url = format!(
        "{}/search?query={}&facets={}&limit=20&offset={}&index=relevance",
        API,
        urlencoding::encode(&query),
        urlencoding::encode(&facets),
        offset,
    );

    let resp: SearchResponse = http
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    Ok(resp)
}

/// Get available versions for a mod project filtered by MC version + loader.
#[tauri::command]
pub async fn cmd_get_mod_versions(
    project_id: String,
    game_version: String,
    loader: String,
) -> Result<Vec<ModrinthVersion>, String> {
    let project_id = clean_token(&project_id, "project id")?;
    let game_version = clean_token(&game_version, "game version")?;
    let loader = clean_token(&loader.to_lowercase(), "loader")?;
    let http = http_client(20)?;

    let game_versions_json = serde_json::json!([game_version]).to_string();
    let loaders_json = serde_json::json!([loader]).to_string();

    let url = format!(
        "{}/project/{}/version?game_versions={}&loaders={}",
        API,
        project_id,
        urlencoding::encode(&game_versions_json),
        urlencoding::encode(&loaders_json),
    );

    let versions: Vec<ModrinthVersion> = http
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    Ok(versions)
}

/// Download a mod file from Modrinth CDN and save to the mods cache.
/// Returns the absolute path of the saved file.
#[tauri::command]
pub async fn cmd_download_mod_file(
    app: AppHandle,
    url: String,
    filename: String,
    sha1: String,
) -> Result<String, String> {
    // The webview controls all three arguments: validate before touching disk or network.
    validate_download_url(&url)?;
    let filename = safe_filename(&filename)?;
    let sha1 = clean_sha1(&sha1)?;

    let cache_dir = mod_cache_dir(&app);
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|e| e.to_string())?;

    let dest = cache_dir.join(&filename);

    // If cached and hash matches, skip download
    if dest.exists() {
        if let Ok(data) = tokio::fs::read(&dest).await {
            if sha1_hex(&data) == sha1 {
                tracing::info!("[Modrinth] Cache hit: {}", filename);
                return Ok(dest.to_string_lossy().to_string());
            }
        }
    }

    tracing::info!("[Modrinth] Downloading {} → {:?}", url, dest);
    let _ = app.emit("mod_download_start", &filename);

    let http = http_client(180)?;

    let resp = http
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;

    if let Some(len) = resp.content_length() {
        if len > MAX_MOD_BYTES {
            return Err(format!("{} is too large ({} bytes)", filename, len));
        }
    }

    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_MOD_BYTES {
        return Err(format!("{} is too large", filename));
    }

    // Verify SHA-1 before anything is written under its final name
    let actual = sha1_hex(&bytes);
    if actual != sha1 {
        return Err(format!("SHA-1 mismatch for {}: expected {}, got {}", filename, sha1, actual));
    }

    // Write to a temp file first, then rename, so a crash can't leave a half-written jar
    let tmp = cache_dir.join(format!("{}.part", filename));
    tokio::fs::write(&tmp, &bytes)
        .await
        .map_err(|e| e.to_string())?;
    tokio::fs::rename(&tmp, &dest)
        .await
        .map_err(|e| e.to_string())?;

    let _ = app.emit("mod_download_done", &filename);
    tracing::info!("[Modrinth] Saved: {:?} ({} bytes)", dest, bytes.len());

    Ok(dest.to_string_lossy().to_string())
}

// ─── Helpers ───────────────────────────────────────────────────────────────────────────────────

fn mod_cache_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("mod-cache")
}

fn sha1_hex(data: &[u8]) -> String {
    use sha1::{Digest, Sha1};
    let mut hasher = Sha1::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}
