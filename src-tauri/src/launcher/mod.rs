// Game Launcher Module — Handles version resolution, library/asset download, JVM spawn
// Supports Vanilla, Fabric, and Forge with Aikar's JVM flags

use anyhow::{anyhow, bail, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::{Command as StdCommand, Stdio};
use std::sync::{Arc, OnceLock};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;
use regex::Regex;

use crate::assets::{self, AssetIndex, download_file_with_hash, download_file_with_metadata};
use crate::config::{AppConfig, Instance, LoaderType, ModConfig};
use crate::java;

const MAX_LAUNCH_LOG_BYTES: u64 = 10 * 1024 * 1024;
const MAX_LIBRARY_DOWNLOAD_BYTES: u64 = 512 * 1024 * 1024;

struct LaunchLogState {
    file: tokio::fs::File,
    bytes_written: u64,
}

async fn append_launch_log(
    log: &Arc<Mutex<LaunchLogState>>,
    stream_name: &str,
    line: &str,
) {
    let mut state = log.lock().await;
    if state.bytes_written >= MAX_LAUNCH_LOG_BYTES {
        return;
    }

    let mut bytes = format!("[{stream_name}] {line}\n").into_bytes();
    let remaining = (MAX_LAUNCH_LOG_BYTES - state.bytes_written) as usize;
    bytes.truncate(bytes.len().min(remaining));
    if state.file.write_all(&bytes).await.is_ok() {
        state.bytes_written += bytes.len() as u64;
    }
}

fn redact_game_log(line: &str, secrets: &[String]) -> String {
    let mut redacted = line.to_string();
    for secret in secrets {
        if !secret.is_empty() {
            redacted = redacted.replace(secret, "[REDACTED]");
        }
    }
    redacted
}

// ─── Mojang API Types ────────────────────────────────────────────────────────

const VERSION_MANIFEST: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_LOADER_META: &str =
    "https://meta.fabricmc.net/v2/versions/loader";
const FABRIC_PROFILE_URL: &str =
    "https://meta.fabricmc.net/v2/versions/loader/{MC}/{LOADER}/profile/json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionManifest {
    pub latest: LatestVersions,
    pub versions: Vec<VersionEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LatestVersions {
    pub release: String,
    pub snapshot: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub version_type: String,
    pub url: String,
    pub sha1: String,
}

#[derive(Debug, Deserialize)]
struct VersionProfile {
    id: String,
    #[serde(rename = "mainClass")]
    main_class: String,
    arguments: Option<Arguments>,
    #[serde(rename = "minecraftArguments")]
    minecraft_arguments: Option<String>,
    libraries: Vec<Library>,
    #[serde(rename = "assetIndex", default)]
    asset_index: Option<AssetIndexMeta>,
    #[serde(default)]
    assets: String,
    #[serde(rename = "javaVersion")]
    java_version: Option<JavaVersion>,
    downloads: Option<HashMap<String, Download>>,
    #[serde(rename = "inheritsFrom")]
    inherits_from: Option<String>,
    #[serde(rename = "type")]
    version_type: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Arguments {
    game: Option<Vec<serde_json::Value>>,
    jvm: Option<Vec<serde_json::Value>>,
}

#[derive(Debug, Deserialize, Clone)]
struct Library {
    name: String,
    downloads: Option<LibraryDownloads>,
    url: Option<String>,
    natives: Option<HashMap<String, String>>,
    rules: Option<Vec<LibraryRule>>,
}

#[derive(Debug, Deserialize, Clone)]
struct LibraryDownloads {
    artifact: Option<Download>,
    classifiers: Option<HashMap<String, Download>>,
}

#[derive(Debug, Deserialize, Clone)]
struct Download {
    url: String,
    sha1: Option<String>,
    path: Option<String>,
    size: Option<u64>,
}

#[derive(Debug, Deserialize, Clone)]
struct LibraryRule {
    action: String,
    os: Option<OsRule>,
    features: Option<HashMap<String, bool>>,
}

#[derive(Debug, Deserialize, Clone)]
struct OsRule {
    name: Option<String>,
    arch: Option<String>,
    version: Option<String>,
}

#[derive(Debug, Deserialize)]
struct AssetIndexMeta {
    id: String,
    url: String,
    sha1: String,
}

#[derive(Debug, Deserialize)]
struct JavaVersion {
    #[serde(rename = "majorVersion")]
    major_version: u8,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderVersion {
    loader: FabricLoader,
}

#[derive(Debug, Deserialize)]
struct FabricLoader {
    version: String,
}

// ─── Launch Options ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchOptions {
    pub instance_id: String,
    pub account_uuid: String,
    pub close_launcher: bool,
}

// ─── Game Launcher ────────────────────────────────────────────────────────────

pub struct GameLauncher;

impl GameLauncher {
    pub async fn launch(app: &AppHandle, opts: LaunchOptions) -> Result<()> {
        let config = crate::config::load_config(app).await?;
        
        let instance = config.instances.iter()
            .find(|i| i.id == opts.instance_id)
            .cloned()
            .ok_or_else(|| anyhow!("Instance not found: {}", opts.instance_id))?;
        crate::config::validate_instance(&instance)
            .map_err(|error| anyhow!("Invalid instance configuration: {}", error))?;
        validate_instance_id(&instance.id)?;
        validate_path_component(&instance.version, "Minecraft version")?;

        let http = Client::builder()
            .user_agent("BlossomClient/1.0")
            .connect_timeout(std::time::Duration::from_secs(10))
            .timeout(std::time::Duration::from_secs(120))
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                if attempt.previous().len() >= 5 {
                    return attempt.error("too many redirects");
                }
                let target = attempt.url();
                if target.scheme() == "https"
                    && target.port_or_known_default() == Some(443)
                    && target.username().is_empty()
                    && target.password().is_none()
                {
                    attempt.follow()
                } else {
                    attempt.error("only HTTPS redirects are permitted")
                }
            }))
            .build()?;

        let base_account = config.accounts.iter()
            .find(|a| a.uuid == opts.account_uuid)
            .cloned()
            .ok_or_else(|| anyhow!("Account not found: {}", opts.account_uuid))?;

        // Refresh Minecraft access token if expired or within 5 minutes of expiry
        let account = {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            if base_account.expires_at.saturating_sub(now) < 300 {
                let _ = app.emit("launch_status", "Refreshing account token...");
                match crate::auth::AuthManager::refresh_account(&http, &base_account).await {
                    Ok(refreshed) => {
                        let _guard = crate::config::lock_config_mutations().await;
                        match crate::config::load_config_unlocked(app).await {
                            Ok(mut latest) => {
                                if let Some(stored) = latest.accounts.iter_mut()
                                    .find(|stored| stored.uuid == refreshed.uuid)
                                {
                                    *stored = refreshed.clone();
                                    if let Err(error) = crate::config::save_config(app, &latest).await {
                                        tracing::warn!("Refreshed account could not be persisted: {}", error);
                                    }
                                } else {
                                    return Err(anyhow!("This account was removed while token refresh was in progress"));
                                }
                            }
                            Err(error) => {
                                tracing::warn!("Could not reload config to persist refreshed token: {}", error);
                            }
                        }
                        refreshed
                    }
                    Err(error) => {
                        return Err(anyhow!(
                            "Microsoft sign-in expired or token refresh failed. Sign in again before launching. {}",
                            error
                        ));
                    }
                }
            } else {
                base_account
            }
        };

        let data_dir = app.path().app_data_dir()?;
        let game_dir = if let Some(dir) = &instance.game_dir {
            PathBuf::from(dir)
        } else {
            data_dir.join("instances").join(&instance.id)
        };

        tokio::fs::create_dir_all(&game_dir).await?;

        let _ = app.emit("launch_status", "Resolving version manifest...");

        // ── 1. Resolve version profile ────────────────────────────────────────
        let mut version_profile = Self::resolve_version_profile(
            &http, &app, &data_dir, &instance
        ).await?;

        // ── 2. Download libraries ─────────────────────────────────────────────
        let _ = app.emit("launch_status", "Downloading libraries...");
        let libs_dir = data_dir.join("libraries");
        let natives_dir = data_dir
            .join("natives")
            .join(&instance.version)
            .join(uuid::Uuid::new_v4().to_string());
        let classpath = Self::download_libraries(
            &http,
            &libs_dir,
            &natives_dir,
            &version_profile.libraries,
        )
        .await?;

        // ── 3. Download game JAR ──────────────────────────────────────────────
        let _ = app.emit("launch_status", "Downloading game JAR...");
        let versions_dir = data_dir.join("versions");
        let client_jar = Self::download_client_jar(
            &http, &versions_dir, &version_profile
        ).await?;

        // ── 4. Download & verify assets ──────────────────────────────────────
        let _ = app.emit("launch_status", "Checking assets...");
        let assets_dir = data_dir.join("assets");
        let asset_index = version_profile.asset_index.as_ref()
            .ok_or_else(|| anyhow!("No assetIndex found in version profile"))?;
        Self::ensure_assets(&http, app, &assets_dir, asset_index).await?;

        // ── 5. Inject bundled Blossom mods (all Fabric versions) ─────────────
        // The mixin config ships with required:false / defaultRequire:0 so
        // injections that don't match the running MC version are silently
        // skipped rather than crashing. Non-Fabric instances get any stale
        // blossom JAR removed so it can't be picked up by a vanilla/Forge run.
        let cape_url = config.cosmetics.capes.get(&opts.account_uuid).cloned().unwrap_or_default();
        if instance.loader == LoaderType::Fabric {
            let _ = app.emit("launch_status", "Injecting Blossom mods...");
            if let Err(e) = Self::inject_blossom_mods(
                app, &game_dir, &instance.mods, &instance.loader, cape_url,
            ).await {
                // Non-fatal — log and continue; game still launches without blossom features
                tracing::warn!("Blossom injection failed (continuing): {}", e);
            }
        } else {
            // Clean up any stale blossom JAR left from a previous Fabric launch
            let stale = game_dir.join("mods").join("blossom-client-mod.jar");
            if stale.exists() {
                let _ = tokio::fs::remove_file(&stale).await;
                tracing::info!("Removed stale blossom JAR from non-Fabric instance");
            }
        }

        // ── 5b. Copy user custom mods ─────────────────────────────────────────
        if !instance.custom_mods.is_empty() {
            let _ = app.emit("launch_status", "Copying custom mods...");
            let mods_dir = game_dir.join("mods");
            tokio::fs::create_dir_all(&mods_dir).await?;
            for src_path in &instance.custom_mods {
                let src = std::path::Path::new(src_path);
                if !src.exists() {
                    tracing::warn!("Custom mod not found, skipping: {}", src_path);
                    continue;
                }
                let filename = src.file_name().unwrap_or_default();
                let dest = mods_dir.join(filename);
                let _ = tokio::fs::remove_file(&dest).await;
                match tokio::fs::copy(src, &dest).await {
                    Ok(_) => tracing::info!("Copied custom mod: {:?} → {:?}", src, dest),
                    Err(e) => tracing::warn!("Failed to copy custom mod {:?}: {}", src, e),
                }
            }
        }

        // ── 6. Resolve Java ───────────────────────────────────────────────────
        let _ = app.emit("launch_status", "Resolving Java runtime...");
        let java_ver = version_profile.java_version.as_ref()
            .map(|j| j.major_version)
            .unwrap_or(21);
        let java_exe = Self::resolve_java(app, &config, java_ver).await?;

        // ── 7. Build classpath ────────────────────────────────────────────────
        let mut full_classpath = classpath;
        full_classpath.push(client_jar.to_string_lossy().to_string());

        // NOTE: Do NOT add blossom-client-mod.jar to the classpath here.
        // It is a Fabric mod and must be loaded exclusively through Fabric's mods/
        // folder. Adding it to -cp causes Fabric's KnotClassLoader to delegate class
        // loading to the parent (system) classloader, which makes the entrypoint class
        // invisible to Knot → ClassNotFoundException at launch.

        let cp_sep = if cfg!(target_os = "windows") { ";" } else { ":" };
        let classpath_str = full_classpath.join(cp_sep);

        // ── 8. Build JVM and game arguments using Mojang's rule evaluation ────
        let replacements = Self::build_argument_replacements(
            &version_profile,
            &account,
            &game_dir,
            &assets_dir,
            &natives_dir,
            asset_index.id.as_str(),
            &libraries_dir,
            &classpath_str,
            cp_sep,
        );
        let features = HashMap::new();
        let memory_mb = instance.memory_mb;
        let mut jvm_args = Self::build_jvm_args(
            &version_profile,
            memory_mb,
            &instance.java_args,
            &replacements,
            &features,
        )?;
        if !jvm_args.iter().any(|argument| argument == "-cp" || argument == "-classpath") {
            jvm_args.push("-cp".to_string());
            jvm_args.push(classpath_str.clone());
        }
        if !jvm_args.iter().any(|argument| argument.starts_with("-Djava.library.path=")) {
            jvm_args.push(format!("-Djava.library.path={}", natives_dir.display()));
        }
        let game_args = Self::build_game_args(
            &version_profile,
            &replacements,
            &features,
        )?;

        // ── 10. Spawn JVM process ─────────────────────────────────────────────
        let _ = app.emit("launch_status", "Launching Minecraft...");

        let mut cmd = tokio::process::Command::new(&java_exe);
        cmd.args(&jvm_args)
            .arg(&version_profile.main_class)
            .args(&game_args)
            .current_dir(&game_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .stdin(Stdio::null());

        // Never log the full command line: Minecraft arguments contain access tokens.
        tracing::info!("Spawning JVM for instance {} using {}", instance.id, java_exe);
        let mut child = match cmd.spawn() {
            Ok(child) => child,
            Err(error) => {
                let _ = tokio::fs::remove_dir_all(&natives_dir).await;
                return Err(error.into());
            }
        };

        let _ = app.emit("launch_status", "Game started!");

        if opts.close_launcher {
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = window.hide() {
                    tracing::warn!("Could not minimize launcher after game start: {}", error);
                }
            }
        }

        // ── Start Discord Rich Presence (if enabled) ──────────────────────────
        // Uses the Minecraft Discord app ID by default — no registration needed.
        // Users can override with their own app ID in settings.
        const MINECRAFT_DISCORD_APP_ID: &str = "438122941302046720";
        let discord_app_id = if config.settings.discord_app_id.is_empty() {
            MINECRAFT_DISCORD_APP_ID
        } else {
            config.settings.discord_app_id.as_str()
        };
        let discord_handle = if config.settings.discord_rpc {
            match crate::discord::start_rpc(discord_app_id, instance.version.clone()).await {
                Ok(h) => {
                    tracing::info!("[Discord] Rich Presence started");
                    Some(h)
                }
                Err(e) => {
                    tracing::warn!("[Discord] Failed to start RPC: {}", e);
                    None
                }
            }
        } else {
            None
        };

        let log_dir = app.path().app_data_dir()?.join("logs").join(&instance.id);
        tokio::fs::create_dir_all(&log_dir).await?;
        let log_path = log_dir.join("launcher.log");
        let log_file = tokio::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&log_path)
            .await?;
        let shared_log = Arc::new(Mutex::new(LaunchLogState {
            file: log_file,
            bytes_written: 0,
        }));
        tracing::info!("Game output log: {}", log_path.display());

        let secrets = [
            account.access_token.clone(),
            account.refresh_token.clone(),
        ];

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let stdout_app = app.clone();
        let stdout_log = shared_log.clone();
        let stdout_secrets = secrets.clone();
        let stdout_task = tokio::spawn(async move {
            if let Some(stdout) = stdout {
                use tokio::io::{AsyncBufReadExt, BufReader};
                let mut reader = BufReader::new(stdout).lines();
                loop {
                    match reader.next_line().await {
                        Ok(Some(line)) => {
                            let line = redact_game_log(&line, &stdout_secrets);
                            append_launch_log(&stdout_log, "stdout", &line).await;
                            let _ = stdout_app.emit("game_log", &line);
                        }
                        Ok(None) => break,
                        Err(error) => {
                            tracing::warn!("Failed reading Minecraft stdout: {}", error);
                            break;
                        }
                    }
                }
            }
        });

        let stderr_app = app.clone();
        let stderr_log = shared_log.clone();
        let stderr_task = tokio::spawn(async move {
            if let Some(stderr) = stderr {
                use tokio::io::{AsyncBufReadExt, BufReader};
                let mut reader = BufReader::new(stderr).lines();
                loop {
                    match reader.next_line().await {
                        Ok(Some(line)) => {
                            let line = redact_game_log(&line, &secrets);
                            append_launch_log(&stderr_log, "stderr", &line).await;
                            let _ = stderr_app.emit("game_log", &line);
                        }
                        Ok(None) => break,
                        Err(error) => {
                            tracing::warn!("Failed reading Minecraft stderr: {}", error);
                            break;
                        }
                    }
                }
            }
        });

        let app_clone = app.clone();
        let natives_dir_for_cleanup = natives_dir.clone();
        tokio::spawn(async move {
            let status = child.wait().await;
            if let Err(error) = stdout_task.await {
                tracing::warn!("Minecraft stdout reader task failed: {}", error);
            }
            if let Err(error) = stderr_task.await {
                tracing::warn!("Minecraft stderr reader task failed: {}", error);
            }

            {
                let mut log = shared_log.lock().await;
                let _ = log.file.sync_all().await;
            }

            if let Err(error) = tokio::fs::remove_dir_all(&natives_dir_for_cleanup).await {
                tracing::warn!("Could not remove temporary native directory: {}", error);
            }

            match status {
                Ok(status) => {
                    tracing::info!("Minecraft exited with status {:?}", status.code());
                    let _ = app_clone.emit(
                        "game_exited",
                        serde_json::json!({
                            "success": status.success(),
                            "exit_code": status.code(),
                            "log_path": log_path.to_string_lossy(),
                        }),
                    );
                }
                Err(error) => {
                    tracing::error!("Could not wait for Minecraft process: {}", error);
                    let _ = app_clone.emit(
                        "game_exited",
                        serde_json::json!({
                            "success": false,
                            "error": error.to_string(),
                            "log_path": log_path.to_string_lossy(),
                        }),
                    );
                }
            }

            if let Some(handle) = discord_handle {
                handle.stop();
            }
        });

        Ok(())
    }

    async fn resolve_version_profile(
        http: &Client,
        app: &AppHandle,
        data_dir: &Path,
        instance: &Instance,
    ) -> Result<VersionProfile> {
        match instance.loader {
            LoaderType::Vanilla => {
                Self::fetch_vanilla_profile(http, data_dir, &instance.version).await
            }
            LoaderType::Fabric => {
                Self::fetch_fabric_profile(http, data_dir, &instance.version, &instance.loader_version).await
            }
            LoaderType::Forge => {
                // For Forge, fall back to vanilla for now (full Forge install is complex)
                Self::fetch_vanilla_profile(http, data_dir, &instance.version).await
            }
        }
    }

    async fn fetch_vanilla_profile(
        http: &Client,
        data_dir: &Path,
        version: &str,
    ) -> Result<VersionProfile> {
        validate_path_component(version, "Minecraft version")?;
        let manifest: VersionManifest = http
            .get(VERSION_MANIFEST)
            .send().await?.json().await?;

        let entry = manifest.versions.iter()
            .find(|v| v.id == version)
            .ok_or_else(|| anyhow!("Version not found: {}", version))?;

        let profile_path = data_dir
            .join("versions")
            .join(version)
            .join(format!("{}.json", version));

        let profile_json = if profile_path.exists() {
            tokio::fs::read_to_string(&profile_path).await?
        } else {
            let json = http.get(&entry.url).send().await?.text().await?;
            if let Some(parent) = profile_path.parent() {
                tokio::fs::create_dir_all(parent).await?;
            }
            tokio::fs::write(&profile_path, &json).await?;
            json
        };

        Ok(serde_json::from_str(&profile_json)?)
    }

    async fn fetch_fabric_profile(
        http: &Client,
        data_dir: &Path,
        mc_version: &str,
        loader_version: &Option<String>,
    ) -> Result<VersionProfile> {
        validate_path_component(mc_version, "Minecraft version")?;
        // Get latest Fabric loader version if not specified
        let loader_ver = if let Some(v) = loader_version {
            v.clone()
        } else {
            let loaders: Vec<FabricLoaderVersion> = http
                .get(format!("{}/{}", FABRIC_LOADER_META, mc_version))
                .send().await?.json().await?;
            loaders.first()
                .ok_or_else(|| anyhow!("No Fabric loaders for {}", mc_version))?
                .loader.version.clone()
        };

        validate_path_component(&loader_ver, "Fabric loader version")?;
        let profile_url = FABRIC_PROFILE_URL
            .replace("{MC}", mc_version)
            .replace("{LOADER}", &loader_ver);

        let profile_path = data_dir
            .join("versions")
            .join(format!("fabric-loader-{}-{}", loader_ver, mc_version))
            .join(format!("fabric-loader-{}-{}.json", loader_ver, mc_version));

        let profile_json = if profile_path.exists() {
            tokio::fs::read_to_string(&profile_path).await?
        } else {
            let json = http.get(&profile_url).send().await?.text().await?;
            if let Some(parent) = profile_path.parent() {
                tokio::fs::create_dir_all(parent).await?;
            }
            tokio::fs::write(&profile_path, &json).await?;
            json
        };

        // Fabric profile inherits from vanilla — merge them
        let mut fabric: VersionProfile = serde_json::from_str(&profile_json)?;
        if let Some(inherits) = &fabric.inherits_from.clone() {
            let vanilla = Self::fetch_vanilla_profile(http, data_dir, inherits).await?;
            // Merge vanilla libraries into fabric
            fabric.libraries.extend(vanilla.libraries);
            // Use vanilla downloads for client jar
            if fabric.downloads.is_none() {
                fabric.downloads = vanilla.downloads;
            }
            fabric.java_version = fabric.java_version.or(vanilla.java_version);
            if fabric.assets.is_empty() {
                fabric.assets = vanilla.assets;
            }
            if fabric.asset_index.is_none() {
                fabric.asset_index = vanilla.asset_index;
            }
            // Merge game arguments — Fabric profile only has jvm args, not game args
            if let Some(vanilla_args) = vanilla.arguments {
                match fabric.arguments.as_mut() {
                    Some(fab_args) if fab_args.game.is_none() => {
                        fab_args.game = vanilla_args.game;
                    }
                    None => fabric.arguments = Some(vanilla_args),
                    _ => {}
                }
            }
            if fabric.minecraft_arguments.is_none() {
                fabric.minecraft_arguments = vanilla.minecraft_arguments;
            }
        }

        Ok(fabric)
    }

    async fn download_libraries(
        http: &Client,
        libs_dir: &Path,
        natives_dir: &Path,
        libraries: &[Library],
    ) -> Result<Vec<String>> {
        let mut classpath = Vec::new();
        let mut handles = Vec::new();
        let mut native_archives = Vec::new();
        let mut native_archive_paths = HashSet::new();
        let semaphore = Arc::new(tokio::sync::Semaphore::new(8));

        for library in libraries {
            if !Self::library_applies(library) {
                continue;
            }

            let downloads = library.downloads.as_ref();
            if let Some(artifact) = downloads.and_then(|downloads| downloads.artifact.as_ref()) {
                let path = artifact.path.as_deref()
                    .filter(|path| !path.is_empty())
                    .ok_or_else(|| anyhow!("Required library {} has no artifact path", library.name))?;
                let relative_path = safe_relative_path(path)?;
                let library_path = libs_dir.join(relative_path);
                classpath.push(library_path.to_string_lossy().to_string());

                let http = http.clone();
                let url = artifact.url.clone();
                let hash = artifact.sha1.clone();
                let artifact_size = artifact.size;
                let semaphore = semaphore.clone();
                handles.push(tokio::spawn(async move {
                    let _permit = semaphore.acquire().await
                        .map_err(|error| anyhow!("Library download semaphore closed: {}", error))?;
                    download_file_with_metadata(&http, &url, &library_path, artifact_size, hash.as_deref(), MAX_LIBRARY_DOWNLOAD_BYTES).await
                }));
            } else if let Some(base_url) = &library.url {
                let maven_path = Self::maven_path(&library.name)?;
                let relative_path = safe_relative_path(&maven_path)?;
                let library_path = libs_dir.join(relative_path);
                let full_url = format!("{}{}", base_url, maven_path);
                classpath.push(library_path.to_string_lossy().to_string());

                let http = http.clone();
                let semaphore = semaphore.clone();
                handles.push(tokio::spawn(async move {
                    let _permit = semaphore.acquire().await
                        .map_err(|error| anyhow!("Library download semaphore closed: {}", error))?;
                    download_file_with_hash(&http, &full_url, &library_path, None).await
                }));
            } else if library.natives.is_none() {
                bail!("Required library {} has no downloadable artifact", library.name);
            }

            if let Some(native_template) = library
                .natives
                .as_ref()
                .and_then(|natives| natives.get(current_os_name()))
            {
                let arch_suffix = if current_os_arch() == "x86" { "32" } else { "64" };
                let classifier = native_template.replace(concat!("$", "{arch}"), arch_suffix);
                let native_download = downloads
                    .and_then(|downloads| downloads.classifiers.as_ref())
                    .and_then(|classifiers| classifiers.get(&classifier))
                    .ok_or_else(|| anyhow!("Native classifier {} is missing for {}", classifier, library.name))?;

                let path = native_download.path.as_deref()
                    .filter(|path| !path.is_empty())
                    .ok_or_else(|| anyhow!("Native classifier {} has no archive path", classifier))?;
                let relative_path = safe_relative_path(path)?;
                let archive_path = libs_dir.join(relative_path);

                if native_archive_paths.insert(archive_path.clone()) {
                    let http = http.clone();
                    let url = native_download.url.clone();
                    let hash = native_download.sha1.clone();
                    let native_size = native_download.size;
                    let semaphore = semaphore.clone();
                    let task_path = archive_path.clone();
                    handles.push(tokio::spawn(async move {
                        let _permit = semaphore.acquire().await
                            .map_err(|error| anyhow!("Native download semaphore closed: {}", error))?;
                        download_file_with_metadata(&http, &url, &task_path, native_size, hash.as_deref(), MAX_LIBRARY_DOWNLOAD_BYTES).await
                    }));
                    native_archives.push(archive_path);
                }
            }
        }

        for handle in handles {
            let result = handle
                .await
                .map_err(|error| anyhow!("Library download task failed: {}", error))?;
            result.map_err(|error| anyhow!("Required library download failed: {}", error))?;
        }

        tokio::fs::create_dir_all(natives_dir).await?;
        if !native_archives.is_empty() {
            for archive in native_archives {
                if let Err(error) = extract_native_archive(&archive, natives_dir).await {
                    let _ = tokio::fs::remove_dir_all(natives_dir).await;
                    return Err(error);
                }
            }
        }

        Ok(classpath)
    }

    fn library_applies(lib: &Library) -> bool {
        match &lib.rules {
            Some(rules) => Self::rules_allow(rules, &HashMap::new()),
            None => true,
        }
    }

    fn rules_allow(rules: &[LibraryRule], features: &HashMap<String, bool>) -> bool {
        let mut allowed = false;
        for rule in rules {
            if !Self::rule_matches(rule, features) {
                continue;
            }
            match rule.action.as_str() {
                "allow" => allowed = true,
                "disallow" => allowed = false,
                _ => {}
            }
        }
        allowed
    }

    fn rule_matches(rule: &LibraryRule, features: &HashMap<String, bool>) -> bool {
        if let Some(os) = &rule.os {
            if os.name.as_deref().is_some_and(|name| name != current_os_name()) {
                return false;
            }
            if let Some(pattern) = &os.arch {
                if !regex_matches(pattern, current_os_arch()) {
                    return false;
                }
            }
            if let Some(pattern) = &os.version {
                let Some(version) = current_os_version() else {
                    return false;
                };
                if !regex_matches(pattern, &version) {
                    return false;
                }
            }
        }

        if let Some(required_features) = &rule.features {
            for (name, required_value) in required_features {
                if features.get(name).copied().unwrap_or(false) != *required_value {
                    return false;
                }
            }
        }

        true
    }

    fn maven_path(name: &str) -> Result<String> {
        // Supports group:artifact:version[:classifier][@extension].
        let (coordinates, extension) = name.split_once('@').unwrap_or((name, "jar"));
        let parts: Vec<&str> = coordinates.split(':').collect();
        if !(3..=4).contains(&parts.len()) {
            bail!("Invalid Maven coordinate");
        }

        let group_segments: Vec<&str> = parts[0].split('.').collect();
        if group_segments.is_empty()
            || group_segments.iter().any(|segment| {
                segment.is_empty()
                    || !segment.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
            })
        {
            bail!("Invalid Maven group");
        }

        let artifact = parts[1];
        let version = parts[2];
        validate_path_component(artifact, "Maven artifact")?;
        validate_path_component(version, "Maven version")?;
        validate_path_component(extension, "Maven extension")?;

        let classifier = if parts.len() == 4 {
            validate_path_component(parts[3], "Maven classifier")?;
            Some(parts[3])
        } else {
            None
        };

        let group_path = group_segments.join("/");
        let file_name = match classifier {
            Some(classifier) => format!("{artifact}-{version}-{classifier}.{extension}"),
            None => format!("{artifact}-{version}.{extension}"),
        };
        Ok(format!("{group_path}/{artifact}/{version}/{file_name}"))
    }

    async fn download_client_jar(
        http: &Client,
        versions_dir: &Path,
        profile: &VersionProfile,
    ) -> Result<PathBuf> {
        validate_path_component(&profile.id, "Version profile ID")?;
        let jar_path = versions_dir
            .join(&profile.id)
            .join(format!("{}.jar", profile.id));

        let client = profile
            .downloads
            .as_ref()
            .and_then(|downloads| downloads.get("client"))
            .ok_or_else(|| anyhow!("Version profile has no client JAR download metadata"))?;
        download_file_with_metadata(
            http,
            &client.url,
            &jar_path,
            client.size,
            client.sha1.as_deref(),
            MAX_LIBRARY_DOWNLOAD_BYTES,
        )
        .await?;

        Ok(jar_path)
    }

    async fn ensure_assets(
        http: &Client,
        app: &AppHandle,
        assets_dir: &Path,
        meta: &AssetIndexMeta,
    ) -> Result<()> {
        let index_path = assets_dir.join("indexes").join(format!("{}.json", meta.id));

        let index_json = if index_path.exists() {
            tokio::fs::read_to_string(&index_path).await?
        } else {
            let json = http.get(&meta.url).send().await?.text().await?;
            if let Some(parent) = index_path.parent() {
                tokio::fs::create_dir_all(parent).await?;
            }
            tokio::fs::write(&index_path, &json).await?;
            json
        };

        let index: AssetIndex = serde_json::from_str(&index_json)?;
        assets::download_assets(app, assets_dir, &index).await
    }

    async fn inject_blossom_mods(
        app: &AppHandle,
        game_dir: &Path,
        mods_config: &ModConfig,
        loader: &LoaderType,
        cape_url: String,
    ) -> Result<()> {
        if *loader != LoaderType::Fabric {
            return Ok(()); // Only inject for Fabric instances
        }

        let mods_dir = game_dir.join("mods");
        tokio::fs::create_dir_all(&mods_dir).await?;

        let blossom_jar = Self::blossom_jar_path(app);
        if Self::blossom_jar_valid(&blossom_jar) {
            let dest = mods_dir.join("blossom-client-mod.jar");
            // Remove stale copy first so a partial write can't persist
            let _ = tokio::fs::remove_file(&dest).await;
            tokio::fs::copy(&blossom_jar, &dest).await?;
        } else {
            tracing::warn!("Blossom mod JAR missing or invalid at {:?}", blossom_jar);
        }

        // Write mod config JSON so the Fabric mod knows which modules to enable
        let mod_config_path = game_dir.join("config").join("blossom.json");
        if let Some(parent) = mod_config_path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        
        #[derive(Serialize)]
        struct InstanceBlossomConfig<'a> {
            #[serde(rename = "freeCamera")]
            free_camera: bool,
            #[serde(rename = "cpsCounter")]
            cps_counter: bool,
            #[serde(rename = "comboCounter")]
            combo_counter: bool,
            #[serde(rename = "reachDisplay")]
            reach_display: bool,
            fullbright: bool,
            #[serde(rename = "keystrokesHud")]
            keystrokes_hud: bool,
            #[serde(rename = "fpsTpsDisplay")]
            fps_tps_display: bool,
            #[serde(rename = "capeUrl")]
            cape_url: &'a str,
        }

        let instance_config = InstanceBlossomConfig {
            free_camera: mods_config.free_camera,
            cps_counter: mods_config.cps_counter,
            combo_counter: mods_config.combo_counter,
            reach_display: mods_config.reach_display,
            fullbright: mods_config.fullbright,
            keystrokes_hud: mods_config.keystrokes_hud,
            fps_tps_display: mods_config.fps_tps_display,
            cape_url: &cape_url,
        };

        let config_json = serde_json::to_string_pretty(&instance_config)?;
        tokio::fs::write(&mod_config_path, config_json).await?;

        Ok(())
    }

    fn blossom_jar_path(app: &AppHandle) -> PathBuf {
        app.path().resource_dir()
            .unwrap_or_default()
            .join("resources")
            .join("blossom-client-mod.jar")
    }

    fn blossom_jar_valid(path: &Path) -> bool {
        // A real ZIP/JAR starts with the PK magic bytes (0x50 0x4B) and must
        // be at least 1 KB — placeholder files are always < 1 KB.
        let Ok(mut f) = std::fs::File::open(path) else { return false };
        use std::io::Read;
        let mut header = [0u8; 4];
        if f.read_exact(&mut header).is_err() { return false }
        if header[0] != 0x50 || header[1] != 0x4B { return false }
        let Ok(meta) = std::fs::metadata(path) else { return false };
        meta.len() >= 1024
    }

    async fn resolve_java(
        app: &AppHandle,
        config: &AppConfig,
        required_version: u8,
    ) -> Result<String> {
        // 1. Validate the explicitly configured executable and its actual version.
        if let Some(path) = &config.java_path {
            if !path.is_empty() {
                if let Some(major) = java_major_for_path(path).await {
                    if major >= required_version {
                        return Ok(path.clone());
                    }
                    tracing::warn!(
                        "Configured Java is version {}, but Minecraft requires at least {}",
                        major,
                        required_version
                    );
                } else {
                    tracing::warn!("Configured Java executable is invalid or could not be queried");
                }
            }
        }

        // 2. Detect a suitable runtime from PATH and known install locations.
        let installs = java::detect_java().await;
        for install in &installs {
            if java_major(&install.version).is_some_and(|major| major >= required_version) {
                return Ok(install.path.clone());
            }
        }

        // 3. Auto-download the required feature version.
        tracing::info!("No suitable Java found, downloading Java {}", required_version);
        java::download_java(app, required_version).await
    }

    fn build_argument_replacements(
        profile: &VersionProfile,
        account: &crate::auth::AuthAccount,
        game_dir: &Path,
        assets_dir: &Path,
        natives_dir: &Path,
        asset_index_name: &str,
        libraries_dir: &Path,
        classpath: &str,
        classpath_separator: &str,
    ) -> HashMap<&'static str, String> {
        let game_assets = assets_dir.join("virtual").join("legacy");
        [
            (concat!("$", "{auth_player_name}"), account.username.clone()),
            (concat!("$", "{version_name}"), profile.id.clone()),
            (concat!("$", "{game_directory}"), game_dir.to_string_lossy().to_string()),
            (concat!("$", "{assets_root}"), assets_dir.to_string_lossy().to_string()),
            (concat!("$", "{assets_index_name}"), asset_index_name.to_string()),
            (concat!("$", "{game_assets}"), game_assets.to_string_lossy().to_string()),
            (concat!("$", "{auth_uuid}"), account.uuid.clone()),
            (concat!("$", "{auth_access_token}"), account.access_token.clone()),
            (concat!("$", "{auth_session}"), account.access_token.clone()),
            (concat!("$", "{auth_xuid}"), account.xuid.clone()),
            (concat!("$", "{user_type}"), "msa".to_string()),
            (concat!("$", "{user_properties}"), "{}".to_string()),
            (concat!("$", "{clientid}"), String::new()),
            (concat!("$", "{version_type}"), profile.version_type.clone().unwrap_or_else(|| "release".to_string())),
            (concat!("$", "{natives_directory}"), natives_dir.to_string_lossy().to_string()),
            (concat!("$", "{library_directory}"), libraries_dir.to_string_lossy().to_string()),
            (concat!("$", "{classpath}"), classpath.to_string()),
            (concat!("$", "{classpath_separator}"), classpath_separator.to_string()),
            (concat!("$", "{launcher_name}"), "Perch Client".to_string()),
            (concat!("$", "{launcher_version}"), env!("CARGO_PKG_VERSION").to_string()),
            (concat!("$", "{resolution_width}"), "854".to_string()),
            (concat!("$", "{resolution_height}"), "480".to_string()),
            (concat!("$", "{quickPlayPath}"), String::new()),
            (concat!("$", "{quickPlaySingleplayer}"), String::new()),
            (concat!("$", "{quickPlayMultiplayer}"), String::new()),
            (concat!("$", "{quickPlayRealms}"), String::new()),
        ]
        .into_iter()
        .collect()
    }

    fn build_jvm_args(
        profile: &VersionProfile,
        memory_mb: u32,
        extra_args: &Option<String>,
        replacements: &HashMap<&'static str, String>,
        features: &HashMap<String, bool>,
    ) -> Result<Vec<String>> {
        let mut args = vec![
            format!("-Xms{}M", memory_mb / 2),
            format!("-Xmx{}M", memory_mb),
            "-XX:+UseG1GC".to_string(),
            "-XX:+ParallelRefProcEnabled".to_string(),
            "-XX:MaxGCPauseMillis=200".to_string(),
            "-XX:+UnlockExperimentalVMOptions".to_string(),
            "-XX:+DisableExplicitGC".to_string(),
            "-XX:+AlwaysPreTouch".to_string(),
            "-XX:G1NewSizePercent=30".to_string(),
            "-XX:G1MaxNewSizePercent=40".to_string(),
            "-XX:G1HeapRegionSize=8M".to_string(),
            "-XX:G1ReservePercent=20".to_string(),
            "-XX:G1HeapWastePercent=5".to_string(),
            "-XX:G1MixedGCCountTarget=4".to_string(),
            "-XX:InitiatingHeapOccupancyPercent=15".to_string(),
            "-XX:G1MixedGCLiveThresholdPercent=90".to_string(),
            "-XX:G1RSetUpdatingPauseTimePercent=5".to_string(),
            "-XX:SurvivorRatio=32".to_string(),
            "-XX:+PerfDisableSharedMem".to_string(),
            "-XX:MaxTenuringThreshold=1".to_string(),
            "-Dusing.aikars.flags=https://mcflags.emc.gs".to_string(),
            "-Daikars.new.flags=true".to_string(),
            "-XX:+UseStringDeduplication".to_string(),
            "-Xss1M".to_string(),
            "-Dfile.encoding=UTF-8".to_string(),
            "-Dlog4j2.formatMsgNoLookups=true".to_string(),
            "-Djava.rmi.server.useCodebaseOnly=true".to_string(),
        ];

        if let Some(arguments) = &profile.arguments {
            if let Some(jvm) = &arguments.jvm {
                args.extend(Self::resolve_argument_values(jvm, replacements, features)?);
            }
        }

        if let Some(extra) = extra_args {
            args.extend(parse_quoted_args(extra)?);
        }

        Ok(args)
    }

    fn build_game_args(
        profile: &VersionProfile,
        replacements: &HashMap<&'static str, String>,
        features: &HashMap<String, bool>,
    ) -> Result<Vec<String>> {
        if let Some(arguments) = &profile.arguments {
            if let Some(game) = &arguments.game {
                return Self::resolve_argument_values(game, replacements, features);
            }
        }

        if let Some(mc_args) = &profile.minecraft_arguments {
            return Ok(parse_quoted_args(mc_args)?
                .iter()
                .map(|arg| Self::replace_vars(arg, replacements))
                .collect());
        }

        Ok(Vec::new())
    }

    fn resolve_argument_values(
        arguments: &[serde_json::Value],
        replacements: &HashMap<&'static str, String>,
        features: &HashMap<String, bool>,
    ) -> Result<Vec<String>> {
        let mut resolved = Vec::new();

        for argument in arguments {
            match argument {
                serde_json::Value::String(value) => {
                    resolved.push(Self::replace_vars(value, replacements));
                }
                serde_json::Value::Object(object) => {
                    let allowed = if let Some(rules_value) = object.get("rules") {
                        let rules: Vec<LibraryRule> = serde_json::from_value(rules_value.clone())?;
                        Self::rules_allow(&rules, features)
                    } else {
                        true
                    };
                    if !allowed {
                        continue;
                    }

                    let value = object.get("value")
                        .ok_or_else(|| anyhow!("Mojang argument object is missing value"))?;
                    match value {
                        serde_json::Value::String(value) => {
                            resolved.push(Self::replace_vars(value, replacements));
                        }
                        serde_json::Value::Array(values) => {
                            for value in values {
                                let value = value.as_str()
                                    .ok_or_else(|| anyhow!("Mojang argument value must be a string"))?;
                                resolved.push(Self::replace_vars(value, replacements));
                            }
                        }
                        _ => bail!("Unsupported Mojang argument value type"),
                    }
                }
                _ => bail!("Unsupported Mojang argument entry type"),
            }
        }

        Ok(resolved)
    }

    fn replace_vars(s: &str, vars: &HashMap<&'static str, String>) -> String {
        let mut result = s.to_string();
        for (k, v) in vars {
            result = result.replace(k, v);
        }
        result
    }
}

