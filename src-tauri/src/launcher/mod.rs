// Game Launcher Module — Handles version resolution, library/asset download, JVM spawn
// Supports Vanilla and Fabric (Forge is not implemented yet and is rejected with a clear error)

use anyhow::{anyhow, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

use crate::assets::{self, AssetIndex, download_file_with_hash};
use crate::config::{AppConfig, Instance, LoaderType, ModConfig};
use crate::java;

// ─── Constants ────────────────────────────────────────────────────────────────────────────

const VERSION_MANIFEST: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_LOADER_META: &str =
    "https://meta.fabricmc.net/v2/versions/loader";
const FABRIC_PROFILE_URL: &str =
    "https://meta.fabricmc.net/v2/versions/loader/{MC}/{LOADER}/profile/json";

/// Minecraft versions the bundled Perch mod is built for (keep in sync with mod/gradle.properties).
/// The mod is only injected into Fabric instances on these versions.
const MOD_SUPPORTED_MC: &[&str] = &["26.1.2"];

/// Records which jars the launcher copied into mods/ last time, so mods the user has since
/// removed from the instance stop being loaded.
const MOD_MARKER: &str = ".perch-managed-mods.json";

/// Only one game session at a time.
static GAME_RUNNING: AtomicBool = AtomicBool::new(false);

// ─── Mojang API Types ───────────────────────────────────────────────────────────────────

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
    rules: Option<Vec<LibraryRule>>,
}

#[derive(Debug, Deserialize, Clone)]
struct LibraryDownloads {
    artifact: Option<Download>,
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
}

#[derive(Debug, Deserialize, Clone)]
struct OsRule {
    name: Option<String>,
    arch: Option<String>,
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

// ─── Launch Options ───────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchOptions {
    pub instance_id: String,
    pub account_uuid: String,
    pub close_launcher: bool,
}

// ─── Small helpers ───────────────────────────────────────────────────────────────────────

fn sha1_hex(data: &[u8]) -> String {
    let mut hasher = Sha1::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

/// A single path component (version id, loader version): no separators, no traversal.
fn is_safe_component(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && !s.contains("..")
        && !s.chars().any(|c: char| c == '/' || c == '\\' || c == ':' || c.is_control())
}

/// A relative path coming from a manifest: must stay inside the libraries folder.
fn is_safe_rel(p: &str) -> bool {
    !p.is_empty()
        && !p.contains("..")
        && !p.starts_with('/')
        && !p.contains('\\')
        && !p.contains(':')
}

/// Write to `<path>.part` then rename, so a crash never leaves a truncated cache file.
async fn write_atomic(path: &Path, data: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".part");
    let tmp = PathBuf::from(tmp);
    tokio::fs::write(&tmp, data).await?;
    tokio::fs::rename(&tmp, path).await?;
    Ok(())
}

// ─── Game Launcher ──────────────────────────────────────────────────────────────────────────

pub struct GameLauncher;

impl GameLauncher {
    pub async fn launch(app: &AppHandle, opts: LaunchOptions) -> Result<()> {
        if GAME_RUNNING.swap(true, Ordering::SeqCst) {
            return Err(anyhow!("Minecraft is already running or starting"));
        }
        let result = Self::launch_inner(app, opts).await;
        if result.is_err() {
            GAME_RUNNING.store(false, Ordering::SeqCst);
        }
        result
    }

