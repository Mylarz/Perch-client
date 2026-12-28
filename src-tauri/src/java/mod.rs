// Java Auto-detect and Auto-download Module
use anyhow::{anyhow, Result};
use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::AppHandle;
use tauri::Manager;
use tokio::io::AsyncWriteExt;

const ADOPTIUM_API: &str = "https://api.adoptium.net/v3/assets/latest";
const MAX_JAVA_ARCHIVE_BYTES: u64 = 512 * 1024 * 1024;
const MAX_ADOPTIUM_METADATA_BYTES: u64 = 8 * 1024 * 1024;
const JAVA_PROBE_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JavaInstall {
    pub path: String,
    pub version: String,
    pub vendor: String,
}

#[derive(Debug, Deserialize)]
struct AdoptiumRelease {
    binary: AdoptiumBinary,
    version: AdoptiumVersion,
}

#[derive(Debug, Deserialize)]
struct AdoptiumBinary {
    package: AdoptiumPackage,
}

#[derive(Debug, Deserialize)]
struct AdoptiumPackage {
    link: String,
    name: String,
    size: u64,
    checksum: Option<String>,
}

#[derive(Debug, Deserialize)]
struct AdoptiumVersion {
    semver: String,
}

pub(crate) fn background_command(program: impl AsRef<std::ffi::OsStr>) -> tokio::process::Command {
    let command = tokio::process::Command::new(program);
    #[cfg(windows)]
    let mut command = command;
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    command
}

pub async fn detect_java() -> Vec<JavaInstall> {
    scan_java(None).await
}