// ─── Tauri Commands ───────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cmd_launch_game(app: AppHandle, opts: LaunchOptions) -> Result<(), String> {
    GameLauncher::launch(&app, opts).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_versions() -> Result<VersionManifest, String> {
    let http = Client::builder().user_agent("BlossomClient/1.0").build()
        .map_err(|e| e.to_string())?;
    http.get(VERSION_MANIFEST)
        .send().await.map_err(|e| e.to_string())?
        .json::<VersionManifest>().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_instances(app: AppHandle) -> Result<Vec<Instance>, String> {
    let config = crate::config::load_config(&app).await.map_err(|e| e.to_string())?;
    Ok(config.instances)
}

#[tauri::command]
pub async fn cmd_create_instance(app: AppHandle, instance: Instance) -> Result<(), String> {
    crate::config::validate_instance(&instance).map_err(|error| error.to_string())?;
    let _guard = crate::config::lock_config_mutations().await;
    let mut config = crate::config::load_config_unlocked(&app).await.map_err(|e| e.to_string())?;
    crate::config::validate_instances(&config.instances).map_err(|error| error.to_string())?;
    if config.instances.iter().any(|existing| existing.id == instance.id) {
        return Err("An instance with this ID already exists".to_string());
    }
    config.instances.push(instance);
    crate::config::save_config(&app, &config).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_delete_instance(app: AppHandle, id: String) -> Result<(), String> {
    uuid::Uuid::parse_str(&id).map_err(|_| "Invalid instance ID".to_string())?;
    let _guard = crate::config::lock_config_mutations().await;
    let mut config = crate::config::load_config_unlocked(&app).await.map_err(|e| e.to_string())?;
    let original_len = config.instances.len();
    config.instances.retain(|instance| instance.id != id);
    if config.instances.len() == original_len {
        return Err("Instance not found".to_string());
    }
    crate::config::save_config(&app, &config).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_update_instance(app: AppHandle, instance: Instance) -> Result<(), String> {
    crate::config::validate_instance(&instance).map_err(|error| error.to_string())?;
    let _guard = crate::config::lock_config_mutations().await;
    let mut config = crate::config::load_config_unlocked(&app).await.map_err(|e| e.to_string())?;
    crate::config::validate_instances(&config.instances).map_err(|error| error.to_string())?;
    let Some(existing) = config.instances.iter_mut().find(|i| i.id == instance.id) else {
        return Err("Instance not found".to_string());
    };
    *existing = instance;
    crate::config::save_config(&app, &config).await.map_err(|e| e.to_string())
}

fn validate_instance_id(value: &str) -> Result<()> {
    uuid::Uuid::parse_str(value)
        .map(|_| ())
        .map_err(|_| anyhow!("Invalid instance ID"))
}

const NATIVE_EXTRACT_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
$archivePath = $env:PERCH_NATIVE_ARCHIVE
$destination = $env:PERCH_NATIVE_DESTINATION
$nativeOs = $env:PERCH_NATIVE_OS

if ([string]::IsNullOrWhiteSpace($archivePath) -or [string]::IsNullOrWhiteSpace($destination)) {
    throw 'Native archive or destination path is missing.'
}

[IO.Directory]::CreateDirectory($destination) | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($archivePath)
$totalBytes = [int64]0
$entryCount = 0
$extractedCount = 0

try {
    foreach ($entry in $zip.Entries) {
        $entryCount += 1
        if ($entryCount -gt 10000) { throw 'Native archive contains too many entries.' }

        $name = $entry.FullName.Replace('\', '/')
        if ([string]::IsNullOrWhiteSpace($name)) { continue }
        if ([IO.Path]::IsPathRooted($name) -or $name.Contains(':') -or $name.Contains([char]0)) {
            throw 'Native archive contains an absolute or invalid path.'
        }

        foreach ($segment in $name.Split('/')) {
            if ($segment -eq '..' -or $segment -eq '.') {
                throw 'Native archive contains a traversal path.'
            }
        }

        $mode = ($entry.ExternalAttributes -shr 16) -band 0xF000
        if ($mode -eq 0xA000) { throw 'Native archive contains a symbolic link.' }
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }

        $extension = [IO.Path]::GetExtension($entry.Name).ToLowerInvariant()
        $allowed = switch ($nativeOs) {
            'windows' { $extension -eq '.dll'; break }
            'osx' { $extension -eq '.dylib' -or $extension -eq '.jnilib'; break }
            default { $extension -eq '.so'; break }
        }
        if (-not $allowed) { continue }

        if ($entry.Length -gt 52428800) { throw 'Native file exceeds the per-file size limit.' }
        $totalBytes += $entry.Length
        if ($totalBytes -gt 209715200) { throw 'Native archive exceeds the total extraction size limit.' }

        $fileName = $entry.Name
        if ($fileName -notmatch '^[A-Za-z0-9._+-]+
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn current_os_arch() -> &'static str {
    match std::env::consts::ARCH {
        "x86" => "x86",
        "x86_64" => "x86_64",
        "aarch64" => "aarch64",
        "arm" => "arm",
        other => other,
    }
}

fn current_os_version() -> Option<String> {
    static VERSION: OnceLock<Option<String>> = OnceLock::new();
    VERSION
        .get_or_init(|| {
            #[cfg(target_os = "windows")]
            let output = StdCommand::new("cmd").args(["/C", "ver"]).output().ok();
            #[cfg(target_os = "macos")]
            let output = StdCommand::new("sw_vers").arg("-productVersion").output().ok();
            #[cfg(target_os = "linux")]
            let output = StdCommand::new("uname").arg("-r").output().ok();

            output
                .filter(|result| result.status.success())
                .and_then(|result| String::from_utf8(result.stdout).ok())
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
        })
        .clone()
}

fn regex_matches(pattern: &str, value: &str) -> bool {
    Regex::new(pattern)
        .map(|regex| regex.is_match(value))
        .unwrap_or(false)
}

fn parse_quoted_args(input: &str) -> Result<Vec<String>> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut started = false;
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '\\' => {
                match chars.peek().copied() {
                    Some(next) if next == '"' || next == '\'' || next == '\\' || next.is_whitespace() => {
                        current.push(chars.next().unwrap());
                    }
                    _ => current.push('\\'),
                }
                started = true;
            }
            '"' | '\'' => {
                if quote == Some(ch) {
                    quote = None;
                } else if quote.is_none() {
                    quote = Some(ch);
                } else {
                    current.push(ch);
                }
                started = true;
            }
            whitespace if whitespace.is_whitespace() && quote.is_none() => {
                if started {
                    args.push(std::mem::take(&mut current));
                    started = false;
                }
            }
            _ => {
                current.push(ch);
                started = true;
            }
        }
    }

    if quote.is_some() {
        bail!("Unterminated quote in JVM or Minecraft arguments");
    }
    if started {
        args.push(current);
    }
    Ok(args)
}

fn validate_path_component(value: &str, label: &str) -> Result<()> {
    if value.is_empty()
        || value.len() > 128
        || value == "."
        || value == ".."
        || !value.chars().all(|ch| {
            ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+')
        })
    {
        bail!("Invalid {} path component", label);
    }
    Ok(())
}

fn safe_relative_path(value: &str) -> Result<PathBuf> {
    if value.is_empty()
        || value.starts_with('/')
        || value.contains('\\')
        || value.contains(':')
        || value.chars().any(char::is_control)
    {
        bail!("Unsafe relative library path");
    }

    let segments: Vec<&str> = value.split('/').collect();
    if segments.iter().any(|segment| {
        segment.is_empty()
            || *segment == "."
            || *segment == ".."
            || !segment.chars().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+'))
    }) {
        bail!("Unsafe relative library path");
    }

    Ok(segments.into_iter().collect())
}

#[cfg(test)]
mod library_path_tests {
    use super::*;

    #[test]
    fn rejects_instance_ids_that_are_not_uuids() {
        assert!(validate_instance_id("b8ff9330-ccfb-40b6-81b0-1800cd25395e").is_ok());
        assert!(validate_instance_id("../../outside").is_err());
    }

    #[test]
    fn validates_relative_library_paths() {
        assert!(safe_relative_path("net/fabricmc/fabric-loader/1.0/file.jar").is_ok());
        assert!(safe_relative_path("../outside.jar").is_err());
        assert!(safe_relative_path("net/../../outside.jar").is_err());
        assert!(safe_relative_path("C:/outside.jar").is_err());
        assert!(safe_relative_path("net\\\\outside.jar").is_err());
    }

    #[test]
    fn parses_maven_coordinates_without_path_traversal() {
        assert_eq!(
            GameLauncher::maven_path("net.fabricmc:fabric-loader:0.15.0").unwrap(),
            "net/fabricmc/fabric-loader/0.15.0/fabric-loader-0.15.0.jar"
        );
        assert!(GameLauncher::maven_path("../../evil:artifact:1.0").is_err());
        assert!(GameLauncher::maven_path("group:../evil:1.0").is_err());
        assert!(GameLauncher::maven_path("group:artifact:../outside").is_err());
    }
}

fn java_major(version: &str) -> Option<u8> {
    let mut parts = version.split('.');
    let first = parts.next()?.parse::<u8>().ok()?;
    if first == 1 {
        parts.next()?.parse::<u8>().ok()
    } else {
        Some(first)
    }
}

async fn java_major_for_path(path: &str) -> Option<u8> {
    if !tokio::fs::metadata(path).await.ok()?.is_file() {
        return None;
    }

    let output = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        tokio::process::Command::new(path).arg("-version").output(),
    )
    .await
    .ok()?
    .ok()?;

    if !output.status.success() {
        return None;
    }

    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stderr),
        String::from_utf8_lossy(&output.stdout)
    );
    let version = crate::java::parse_java_version(&text)?;
    java_major(&version)
}

