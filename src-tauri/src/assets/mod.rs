// Asset Download Module — multithreaded, SHA1-verified
use anyhow::Result;
use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Semaphore;

const MOJANG_RESOURCES: &str = "https://resources.download.minecraft.net";
const MAX_CONCURRENT: usize = 16;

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

pub async fn download_assets(
    app: &AppHandle,
    assets_dir: &Path,
    index: &AssetIndex,
) -> Result<()> {
    let http = Arc::new(
        Client::builder()
            .user_agent("BlossomClient/1.0")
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
            let _permit = sem.acquire().await.unwrap();
            let prefix = &hash[..2];
            let file_path = assets_dir.join("objects").join(prefix).join(&hash);

            // Skip if already exists with correct hash
            if file_path.exists() {
                if let Ok(data) = tokio::fs::read(&file_path).await {
                    let mut hasher = Sha1::new();
                    hasher.update(&data);
                    let computed = hex::encode(hasher.finalize());
                    if computed == hash {
                        let n = downloaded.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
                        let _ = app.emit("download_progress", DownloadProgress {
                            downloaded: n,
                            total,
                            file: name.clone(),
                        });
                        return Ok::<(), anyhow::Error>(());
                    }
                }
            }

            // Ensure directory exists
            if let Some(parent) = file_path.parent() {
                tokio::fs::create_dir_all(parent).await?;
            }

            let url = format!("{}/{}/{}", MOJANG_RESOURCES, prefix, hash);
            let response = http.get(&url).send().await?;
            let bytes = response.bytes().await?;

            // Verify hash
            let mut hasher = Sha1::new();
            hasher.update(&bytes);
            let computed = hex::encode(hasher.finalize());
            if computed != hash {
                return Err(anyhow::anyhow!(
                    "Hash mismatch for {}: expected {} got {}",
                    name,
                    hash,
                    computed
                ));
            }

            tokio::fs::write(&file_path, &bytes).await?;

            let n = downloaded.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            let _ = app.emit("download_progress", DownloadProgress {
                downloaded: n,
                total,
                file: name,
            });

            Ok(())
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
        if let Some(hash) = expected_hash {
            let data = tokio::fs::read(dest).await?;
            let mut hasher = Sha1::new();
            hasher.update(&data);
            let computed = hex::encode(hasher.finalize());
            if computed == hash {
                return Ok(());
            }
        } else {
            return Ok(());
        }
    }

    let response = http.get(url).send().await?;
    let bytes = response.bytes().await?;

    if let Some(hash) = expected_hash {
        let mut hasher = Sha1::new();
        hasher.update(&bytes);
        let computed = hex::encode(hasher.finalize());
        if computed != hash {
            return Err(anyhow::anyhow!(
                "Hash mismatch for {}: expected {} got {}",
                url,
                hash,
                computed
            ));
        }
    }

    tokio::fs::write(dest, &bytes).await?;
    Ok(())
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_check_assets(app: AppHandle, version: String) -> Result<bool, String> {
    // Returns true if assets are cached
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let assets_dir = data_dir.join("assets");
    let index_file = assets_dir.join("indexes").join(format!("{}.json", version));
    Ok(index_file.exists())
}
