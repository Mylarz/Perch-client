// Asset Download Module — multithreaded, SHA1-verified, with retries
use anyhow::Result;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Semaphore;

const MOJANG_RESOURCES: &str = "https://resources.download.minecraft.net";
const MAX_CONCURRENT: usize = 16;
const MAX_ATTEMPTS: u32 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetObject {
    pub hash: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetIndex {
    pub objects: std::collections::HashMap<String, AssetObject>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DownloadProgress {
    pub downloaded: u64,
    pub total: u64,
    pub file: String,
}

fn sha1_hex(data: &[u8]) -> String {
    let mut hasher = Sha1::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

/// GET with status check and up to 3 attempts (short backoff), so one dropped connection
/// doesn't abort a whole launch.
async fn fetch_with_retry(http: &Client, url: &str) -> Result<Vec<u8>> {
    let mut last_err: Option<anyhow::Error> = None;
    for attempt in 0..MAX_ATTEMPTS {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(500 * (1u64 << attempt))).await;
        }
        match http.get(url).send().await.and_then(|r| r.error_for_status()) {
            Ok(resp) => match resp.bytes().await {
                Ok(b) => return Ok(b.to_vec()),
                Err(e) => last_err = Some(anyhow::Error::from(e)),
            },
            Err(e) => last_err = Some(anyhow::Error::from(e)),
        }
    }
    Err(last_err.unwrap_or_else(|| anyhow::anyhow!("download failed: {}", url)))
}

/// Write to `<dest>.part`, then rename, so a crash never leaves a half-written file under its real name.
async fn write_atomic(dest: &Path, bytes: &[u8]) -> Result<()> {
    let mut tmp = dest.as_os_str().to_owned();
    tmp.push(".part");
    let tmp = std::path::PathBuf::from(tmp);
    tokio::fs::write(&tmp, bytes).await?;
    tokio::fs::rename(&tmp, dest).await?;
    Ok(())
}

/// One asset: skip if present with the right size, else download (with retries) and verify the hash.
async fn fetch_asset(
    http: &Client,
    assets_dir: &Path,
    name: &str,
    hash: &str,
    size: u64,
) -> Result<()> {
    if hash.len() < 2 || !hash.is_ascii() {
        return Err(anyhow::anyhow!("Bad asset hash for {}", name));
    }
    let prefix = &hash[..2];
    let file_path = assets_dir.join("objects").join(prefix).join(hash);

    // Already there with the expected size? Skip. (Comparing sizes instead of re-hashing
    // thousands of files on every launch keeps startup fast; files are written atomically.)
    if let Ok(meta) = tokio::fs::metadata(&file_path).await {
        if meta.len() == size {
            return Ok(());
        }
    }

    if let Some(parent) = file_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let url = format!("{}/{}/{}", MOJANG_RESOURCES, prefix, hash);
    let bytes = fetch_with_retry(http, &url).await?;

    let computed = sha1_hex(&bytes);
    if !computed.eq_ignore_ascii_case(hash) {
        return Err(anyhow::anyhow!(
            "Hash mismatch for {}: expected {} got {}",
            name,
            hash,
            computed
        ));
    }

    write_atomic(&file_path, &bytes).await
}

pub async fn download_assets(
    app: &AppHandle,
    assets_dir: &Path,
    index: &AssetIndex,
) -> Result<()> {
    let http = Arc::new(
        Client::builder()
            .user_agent("PerchClient/1.0")
            .timeout(Duration::from_secs(60))
            .build()?,
    );
    let semaphore = Arc::new(Semaphore::new(MAX_CONCURRENT));
    let total = index.objects.len() as u64;
    let downloaded = Arc::new(std::sync::atomic::AtomicU64::new(0));

    let mut handles = Vec::new();

    for (name, obj) in &index.objects {
        let http = http.clone();
        let sem = semaphore.clone();
        let assets_dir = assets_dir.to_path_buf();
        let hash = obj.hash.clone();
        let size = obj.size;
        let name = name.clone();
        let app = app.clone();
        let downloaded = downloaded.clone();

        let handle = tokio::spawn(async move {
            let _permit = sem
                .acquire()
                .await
                .map_err(|e| anyhow::anyhow!("download queue closed: {}", e))?;

            fetch_asset(&http, &assets_dir, &name, &hash, size).await?;

            let n = downloaded.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            let _ = app.emit("download_progress", DownloadProgress {
                downloaded: n,
                total,
                file: name,
            });
            Ok::<(), anyhow::Error>(())
        });

        handles.push(handle);
    }

    for handle in handles {
        handle.await??;
    }

    Ok(())
}

pub async fn download_file_with_hash(
    http: &Client,
    url: &str,
    dest: &Path,
    expected_hash: Option<&str>,
) -> Result<()> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    // Check cache
    if dest.exists() {
        match expected_hash {
            Some(hash) => {
                let data = tokio::fs::read(dest).await?;
                if sha1_hex(&data).eq_ignore_ascii_case(hash) {
                    return Ok(());
                }
            }
            None => {
                // No hash to compare: accept any non-empty existing file
                if tokio::fs::metadata(dest).await.map(|m| m.len() > 0).unwrap_or(false) {
                    return Ok(());
                }
            }
        }
    }

    let bytes = fetch_with_retry(http, url).await?;

    if let Some(hash) = expected_hash {
        let computed = sha1_hex(&bytes);
        if !computed.eq_ignore_ascii_case(hash) {
            return Err(anyhow::anyhow!(
                "Hash mismatch for {}: expected {} got {}",
                url,
                hash,
                computed
            ));
        }
    }

    write_atomic(dest, &bytes).await?;
    Ok(())
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_check_assets(app: AppHandle, version: String) -> Result<bool, String> {
    // Returns true if assets are cached
    let bad = version.is_empty()
        || version.contains("..")
        || version.chars().any(|c: char| c == '/' || c == '\\' || c == ':');
    if bad {
        return Err("Invalid version".to_string());
    }
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let assets_dir = data_dir.join("assets");
    let index_file = assets_dir.join("indexes").join(format!("{}.json", version));
    Ok(index_file.exists())
}
