// Asset Download Module — bounded, atomic, SHA1-verified downloads
use anyhow::{bail, Result};
use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::path::Path;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

const MOJANG_RESOURCES: &str = "https://resources.download.minecraft.net";
const MAX_CONCURRENT: usize = 16;
const MAX_ASSET_BYTES: u64 = 100 * 1024 * 1024;
const MAX_GENERIC_DOWNLOAD_BYTES: u64 = 512 * 1024 * 1024;
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(120);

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

pub async fn download_assets(app: &AppHandle, assets_dir: &Path, index: &AssetIndex) -> Result<()> {
    let http = Client::builder()
        .user_agent("PerchClient/1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(DOWNLOAD_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    let mut objects = std::collections::HashMap::new();
    for (name, object) in &index.objects {
        let hash = normalize_sha1(&object.hash)?;
        if object.size > MAX_ASSET_BYTES {
            bail!("Asset {} exceeds the 100 MiB size limit", name);
        }
        if let Some((_, size)) = objects.insert(hash, (name, object.size)) {
            if size != object.size {
                bail!("Conflicting sizes for the same asset");
            }
        }
    }

    let total = objects.len() as u64;
    let mut downloaded = 0;
    let mut last_update = std::time::Instant::now();
    let root = assets_dir.join("objects");
    let requests = objects.into_iter().map(|(hash, (name, size))| {
        let http = &http;
        let root = &root;
        async move {
            let prefix = &hash[..2];
            let path = root.join(prefix).join(&hash);
            let url = format!("{MOJANG_RESOURCES}/{prefix}/{hash}");
            download_to_file(http, &url, &path, Some(size), Some(&hash), MAX_ASSET_BYTES).await?;
            Ok(name)
        }
    });
    run_downloads(requests, MAX_CONCURRENT, |name| {
        downloaded += 1;
        if downloaded == total || last_update.elapsed() >= Duration::from_millis(100) {
            let progress = DownloadProgress {
                downloaded,
                total,
                file: name.clone(),
            };
            let _ = app.emit("download_progress", progress);
            last_update = std::time::Instant::now();
        }
    })
    .await
}

// Refill individual slots immediately. On failure, stop admitting work but let
// active downloads finish their atomic writes and temporary-file cleanup.
pub(crate) async fn run_downloads<T, F>(
    mut requests: impl Iterator<Item = F>,
    limit: usize,
    mut completed: impl FnMut(T),
) -> Result<()>
where
    F: std::future::Future<Output = Result<T>>,
{
    let mut active = futures_util::stream::FuturesUnordered::new();
    active.extend(requests.by_ref().take(limit.max(1)));
    while let Some(result) = active.next().await {
        match result {
            Ok(value) => completed(value),
            Err(error) => {
                while active.next().await.is_some() {}
                return Err(error);
            }
        }
        if let Some(request) = requests.next() {
            active.push(request);
        }
    }
    Ok(())
}

pub async fn download_file_with_hash(
    http: &Client,
    url: &str,
    dest: &Path,
    expected_hash: Option<&str>,
) -> Result<()> {
    let normalized_hash = expected_hash.map(normalize_sha1).transpose()?;
    download_to_file(
        http,
        url,
        dest,
        None,
        normalized_hash.as_deref(),
        MAX_GENERIC_DOWNLOAD_BYTES,
    )
    .await
}

async fn download_to_file(
    http: &Client,
    url: &str,
    dest: &Path,
    expected_size: Option<u64>,
    expected_hash: Option<&str>,
    max_size: u64,
) -> Result<()> {
    validate_https_url(url)?;
    if expected_size.is_some_and(|size| size > max_size) {
        bail!("Download exceeds the configured size limit");
    }

    if let Some(hash) = expected_hash {
        if cached_file_matches(dest, hash, expected_size, max_size).await? {
            return Ok(());
        }
    }

    let parent = dest
        .parent()
        .ok_or_else(|| anyhow::anyhow!("Download path has no parent"))?;
    tokio::fs::create_dir_all(parent).await?;
    let temp_path = parent.join(format!(".download-{}.tmp", uuid::Uuid::new_v4()));

    let operation = async {
        let response = http.get(url).send().await?.error_for_status()?;
        if !response.status().is_success() {
            bail!("Download returned HTTP {}", response.status());
        }
        validate_https_url(response.url().as_str())?;

        if response
            .content_length()
            .is_some_and(|length| length > max_size)
        {
            bail!("Download exceeds the configured size limit");
        }
        if let (Some(expected), Some(actual)) = (expected_size, response.content_length()) {
            if expected != actual {
                bail!(
                    "Download size mismatch: expected {}, response declares {}",
                    expected,
                    actual
                );
            }
        }

        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .await?;

        let mut stream = response.bytes_stream();
        let mut hasher = Sha1::new();
        let mut total_bytes = 0u64;

        while let Some(chunk_result) = stream.next().await {
            let chunk = chunk_result?;
            total_bytes = total_bytes.saturating_add(chunk.len() as u64);
            if total_bytes > max_size || expected_size.is_some_and(|size| total_bytes > size) {
                bail!("Download exceeded its permitted size");
            }
            hasher.update(&chunk);
            file.write_all(&chunk).await?;
        }

        if let Some(expected) = expected_size {
            if total_bytes != expected {
                bail!(
                    "Download size mismatch: expected {} bytes, received {}",
                    expected,
                    total_bytes
                );
            }
        }

        let actual_hash = hex::encode(hasher.finalize());
        if let Some(expected) = expected_hash {
            if actual_hash != expected {
                bail!(
                    "SHA-1 mismatch: expected {}, received {}",
                    expected,
                    actual_hash
                );
            }
        }

        file.sync_all().await?;
        drop(file);

        tokio::fs::rename(&temp_path, dest).await?;
        Ok::<(), anyhow::Error>(())
    };

    match tokio::time::timeout(DOWNLOAD_TIMEOUT, operation).await {
        Ok(Ok(())) => Ok(()),
        Ok(Err(error)) => {
            let _ = tokio::fs::remove_file(&temp_path).await;
            Err(error)
        }
        Err(_) => {
            let _ = tokio::fs::remove_file(&temp_path).await;
            bail!("Download timed out");
        }
    }
}

async fn cached_file_matches(
    path: &Path,
    expected_hash: &str,
    expected_size: Option<u64>,
    max_size: u64,
) -> Result<bool> {
    // One blocking task per file, including hashing, rather than a pool hop
    // for every metadata lookup, open and read on the async runtime.
    let path = path.to_owned();
    let hash = expected_hash.to_owned();
    tokio::task::spawn_blocking(move || verify_cache(&path, &hash, expected_size, max_size, None))
        .await?
}

pub(crate) fn verify_cache(
    path: &Path,
    expected_hash: &str,
    expected_size: Option<u64>,
    max_size: u64,
    sha512: Option<&str>,
) -> Result<bool> {
    use std::io::Read;

    let metadata = match std::fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error.into()),
    };

    if !metadata.file_type().is_file()
        || expected_size.is_some_and(|size| metadata.len() != size)
        || metadata.len() > max_size
    {
        return Ok(false);
    }

    let file = std::fs::File::open(path)?;
    let mut reader = file.take(max_size + 1);
    let mut buffer = [0; 65536];
    let mut strong = sha512.map(|_| sha2::Sha512::new());
    let mut hasher = Sha1::new();
    loop {
        let count = reader.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
        if let Some(h) = &mut strong {
            h.update(&buffer[..count]);
        }
    }
    if reader.limit() == 0 || max_size + 1 - reader.limit() != metadata.len() {
        return Ok(false);
    }
    if let (Some(h), Some(expected)) = (strong, sha512) {
        if !hex::encode(h.finalize()).eq_ignore_ascii_case(expected) {
            return Ok(false);
        }
    }
    Ok(hex::encode(hasher.finalize()) == expected_hash)
}