#[cfg(test)]
mod java_runtime_selection_tests {
    use super::*;

    #[test]
    fn parses_legacy_and_modern_java_major_versions() {
        assert_eq!(java_major("1.8.0_402"), Some(8));
        assert_eq!(java_major("17.0.12"), Some(17));
        assert_eq!(java_major("21.0.2"), Some(21));
        assert_eq!(java_major("25.0.1"), Some(25));
        assert_eq!(java_major("unknown"), None);
    }
}

#[cfg(test)]
mod mojang_argument_tests {
    use super::*;

    #[test]
    fn parses_quoted_arguments_with_spaces_and_windows_paths() {
        let parsed = parse_quoted_args(
            r#"--gameDir "C:\Program Files\Perch Client" -Dlabel='two words'"#,
        )
        .unwrap();
        assert_eq!(
            parsed,
            vec![
                "--gameDir",
                r#"C:\Program Files\Perch Client"#,
                "-Dlabel=two words"
            ]
        );
    }

    #[test]
    fn rejects_unterminated_argument_quotes() {
        assert!(parse_quoted_args(r#"--gameDir "unfinished"#).is_err());
    }

    #[test]
    fn mojang_rules_use_last_matching_action() {
        let rules = vec![
            LibraryRule {
                action: "allow".to_string(),
                os: None,
                features: None,
            },
            LibraryRule {
                action: "disallow".to_string(),
                os: None,
                features: None,
            },
        ];
        assert!(!GameLauncher::rules_allow(&rules, &HashMap::new()));
    }

    #[test]
    fn operating_system_rules_match_name_and_architecture() {
        let rule = LibraryRule {
            action: "allow".to_string(),
            os: Some(OsRule {
                name: Some(current_os_name().to_string()),
                arch: Some(format!("^{}$", current_os_arch())),
                version: None,
            }),
            features: None,
        };
        assert!(GameLauncher::rule_matches(&rule, &HashMap::new()));

        let wrong_os = LibraryRule {
            action: "allow".to_string(),
            os: Some(OsRule {
                name: Some("not-this-os".to_string()),
                arch: None,
                version: None,
            }),
            features: None,
        };
        assert!(!GameLauncher::rule_matches(&wrong_os, &HashMap::new()));
    }

    #[test]
    fn feature_rules_match_the_requested_feature_state() {
        let mut required = HashMap::new();
        required.insert("has_custom_resolution".to_string(), true);
        let rule = LibraryRule {
            action: "allow".to_string(),
            os: None,
            features: Some(required),
        };

        assert!(!GameLauncher::rule_matches(&rule, &HashMap::new()));
        let mut enabled = HashMap::new();
        enabled.insert("has_custom_resolution".to_string(), true);
        assert!(GameLauncher::rule_matches(&rule, &enabled));
    }

    #[test]
    fn argument_values_apply_rules_and_placeholder_replacements() {
        let args = vec![
            serde_json::json!("--username"),
            serde_json::json!({
                "rules": [{"action": "allow"}],
                "value": [concat!("$", "{auth_player_name}"), "--demo"]
            }),
            serde_json::json!({
                "rules": [{"action": "disallow"}],
                "value": "--never"
            }),
        ];
        let replacements = [(concat!("$", "{auth_player_name}"), "Player One".to_string())]
            .into_iter()
            .collect::<HashMap<_, _>>();
        let resolved = GameLauncher::resolve_argument_values(
            &args,
            &replacements,
            &HashMap::new(),
        )
        .unwrap();
        assert_eq!(resolved, vec!["--username", "Player One", "--demo"]);
    }
}
) {
            throw 'Native archive contains an invalid native filename.'
        }

