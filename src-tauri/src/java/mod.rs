// Java Auto-detect and Auto-download Module
use anyhow::{anyhow, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;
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
}

#[derive(Debug, Deserialize)]
struct AdoptiumBinary {
    package: AdoptiumPackage,
}

#[derive(Debug, Deserialize)]
struct AdoptiumPackage {
    link: String,
    name: String,
}

/// Spawned helper processes (java -version, where, powershell) must not flash a console window.
fn hide_window(cmd: &mut tokio::process::Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = cmd;
    }
}

fn java_exe_name() -> &'static str {
    if cfg!(target_os = "windows") { "java.exe" } else { "java" }
}

async fn probe_version(exe: &Path) -> Option<String> {
    let mut cmd = tokio::process::Command::new(exe);
    cmd.arg("-version");
    hide_window(&mut cmd);
    let output = cmd.output().await.ok()?;
    parse_java_version(&String::from_utf8_lossy(&output.stderr))
}

/// Looks one level down inside `dir` for `<entry>/bin/java(.exe)` (how the JDK zip extracts).
async fn find_java_in(dir: &Path) -> Option<PathBuf> {
    let mut entries = tokio::fs::read_dir(dir).await.ok()?;
    while let Ok(Some(entry)) = entries.next_entry().await {
        let candidate = entry.path().join("bin").join(java_exe_name());
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

/// JDKs that Perch downloaded itself live in <app data>/java/jdk-<major>/<extracted folder>.
async fn managed_javas(app: &AppHandle) -> Vec<JavaInstall> {
    let mut out = Vec::new();
    let Ok(data_dir) = app.path().app_data_dir() else { return out };
    let Ok(mut majors) = tokio::fs::read_dir(data_dir.join("java")).await else { return out };
    while let Ok(Some(major_dir)) = majors.next_entry().await {
        if let Some(exe) = find_java_in(&major_dir.path()).await {
            if let Some(version) = probe_version(&exe).await {
                out.push(JavaInstall {
                    path: exe.to_string_lossy().to_string(),
                    version,
                    vendor: "Perch (bundled)".to_string(),
                });
            }
        }
    }
    out
}

/// `app` is optional so callers without a handle still work; with it, Java that Perch
/// downloaded earlier is found first and never downloaded again.
pub async fn detect_java(app: Option<&AppHandle>) -> Vec<JavaInstall> {
    let mut installs = Vec::new();

    if let Some(app) = app {
        installs.extend(managed_javas(app).await);
    }

    // Check PATH
    for candidate in &["java", "javaw"] {
        if let Some(version) = probe_version(Path::new(candidate)).await {
            if let Ok(path) = which_java(candidate).await {
                if !path.is_empty() {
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
                        if let Some(version) = probe_version(&java_exe).await {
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

    // Dedup by path (case-insensitive), keeping the first (bundled > system)
    let mut seen = HashSet::new();
    installs.retain(|i| seen.insert(i.path.to_lowercase()));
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
    let mut c = tokio::process::Command::new("where");
    #[cfg(not(target_os = "windows"))]
    let mut c = tokio::process::Command::new("which");
    c.arg(cmd);
    hide_window(&mut c);
    let output = c.output().await?;

    let path = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    Ok(path)
}

pub async fn download_java(app: &AppHandle, version: u8) -> Result<String> {
    if !cfg!(target_os = "windows") {
        return Err(anyhow!(
            "Automatic Java download is only supported on Windows. Install Java {} and set its path in Settings.",
            version
        ));
    }
    let arch = if cfg!(target_arch = "x86_64") { "x64" } else { "aarch64" };

    let java_dir = app.path().app_data_dir()?.join("java").join(format!("jdk-{}", version));

    // Already downloaded earlier? Reuse it instead of fetching ~200 MB again.
    if let Some(existing) = find_java_in(&java_dir).await {
        return Ok(existing.to_string_lossy().to_string());
    }

    let api_url = format!(
        "{url}?os=windows&architecture={arch}&image_type=jdk&jvm_impl=hotspot&vendor=eclipse",
        url = ADOPTIUM_API.replace("/21/", &format!("/{}/", version)),
        arch = arch
    );

    let http = Client::builder()
        .user_agent("PerchClient/1.0")
        .timeout(Duration::from_secs(600))
        .build()?;
    let releases: Vec<AdoptiumRelease> = http
        .get(&api_url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let release = releases.first().ok_or_else(|| anyhow!("No Java releases found"))?;

    tokio::fs::create_dir_all(&java_dir).await?;

    // The file name comes from the API: keep only its last component.
    let safe_name = Path::new(&release.binary.package.name)
        .file_name()
        .ok_or_else(|| anyhow!("Bad Java archive name"))?
        .to_os_string();
    let archive_path = java_dir.join(safe_name);

    // Download
    tracing::info!("Downloading Java {} from {}", version, release.binary.package.link);
    let mut resp = http
        .get(&release.binary.package.link)
        .send()
        .await?
        .error_for_status()?;
    let mut file = tokio::fs::File::create(&archive_path).await?;
    use tokio::io::AsyncWriteExt;
    while let Some(chunk) = resp.chunk().await? {
        file.write_all(&chunk).await?;
    }
    file.flush().await?;
    drop(file);

    // Extract with PowerShell. Single quotes inside paths (e.g. user name O'Brien) are doubled
    // so they can't break out of the quoted string.
    let ps_quote = |p: &Path| p.display().to_string().replace('\'', "''");
    let mut cmd = tokio::process::Command::new("powershell");
    cmd.args([
        "-NoProfile",
        "-Command",
        &format!(
            "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
            ps_quote(&archive_path),
            ps_quote(&java_dir)
        ),
    ]);
    hide_window(&mut cmd);
    let status = cmd.status().await?;
    if !status.success() {
        let _ = tokio::fs::remove_file(&archive_path).await;
        return Err(anyhow!("Extracting the Java archive failed"));
    }
    let _ = tokio::fs::remove_file(&archive_path).await;

    match find_java_in(&java_dir).await {
        Some(p) => Ok(p.to_string_lossy().to_string()),
        None => Err(anyhow!("Java extraction failed — java executable not found")),
    }
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn cmd_detect_java(app: AppHandle) -> Result<Vec<JavaInstall>, String> {
    Ok(detect_java(Some(&app)).await)
}

#[tauri::command]
pub async fn cmd_download_java(app: AppHandle, version: u8) -> Result<String, String> {
    download_java(&app, version).await.map_err(|e| e.to_string())
}