pub(crate) fn is_allowed_download_host(url: &url::Url) -> bool {
    const ALLOWED_HOSTS: &[&str] = &[
        "libraries.minecraft.net",
        "launcher.mojang.com",
        "launchermeta.mojang.com",
        "piston-meta.mojang.com",
        "piston-data.mojang.com",
        "resources.download.minecraft.net",
        "cdn.modrinth.com",
        "meta.fabricmc.net",
        "maven.fabricmc.net",
        "maven.minecraftforge.net",
        "files.minecraftforge.net",
        "maven.neoforged.net",
        "maven.quiltmc.org",
        "meta.quiltmc.org",
        "repo.maven.apache.org",
        "repo1.maven.org",
        "repo.spongepowered.org",
        "maven.legacyfabric.net",
        "maven.ornithemc.net",
    ];
    url.host_str()
        .is_some_and(|host| ALLOWED_HOSTS.contains(&host))
}

fn validate_https_url(value: &str) -> Result<()> {
    let url = url::Url::parse(value)?;
    if url.scheme() != "https"
        || !is_allowed_download_host(&url)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port_or_known_default() != Some(443)
    {
        bail!("Download URL is not an approved HTTPS origin");
    }
    Ok(())
}

fn normalize_sha1(value: &str) -> Result<String> {
    if value.len() != 40 || !value.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        bail!("Invalid SHA-1 hash in asset metadata");
    }
    Ok(value.to_ascii_lowercase())
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_check_assets(app: AppHandle, version: String) -> Result<bool, String> {
    if version.is_empty()
        || version.len() > 128
        || !version
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+'))
    {
        return Err("Invalid asset index version".to_string());
    }
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let assets_dir = data_dir.join("assets");
    let index_file = assets_dir.join("indexes").join(format!("{}.json", version));
    Ok(index_file.exists())
}