        $targetPath = [IO.Path]::Combine($destination, $fileName)
        $inputStream = $entry.Open()
        $outputStream = [IO.File]::Open(
            $targetPath,
            [IO.FileMode]::CreateNew,
            [IO.FileAccess]::Write,
            [IO.FileShare]::None
        )
        try {
            $inputStream.CopyTo($outputStream)
        }
        finally {
            $outputStream.Dispose()
            $inputStream.Dispose()
        }
        $extractedCount += 1
    }

    if ($extractedCount -eq 0) { throw 'Native archive contained no supported native files.' }
}
finally {
    $zip.Dispose()
}
"#;

async fn extract_native_archive(archive_path: &Path, natives_dir: &Path) -> Result<()> {
    if !cfg!(target_os = "windows") {
        bail!("Native archive extraction is currently supported only on Windows");
    }

    let output = tokio::time::timeout(
        Duration::from_secs(60),
        tokio::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", NATIVE_EXTRACT_SCRIPT])
            .env("PERCH_NATIVE_ARCHIVE", archive_path)
            .env("PERCH_NATIVE_DESTINATION", natives_dir)
            .env("PERCH_NATIVE_OS", current_os_name())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| anyhow!("Native archive extraction timed out"))??;

    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr)
            .chars()
            .take(1000)
            .collect::<String>();
        bail!("Native archive extraction failed: {}", detail);
    }
    Ok(())
}