    async fn launch_inner(app: &AppHandle, opts: LaunchOptions) -> Result<()> {
        let hide_launcher = opts.close_launcher;
        let config = crate::config::load_config(app).await?;

        let instance = config.instances.iter()
            .find(|i| i.id == opts.instance_id)
            .cloned()
            .ok_or_else(|| anyhow!("Instance not found: {}", opts.instance_id))?;

        if !is_safe_component(&instance.version) {
            return Err(anyhow!("Invalid Minecraft version in instance"));
        }

        let http = Client::builder()
            .user_agent("PerchClient/1.0")
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(300))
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
                        let _guard = crate::config::lock().await;
                        if let Ok(mut cfg) = crate::config::load_config(app).await {
                            for a in &mut cfg.accounts {
                                if a.uuid == refreshed.uuid {
                                    *a = refreshed.clone();
                                }
                            }
                            let _ = crate::config::save_config(app, &cfg).await;
                        }
                        refreshed
                    }
                    Err(e) => {
                        if base_account.expires_at <= now {
                            return Err(anyhow!(
                                "Your Minecraft login has expired and could not be renewed ({}). Please log in again.",
                                e
                            ));
                        }
                        tracing::warn!("Token refresh failed ({}), proceeding with still-valid cached token", e);
                        base_account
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

        // ── 1. Resolve version profile ──────────────────────────────────────────────
        let version_profile = Self::resolve_version_profile(
            &http, &data_dir, &instance
        ).await?;

        // ── 2. Download libraries (any failure aborts the launch) ──────────────────────
        let _ = app.emit("launch_status", "Downloading libraries...");
        let libs_dir = data_dir.join("libraries");
        let classpath = Self::download_libraries(
            &http, &libs_dir, &version_profile.libraries
        ).await?;

        // ── 3. Download game JAR ──────────────────────────────────────────────────────
        let _ = app.emit("launch_status", "Downloading game JAR...");
        let versions_dir = data_dir.join("versions");
        let client_jar = Self::download_client_jar(
            &http, &versions_dir, &version_profile
        ).await?;

        // ── 4. Download & verify assets ──────────────────────────────────────────────
        let _ = app.emit("launch_status", "Checking assets...");
        let assets_dir = data_dir.join("assets");
        let asset_index = version_profile.asset_index.as_ref()
            .ok_or_else(|| anyhow!("No assetIndex found in version profile"))?;
        Self::ensure_assets(&http, app, &assets_dir, asset_index).await?;

        // ── 5. Inject the bundled Perch mod (supported Fabric versions only) ───────────
        // The mod is compiled against one Minecraft version; on other versions it would crash
        // or misbehave, so it is skipped and any stale copy is removed.
        let cape_url = config.cosmetics.capes.get(&opts.account_uuid).cloned().unwrap_or_default();
        let mod_supported = instance.loader == LoaderType::Fabric
            && MOD_SUPPORTED_MC.contains(&instance.version.as_str());
        if mod_supported {
            let _ = app.emit("launch_status", "Injecting Perch mod...");
            if let Err(e) = Self::inject_blossom_mods(
                app, &game_dir, &instance.mods, &instance.loader, cape_url,
            ).await {
                // Non-fatal — the game still launches without Perch features
                tracing::warn!("Perch mod injection failed (continuing): {}", e);
            }
        } else {
            let stale = game_dir.join("mods").join("blossom-client-mod.jar");
            if stale.exists() {
                let _ = tokio::fs::remove_file(&stale).await;
                tracing::info!("Removed stale Perch mod jar");
            }
            if instance.loader == LoaderType::Fabric {
                let _ = app.emit(
                    "launch_status",
                    format!("Perch mod skipped: it only supports Minecraft {} for now", MOD_SUPPORTED_MC.join(", ")),
                );
            }
        }

        // ── 5b. Custom mods: remove what we copied last time, copy the current list ──────
        {
            let mods_dir = game_dir.join("mods");
            tokio::fs::create_dir_all(&mods_dir).await?;
            let marker = mods_dir.join(MOD_MARKER);

            if let Ok(prev) = tokio::fs::read_to_string(&marker).await {
                if let Ok(names) = serde_json::from_str::<Vec<String>>(&prev) {
                    for n in names {
                        let plain = !n.is_empty()
                            && !n.chars().any(|c: char| c == '/' || c == '\\');
                        if plain && n != "blossom-client-mod.jar" {
                            let _ = tokio::fs::remove_file(mods_dir.join(&n)).await;
                        }
                    }
                }
            }

            let mut copied: Vec<String> = Vec::new();
            if !instance.custom_mods.is_empty() {
                let _ = app.emit("launch_status", "Copying custom mods...");
            }
            for src_path in &instance.custom_mods {
                let src = Path::new(src_path);
                if !src.exists() {
                    tracing::warn!("Custom mod not found, skipping: {}", src_path);
                    continue;
                }
                let Some(filename) = src.file_name() else { continue };
                let name = filename.to_string_lossy().to_string();
                if copied.contains(&name) {
                    tracing::warn!("Two custom mods share the file name {}; using the first", name);
                    continue;
                }
                let dest = mods_dir.join(filename);
                let _ = tokio::fs::remove_file(&dest).await;
                match tokio::fs::copy(src, &dest).await {
                    Ok(_) => {
                        tracing::info!("Copied custom mod: {:?} → {:?}", src, dest);
                        copied.push(name);
                    }
                    Err(e) => tracing::warn!("Failed to copy custom mod {:?}: {}", src, e),
                }
            }
            let _ = tokio::fs::write(&marker, serde_json::to_string(&copied)?).await;
        }

        // ── 6. Resolve Java ───────────────────────────────────────────────────────────────
        let _ = app.emit("launch_status", "Resolving Java runtime...");
        let java_ver = version_profile.java_version.as_ref()
            .map(|j| j.major_version)
            .unwrap_or(21);
        let java_exe = Self::resolve_java(app, &config, java_ver).await?;

        // ── 7. Build classpath ───────────────────────────────────────────────────────
        let mut full_classpath = classpath;
        full_classpath.push(client_jar.to_string_lossy().to_string());

        // NOTE: Do NOT add the Perch mod jar to the classpath here.
        // It is a Fabric mod and must be loaded exclusively through Fabric's mods/
        // folder. Adding it to -cp causes Fabric's KnotClassLoader to delegate class
        // loading to the parent (system) classloader, which makes the entrypoint class
        // invisible to Knot → ClassNotFoundException at launch.

        let cp_sep = if cfg!(target_os = "windows") { ";" } else { ":" };
        let classpath_str = full_classpath.join(cp_sep);

        // ── 8. Build JVM args ───────────────────────────────────────────────────────
        let natives_dir = data_dir.join("natives").join(&instance.version);
        tokio::fs::create_dir_all(&natives_dir).await?;

        let memory_mb = instance.memory_mb.clamp(512, 65536);
        let mut jvm_args = Self::build_jvm_args(memory_mb, &instance.java_args);

        // Profile-specified JVM args. `-cp`/${classpath} and java.library.path are set by us below,
        // so those entries are skipped; the remaining placeholders are filled in, and any entry
        // that still contains an unresolved ${...} is dropped instead of being passed literally.
        let jvm_vars: HashMap<&str, String> = [
            ("${natives_directory}", natives_dir.to_string_lossy().to_string()),
            ("${launcher_name}", "PerchClient".to_string()),
            ("${launcher_version}", env!("CARGO_PKG_VERSION").to_string()),
        ]
        .into_iter()
        .collect();

        if let Some(ref arguments) = version_profile.arguments {
            if let Some(ref jvm) = arguments.jvm {
                for arg in jvm {
                    if let serde_json::Value::String(s) = arg {
                        if s == "-cp" || s == "${classpath}" || s.starts_with("-Djava.library.path=") {
                            continue;
                        }
                        let v = Self::replace_vars(s, &jvm_vars);
                        if !v.contains("${") {
                            jvm_args.push(v);
                        }
                    }
                }
            }
        }

        // ── 9. Build game args ───────────────────────────────────────────────────────
        let game_args = Self::strip_unresolved(Self::build_game_args(
            &version_profile,
            &account,
            &game_dir,
            &assets_dir,
            &natives_dir,
            asset_index.id.as_str(),
        ));

        // ── 10. Spawn JVM process ─────────────────────────────────────────────────────
        let _ = app.emit("launch_status", "Launching Minecraft...");

        // stderr goes to a file in the instance's logs folder (a pipe nobody reads would deadlock
        // the JVM, and discarding it hides crash reasons).
        let logs_dir = game_dir.join("logs");
        let _ = tokio::fs::create_dir_all(&logs_dir).await;
        let stderr_target = match std::fs::File::create(logs_dir.join("perch-stderr.log")) {
            Ok(f) => Stdio::from(f),
            Err(_) => Stdio::null(),
        };

        let mut cmd = tokio::process::Command::new(&java_exe);
        cmd.args(&jvm_args)
            .arg(format!("-Djava.library.path={}", natives_dir.display()))
            .arg("-cp").arg(&classpath_str)
            .arg(&version_profile.main_class)
            .args(&game_args)
            .current_dir(&game_dir)
            .stdout(Stdio::piped())
            .stderr(stderr_target)
            .stdin(Stdio::null());

        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no stray console for the game
        }

        // The command line contains --accessToken, so it must never be logged.
        tracing::info!(
            "Spawning JVM: {} ({} JVM args, {} game args; access token not logged)",
            java_exe,
            jvm_args.len(),
            game_args.len()
        );
        let mut child = cmd.spawn()?;

        let _ = app.emit("launch_status", "Game started!");

        if hide_launcher {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
        }

        // ── Start Discord Rich Presence (if enabled) ────────────────────────────────────────
        // TODO(roadmap): this default is Mojang's Minecraft Discord app id; create Perch's own.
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

        // Forward stdout to the frontend; on exit stop Discord, free the launch lock, report the exit code
        let app_clone = app.clone();
        tokio::spawn(async move {
            if let Some(stdout) = child.stdout.take() {
                use tokio::io::{AsyncBufReadExt, BufReader};
                let mut reader = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let _ = app_clone.emit("game_log", &line);
                }
            }
            let status = child.wait().await;
            tracing::info!("Game exited: {:?}", status);
            let code: Option<i32> = status.as_ref().ok().and_then(|s| s.code());

            if let Some(handle) = discord_handle {
                handle.stop();
            }

            GAME_RUNNING.store(false, Ordering::SeqCst);

            if hide_launcher {
                if let Some(w) = app_clone.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }

            let _ = app_clone.emit("game_exited", code);
        });

        Ok(())
    }

    async fn resolve_version_profile(
        http: &Client,
        data_dir: &Path,
        instance: &Instance,
    ) -> Result<VersionProfile> {
        match instance.loader {
            LoaderType::Vanilla => {
                Self::fetch_vanilla_profile(http, data_dir, &instance.version).await
            }
            LoaderType::Fabric => {
                if let Some(v) = &instance.loader_version {
                    if !is_safe_component(v) {
                        return Err(anyhow!("Invalid Fabric loader version in instance"));
                    }
                }
                Self::fetch_fabric_profile(http, data_dir, &instance.version, &instance.loader_version).await
            }
            LoaderType::Forge => Err(anyhow!(
                "Forge instances are not supported yet. Please use Fabric or Vanilla."
            )),
        }
    }

    async fn fetch_vanilla_profile(
        http: &Client,
        data_dir: &Path,
        version: &str,
    ) -> Result<VersionProfile> {
        if !is_safe_component(version) {
            return Err(anyhow!("Invalid version id: {}", version));
        }

        let profile_path = data_dir
            .join("versions")
            .join(version)
            .join(format!("{}.json", version));

        // Use the cached profile when present, so launching works offline after the first run.
        let profile_json = if profile_path.exists() {
            tokio::fs::read_to_string(&profile_path).await?
        } else {
            let manifest: VersionManifest = http
                .get(VERSION_MANIFEST)
                .send().await?
                .error_for_status()?
                .json().await?;

            let entry = manifest.versions.iter()
                .find(|v| v.id == version)
                .ok_or_else(|| anyhow!("Version not found: {}", version))?;

            let json = http.get(&entry.url).send().await?
                .error_for_status()?
                .text().await?;

            // Verify against the manifest's SHA-1 before caching
            if !sha1_hex(json.as_bytes()).eq_ignore_ascii_case(&entry.sha1) {
                return Err(anyhow!("Version JSON for {} failed its integrity check", version));
            }
            write_atomic(&profile_path, json.as_bytes()).await?;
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
        // Get latest Fabric loader version if not specified
        let loader_ver = if let Some(v) = loader_version {
            v.clone()
        } else {
            let loaders: Vec<FabricLoaderVersion> = http
                .get(format!("{}/{}", FABRIC_LOADER_META, mc_version))
                .send().await?
                .error_for_status()?
                .json().await?;
            loaders.first()
                .ok_or_else(|| anyhow!("No Fabric loaders for {}", mc_version))?
                .loader.version.clone()
        };
        if !is_safe_component(&loader_ver) {
            return Err(anyhow!("Invalid Fabric loader version"));
        }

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
            let json = http.get(&profile_url).send().await?
                .error_for_status()?
                .text().await?;
            write_atomic(&profile_path, json.as_bytes()).await?;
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
                    Some(fab_args) => {
                        if fab_args.game.is_none() {
                            fab_args.game = vanilla_args.game;
                        }
                        // Vanilla JVM args (e.g. -Dminecraft.launcher.brand) are kept too
                        let mut jvm = vanilla_args.jvm.unwrap_or_default();
                        if let Some(own) = fab_args.jvm.take() {
                            jvm.extend(own);
                        }
                        fab_args.jvm = Some(jvm);
                    }
                    None => fabric.arguments = Some(vanilla_args),
                }
            }
            if fabric.minecraft_arguments.is_none() {
                fabric.minecraft_arguments = vanilla.minecraft_arguments;
            }
        }

        Ok(fabric)
    }

    /// Downloads all applicable libraries. Any failure aborts the launch with a clear message,
    /// because starting with a partial classpath only produces an unexplained crash.
    async fn download_libraries(
        http: &Client,
        libs_dir: &Path,
        libraries: &[Library],
    ) -> Result<Vec<String>> {
        let mut classpath = Vec::new();
        let mut handles = Vec::new();
        let sem = std::sync::Arc::new(tokio::sync::Semaphore::new(8));
        let mut seen: HashSet<String> = HashSet::new();

        for lib in libraries {
            // Check OS / arch rules
            if !Self::library_applies(lib) {
                continue;
            }

            let (rel, url, hash): (String, String, Option<String>) =
                if let Some(artifact) = lib.downloads.as_ref().and_then(|d| d.artifact.as_ref()) {
                    match artifact.path.as_deref() {
                        Some(p) if is_safe_rel(p) => (p.to_string(), artifact.url.clone(), artifact.sha1.clone()),
                        _ => continue,
                    }
                } else if let (Some(base), None) = (&lib.url, &lib.downloads) {
                    // Maven-style lib with url base (Fabric)
                    let rel = Self::maven_path(&lib.name);
                    if !is_safe_rel(&rel) {
                        continue;
                    }
                    let full = format!("{}{}", base, rel);
                    (rel, full, None)
                } else {
                    continue;
                };

            if !seen.insert(rel.clone()) {
                continue; // same file listed twice (vanilla + loader profile)
            }

            let lib_path = libs_dir.join(&rel);
            classpath.push(lib_path.to_string_lossy().to_string());

            let http = http.clone();
            let sem = sem.clone();
            handles.push(tokio::spawn(async move {
                let _permit = sem
                    .acquire()
                    .await
                    .map_err(|e| anyhow!("download queue closed: {}", e))?;
                download_file_with_hash(&http, &url, &lib_path, hash.as_deref()).await
            }));
        }

        let mut failed: Vec<String> = Vec::new();
        for h in handles {
            match h.await {
                Ok(Ok(())) => {}
                Ok(Err(e)) => failed.push(e.to_string()),
                Err(e) => failed.push(e.to_string()),
            }
        }
        if !failed.is_empty() {
            return Err(anyhow!(
                "{} game libraries could not be downloaded (first error: {}). Check your internet connection and try again.",
                failed.len(),
                failed[0]
            ));
        }

        Ok(classpath)
    }

    fn os_rule_matches(os: &OsRule) -> bool {
        let current_os = if cfg!(target_os = "windows") { "windows" }
            else if cfg!(target_os = "macos") { "osx" }
            else { "linux" };

        let name_ok = match os.name.as_deref() {
            Some(n) => n == current_os,
            None => true,
        };
        let arch_ok = match os.arch.as_deref() {
            Some("x86") => cfg!(target_arch = "x86"),
            Some("arm64") | Some("aarch64") => cfg!(target_arch = "aarch64"),
            Some(_) => false,
            None => true,
        };
        name_ok && arch_ok
    }

    fn library_applies(lib: &Library) -> bool {
        let rules = match &lib.rules {
            Some(r) => r,
            None => return true,
        };

        // Mojang semantics: with rules present the default is "disallow"; rules apply in order.
        let mut allow = false;
        for rule in rules {
            let matches = rule.os.as_ref().map_or(true, Self::os_rule_matches);
            match rule.action.as_str() {
                "allow" => {
                    if matches {
                        allow = true;
                    }
                }
                "disallow" => {
                    if matches {
                        allow = false;
                    }
                }
                _ => {}
            }
        }
        allow
    }

    fn maven_path(name: &str) -> String {
        // "net.fabricmc:fabric-loader:0.15.0" → "net/fabricmc/fabric-loader/0.15.0/fabric-loader-0.15.0.jar"
        // Also handles "group:artifact:version:classifier" and a trailing "@ext".
        let (coords, ext) = match name.split_once('@') {
            Some((c, e)) => (c, e),
            None => (name, "jar"),
        };
        let parts: Vec<&str> = coords.split(':').collect();
        if parts.len() < 3 {
            return String::new();
        }
        let group = parts[0].replace('.', "/");
        let artifact = parts[1];
        let version = parts[2];
        let classifier = parts.get(3).map(|c| format!("-{}", c)).unwrap_or_default();
        format!("{}/{}/{}/{}-{}{}.{}", group, artifact, version, artifact, version, classifier, ext)
    }

    async fn download_client_jar(
        http: &Client,
        versions_dir: &Path,
        profile: &VersionProfile,
    ) -> Result<PathBuf> {
        if !is_safe_component(&profile.id) {
            return Err(anyhow!("Invalid version profile id"));
        }
        let jar_path = versions_dir
            .join(&profile.id)
            .join(format!("{}.jar", profile.id));

        let client = profile.downloads.as_ref()
            .and_then(|d| d.get("client"))
            .ok_or_else(|| anyhow!("Version profile has no client download"))?;

        download_file_with_hash(
            http,
            &client.url,
            &jar_path,
            client.sha1.as_deref(),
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
        if !is_safe_component(&meta.id) {
            return Err(anyhow!("Invalid asset index id"));
        }
        let index_path = assets_dir.join("indexes").join(format!("{}.json", meta.id));

        let index_json = if index_path.exists() {
            tokio::fs::read_to_string(&index_path).await?
        } else {
            let json = http.get(&meta.url).send().await?
                .error_for_status()?
                .text().await?;
            if !sha1_hex(json.as_bytes()).eq_ignore_ascii_case(&meta.sha1) {
                return Err(anyhow!("Asset index {} failed its integrity check", meta.id));
            }
            write_atomic(&index_path, json.as_bytes()).await?;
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
            tracing::warn!("Perch mod JAR missing or invalid at {:?}", blossom_jar);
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
        // 1. Use explicitly configured path
        if let Some(path) = &config.java_path {
            if !path.is_empty() && tokio::fs::metadata(path).await.is_ok() {
                return Ok(path.clone());
            }
        }

        // 2. Detect Java that Perch downloaded earlier, then system installs
        let installs = java::detect_java(Some(app)).await;
        for install in &installs {
            let major: u8 = install.version
                .split('.')
                .next()
                .and_then(|v| v.parse().ok())
                .unwrap_or(0);
            if major >= required_version {
                return Ok(install.path.clone());
            }
        }

        // 3. Auto-download (reused from then on, see java::detect_java)
        tracing::info!("No suitable Java found, downloading Java {}", required_version);
        let path = java::download_java(app, required_version).await?;
        Ok(path)
    }

    fn build_jvm_args(memory_mb: u32, extra_args: &Option<String>) -> Vec<String> {
        let mut args = vec![
            format!("-Xms{}M", (memory_mb / 2).max(256)),
            format!("-Xmx{}M", memory_mb),
            // ── Aikar's JVM Flags (without AlwaysPreTouch: it is a server flag that slows client
            //    startup and commits all RAM up front) ──
            "-XX:+UseG1GC".to_string(),
            "-XX:+ParallelRefProcEnabled".to_string(),
            "-XX:MaxGCPauseMillis=200".to_string(),
            "-XX:+UnlockExperimentalVMOptions".to_string(),
            "-XX:+DisableExplicitGC".to_string(),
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
            // Increase thread stack size — prevents stack overflows with deep mod chains
            "-Xss1M".to_string(),
            // Consistent UTF-8 encoding across all locales
            "-Dfile.encoding=UTF-8".to_string(),
            // Prevent log4j JNDI lookups
            "-Dlog4j2.formatMsgNoLookups=true".to_string(),
            "-Djava.rmi.server.useCodebaseOnly=true".to_string(),
        ];

        if let Some(extra) = extra_args {
            for arg in extra.split_whitespace() {
                args.push(arg.to_string());
            }
        }

        args
    }

    fn build_game_args(
        profile: &VersionProfile,
        account: &crate::auth::AuthAccount,
        game_dir: &Path,
        assets_dir: &Path,
        natives_dir: &Path,
        asset_index_name: &str,
    ) -> Vec<String> {
        let replacements: HashMap<&str, String> = [
            ("${auth_player_name}", account.username.clone()),
            ("${version_name}", profile.id.clone()),
            ("${game_directory}", game_dir.to_string_lossy().to_string()),
            ("${assets_root}", assets_dir.to_string_lossy().to_string()),
            ("${assets_index_name}", asset_index_name.to_string()),
            ("${auth_uuid}", account.uuid.clone()),
            ("${auth_access_token}", account.access_token.clone()),
            ("${user_type}", "msa".to_string()),
            ("${version_type}", "release".to_string()),
            ("${natives_directory}", natives_dir.to_string_lossy().to_string()),
            ("${launcher_name}", "PerchClient".to_string()),
            ("${launcher_version}", env!("CARGO_PKG_VERSION").to_string()),
        ]
        .into_iter()
        .collect();

        let mut args = Vec::new();

        if let Some(arguments) = &profile.arguments {
            if let Some(game) = &arguments.game {
                for arg in game {
                    match arg {
                        serde_json::Value::String(s) => {
                            args.push(Self::replace_vars(s, &replacements));
                        }
                        _ => {} // Rule-based (conditional) args are not evaluated yet
                    }
                }
            }
        } else if let Some(mc_args) = &profile.minecraft_arguments {
            for part in mc_args.split_whitespace() {
                args.push(Self::replace_vars(part, &replacements));
            }
        }

        args
    }

    /// Drops any argument that still contains an unresolved `${...}` placeholder, together with the
    /// `--flag` in front of it, so Minecraft never receives a literal placeholder as a value.
    fn strip_unresolved(args: Vec<String>) -> Vec<String> {
        let mut out: Vec<String> = Vec::with_capacity(args.len());
        for a in args {
            if a.contains("${") {
                if out.last().map_or(false, |p| p.starts_with("--")) {
                    out.pop();
                }
                continue;
            }
            out.push(a);
        }
        out
    }

    fn replace_vars(s: &str, vars: &HashMap<&str, String>) -> String {
        let mut result = s.to_string();
        for (k, v) in vars {
            result = result.replace(k, v);
        }
        result
    }
}

// ─── Instance validation (the webview supplies these, so never trust them) ──────────────────────────────────────────────

fn validate_instance(inst: &mut Instance) -> Result<(), String> {
    let id_ok = !inst.id.is_empty()
        && inst.id.len() <= 64
        && inst.id.chars().all(|c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !id_ok {
        return Err("Invalid instance id".to_string());
    }
    let name = inst.name.trim().to_string();
    if name.is_empty() || name.chars().count() > 64 {
        return Err("Instance name must be 1-64 characters".to_string());
    }
    inst.name = name;
    if !is_safe_component(&inst.version) {
        return Err("Invalid Minecraft version".to_string());
    }
    if let Some(v) = &inst.loader_version {
        if !is_safe_component(v) {
            return Err("Invalid loader version".to_string());
        }
    }
    if let Some(dir) = &inst.game_dir {
        if dir.contains("..") {
            return Err("Invalid game directory".to_string());
        }
    }
    for m in &inst.custom_mods {
        if !m.to_ascii_lowercase().ends_with(".jar") {
            return Err(format!("Not a .jar file: {}", m));
        }
    }
    inst.memory_mb = inst.memory_mb.clamp(512, 65536);
    Ok(())
}

// ─── Tauri Commands ────────────────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cmd_launch_game(app: AppHandle, opts: LaunchOptions) -> Result<(), String> {
    GameLauncher::launch(&app, opts).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_versions() -> Result<VersionManifest, String> {
    let http = Client::builder()
        .user_agent("PerchClient/1.0")
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    http.get(VERSION_MANIFEST)
        .send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| e.to_string())?
        .json::<VersionManifest>().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_instances(app: AppHandle) -> Result<Vec<Instance>, String> {
    let config = crate::config::load_config(&app).await.map_err(|e| e.to_string())?;
    Ok(config.instances)
}

#[tauri::command]
pub async fn cmd_create_instance(app: AppHandle, mut instance: Instance) -> Result<(), String> {
    validate_instance(&mut instance)?;
    let _guard = crate::config::lock().await;
    let mut config = crate::config::load_config(&app).await.map_err(|e| e.to_string())?;
    if config.instances.iter().any(|i| i.id == instance.id) {
        return Err("An instance with this id already exists".to_string());
    }
    config.instances.push(instance);
    crate::config::save_config(&app, &config).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_delete_instance(app: AppHandle, id: String) -> Result<(), String> {
    let _guard = crate::config::lock().await;
    let mut config = crate::config::load_config(&app).await.map_err(|e| e.to_string())?;
    let before = config.instances.len();
    config.instances.retain(|i| i.id != id);
    if config.instances.len() == before {
        return Err("Instance not found".to_string());
    }
    // Only the config entry is removed; the instance's worlds and files stay on disk.
    crate::config::save_config(&app, &config).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_update_instance(app: AppHandle, mut instance: Instance) -> Result<(), String> {
    validate_instance(&mut instance)?;
    let _guard = crate::config::lock().await;
    let mut config = crate::config::load_config(&app).await.map_err(|e| e.to_string())?;
    match config.instances.iter_mut().find(|i| i.id == instance.id) {
        Some(existing) => *existing = instance,
        None => return Err("Instance not found".to_string()),
    }
    crate::config::save_config(&app, &config).await.map_err(|e| e.to_string())
}
