// Modrinth API integration — search, fetch versions, download mods

use anyhow::Result;
use futures_util::StreamExt;
use reqwest::Client;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;
use url::Url;

const API: &str = "https://api.modrinth.com/v2";
const USER_AGENT: &str =
    "PerchClient/1.1.0 (https://github.com/Mylarz/blossom-client-releases/issues)";

// ─── API types ────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModrinthHit {
    #[serde(default)]
    pub license: Option<String>,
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
    #[serde(skip_deserializing)]
    pub project_license: Option<String>,
    pub project_id: String,
    pub status: String,
    pub id: String,
    pub name: String,
    pub version_number: String,
    pub version_type: String,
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

const MAX_MODRINTH_RESPONSE_BYTES: u64 = 16 * 1024 * 1024;
const MAX_SEARCH_QUERY_CHARS: usize = 256;
const MAX_SEARCH_OFFSET: u64 = 10_000;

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
    validate_search_query(&query)?;
    validate_game_version(&game_version)?;
    let loader = validate_loader(&loader)?;
    if offset > MAX_SEARCH_OFFSET {
        return Err("Search offset exceeds the permitted limit".to_string());
    }

    let http = modrinth_client()?;
    let order = ordering.as_deref().unwrap_or("relevance");
    if !matches!(order, "relevance" | "downloads" | "updated" | "newest") {
        return Err("Unsupported sort order".into());
    }
    let mut facets = vec![
        ["project_type:mod".to_string()],
        [format!("versions:{}", game_version)],
        [format!("categories:{}", loader)],
    ];
    if let Some(tag) = category.filter(|s| !s.is_empty()) {
        if tag.len() > 40 || !tag.bytes().all(|c| c.is_ascii_lowercase() || c == b'-') {
            return Err("Unsupported category".into());
        }
        facets.push([format!("categories:{tag}")]);
    }
    let facets = serde_json::json!(facets).to_string();

    let mut url = Url::parse(&format!("{}/search", API)).map_err(|error| error.to_string())?;
    url.query_pairs_mut()
        .append_pair("query", query.trim())
        .append_pair("facets", &facets)
        .append_pair("limit", "20")
        .append_pair("offset", &offset.to_string())
        .append_pair("index", order);

    fetch_api_json(&http, &url, MAX_MODRINTH_RESPONSE_BYTES).await
}

// Player-managed installation only. No caller-supplied URL or installer.
const HOTWIRE: &str = "6CCeZxnF";

#[tauri::command]
pub fn cmd_open_hotwire_page() -> Result<(), String> {
    open::that("https://modrinth.com/mod/irenehotwire/versions").map_err(|e| e.to_string())
}

/// Public catalog fields needed for download eligibility.
#[derive(Deserialize)]
struct Project {
    #[serde(default)]
    license: Option<serde_json::Value>,
    id: String,
    status: String,
    project_type: String,
    client_side: String,
}

impl Project {
    fn allowed(&self, id: &str) -> bool {
        self.id == id
            && self.id != HOTWIRE
            && self.status == "approved"
            && self.project_type == "mod"
            && matches!(self.client_side.as_str(), "required" | "optional")
    }
}

fn primary(v: &ModrinthVersion) -> Option<&ModrinthFile> {
    let preferred = v.files.iter().find(|f| f.primary);
    preferred.or_else(|| v.files.first())
}

fn permitted_build(v: &ModrinthVersion, project: &str, game: &str, loader: &str) -> bool {
    let Some(f) = primary(v) else {
        return false;
    };
    v.project_id == project
        && v.status == "listed"
        && v.game_versions.iter().any(|g| g == game)
        && v.loaders.iter().any(|l| l == loader)
        && (1..=MAX_MOD_DOWNLOAD_BYTES).contains(&f.size)
        && validate_mod_filename(&f.filename).is_ok()
        && validate_download_url(&f.url).is_ok()
        && normalize_sha1(&f.hashes.sha1).is_ok()
        && f.hashes.sha512.len() == 128
        && f.hashes.sha512.bytes().all(|b| b.is_ascii_hexdigit())
}