fn current_os_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn current_os_arch() -> &'static str {
    match std::env::consts::ARCH {
        "x86" => "x86",
        "x86_64" => "x86_64",
        "aarch64" => "aarch64",
        "arm" => "arm",
        other => other,
    }
}

fn current_os_version() -> Option<String> {
    static VERSION: OnceLock<Option<String>> = OnceLock::new();
    VERSION
        .get_or_init(|| {
            #[cfg(target_os = "windows")]
            let output = StdCommand::new("cmd").args(["/C", "ver"]).output().ok();
            #[cfg(target_os = "macos")]
            let output = StdCommand::new("sw_vers").arg("-productVersion").output().ok();
            #[cfg(target_os = "linux")]
            let output = StdCommand::new("uname").arg("-r").output().ok();

            output
                .filter(|result| result.status.success())
                .and_then(|result| String::from_utf8(result.stdout).ok())
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
        })
        .clone()
}

fn regex_matches(pattern: &str, value: &str) -> bool {
    Regex::new(pattern)
        .map(|regex| regex.is_match(value))
        .unwrap_or(false)
}

fn parse_quoted_args(input: &str) -> Result<Vec<String>> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut started = false;
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '\\' => {
                match chars.peek().copied() {
                    Some(next) if next == '"' || next == '\'' || next == '\\' || next.is_whitespace() => {
                        current.push(chars.next().unwrap());
                    }
                    _ => current.push('\\'),
                }
                started = true;
            }
            '"' | '\'' => {
                if quote == Some(ch) {
                    quote = None;
                } else if quote.is_none() {
                    quote = Some(ch);
                } else {
                    current.push(ch);
                }
                started = true;
            }
            whitespace if whitespace.is_whitespace() && quote.is_none() => {
                if started {
                    args.push(std::mem::take(&mut current));
                    started = false;
                }
            }
            _ => {
                current.push(ch);
                started = true;
            }
        }
    }

    if quote.is_some() {
        bail!("Unterminated quote in JVM or Minecraft arguments");
    }
    if started {
        args.push(current);
    }
    Ok(args)
}