#[cfg(test)]
mod download_validation_tests {
    use super::*;

    #[test]
    fn cached_mod_requires_size_and_both_hashes() {
        let path = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::write(&path, b"abc").unwrap();
        let short = hex::encode(Sha1::digest(b"abc"));
        let strong = hex::encode(sha2::Sha512::digest(b"abc"));
        let valid = |sha1: &str, sha512: &str, size| {
            verify_cache(&path, sha1, Some(size), size, Some(sha512)).unwrap()
        };
        assert!(valid(&short, &strong, 3));
        assert!(!valid(&short, "bad", 3));
        assert!(!valid("bad", &strong, 3));
        assert!(!valid(&short, &strong, 4));
        std::fs::write(&path, b"xyz").unwrap();
        assert!(!valid(&short, &strong, 3));
        std::fs::remove_file(path).unwrap();
    }

    #[tokio::test]
    async fn cache_without_known_size_still_requires_matching_hash() {
        let path = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        tokio::fs::write(&path, b"abc").await.unwrap();
        let hash = "a9993e364706816aba3e25717850c26c9cd0d89d";
        assert!(cached_file_matches(&path, hash, None, 3).await.unwrap());
        assert!(!cached_file_matches(&path, hash, Some(2), 3).await.unwrap());
        tokio::fs::write(&path, b"xyz").await.unwrap();
        assert!(!cached_file_matches(&path, hash, None, 3).await.unwrap());
        tokio::fs::remove_file(path).await.unwrap();
    }

    #[tokio::test]
    async fn rolling_queue_refills_before_slowest_request_finishes() {
        let (send, receive) = tokio::sync::oneshot::channel();
        let mut gate = Some(receive);
        let mut release = Some(send);
        let requests = (0..=MAX_CONCURRENT).map(|i| {
            let wait = if i == 0 { gate.take() } else { None };
            async move {
                if let Some(wait) = wait {
                    wait.await?;
                }
                Ok(i)
            }
        });
        let mut done = Vec::new();
        let run = run_downloads(requests, MAX_CONCURRENT, |i| {
            done.push(i);
            if i == MAX_CONCURRENT {
                release.take().unwrap().send(()).unwrap();
            }
        });
        tokio::time::timeout(Duration::from_secs(3), run)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(done.len(), MAX_CONCURRENT + 1);
        assert_eq!(done.last(), Some(&0));
    }

    #[tokio::test]
    async fn failure_drains_active_writes_and_stops_admission() {
        let finished = std::sync::atomic::AtomicUsize::new(0);
        let counter = &finished;
        let requests = (0..100).map(|i| async move {
            if i == 0 {
                bail!("first transfer failed");
            }
            tokio::task::yield_now().await;
            counter.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            Ok(())
        });
        assert!(run_downloads(requests, MAX_CONCURRENT, |_| {})
            .await
            .is_err());
        let count = finished.load(std::sync::atomic::Ordering::Relaxed);
        assert_eq!(count, MAX_CONCURRENT - 1);
    }

    #[test]
    fn rejects_malformed_sha1_before_prefix_slicing() {
        assert!(normalize_sha1("0").is_err());
        assert!(normalize_sha1("xyzxyzxyzxyzxyzxyzxyzxyzxyzxyzxyzxyzxyzx").is_err());
        assert!(normalize_sha1("0123456789abcdef0123456789abcdef01234567").is_ok());
    }

    #[test]
    fn requires_https_download_urls() {
        assert!(validate_https_url("https://resources.download.minecraft.net/aa/hash").is_ok());
        assert!(validate_https_url("https://libraries.minecraft.net/net/example/file.jar").is_ok());
        assert!(validate_https_url("https://cdn.modrinth.com/data/example/file.jar").is_ok());
        assert!(validate_https_url("https://127.0.0.1/private").is_err());
        assert!(validate_https_url("https://evil.example/file.jar").is_err());
        assert!(validate_https_url("http://resources.download.minecraft.net/aa/hash").is_err());
        assert!(validate_https_url("file:///C:/Windows/win.ini").is_err());
        assert!(validate_https_url("https://user:pass@example.com/file").is_err());
    }
}