#[tauri::command]
pub async fn cmd_get_mod_versions(
    project_id: String,
    game_version: String,
    loader: String,
) -> Result<Vec<ModrinthVersion>, String> {
    validate_project_id(&project_id)?;
    if project_id == HOTWIRE || project_id.eq_ignore_ascii_case("irenehotwire") {
        return Err("Install Hotwire yourself from its official Modrinth page.".into());
    }
    validate_game_version(&game_version)?;
    let loader = validate_loader(&loader)?;

    let http = modrinth_client()?;
    if loader != "fabric" {
        return Err("Perch mod downloads require Fabric.".into());
    }
    let endpoint = format!("{API}/project/{project_id}");
    let project_url = Url::parse(&endpoint).map_err(|error| error.to_string())?;
    let project: Project = fetch_api_json(&http, &project_url, MAX_MODRINTH_RESPONSE_BYTES).await?;
    if !project.allowed(&project_id) {
        return Err("Only approved client mods from Modrinth are available.".into());
    }
    let game_versions_json = serde_json::json!([game_version]).to_string();
    let loaders_json = serde_json::json!([loader]).to_string();

    let mut url = Url::parse(&format!("{}/project/{}/version", API, project_id))
        .map_err(|error| error.to_string())?;
    url.query_pairs_mut()
        .append_pair("game_versions", &game_versions_json)
        .append_pair("loaders", &loaders_json);

    let mut builds: Vec<ModrinthVersion> =
        fetch_api_json(&http, &url, MAX_MODRINTH_RESPONSE_BYTES).await?;
    builds.retain(|v| permitted_build(v, &project_id, &game_version, &loader));
    let license = project
        .license
        .as_ref()
        .and_then(|value| value.get("id"))
        .and_then(serde_json::Value::as_str);
    for build in &mut builds {
        build.project_license = license.map(str::to_owned);
    }
    Ok(builds)
}

fn modrinth_client() -> Result<Client, String> {
    Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())
}

static API_RESUME: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
fn cooldown(status: u16, headers: &reqwest::header::HeaderMap) -> Option<u64> {
    let number = |key: &str| headers.get(key)?.to_str().ok()?.parse::<u64>().ok();
    if status == 429 || number("x-ratelimit-remaining") == Some(0) {
        Some(
            number("retry-after")
                .or_else(|| number("x-ratelimit-reset"))
                .unwrap_or(60)
                .clamp(1, 3600),
        )
    } else {
        None
    }
}
#[test]
fn respects_modrinth_cooldowns() {
    let mut headers = reqwest::header::HeaderMap::new();
    assert_eq!(cooldown(200, &headers), None);
    assert_eq!(cooldown(429, &headers), Some(60));
    headers.insert("x-ratelimit-remaining", "0".parse().unwrap());
    headers.insert("x-ratelimit-reset", "12".parse().unwrap());
    assert_eq!(cooldown(200, &headers), Some(12));
    headers.insert("retry-after", "36".parse().unwrap());
    assert_eq!(cooldown(429, &headers), Some(36));
}

async fn fetch_api_json<T: DeserializeOwned>(
    http: &Client,
    url: &Url,
    max_bytes: u64,
) -> Result<T, String> {
    if url.scheme() != "https" || url.host_str() != Some("api.modrinth.com") {
        return Err("Invalid Modrinth API destination".to_string());
    }

    if let Some(remaining) = API_RESUME
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .and_then(|t| t.checked_duration_since(std::time::Instant::now()))
    {
        return Err(format!(
            "Modrinth request limit reached. Retry in {} seconds.",
            remaining.as_secs() + 1
        ));
    }
    let response = http
        .get(url.clone())
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if let Some(seconds) = cooldown(response.status().as_u16(), response.headers()) {
        let mut until = API_RESUME.lock().unwrap_or_else(|e| e.into_inner());
        let next = std::time::Instant::now() + Duration::from_secs(seconds);
        *until = Some(until.map_or(next, |current| current.max(next)));
        if response.status().as_u16() == 429 {
            return Err(format!(
                "Modrinth request limit reached. Retry in {seconds} seconds."
            ));
        }
    }
    if !response.status().is_success()
        || response.url().scheme() != "https"
        || response.url().host_str() != Some("api.modrinth.com")
    {
        return Err(format!("Modrinth API returned HTTP {}", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|length| length > max_bytes)
    {
        return Err("Modrinth API response exceeds the size limit".to_string());
    }

    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| error.to_string())?;
        if (body.len() as u64).saturating_add(chunk.len() as u64) > max_bytes {
            return Err("Modrinth API response exceeds the size limit".to_string());
        }
        body.extend_from_slice(&chunk);
    }

    serde_json::from_slice(&body).map_err(|error| error.to_string())
}

fn validate_search_query(query: &str) -> Result<(), String> {
    if query.chars().count() > MAX_SEARCH_QUERY_CHARS || query.chars().any(char::is_control) {
        return Err("Search query is too long or contains invalid characters".to_string());
    }
    Ok(())
}

fn validate_game_version(version: &str) -> Result<(), String> {
    if version.is_empty()
        || version.len() > 64
        || !version.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '_' | '+')
        })
    {
        return Err("Invalid Minecraft version".to_string());
    }
    Ok(())
}

fn validate_loader(loader: &str) -> Result<String, String> {
    let normalized = loader.to_ascii_lowercase();
    if !matches!(
        normalized.as_str(),
        "fabric" | "forge" | "quilt" | "neoforge" | "vanilla"
    ) {
        return Err("Unsupported mod loader".to_string());
    }
    Ok(normalized)
}