fn validate_path_component(value: &str, label: &str) -> Result<()> {
    if value.is_empty()
        || value.len() > 128
        || value == "."
        || value == ".."
        || !value.chars().all(|ch| {
            ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+')
        })
    {
        bail!("Invalid {} path component", label);
    }
    Ok(())
}

fn safe_relative_path(value: &str) -> Result<PathBuf> {
    if value.is_empty()
        || value.starts_with('/')
        || value.contains('\\')
        || value.contains(':')
        || value.chars().any(char::is_control)
    {
        bail!("Unsafe relative library path");
    }

    let segments: Vec<&str> = value.split('/').collect();
    if segments.iter().any(|segment| {
        segment.is_empty()
            || *segment == "."
            || *segment == ".."
            || !segment.chars().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+'))
    }) {
        bail!("Unsafe relative library path");
    }

    Ok(segments.into_iter().collect())
}

#[cfg(test)]
mod library_path_tests {
    use super::*;

    #[test]
    fn rejects_instance_ids_that_are_not_uuids() {
        assert!(validate_instance_id("b8ff9330-ccfb-40b6-81b0-1800cd25395e").is_ok());
        assert!(validate_instance_id("../../outside").is_err());
    }

    #[test]
    fn validates_relative_library_paths() {
        assert!(safe_relative_path("net/fabricmc/fabric-loader/1.0/file.jar").is_ok());
        assert!(safe_relative_path("../outside.jar").is_err());
        assert!(safe_relative_path("net/../../outside.jar").is_err());
        assert!(safe_relative_path("C:/outside.jar").is_err());
        assert!(safe_relative_path("net\\\\outside.jar").is_err());
    }

