// Modrinth API integration — search, fetch versions, download mods

use anyhow::Result;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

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
) -> Result<SearchResponse, String> {
    let http = Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    // Build facets: project_type=mod + game version + loader
    let facets = format!(
        r#"[["project_type:mod"],["versions:{}"],["categories:{}"]]"#,
        game_version,
        loader.to_lowercase()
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
        .json()
        .await
        .map_err(|e| e.to_string())?;

    Ok(versions)
}

const MAX_MOD_DOWNLOAD_BYTES: u64 = 200 * 1024 * 1024;

/// Download a mod file from the trusted Modrinth CDN and save it to the mods cache.
/// The URL, filename, and expected hash are all treated as untrusted command input.
#[tauri::command]
pub async fn cmd_download_mod_file(
    app: AppHandle,
    url: String,
    filename: String,
    sha1: String,
) -> Result<String, String> {
    validate_download_url(&url)?;
    validate_mod_filename(&filename)?;
    let expected_sha1 = normalize_sha1(&sha1)?;

    let cache_dir = mod_cache_dir(&app).map_err(|error| error.to_string())?;
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|error| error.to_string())?;

    // The final path is derived from the verified hash, never from caller input.
    let dest = cache_dir.join(format!("{expected_sha1}.jar"));
    tracing::info!("[Modrinth] Downloading {} to cache", filename);
    let _ = app.emit("mod_download_start", &filename);

    let http = Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("too many redirects");
            }
            if is_allowed_modrinth_url(attempt.url()) {
                attempt.follow()
            } else {
                attempt.error("redirect target is not an approved Modrinth CDN URL")
            }
        }))
        .build()
        .map_err(|error| error.to_string())?;

    let response = http
        .get(&url)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;

    if !is_allowed_modrinth_url(response.url()) {
        return Err("Download resolved to an unapproved host".to_string());
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_MOD_DOWNLOAD_BYTES)
    {
        return Err("Mod download exceeds the 200 MiB size limit".to_string());
    }

    let temp_path = cache_dir.join(format!(".{expected_sha1}.{}.tmp", uuid::Uuid::new_v4()));
    let mut temp_file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp_path)
        .await
        .map_err(|error| error.to_string())?;

    use futures_util::StreamExt;
    use sha1::Digest;
    let mut hasher = sha1::Sha1::new();
    let mut stream = response.bytes_stream();
    let mut total_bytes = 0u64;

    while let Some(chunk_result) = stream.next().await {
        let chunk = match chunk_result {
            Ok(chunk) => chunk,
            Err(error) => {
                drop(temp_file);
                let _ = tokio::fs::remove_file(&temp_path).await;
                return Err(error.to_string());
            }
        };

        total_bytes = total_bytes.saturating_add(chunk.len() as u64);
        if total_bytes > MAX_MOD_DOWNLOAD_BYTES {
            drop(temp_file);
            let _ = tokio::fs::remove_file(&temp_path).await;
            return Err("Mod download exceeds the 200 MiB size limit".to_string());
        }

        hasher.update(&chunk);
        if let Err(error) = temp_file.write_all(&chunk).await {
            drop(temp_file);
            let _ = tokio::fs::remove_file(&temp_path).await;
            return Err(error.to_string());
        }
    }

    if let Err(error) = temp_file.sync_all().await {
        drop(temp_file);
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(error.to_string());
    }
    drop(temp_file);

    let actual_sha1 = hex::encode(hasher.finalize());
    if actual_sha1 != expected_sha1 {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(format!(
            "SHA-1 mismatch for {}: expected {}, got {}",
            filename, expected_sha1, actual_sha1
        ));
    }

    // Remove an existing cache entry only after the new download has passed
    // status, size, and hash validation.
    if tokio::fs::symlink_metadata(&dest).await.is_ok() {
        tokio::fs::remove_file(&dest)
            .await
            .map_err(|error| error.to_string())?;
    }
    if let Err(error) = tokio::fs::rename(&temp_path, &dest).await {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(error.to_string());
    }

    let _ = app.emit("mod_download_done", &filename);
    tracing::info!(
        "[Modrinth] Saved verified file: {:?} ({} bytes)",
        dest,
        total_bytes
    );
    Ok(dest.to_string_lossy().to_string())
}

fn is_allowed_modrinth_url(url: &url::Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("cdn.modrinth.com")
        && url.port_or_known_default() == Some(443)
        && url.username().is_empty()
        && url.password().is_none()
}

fn validate_download_url(value: &str) -> Result<(), String> {
    let parsed = url::Url::parse(value).map_err(|_| "Invalid Modrinth download URL".to_string())?;
    if !is_allowed_modrinth_url(&parsed) {
        return Err("Only HTTPS downloads from cdn.modrinth.com are allowed".to_string());
    }
    Ok(())
}

fn validate_mod_filename(filename: &str) -> Result<(), String> {
    if filename.is_empty()
        || filename.len() > 255
        || filename == "."
        || filename == ".."
        || filename
            .chars()
            .any(|character| matches!(character, '/' | '\\' | ':'))
        || filename.chars().any(char::is_control)
        || filename.ends_with('.')
        || filename.ends_with(' ')
        || !filename.to_ascii_lowercase().ends_with(".jar")
    {
        return Err("Invalid mod filename".to_string());
    }

    let stem = filename[..filename.len() - 4].to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"];
    let numbered_reserved =
        (1..=9).any(|number| stem == format!("COM{number}") || stem == format!("LPT{number}"));
    if reserved.contains(&stem.as_str()) || numbered_reserved {
        return Err("Invalid mod filename".to_string());
    }
    Ok(())
}

fn normalize_sha1(value: &str) -> Result<String, String> {
    if value.len() != 40 || !value.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("A valid 40-character SHA-1 hash is required".to_string());
    }
    Ok(value.to_ascii_lowercase())
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

fn mod_cache_dir(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_data_dir()?.join("mod-cache"))
}

#[cfg(test)]
mod download_validation_tests {
    use super::*;

    #[test]
    fn only_trusted_https_cdn_urls_are_allowed() {
        assert!(validate_download_url("https://cdn.modrinth.com/data/example.jar").is_ok());
        assert!(validate_download_url("http://cdn.modrinth.com/data/example.jar").is_err());
        assert!(validate_download_url("https://cdn.modrinth.com.evil.example/file.jar").is_err());
        assert!(validate_download_url("https://example.com/file.jar").is_err());
    }

    #[test]
    fn unsafe_filenames_are_rejected() {
        assert!(validate_mod_filename("safe-mod.jar").is_ok());
        assert!(validate_mod_filename("../outside.jar").is_err());
        assert!(validate_mod_filename(r"C:\outside.jar").is_err());
        assert!(validate_mod_filename("CON.jar").is_err());
    }

    #[test]
    fn download_hash_must_be_a_sha1_hex_digest() {
        assert!(normalize_sha1("0123456789abcdef0123456789abcdef01234567").is_ok());
        assert!(normalize_sha1("").is_err());
        assert!(normalize_sha1("not-a-hash").is_err());
    }
}