fn validate_project_id(project_id: &str) -> Result<(), String> {
    if project_id.is_empty()
        || project_id.len() > 128
        || !project_id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("Invalid Modrinth project ID".to_string());
    }
    Ok(())
}

const MAX_MOD_DOWNLOAD_BYTES: u64 = 200 * 1024 * 1024;

/// Recheck the public catalog at download time, including dependencies and updates.
/// Never accept a file URL or a verification digest from the webview.
#[tauri::command]
pub async fn cmd_download_mod_file(
    app: AppHandle,
    project_id: String,
    version_id: String,
    game_version: String,
    loader: String,
) -> Result<String, String> {
    validate_project_id(&version_id)?;
    let builds = cmd_get_mod_versions(project_id, game_version, loader).await?;
    let file = builds
        .iter()
        .find(|v| v.id == version_id)
        .and_then(primary)
        .ok_or("This release is no longer available for this profile.")?;
    let url = file.url.clone();
    let filename = file.filename.clone();
    let expected_sha1 = normalize_sha1(&file.hashes.sha1)?;

    let cache_dir = mod_cache_dir(&app).map_err(|error| error.to_string())?;
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|error| error.to_string())?;

    // The final path is derived from the verified hash, never from caller input.
    let dest = cache_dir.join(format!("{expected_sha1}.jar"));
    let cached = dest.clone();
    let hash = expected_sha1.clone();
    let strong = file.hashes.sha512.clone();
    let size = file.size;
    if tokio::task::spawn_blocking(move || {
        crate::assets::verify_cache(&cached, &hash, Some(size), size, Some(&strong))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())?
    {
        let _ = app.emit("mod_download_done", &filename);
        return Ok(dest.to_string_lossy().into_owned());
    }
    tracing::info!("[Modrinth] Downloading {} to cache", filename);
    let _ = app.emit("mod_download_start", &filename);

    let http = Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;

    let response = http
        .get(&url)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() || !is_allowed_modrinth_url(response.url()) {
        return Err("Download resolved to an unapproved host".to_string());
    }
    if response
        .content_length()
        .is_some_and(|length| length != size)
    {
        return Err("Mod size differs from its approved release".to_string());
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
    let mut strong = sha2::Sha512::new();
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

        crate::assets::pace(chunk.len()).await;
        total_bytes = total_bytes.saturating_add(chunk.len() as u64);
        if total_bytes > size {
            drop(temp_file);
            let _ = tokio::fs::remove_file(&temp_path).await;
            return Err("Mod size differs from its approved release".to_string());
        }

        hasher.update(&chunk);
        strong.update(&chunk);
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
    let actual_sha512 = hex::encode(strong.finalize());
    if total_bytes != file.size || !actual_sha512.eq_ignore_ascii_case(&file.hashes.sha512) {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err("Mod size or SHA-512 verification failed".into());
    }
    if actual_sha1 != expected_sha1 {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(format!(
            "SHA-1 mismatch for {}: expected {}, got {}",
            filename, expected_sha1, actual_sha1
        ));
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
    fn download_policy_requires_an_approved_client_mod() {
        let mut p = Project {
            license: None,
            id: "abc".into(),
            status: "approved".into(),
            project_type: "mod".into(),
            client_side: "optional".into(),
        };
        assert!(p.allowed("abc"));
        p.id = HOTWIRE.into();
        assert!(!p.allowed(HOTWIRE));
        p.id = "abc".into();
        assert!(!p.allowed("xyz"));
        for status in ["archived", "private", "unlisted", "withheld", "unknown"] {
            p.status = status.into();
            assert!(!p.allowed("abc"));
        }
        p.status = "approved".into();
        p.client_side = "unsupported".into();
        assert!(!p.allowed("abc"));
    }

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

#[cfg(test)]
mod api_input_validation_tests {
    use super::*;

    #[test]
    fn rejects_oversized_and_control_character_search_queries() {
        assert!(validate_search_query("sodium").is_ok());
        assert!(validate_search_query(&"a".repeat(MAX_SEARCH_QUERY_CHARS + 1)).is_err());
        assert!(validate_search_query("bad\nquery").is_err());
    }

    #[test]
    fn validates_game_versions_and_loaders() {
        assert!(validate_game_version("1.21.4").is_ok());
        assert!(validate_game_version("../outside").is_err());
        assert_eq!(validate_loader("Fabric").unwrap(), "fabric");
        assert!(validate_loader("unknown").is_err());
    }

    #[test]
    fn validates_project_ids_as_single_path_segments() {
        assert!(validate_project_id("A1b2C3d4").is_ok());
        assert!(validate_project_id("some-mod-name").is_ok());
        assert!(validate_project_id("../outside").is_err());
        assert!(validate_project_id("project/versions").is_err());
    }
}