    #[test]
    fn parses_maven_coordinates_without_path_traversal() {
        assert_eq!(
            GameLauncher::maven_path("net.fabricmc:fabric-loader:0.15.0").unwrap(),
            "net/fabricmc/fabric-loader/0.15.0/fabric-loader-0.15.0.jar"
        );
        assert!(GameLauncher::maven_path("../../evil:artifact:1.0").is_err());
        assert!(GameLauncher::maven_path("group:../evil:1.0").is_err());
        assert!(GameLauncher::maven_path("group:artifact:../outside").is_err());
    }
}

fn java_major(version: &str) -> Option<u8> {
    let mut parts = version.split('.');
    let first = parts.next()?.parse::<u8>().ok()?;
    if first == 1 {
        parts.next()?.parse::<u8>().ok()
    } else {
        Some(first)
    }
}

async fn java_major_for_path(path: &str) -> Option<u8> {
    if !tokio::fs::metadata(path).await.ok()?.is_file() {
        return None;
    }

    let output = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        tokio::process::Command::new(path).arg("-version").output(),
    )
    .await
    .ok()?
    .ok()?;

    if !output.status.success() {
        return None;
    }

    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stderr),
        String::from_utf8_lossy(&output.stdout)
    );
    let version = crate::java::parse_java_version(&text)?;
    java_major(&version)
}