pub(crate) async fn scan_java(required: Option<u8>) -> Vec<JavaInstall> {
    let matches =
        |version: &str| required.is_some() && crate::launcher::java_major(version) == required;
    let mut installs = Vec::new();

    // Check PATH. A broken or malicious java shim must not hang the launcher.
    for candidate in &["java", "javaw"] {
        let mut probe_command = background_command(candidate);
        probe_command.kill_on_drop(true).arg("-version");
        if let Ok(Ok(output)) =
            tokio::time::timeout(JAVA_PROBE_TIMEOUT, probe_command.output()).await
        {
            if output.status.success() {
                let text = format!(
                    "{}\n{}",
                    String::from_utf8_lossy(&output.stderr),
                    String::from_utf8_lossy(&output.stdout)
                );
                if let Some(version) = parse_java_version(&text) {
                    if let Ok(path) = which_java(candidate).await {
                        let found = matches(&version);
                        installs.push(JavaInstall {
                            path,
                            version,
                            vendor: "System".to_string(),
                        });
                        if found {
                            return installs;
                        }
                    }
                }
            }
        }
    }

    // Check common install locations on Windows.
    #[cfg(target_os = "windows")]
    {
        let locations = [
            r"C:\Program Files\Java",
            r"C:\Program Files\Eclipse Adoptium",
            r"C:\Program Files\Microsoft",
            r"C:\Program Files\BellSoft",
        ];
        for location in &locations {
            if let Ok(mut entries) = tokio::fs::read_dir(location).await {
                while let Ok(Some(entry)) = entries.next_entry().await {
                    let java_exe = entry.path().join("bin").join("java.exe");
                    if java_exe.is_file()
                        && !installs
                            .iter()
                            .any(|j| j.path.eq_ignore_ascii_case(&java_exe.to_string_lossy()))
                    {
                        let mut probe_command = background_command(&java_exe);
                        probe_command.kill_on_drop(true).arg("-version");
                        if let Ok(Ok(output)) =
                            tokio::time::timeout(JAVA_PROBE_TIMEOUT, probe_command.output()).await
                        {
                            if output.status.success() {
                                let text = format!(
                                    "{}\n{}",
                                    String::from_utf8_lossy(&output.stderr),
                                    String::from_utf8_lossy(&output.stdout)
                                );
                                if let Some(version) = parse_java_version(&text) {
                                    let found = matches(&version);
                                    installs.push(JavaInstall {
                                        path: java_exe.to_string_lossy().to_string(),
                                        version,
                                        vendor: "Installed".to_string(),
                                    });
                                    if found {
                                        return installs;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    installs.dedup_by_key(|install| install.path.clone());
    installs
}

pub(crate) fn parse_java_version(text: &str) -> Option<String> {
    text.lines().find_map(|line| {
        let line = line.trim();
        let rest = line
            .strip_prefix("openjdk version ")
            .or_else(|| line.strip_prefix("java version "))?;
        let version = rest.strip_prefix('"')?.split_once('"')?.0;
        version
            .as_bytes()
            .first()?
            .is_ascii_digit()
            .then(|| version.to_owned())
    })
}

async fn which_java(cmd: &str) -> Result<String> {
    #[cfg(target_os = "windows")]
    let mut command = background_command("where");
    #[cfg(not(target_os = "windows"))]
    let mut command = background_command("which");

    let output = tokio::time::timeout(
        JAVA_PROBE_TIMEOUT,
        command.kill_on_drop(true).arg(cmd).output(),
    )
    .await
    .map_err(|_| anyhow!("Timed out while locating Java"))??;
    if !output.status.success() {
        return Err(anyhow!("Java executable was not found"));
    }

    let path = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if path.is_empty() {
        return Err(anyhow!("Java executable path is empty"));
    }
    Ok(path)
}

pub async fn download_java(app: &AppHandle, version: u8) -> Result<String> {
    #[cfg(not(all(target_os = "windows", target_arch = "x86_64")))]
    {
        let _ = (app, version);
        return Err(anyhow!(
            "Automatic Java download currently supports Windows x64 only"
        ));
    }

    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    {
        if !matches!(version, 8 | 17 | 21 | 25) {
            return Err(anyhow!("Unsupported Java feature version: {}", version));
        }

        let api_url = format!(
            "{}/{}/hotspot?os=windows&architecture=x64&image_type=jdk&jvm_impl=hotspot&vendor=eclipse",
            ADOPTIUM_API,
            version
        );

        let http = Client::builder()
            .user_agent("PerchClient/1.1.0")
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(180))
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                if attempt.previous().len() >= 5 {
                    return attempt.error("too many Adoptium redirects");
                }
                if is_allowed_adoptium_host(attempt.url()) {
                    attempt.follow()
                } else {
                    attempt.error("redirect target is not an approved Adoptium download host")
                }
            }))
            .build()?;

        let metadata_response = http.get(&api_url).send().await?.error_for_status()?;
        if !metadata_response.status().is_success()
            || metadata_response.url().host_str() != Some("api.adoptium.net")
        {
            return Err(anyhow!("Adoptium returned an unexpected metadata response"));
        }
        let metadata =
            read_bounded_response(metadata_response, MAX_ADOPTIUM_METADATA_BYTES).await?;
        let releases: Vec<AdoptiumRelease> = serde_json::from_slice(&metadata)?;
        let release = releases
            .first()
            .ok_or_else(|| anyhow!("No Java releases found"))?;
        let release_major = release
            .version
            .semver
            .split('.')
            .next()
            .ok_or_else(|| anyhow!("Adoptium returned an invalid Java version"))?
            .parse::<u8>()?;
        if release_major != version {
            return Err(anyhow!(
                "Adoptium returned Java {}, expected Java {}",
                release_major,
                version
            ));
        }
        let package = &release.binary.package;

        validate_archive_name(&package.name)?;
        if package.size == 0 || package.size > MAX_JAVA_ARCHIVE_BYTES {
            return Err(anyhow!(
                "Adoptium archive size is outside the permitted limit"
            ));
        }
        let checksum = normalize_sha256(
            package
                .checksum
                .as_deref()
                .ok_or_else(|| anyhow!("Adoptium did not provide a SHA-256 checksum"))?,
        )?;
        let package_url = validate_package_link(&package.link)?;

        let java_root = app.path().app_data_dir()?.join("java");
        tokio::fs::create_dir_all(&java_root).await?;
        let java_dir = java_root.join(format!("jdk-{}", version));
        let staging_dir = java_root.join(format!(".jdk-{}-{}.tmp", version, uuid::Uuid::new_v4()));
        tokio::fs::create_dir_all(&staging_dir).await?;

        let result = async {
            let archive_path = staging_dir.join(&package.name);
            let extract_dir = staging_dir.join("extracted");
            tokio::fs::create_dir_all(&extract_dir).await?;

            download_verified_archive(
                &http,
                package_url.as_str(),
                &archive_path,
                package.size,
                &checksum,
            )
            .await?;

            const SAFE_EXTRACT_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Path]::GetFullPath($env:PERCH_JAVA_ARCHIVE)
$destination = [IO.Path]::GetFullPath($env:PERCH_JAVA_DESTINATION)
$prefix = $destination.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($entry in $zip.Entries) {
        $target = [IO.Path]::GetFullPath([IO.Path]::Combine($destination, $entry.FullName))
        if (-not ($target.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or $target -eq $destination)) {
            throw 'Unsafe archive entry path'
        }
        $mode = ($entry.ExternalAttributes -shr 16) -band 0xF000
        if ($mode -eq 0xA000) {
            throw 'Archive symlinks are not allowed'
        }
    }
} finally {
    $zip.Dispose()
}
Expand-Archive -LiteralPath $archive -DestinationPath $destination -Force
"#;

            let status = background_command("powershell.exe")
                .args(["-NoProfile", "-NonInteractive", "-Command", SAFE_EXTRACT_SCRIPT])
                .env("PERCH_JAVA_ARCHIVE", &archive_path)
                .env("PERCH_JAVA_DESTINATION", &extract_dir)
                .status()
                .await?;
            if !status.success() {
                return Err(anyhow!("Java archive extraction failed"));
            }

            let mut java_candidate: Option<PathBuf> = None;
            let mut entries = tokio::fs::read_dir(&extract_dir).await?;
            while let Some(entry) = entries.next_entry().await? {
                let candidate = entry.path().join("bin").join("java.exe");
                if tokio::fs::metadata(&candidate).await.is_ok_and(|metadata| metadata.is_file()) {
                    if java_candidate.is_some() {
                        return Err(anyhow!("Java archive contains multiple JDK roots"));
                    }
                    java_candidate = Some(candidate);
                }
            }

            let java_exe = java_candidate.ok_or_else(|| anyhow!("Java extraction failed: java.exe not found"))?;
            let jdk_root = java_exe
                .parent()
                .and_then(Path::parent)
                .ok_or_else(|| anyhow!("Invalid extracted JDK directory"))?;

            if tokio::fs::symlink_metadata(&java_dir).await.is_ok() {
                let metadata = tokio::fs::symlink_metadata(&java_dir).await?;
                if metadata.file_type().is_symlink() || metadata.is_file() {
                    tokio::fs::remove_file(&java_dir).await?;
                } else {
                    tokio::fs::remove_dir_all(&java_dir).await?;
                }
            }
            tokio::fs::rename(jdk_root, &java_dir).await?;

            let installed_java = java_dir.join("bin").join("java.exe");
            if !tokio::fs::metadata(&installed_java).await.is_ok_and(|metadata| metadata.is_file()) {
                return Err(anyhow!("Installed Java executable is missing"));
            }
            Ok(installed_java.to_string_lossy().to_string())
        }
        .await;

        let _ = tokio::fs::remove_dir_all(&staging_dir).await;
        result
    }
}

fn is_allowed_adoptium_host(url: &url::Url) -> bool {
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && url.username().is_empty()
        && url.password().is_none()
        && matches!(
            url.host_str(),
            Some("api.adoptium.net")
                | Some("github.com")
                | Some("release-assets.githubusercontent.com")
                | Some("objects.githubusercontent.com")
        )
}

fn validate_package_link(value: &str) -> Result<url::Url> {
    let url = url::Url::parse(value)?;
    if url.host_str() != Some("github.com") || !is_allowed_adoptium_host(&url) {
        return Err(anyhow!(
            "Adoptium package link is not an approved HTTPS GitHub URL"
        ));
    }
    Ok(url)
}

fn validate_archive_name(name: &str) -> Result<()> {
    if name.is_empty()
        || name.len() > 255
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
        || name.contains(':')
        || name.chars().any(char::is_control)
        || !name.to_ascii_lowercase().ends_with(".zip")
    {
        return Err(anyhow!("Invalid Adoptium archive filename"));
    }
    Ok(())
}

fn normalize_sha256(value: &str) -> Result<String> {
    if value.len() != 64 || !value.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(anyhow!("Invalid Adoptium SHA-256 checksum"));
    }
    Ok(value.to_ascii_lowercase())
}

async fn read_bounded_response(response: reqwest::Response, max_bytes: u64) -> Result<Vec<u8>> {
    if response
        .content_length()
        .is_some_and(|length| length > max_bytes)
    {
        return Err(anyhow!("Adoptium metadata response is too large"));
    }

    let mut stream = response.bytes_stream();
    let mut data = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if (data.len() as u64).saturating_add(chunk.len() as u64) > max_bytes {
            return Err(anyhow!("Adoptium metadata response is too large"));
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}

async fn download_verified_archive(
    http: &Client,
    url: &str,
    destination: &Path,
    expected_size: u64,
    expected_sha256: &str,
) -> Result<()> {
    let parsed = validate_package_link(url)?;
    let response = http.get(parsed).send().await?.error_for_status()?;
    if !response.status().is_success() || !is_allowed_adoptium_host(response.url()) {
        return Err(anyhow!(
            "Adoptium archive download returned an unexpected response"
        ));
    }
    if response
        .content_length()
        .is_some_and(|size| size != expected_size)
    {
        return Err(anyhow!("Adoptium archive Content-Length mismatch"));
    }

    let temp_path = destination.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let result = async {
        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .await?;

        let mut stream = response.bytes_stream();
        let mut hasher = Sha256::new();
        let mut total = 0u64;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            total = total.saturating_add(chunk.len() as u64);
            if total > MAX_JAVA_ARCHIVE_BYTES || total > expected_size {
                return Err(anyhow!("Adoptium archive exceeded its declared size"));
            }
            hasher.update(&chunk);
            file.write_all(&chunk).await?;
        }

        if total != expected_size {
            return Err(anyhow!("Adoptium archive size mismatch"));
        }
        let actual = hex::encode(hasher.finalize());
        if actual != expected_sha256 {
            return Err(anyhow!("Adoptium archive SHA-256 mismatch"));
        }

        file.sync_all().await?;
        drop(file);
        tokio::fs::rename(&temp_path, destination).await?;
        Ok::<(), anyhow::Error>(())
    }
    .await;

    if result.is_err() {
        let _ = tokio::fs::remove_file(&temp_path).await;
    }
    result
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_detect_java(_app: AppHandle) -> Result<Vec<JavaInstall>, String> {
    Ok(detect_java().await)
}

#[tauri::command]
pub async fn cmd_download_java(app: AppHandle, version: u8) -> Result<String, String> {
    download_java(&app, version)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod java_download_validation_tests {
    #[test]
    fn version_probe_ignores_environment_warnings() {
        assert_eq!(
            parse_java_version("Picked up \"options\"\n\nopenjdk version \"25.0.1\" 2025")
                .as_deref(),
            Some("25.0.1")
        );
        assert_eq!(
            parse_java_version("\njava version \"1.8.0_322\"").as_deref(),
            Some("1.8.0_322")
        );
        assert_eq!(parse_java_version("Error \"21\""), None);
    }
    use super::*;

    #[test]
    fn archive_names_must_be_safe_zip_filenames() {
        assert!(validate_archive_name("OpenJDK25U-jdk_x64_windows_hotspot.zip").is_ok());
        assert!(validate_archive_name("../outside.zip").is_err());
        assert!(validate_archive_name(r"C:\outside.zip").is_err());
        assert!(validate_archive_name("archive.exe").is_err());
    }

    #[test]
    fn only_approved_https_package_links_are_allowed() {
        assert!(validate_package_link(
            "https://github.com/adoptium/temurin/releases/download/jdk.zip"
        )
        .is_ok());
        assert!(validate_package_link("http://github.com/adoptium/temurin/jdk.zip").is_err());
        assert!(validate_package_link("https://github.com.evil.example/jdk.zip").is_err());
    }

    #[test]
    fn checksum_must_be_sha256_hex() {
        assert!(normalize_sha256(&"a".repeat(64)).is_ok());
        assert!(normalize_sha256("short").is_err());
        assert!(normalize_sha256(&"z".repeat(64)).is_err());
    }
}
