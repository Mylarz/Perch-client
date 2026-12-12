// Asset Download Module — bounded, SHA1-verified downloads.
use anyhow::{ensure, Context, Result};
use futures_util::StreamExt;
use reqwest::{Client, Response, Url};
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;
use tokio::sync::Semaphore;

const MOJANG_RESOURCES: &str = "https://resources.download.minecraft.net";
const MAX_CONCURRENT: usize = 4;
const MAX_ASSET_BYTES: u64 = 64 * 1024 * 1024;
const MAX_GENERIC_DOWNLOAD_BYTES: u64 = 512 * 1024 * 1024;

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

fn valid_sha1(value: &str) -> bool {
    value.len() == 40 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn build_http_client() -> Result<Client> {
    Ok(Client::builder()
        .user_agent("PerchClient/1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::none())
        .build()?)
}

async fn write_bounded_response(
    response: Response,
    dest: &Path,
    expected_hash: Option<&str>,
    expected_size: Option<u64>,
    max_bytes: u64,
) -> Result<()> {
    let parent = dest
        .parent()
        .context("Download destination has no parent")?;
    tokio::fs::create_dir_all(parent).await?;

    if let Some(size) = expected_size {
        ensure!(
            size <= max_bytes,
            "Expected download exceeds the size limit"
        );
    }

    let temp_path = dest.with_extension(format!("{}.part", uuid::Uuid::new_v4()));
    let result: Result<()> = async {
        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .await?;
        let mut stream = response.bytes_stream();
        let mut written = 0u64;
        let mut hasher = Sha1::new();

        while let Some(chunk) = stream.next().await {
            let chunk = chunk.context("Download stream failed")?;
            written = written
                .checked_add(chunk.len() as u64)
                .context("Download size overflow")?;
            ensure!(written <= max_bytes, "Download exceeds the size limit");
            if let Some(size) = expected_size {
                ensure!(written <= size, "Download exceeds the manifest size");
            }
            hasher.update(&chunk);
            file.write_all(&chunk).await?;
        }

        ensure!(
            expected_size.map_or(true, |size| written == size),
            "Downloaded size does not match the manifest"
        );

        if let Some(expected) = expected_hash {
            ensure!(valid_sha1(expected), "Invalid SHA-1 digest");
            let actual = hex::encode(hasher.finalize());
            ensure!(
                actual.eq_ignore_ascii_case(expected),
                "Downloaded file failed SHA-1 verification"
            );
        }

        file.flush().await?;
        file.sync_all().await?;
        drop(file);

        // Windows does not replace an existing destination with rename.
        if tokio::fs::try_exists(dest).await? {
            tokio::fs::remove_file(dest).await?;
        }
        tokio::fs::rename(&temp_path, dest).await?;
        Ok(())
    }
    .await;

    if result.is_err() {
        let _ = tokio::fs::remove_file(&temp_path).await;
    }
    result
}

pub async fn download_assets(app: &AppHandle, assets_dir: &Path, index: &AssetIndex) -> Result<()> {
    let http = Arc::new(build_http_client()?);
    let semaphore = Arc::new(Semaphore::new(MAX_CONCURRENT));
    let total = index.objects.len() as u64;
    let downloaded = Arc::new(std::sync::atomic::AtomicU64::new(0));
    let mut handles = Vec::new();

    for (name, obj) in &index.objects {
        ensure!(
            valid_sha1(&obj.hash),
            "Asset manifest contains an invalid SHA-1 digest"
        );
        ensure!(
            obj.size <= MAX_ASSET_BYTES,
            "Asset manifest entry exceeds the size limit"
        );

        let http = http.clone();
        let sem = semaphore.clone();
        let assets_dir = assets_dir.to_path_buf();
        let hash = obj.hash.to_ascii_lowercase();
        let size = obj.size;
        let name = name.clone();
        let app = app.clone();
        let downloaded = downloaded.clone();

        let handle = tokio::spawn(async move {
            let _permit = sem
                .acquire()
                .await
                .context("Asset download semaphore closed")?;
            let prefix = &hash[..2];
            let file_path = assets_dir.join("objects").join(prefix).join(&hash);

            if let Ok(metadata) = tokio::fs::metadata(&file_path).await {
                if metadata.is_file() && metadata.len() == size && size <= MAX_ASSET_BYTES {
                    if let Ok(data) = tokio::fs::read(&file_path).await {
                        let mut hasher = Sha1::new();
                        hasher.update(&data);
                        if hex::encode(hasher.finalize()) == hash {
                            let n =
                                downloaded.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
                            let _ = app.emit(
                                "download_progress",
                                DownloadProgress {
                                    downloaded: n,
                                    total,
                                    file: name.clone(),
                                },
                            );
                            return Ok::<(), anyhow::Error>(());
                        }
                    }
                }
            }

            let url = format!("{}/{}/{}", MOJANG_RESOURCES, prefix, hash);
            let response = http.get(&url).send().await?.error_for_status()?;
            if let Some(length) = response.content_length() {
                ensure!(
                    length == size,
                    "Asset response length does not match the manifest"
                );
            }
            write_bounded_response(
                response,
                &file_path,
                Some(&hash),
                Some(size),
                MAX_ASSET_BYTES,
            )
            .await?;

            let n = downloaded.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            let _ = app.emit(
                "download_progress",
                DownloadProgress {
                    downloaded: n,
                    total,
                    file: name,
                },
            );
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
    let requested = Url::parse(url).context("Invalid download URL")?;
    ensure!(requested.scheme() == "https", "Downloads must use HTTPS");

    if let Some(hash) = expected_hash {
        ensure!(valid_sha1(hash), "Invalid expected SHA-1 digest");
    }

    if let Ok(metadata) = tokio::fs::metadata(dest).await {
        if metadata.is_file() && metadata.len() <= MAX_GENERIC_DOWNLOAD_BYTES {
            if let Some(hash) = expected_hash {
                if let Ok(data) = tokio::fs::read(dest).await {
                    let mut hasher = Sha1::new();
                    hasher.update(&data);
                    if hex::encode(hasher.finalize()).eq_ignore_ascii_case(hash) {
                        return Ok(());
                    }
                }
            } else {
                return Ok(());
            }
        }
    }

    let response = http.get(url).send().await?.error_for_status()?;
    ensure!(
        response.url().scheme() == "https" && response.url().host_str() == requested.host_str(),
        "Download redirected to an untrusted origin"
    );
    if let Some(length) = response.content_length() {
        ensure!(
            length <= MAX_GENERIC_DOWNLOAD_BYTES,
            "Download exceeds the size limit"
        );
    }

    write_bounded_response(
        response,
        dest,
        expected_hash,
        None,
        MAX_GENERIC_DOWNLOAD_BYTES,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha1_validation_rejects_malformed_hashes() {
        assert!(valid_sha1("0123456789abcdef0123456789abcdef01234567"));
        assert!(!valid_sha1("a"));
        assert!(!valid_sha1("g123456789abcdef0123456789abcdef01234567"));
    }
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_check_assets(app: AppHandle, version: String) -> Result<bool, String> {
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let assets_dir = data_dir.join("assets");
    let index_file = assets_dir.join("indexes").join(format!("{}.json", version));
    Ok(index_file.exists())
}