#[cfg(test)]
mod java_runtime_selection_tests {
    use super::*;

    #[test]
    fn parses_legacy_and_modern_java_major_versions() {
        assert_eq!(java_major("1.8.0_402"), Some(8));
        assert_eq!(java_major("17.0.12"), Some(17));
        assert_eq!(java_major("21.0.2"), Some(21));
        assert_eq!(java_major("25.0.1"), Some(25));
        assert_eq!(java_major("unknown"), None);
    }
}

#[cfg(test)]
mod mojang_argument_tests {
    use super::*;

    #[test]
    fn parses_quoted_arguments_with_spaces_and_windows_paths() {
        let parsed = parse_quoted_args(
            r#"--gameDir "C:\Program Files\Perch Client" -Dlabel='two words'"#,
        )
        .unwrap();
        assert_eq!(
            parsed,
            vec![
                "--gameDir",
                r#"C:\Program Files\Perch Client"#,
                "-Dlabel=two words"
            ]
        );
    }

    #[test]
    fn rejects_unterminated_argument_quotes() {
        assert!(parse_quoted_args(r#"--gameDir "unfinished"#).is_err());
    }

    #[test]
    fn mojang_rules_use_last_matching_action() {
        let rules = vec![
            LibraryRule {
                action: "allow".to_string(),
                os: None,
                features: None,
            },
            LibraryRule {
                action: "disallow".to_string(),
                os: None,
                features: None,
            },
        ];
        assert!(!GameLauncher::rules_allow(&rules, &HashMap::new()));
    }

    #[test]
    fn feature_rules_match_the_requested_feature_state() {
        let mut required = HashMap::new();
        required.insert("has_custom_resolution".to_string(), true);
        let rule = LibraryRule {
            action: "allow".to_string(),
            os: None,
            features: Some(required),
        };

        assert!(!GameLauncher::rule_matches(&rule, &HashMap::new()));
        let mut enabled = HashMap::new();
        enabled.insert("has_custom_resolution".to_string(), true);
        assert!(GameLauncher::rule_matches(&rule, &enabled));
    }

    #[test]
    fn argument_values_apply_rules_and_placeholder_replacements() {
        let args = vec![
            serde_json::json!("--username"),
            serde_json::json!({
                "rules": [{"action": "allow"}],
                "value": [concat!("$", "{auth_player_name}"), "--demo"]
            }),
            serde_json::json!({
                "rules": [{"action": "disallow"}],
                "value": "--never"
            }),
        ];
        let replacements = [(concat!("$", "{auth_player_name}"), "Player One".to_string())]
            .into_iter()
            .collect::<HashMap<_, _>>();
        let resolved = GameLauncher::resolve_argument_values(
            &args,
            &replacements,
            &HashMap::new(),
        )
        .unwrap();
        assert_eq!(resolved, vec!["--username", "Player One", "--demo"]);
    }
}
