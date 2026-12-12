// Java Auto-detect and Auto-download Module
use anyhow::{anyhow, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri::Manager;

const ADOPTIUM_API: &str = "https://api.adoptium.net/v3/assets/latest/21/hotspot";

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
}

#[derive(Debug, Deserialize)]
struct AdoptiumVersion {
    semver: String,
}

pub async fn detect_java() -> Vec<JavaInstall> {
    let mut installs = Vec::new();

    // Check PATH
    for candidate in &["java", "javaw"] {
        if let Ok(output) = tokio::process::Command::new(candidate)
            .arg("-version")
            .output()
            .await
        {
            let text = String::from_utf8_lossy(&output.stderr);
            if let Some(version) = parse_java_version(&text) {
                if let Ok(path) = which_java(candidate).await {
                    installs.push(JavaInstall {
                        path,
                        version,
                        vendor: "System".to_string(),
                    });
                }
            }
        }
    }

    // Check common install locations on Windows
    #[cfg(target_os = "windows")]
    {
        let locations = [
            r"C:\Program Files\Java",
            r"C:\Program Files\Eclipse Adoptium",
            r"C:\Program Files\Microsoft",
            r"C:\Program Files\BellSoft",
        ];
        for loc in &locations {
            if let Ok(mut entries) = tokio::fs::read_dir(loc).await {
                while let Ok(Some(entry)) = entries.next_entry().await {
                    let java_exe = entry.path().join("bin").join("java.exe");
                    if java_exe.exists() {
                        if let Ok(output) = tokio::process::Command::new(&java_exe)
                            .arg("-version")
                            .output()
                            .await
                        {
                            let text = String::from_utf8_lossy(&output.stderr);
                            if let Some(version) = parse_java_version(&text) {
                                installs.push(JavaInstall {
                                    path: java_exe.to_string_lossy().to_string(),
                                    version,
                                    vendor: "Installed".to_string(),
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // Dedup by path
    installs.dedup_by_key(|i| i.path.clone());
    installs
}

fn parse_java_version(text: &str) -> Option<String> {
    // Parses: java version "21.0.1" or openjdk version "21.0.2"
    let re = text.lines().next()?;
    let start = re.find('"')? + 1;
    let end = re.rfind('"')?;
    if start < end {
        Some(re[start..end].to_string())
    } else {
        None
    }
}

async fn which_java(cmd: &str) -> Result<String> {
    #[cfg(target_os = "windows")]
    let output = tokio::process::Command::new("where")
        .arg(cmd)
        .output()
        .await?;
    #[cfg(not(target_os = "windows"))]
    let output = tokio::process::Command::new("which")
        .arg(cmd)
        .output()
        .await?;

    let path = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    Ok(path)
}

pub async fn download_java(app: &AppHandle, version: u8) -> Result<String> {
    let os = if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    };
    let arch = if cfg!(target_arch = "x86_64") {
        "x64"
    } else {
        "aarch64"
    };

    let api_url = format!(
        "{url}?os={os}&architecture={arch}&image_type=jdk&jvm_impl=hotspot&vendor=eclipse",
        url = ADOPTIUM_API.replace("/21/", &format!("/{}/", version)),
        os = os,
        arch = arch
    );

    let http = Client::builder().user_agent("BlossomClient/1.0").build()?;
    let releases: Vec<AdoptiumRelease> = http.get(&api_url).send().await?.json().await?;
    let release = releases
        .first()
        .ok_or_else(|| anyhow!("No Java releases found"))?;

    let java_dir = app
        .path()
        .app_data_dir()?
        .join("java")
        .join(format!("jdk-{}", version));
    tokio::fs::create_dir_all(&java_dir).await?;

    let archive_path = java_dir.join(&release.binary.package.name);

    // Download
    tracing::info!(
        "Downloading Java {} from {}",
        version,
        release.binary.package.link
    );
    let mut resp = http.get(&release.binary.package.link).send().await?;
    let mut file = tokio::fs::File::create(&archive_path).await?;
    use tokio::io::AsyncWriteExt;
    while let Some(chunk) = resp.chunk().await? {
        file.write_all(&chunk).await?;
    }

    // Extract
    #[cfg(target_os = "windows")]
    {
        // Use PowerShell to expand zip
        tokio::process::Command::new("powershell")
            .args([
                "-Command",
                &format!(
                    "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
                    archive_path.display(),
                    java_dir.display()
                ),
            ])
            .status()
            .await?;
    }

    // Find java.exe in extracted dir
    let mut java_exe = String::new();
    let mut entries = tokio::fs::read_dir(&java_dir).await?;
    while let Ok(Some(entry)) = entries.next_entry().await {
        let candidate = entry.path().join("bin").join("java.exe");
        if candidate.exists() {
            java_exe = candidate.to_string_lossy().to_string();
            break;
        }
    }

    if java_exe.is_empty() {
        return Err(anyhow!("Java extraction failed — java.exe not found"));
    }

    Ok(java_exe)
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_detect_java(app: AppHandle) -> Result<Vec<JavaInstall>, String> {
    Ok(detect_java().await)
}

#[tauri::command]
pub async fn cmd_download_java(app: AppHandle, version: u8) -> Result<String, String> {
    download_java(&app, version)
        .await
        .map_err(|e| e.to_string())
}
