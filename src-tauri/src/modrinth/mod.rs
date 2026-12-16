// Modrinth API integration — search, fetch versions, download mods

use anyhow::Result;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://api.modrinth.com/v2";
const USER_AGENT: &str = "BlossomClient/1.0 (github.com/blossom-client)";

// ─── API types ────────────────────────────────────────────────────────────────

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

// ─── Tauri commands ───────────────────────────────────────────────────────────

/// Search Modrinth for mods compatible with a given MC version + loader.
#[tauri::command]
pub async fn cmd_search_modrinth(
    query: String,
    game_version: String,
    loader: String,
    offset: u64,
    category: Option<String>,
    ordering: Option<String>,
) -> Result<SearchResponse, String> {
    let http = Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| e.to_string())?;

    let mut groups = vec![
        vec!["project_type:mod".to_string()],
        vec![format!("versions:{}", game_version)],
        vec![format!("categories:{}", loader.to_lowercase())],
        vec!["client_side:required".to_string(), "client_side:optional".to_string()],
    ];
    if let Some(value) = category.filter(|s| !s.is_empty()) {
        groups.push(vec![format!("categories:{}", value)]);
    }
    let facets = serde_json::to_string(&groups).map_err(|e| e.to_string())?;
    let index = match ordering.as_deref() {
        Some("downloads") => "downloads",
        Some("updated") => "updated",
        Some("newest") => "newest",
        _ => "relevance",
    };
    let url = format!(
        "{}/search?query={}&facets={}&limit=20&offset={}&index={}",
        API,
        urlencoding::encode(&query),
        urlencoding::encode(&facets),
        offset,
        index,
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
    let http = Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| e.to_string())?;

    let game_versions_json = serde_json::json!([game_version]).to_string();
    let loaders_json = serde_json::json!([loader.to_lowercase()]).to_string();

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
    let parsed = reqwest::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("cdn.modrinth.com")
        || parsed.port_or_known_default() != Some(443)
        || !filename.to_ascii_lowercase().ends_with(".jar")
        || filename.chars().any(|c| c.is_control() || r#"/\:*?"<>|"#.contains(c))
        || sha1.len() != 40
        || !sha1.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err("Invalid Modrinth file metadata".into());
    }
    let sha1 = sha1.to_ascii_lowercase();
    let cache_dir = mod_cache_dir(&app).join(&sha1);
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|e| e.to_string())?;

    let dest = cache_dir.join(&filename);

    // If cached and hash matches, skip download
    if dest.exists() {
        if let Ok(data) = tokio::fs::read(&dest).await {
            let actual_sha1 = sha1_hex(&data);
            if actual_sha1 == sha1 {
                tracing::info!("[Modrinth] Cache hit: {}", filename);
                return Ok(dest.to_string_lossy().to_string());
            }
        }
    }

    tracing::info!("[Modrinth] Downloading {} → {:?}", url, dest);
    let _ = app.emit("mod_download_start", &filename);

    let http = Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| e.to_string())?;

    let bytes = http
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;

    // Verify SHA-1
    if !sha1.is_empty() {
        let actual = sha1_hex(&bytes);
        if actual != sha1 {
            return Err(format!("SHA-1 mismatch for {}: expected {}, got {}", filename, sha1, actual));
        }
    }

    tokio::fs::write(&dest, &bytes)
        .await
        .map_err(|e| e.to_string())?;

    let _ = app.emit("mod_download_done", &filename);
    tracing::info!("[Modrinth] Saved: {:?} ({} bytes)", dest, bytes.len());

    Ok(dest.to_string_lossy().to_string())
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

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
