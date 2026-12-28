// Game Launcher Module — Handles version resolution, library/asset download, JVM spawn
// Supports Vanilla and Fabric with per-instance memory limits

mod arguments;
pub(crate) mod discovery;
mod local_cache;
pub(crate) mod tools;
pub(crate) mod updates;

fn launch_http() -> Result<Client> {
    Ok(Client::builder()
        .user_agent("PerchClient/1.1.0")
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("too many redirects");
            }
            let target = attempt.url();
            if crate::assets::is_allowed_download_host(target)
                && target.scheme() == "https"
                && target.port_or_known_default() == Some(443)
                && target.username().is_empty()
                && target.password().is_none()
            {
                attempt.follow()
            } else {
                attempt.error("only HTTPS redirects are permitted")
            }
        }))
        .build()?)
}
mod managed_mods;
mod performance;

use anyhow::{anyhow, bail, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tauri::{AppHandle, Emitter, Manager};

use crate::assets::{self, download_file_with_hash, AssetIndex};
use crate::config::{AppConfig, Instance, KeybindConfig, LoaderType, ModConfig};
use crate::java;

// ─── Mojang API Types ────────────────────────────────────────────────────────

const VERSION_MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const MAX_VERSION_MANIFEST_BYTES: u64 = 8 * 1024 * 1024;
const FABRIC_LOADER_META: &str = "https://meta.fabricmc.net/v2/versions/loader";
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
    stable: bool,
}

fn stable_loader(loaders: &[FabricLoaderVersion]) -> Option<&str> {
    loaders
        .iter()
        .find(|entry| entry.loader.stable)
        .map(|entry| entry.loader.version.as_str())
}

// ─── Launch Options ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchOptions {
    pub instance_id: String,
    pub account_uuid: String,
    pub close_launcher: bool,
    #[serde(default)]
    pub recovery: bool,
    #[serde(default)]
    pub auto_memory: bool,
    #[serde(default)]
    pub performance: Option<performance::Performance>,
}

// ─── Game Launcher ────────────────────────────────────────────────────────────

// Match the single game session shown by the launcher, even after a UI reload.
static SESSION: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

// Claim only fresh copies or bytes identical to the requested bundle.
// A changed or legacy unowned file stays untouched until its owner moves it.
async fn sync_builtin(game: &Path, bundle: Option<&Path>) -> Result<()> {
    let dir = game.join("mods");
    if bundle.is_none() && !dir.try_exists()? {
        return Ok(());
    }
    tokio::fs::create_dir_all(&dir).await?;
    anyhow::ensure!(tools::directory(&dir), "Expected a regular mods folder");
    let file = dir.join("perch-client-mod.jar");
    let receipt = game.join(".perch-bundled.sha256");
    // Older launchers used a different filename. Require both the exact
    // legacy name and our matching receipt before taking ownership.
    if !file.try_exists()? && (bundle.is_some() || receipt.try_exists()?) {
        use sha2::{Digest, Sha256};
        const PREVIOUS_JAR_SHA256: &str =
            "54517dc8c2d32c2fa6eb156134355594ecb9141a29914d8f6a2d1d7b710fdfa9";
        let mut entries = tokio::fs::read_dir(&dir).await?;
        while let Some(entry) = entries.next_entry().await? {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if !name.ends_with("-client-mod.jar")
                || hex::encode(Sha256::digest(name.as_bytes())) != PREVIOUS_JAR_SHA256
            {
                continue;
            }
            let old = entry.path();
            anyhow::ensure!(
                tools::regular(&receipt)
                    && receipt.metadata()?.len() == 64
                    && tools::regular(&old)
                    && managed_mods::digest(&old).await?
                        == tokio::fs::read_to_string(&receipt).await?,
                "Conflicting or modified legacy HUD mod. Back it up outside mods before launching."
            );
            tokio::fs::rename(old, &file).await?;
            break;
        }
    }
    let desired = match bundle {
        Some(path) => Some(managed_mods::digest(path).await?),
        None => None,
    };
    if file.try_exists()? {
        anyhow::ensure!(tools::regular(&file), "Expected regular bundled mod file");
        let current = managed_mods::digest(&file).await?;
        if desired.as_ref() != Some(&current) {
            let owned = tools::regular(&receipt)
                && tokio::fs::metadata(&receipt).await?.len() == 64
                && tokio::fs::read_to_string(&receipt).await? == current;
            anyhow::ensure!(owned,"Unrecognized perch-client-mod.jar. Back it up outside mods before launching. Your file was kept.");
            if bundle.is_none() {
                tokio::fs::remove_file(file).await?;
                tokio::fs::remove_file(receipt).await?;
                return Ok(());
            }
        } else if tools::regular(&receipt)
            && tokio::fs::metadata(&receipt).await?.len() == 64
            && tokio::fs::read_to_string(&receipt).await? == current
        {
            return Ok(());
        }
    }
    if let (Some(src), Some(hash)) = (bundle, desired) {
        let tmp = game.join(format!(".bundle-{}.tmp", uuid::Uuid::new_v4()));
        tokio::fs::write(&tmp, &hash).await?;
        let result = async {
            install_jar(src, &file).await?;
            anyhow::ensure!(
                managed_mods::digest(&file).await? == hash,
                "Bundled copy failed verification"
            );
            tokio::fs::rename(&tmp, &receipt).await?;
            Ok(())
        }
        .await;
        if result.is_err() {
            let _ = tokio::fs::remove_file(tmp).await;
        }
        return result;
    }
    Ok(())
}

#[tokio::test]
async fn bundle_preserves_unknown_and_changed_files() {
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    let file = root.join("mods/perch-client-mod.jar");
    let src = root.join("source");
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&src, b"bundle").unwrap();
    std::fs::write(&file, b"manual").unwrap();
    assert!(sync_builtin(&root, Some(&src)).await.is_err());
    assert!(sync_builtin(&root, None).await.is_err());
    assert_eq!(std::fs::read(&file).unwrap(), b"manual");
    std::fs::remove_file(&file).unwrap();
    sync_builtin(&root, Some(&src)).await.unwrap();
    std::fs::write(&file, b"user change").unwrap();
    assert!(sync_builtin(&root, None).await.is_err());
    assert_eq!(std::fs::read(&file).unwrap(), b"user change");
    std::fs::write(&file, b"bundle").unwrap();
    sync_builtin(&root, None).await.unwrap();
    assert!(!file.exists());
    std::fs::remove_dir_all(root).unwrap();
}

async fn install_jar(source: &Path, destination: &Path) -> Result<()> {
    let source = tokio::fs::canonicalize(source).await?;
    if let Ok(existing) = tokio::fs::canonicalize(destination).await {
        if existing == source {
            return Ok(());
        }
    }

    // Stage alongside the target so a failed copy never truncates the previous JAR.
    let temp = destination.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let result: Result<()> = async {
        let bytes = tokio::fs::copy(source, &temp).await?;
        if bytes == 0 {
            bail!("Mod JAR is empty");
        }
        tokio::fs::rename(&temp, destination).await?;
        Ok(())
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(temp).await;
    }
    result
}

fn bundled_jar(instance: &Instance) -> Option<&'static str> {
    if instance.loader != LoaderType::Fabric {
        return None;
    }
    match instance.version.as_str() {
        "1.21.6" => Some("perch-1.21.6.jar"),
        "1.21.7" => Some("perch-1.21.7.jar"),
        "1.21.8" => Some("perch-1.21.8.jar"),
        "1.21.9" => Some("perch-1.21.9.jar"),
        "1.21.10" => Some("perch-1.21.10.jar"),
        "1.21.11" => Some("perch-1.21.11.jar"),
        "26.1" => Some("perch-26.1.jar"),
        "26.1.1" => Some("perch-26.1.1.jar"),
        "26.1.2" => Some("perch-client-mod.jar"),
        "26.2" => Some("perch-26.2.jar"),
        "26.3" => Some("perch-26.3.jar"),
        "26.4" => Some("perch-26.4.jar"),
        "26.4.1" => Some("perch-26.4.1.jar"),
        _ => None,
    }
}

pub struct GameLauncher;

impl GameLauncher {
    pub async fn launch(app: &AppHandle, opts: LaunchOptions) -> Result<()> {
        let mut timings = tools::Timings::new();
        let session = SESSION
            .try_lock()
            .map_err(|_| anyhow!("Minecraft is already starting or running"))?;
        let config = crate::config::read_metadata(app).await?;

        let mut instance = config
            .instances
            .iter()
            .find(|i| i.id == opts.instance_id)
            .cloned()
            .ok_or_else(|| anyhow!("Instance not found: {}", opts.instance_id))?;
        crate::config::validate_instance(&instance)
            .map_err(|error| anyhow!("Invalid instance configuration: {}", error))?;
        if opts.recovery {
            anyhow::ensure!(
                instance.game_dir.is_none(),
                "Use a managed profile for recovery"
            );
            instance.disabled_mods = instance.custom_mods.clone();
            instance.java_args = None;
        }
        if opts.auto_memory {
            let count = instance
                .custom_mods
                .iter()
                .filter(|p| !instance.disabled_mods.contains(p))
                .count();
            instance.memory_mb = automatic_heap(crate::cmd_get_system_ram().await, count);
        }
        validate_instance_id(&instance.id)?;
        validate_path_component(&instance.version, "Minecraft version")?;

        let http = launch_http()?;

        let mut base_account = config
            .accounts
            .iter()
            .find(|a| a.uuid == opts.account_uuid)
            .cloned()
            .ok_or_else(|| anyhow!("Account not found: {}", opts.account_uuid))?;

        crate::auth::hydrate_account_credentials(&mut base_account)?;

        // Refresh Minecraft access token if expired or within 5 minutes of expiry
        let account = {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            if base_account.access_token.is_empty()
                || base_account.expires_at.saturating_sub(now) < 300
            {
                let _ = app.emit("launch_status", "Refreshing account token...");
                let refreshed = crate::auth::AuthManager::refresh_account(&http, &base_account)
                    .await
                    .map_err(|error| anyhow!(
                        "Microsoft sign-in expired or refresh failed. Sign in again before launching: {error}"
                    ))?;

                let _guard = crate::config::acquire_config_lock().await;
                let mut latest_config = crate::config::load_config(app).await?;
                let Some(stored_account) = latest_config
                    .accounts
                    .iter_mut()
                    .find(|account| account.uuid == refreshed.uuid)
                else {
                    return Err(anyhow!(
                        "Account was removed while its token was refreshing"
                    ));
                };
                *stored_account = refreshed.clone();
                crate::config::save_config(app, &latest_config).await?;
                refreshed
            } else {
                base_account
            }
        };

        let data_dir = crate::config::storage_dir(app)?;
        timings.mark("account");
        let game_dir = if let Some(dir) = &instance.game_dir {
            PathBuf::from(dir)
        } else {
            data_dir.join("instances").join(&instance.id)
        };

        tokio::fs::create_dir_all(&game_dir).await?;

        let _ = app.emit("launch_status", "Resolving version manifest...");

        // ── 1. Resolve version profile ────────────────────────────────────────
        let version_profile =
            Self::resolve_version_profile(&http, app, &data_dir, &instance).await?;

        // Drain all three independent writers before releasing the session lock.
        let _ = app.emit(
            "launch_status",
            "Preparing libraries, Minecraft and assets...",
        );
        timings.mark("metadata");
        let libs_dir = data_dir.join("libraries");
        let versions_dir = data_dir.join("versions");
        let assets_dir = data_dir.join("assets");
        let asset_index = version_profile
            .asset_index
            .as_ref()
            .ok_or_else(|| anyhow!("No assetIndex found in version profile"))?;
        let (libraries, client, assets) = tokio::join!(
            Self::download_libraries(&http, &libs_dir, &version_profile.libraries),
            Self::download_client_jar(&http, &versions_dir, &version_profile),
            Self::ensure_assets(&http, app, &assets_dir, asset_index),
        );
        let classpath = libraries?;
        let client_jar = client?;
        assets?;
        timings.mark("game and assets");

        // Only install the bundled mod on the Minecraft version it targets.
        let cape_url = config
            .cosmetics
            .capes
            .get(&opts.account_uuid)
            .cloned()
            .unwrap_or_default();
        if let Some(resource) = bundled_jar(&instance) {
            let _ = app.emit("launch_status", "Installing Perch mods...");
            Self::inject_perch_mods(
                app,
                &game_dir,
                &instance.mods,
                &instance.keybinds,
                resource,
                cape_url,
            )
            .await?;
        } else {
            sync_builtin(&game_dir, None).await?;
        }

        let _ = app.emit("launch_status", "Checking custom mods...");
        managed_mods::sync(&game_dir, &instance).await?;
        timings.mark("mods");

        // ── 6. Resolve Java ───────────────────────────────────────────────────
        let java_ver = version_profile
            .java_version
            .as_ref()
            .map(|j| j.major_version)
            .unwrap_or(21);
        let _ = app.emit("launch_status", format!("Resolving Java {java_ver}..."));
        let java_exe = Self::resolve_java(app, &config, java_ver).await?;
        timings.mark("Java");

        // ── 7. Build classpath ────────────────────────────────────────────────
        let mut full_classpath = classpath;
        full_classpath.push(client_jar.to_string_lossy().to_string());

        // NOTE: Do NOT add perch-client-mod.jar to the classpath here.
        // It is a Fabric mod and must be loaded exclusively through Fabric's mods/
        // folder. Adding it to -cp causes Fabric's KnotClassLoader to delegate class
        // loading to the parent (system) classloader, which makes the entrypoint class
        // invisible to Knot → ClassNotFoundException at launch.

        let cp_sep = if cfg!(target_os = "windows") {
            ";"
        } else {
            ":"
        };
        let classpath_str = full_classpath.join(cp_sep);

        let natives_dir = data_dir.join("natives").join(&instance.version);
        // ── 8. Build JVM and game arguments using Mojang's rule evaluation ────
        let replacements = Self::build_argument_replacements(
            &version_profile,
            &account,
            &game_dir,
            &assets_dir,
            &natives_dir,
            asset_index.id.as_str(),
            &libs_dir,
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
        if !jvm_args
            .iter()
            .any(|argument| argument == "-cp" || argument == "-classpath")
        {
            jvm_args.push("-cp".to_string());
            jvm_args.push(classpath_str.clone());
        }
        if !jvm_args
            .iter()
            .any(|argument| argument.starts_with("-Djava.library.path="))
        {
            jvm_args.push(format!("-Djava.library.path={}", natives_dir.display()));
        }
        let mut game_args = Self::build_game_args(&version_profile, &replacements, &features)?;
        if let Some(tuning) = opts
            .performance
            .as_ref()
            .filter(|_| bundled_jar(&instance).is_some())
        {
            tuning.apply(&instance.version, &mut jvm_args, &mut game_args)?;
        }

        // ── 10. Ensure natives directory exists (LWJGL 3 extracts here if needed)
        tokio::fs::create_dir_all(&natives_dir).await?;

        // ── 11. Spawn JVM process ─────────────────────────────────────────────
        let _ = app.emit("launch_status", "Launching Minecraft...");

        let mut cmd = java::background_command(&java_exe);
        cmd.args(&jvm_args)
            .arg(&version_profile.main_class)
            .args(&game_args)
            .current_dir(&game_dir)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .stdin(Stdio::null());

        tracing::info!("Starting Minecraft {}", instance.version);
        let mut child = cmd.spawn()?;
        timings.mark("spawn");
        timings.finish(instance.id.clone());

        if opts.close_launcher {
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = window.hide() {
                    tracing::warn!("Could not hide launcher: {error}");
                } else {
                    crate::webview_power(&window, true);
                }
            }
        }

        let _ = app.emit("launch_status", "Game started!");

        // ── Start Discord Rich Presence (if enabled) ──────────────────────────
        // Uses the Minecraft Discord app ID by default — no registration needed.
        // Users can override with their own app ID in settings.
        const MINECRAFT_DISCORD_APP_ID: &str = "438122941302046720";
        let discord_app_id = if config.settings.discord_app_id.is_empty() {
            MINECRAFT_DISCORD_APP_ID
        } else {
            config.settings.discord_app_id.as_str()
        };
        let discord_id = config
            .settings
            .discord_rpc
            .then(|| discord_app_id.to_owned());
        let version = instance.version.clone();
        let app_clone = app.clone();
        tokio::spawn(async move {
            // Game exit cancels an unfinished handshake, even if Discord stalls.
            let status = if let Some(id) = discord_id {
                tokio::select! {
                    status = child.wait() => status,
                    result = crate::discord::start_rpc(&id, version) => {
                        let handle = result.inspect_err(|e| tracing::warn!("Discord RPC: {e}")).ok();
                        let status = child.wait().await;
                        if let Some(handle) = handle { handle.stop(); }
                        status
                    }
                }
            } else {
                child.wait().await
            };
            tracing::info!("Game exited: {:?}", status);

            if opts.close_launcher {
                if let Some(window) = app_clone.get_webview_window("main") {
                    crate::webview_power(&window, false);
                    let _ = window.show();
                }
            }
            let success = status.is_ok_and(|exit| exit.success());
            drop(session);
            let _ = app_clone.emit("game_exited", success);
        });

        Ok(())
    }

    async fn resolve_version_profile(
        http: &Client,
        _app: &AppHandle,
        data_dir: &Path,
        instance: &Instance,
    ) -> Result<VersionProfile> {
        match instance.loader {
            LoaderType::Vanilla => {
                Self::fetch_vanilla_profile(http, data_dir, &instance.version).await
            }
            LoaderType::Fabric => {
                Self::fetch_fabric_profile(
                    http,
                    data_dir,
                    &instance.version,
                    &instance.loader_version,
                )
                .await
            }
            LoaderType::Forge => {
                bail!("Forge is not supported yet. Choose Fabric or Vanilla in Instances.")
            }
        }
    }

    async fn fetch_vanilla_profile(
        http: &Client,
        data_dir: &Path,
        version: &str,
    ) -> Result<VersionProfile> {
        validate_path_component(version, "Minecraft version")?;
        let profile_path = data_dir
            .join("versions")
            .join(version)
            .join(format!("{version}.json"));
        let manifest = match cached_manifest(Some(version)).await {
            Ok(m) => m,
            Err(error) => {
                return local_cache::vanilla(&profile_path, version)
                    .await
                    .map_err(|_| anyhow!(error))
            }
        };

        let entry = manifest
            .versions
            .iter()
            .find(|v| v.id == version)
            .ok_or_else(|| anyhow!("Version not found: {}", version))?;

        download_file_with_hash(http, &entry.url, &profile_path, Some(&entry.sha1)).await?;
        let profile_json = tokio::fs::read_to_string(&profile_path).await?;
        let profile: VersionProfile = serde_json::from_str(&profile_json)?;
        anyhow::ensure!(profile.id == version, "Unexpected version ID");
        let receipt = profile_path.with_extension("json.perch-sha1");
        if local_cache::small(&receipt).await.as_deref() != Some(entry.sha1.as_str()) {
            let _ = local_cache::replace(&receipt, entry.sha1.as_bytes()).await;
        }
        Ok(profile)
    }

    async fn fabric_metadata(
        http: &Client,
        data_dir: &Path,
        mc_version: &str,
        loader_version: &Option<String>,
    ) -> Result<VersionProfile> {
        // Get latest Fabric loader version if not specified
        let choice = data_dir
            .join("versions")
            .join(mc_version)
            .join("perch-stable-loader.txt");
        let loader_ver = if let Some(v) = loader_version {
            v.clone()
        } else {
            match http
                .get(format!("{}/{}", FABRIC_LOADER_META, mc_version))
                .send()
                .await
            {
                Ok(response) => {
                    let loaders: Vec<FabricLoaderVersion> =
                        response.error_for_status()?.json().await?;
                    stable_loader(&loaders)
                        .ok_or_else(|| anyhow!("No stable Fabric loader for {}", mc_version))?
                        .to_owned()
                }
                Err(error) => local_cache::small(&choice).await.ok_or(error)?,
            }
        };

        validate_path_component(&loader_ver, "Fabric loader version")?;
        let profile_url = FABRIC_PROFILE_URL
            .replace("{MC}", mc_version)
            .replace("{LOADER}", &loader_ver);

        let profile_path = data_dir
            .join("versions")
            .join(format!("fabric-loader-{}-{}", loader_ver, mc_version))
            .join(format!("fabric-loader-{}-{}.json", loader_ver, mc_version));

        const LIMIT: u64 = 4 << 20;
        if tokio::fs::metadata(&profile_path)
            .await
            .is_ok_and(|m| m.len() <= LIMIT)
        {
            if let Ok(bytes) = tokio::fs::read(&profile_path).await {
                if let Ok(profile) = parse_fabric(&bytes, mc_version) {
                    if loader_version.is_none()
                        && local_cache::small(&choice).await.as_deref() != Some(&loader_ver)
                    {
                        let _ = local_cache::replace(&choice, loader_ver.as_bytes()).await;
                    }
                    return Ok(profile);
                }
            }
        }
        let mut response = http.get(&profile_url).send().await?.error_for_status()?;
        anyhow::ensure!(
            response.url().as_str() == profile_url,
            "Unexpected Fabric metadata redirect"
        );
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            anyhow::ensure!(
                (bytes.len() + chunk.len()) as u64 <= LIMIT,
                "Fabric profile too large"
            );
            bytes.extend_from_slice(&chunk);
        }
        let profile = parse_fabric(&bytes, mc_version)?;
        if let Some(parent) = profile_path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        local_cache::replace(&profile_path, &bytes).await?;
        if loader_version.is_none() {
            let _ = local_cache::replace(&choice, loader_ver.as_bytes()).await;
        }
        Ok(profile)
    }

    async fn fetch_fabric_profile(
        http: &Client,
        data_dir: &Path,
        mc_version: &str,
        loader_version: &Option<String>,
    ) -> Result<VersionProfile> {
        validate_path_component(mc_version, "Minecraft version")?;
        let (mut fabric, vanilla) = tokio::try_join!(
            Self::fabric_metadata(http, data_dir, mc_version, loader_version),
            Self::fetch_vanilla_profile(http, data_dir, mc_version)
        )?;
        {
            // Merge vanilla libraries into fabric
            fabric.libraries.extend(vanilla.libraries);
            // Use vanilla downloads for client jar
            fabric.downloads = vanilla.downloads;
            fabric.java_version = vanilla.java_version.or(fabric.java_version);
            if fabric.assets.is_empty() {
                fabric.assets = vanilla.assets;
            }
            if fabric.asset_index.is_none() {
                fabric.asset_index = vanilla.asset_index;
            }
            if let Some(mut base) = vanilla.arguments {
                if let Some(extra) = fabric.arguments.take() {
                    base.game
                        .get_or_insert_with(Vec::new)
                        .extend(extra.game.unwrap_or_default());
                    base.jvm
                        .get_or_insert_with(Vec::new)
                        .extend(extra.jvm.unwrap_or_default());
                }
                fabric.arguments = Some(base);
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
        libraries: &[Library],
    ) -> Result<Vec<String>> {
        let mut classpath = Vec::with_capacity(libraries.len());
        let mut downloads = Vec::with_capacity(libraries.len());

        // Resolve paths before starting any writes. Keep classpath order independent
        // of completion order and create futures only as slots become available.
        for lib in libraries {
            if !Self::library_applies(lib) {
                continue;
            }

            let (relative, url, hash) = if let Some(dl) = &lib.downloads {
                let Some(artifact) = &dl.artifact else {
                    continue;
                };
                let path = artifact.path.as_deref().unwrap_or_default();
                if path.is_empty() {
                    bail!("Required library artifact has no declared download path");
                }
                (
                    safe_relative_path(path)?,
                    artifact.url.clone(),
                    artifact.sha1.clone(),
                )
            } else if let Some(base) = &lib.url {
                let path = Self::maven_path(&lib.name)?;
                (safe_relative_path(&path)?, format!("{base}{path}"), None)
            } else {
                continue;
            };
            let path = libs_dir.join(relative);
            classpath.push(path.to_string_lossy().into_owned());
            downloads.push((path, url, hash));
        }

        let requests = downloads.into_iter().map(|(path, url, hash)| async move {
            assets::validate_https_url(&url)?;
            if hash.is_none() && local_cache::matches(&path, &url).await {
                return Ok(());
            }
            download_file_with_hash(http, &url, &path, hash.as_deref()).await?;
            if hash.is_none() {
                local_cache::remember(&path, &url).await;
            }
            Ok(())
        });
        assets::run_downloads(requests, 8, |_| {}).await?;
        Ok(classpath)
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
                    || !segment
                        .chars()
                        .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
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
        let base = profile.inherits_from.as_ref().unwrap_or(&profile.id);
        validate_path_component(base, "Minecraft version")?;
        let jar_path = versions_dir.join(base).join(format!("{base}.jar"));
        let client = profile
            .downloads
            .as_ref()
            .and_then(|downloads| downloads.get("client"))
            .ok_or_else(|| anyhow!("Minecraft client metadata is incomplete"))?;
        let sha = client
            .sha1
            .as_deref()
            .ok_or_else(|| anyhow!("Missing client hash"))?;
        download_file_with_hash(http, &client.url, &jar_path, Some(sha)).await?;
        Ok(jar_path)
    }

    async fn ensure_assets(
        http: &Client,
        app: &AppHandle,
        assets_dir: &Path,
        meta: &AssetIndexMeta,
    ) -> Result<()> {
        validate_path_component(&meta.id, "Asset index")?;
        let index_path = assets_dir.join("indexes").join(format!("{}.json", meta.id));
        download_file_with_hash(http, &meta.url, &index_path, Some(&meta.sha1)).await?;
        let index_json = tokio::fs::read_to_string(&index_path).await?;
        let index: AssetIndex = serde_json::from_str(&index_json)?;
        assets::download_assets(app, assets_dir, &index).await
    }

    async fn inject_perch_mods(
        app: &AppHandle,
        game_dir: &Path,
        mods_config: &ModConfig,
        keybinds: &KeybindConfig,
        resource: &str,
        cape_url: String,
    ) -> Result<()> {
        let mods_dir = game_dir.join("mods");
        tokio::fs::create_dir_all(&mods_dir).await?;

        let perch_jar = app.path().resource_dir()?.join("resources").join(resource);
        if Self::perch_jar_valid(&perch_jar) {
            sync_builtin(game_dir, Some(&perch_jar)).await?;
        } else {
            bail!("Perch mod JAR is missing or invalid. Reinstall Perch Client.");
        }

        // Write mod config JSON so the Fabric mod knows which modules to enable
        let mod_config_path = game_dir.join("config").join("perch.json");
        if let Some(parent) = mod_config_path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }

        #[derive(Serialize)]
        struct InstancePerchConfig<'a> {
            keybinds: &'a KeybindConfig,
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

        let instance_config = InstancePerchConfig {
            keybinds,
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

    fn perch_jar_valid(path: &Path) -> bool {
        // A real ZIP/JAR starts with the PK magic bytes (0x50 0x4B) and must
        // be at least 1 KB — placeholder files are always < 1 KB.
        let Ok(mut f) = std::fs::File::open(path) else {
            return false;
        };
        use std::io::Read;
        let mut header = [0u8; 4];
        if f.read_exact(&mut header).is_err() {
            return false;
        }
        if header[0] != 0x50 || header[1] != 0x4B {
            return false;
        }
        let Ok(meta) = std::fs::metadata(path) else {
            return false;
        };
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
                    if major == required_version {
                        return Ok(path.clone());
                    }
                    tracing::warn!(
                        "Configured Java is version {}, but this profile requests Java {}",
                        major,
                        required_version
                    );
                } else {
                    tracing::warn!("Configured Java executable is invalid or could not be queried");
                }
            }
        }

        // Reuse the verified download for this major when switching profiles.
        #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
        {
            let cached = crate::config::storage_dir(app)?
                .join("java")
                .join(format!("jdk-{required_version}"))
                .join("bin")
                .join("java.exe");
            if let Some(path) = cached.to_str() {
                if java_major_for_path(path).await == Some(required_version) {
                    return Ok(path.to_owned());
                }
            }
        }

        // Newer JDKs can break older loaders and JVM flags.
        static FOUND: std::sync::LazyLock<std::sync::Mutex<HashMap<u8, String>>> =
            std::sync::LazyLock::new(Default::default);
        let previous = FOUND
            .lock()
            .ok()
            .and_then(|m| m.get(&required_version).cloned());
        if let Some(path) = previous {
            if java_major_for_path(&path).await == Some(required_version) {
                return Ok(path);
            }
        }
        let installs = java::scan_java(Some(required_version)).await;
        for install in &installs {
            if java_major(&install.version) == Some(required_version) {
                if let Ok(mut cache) = FOUND.lock() {
                    cache.insert(required_version, install.path.clone());
                }
                return Ok(install.path.clone());
            }
        }

        // 3. Auto-download the required feature version.
        tracing::info!(
            "No suitable Java found, downloading Java {}",
            required_version
        );
        java::download_java(app, required_version).await
    }

    fn heap_args(memory_mb: u32) -> Vec<String> {
        vec![
            format!("-Xms{}M", (memory_mb / 2).min(512)),
            format!("-Xmx{}M", memory_mb),
            // Let the selected JVM size its collector and grow the heap on demand.
            // Consistent UTF-8 encoding across all locales
            "-Dfile.encoding=UTF-8".to_string(),
            // Prevent log4j JNDI lookups (log4shell safety + skips lookup overhead)
            "-Dlog4j2.formatMsgNoLookups=true".to_string(),
            // Disable remote class loading (security + avoids DNS lookups)
            "-Djava.rmi.server.useCodebaseOnly=true".to_string(),
        ]
    }
}

// ─── Tauri Commands ───────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cmd_launch_game(app: AppHandle, opts: LaunchOptions) -> Result<(), String> {
    GameLauncher::launch(&app, opts)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_get_versions() -> Result<VersionManifest, String> {
    cached_manifest(None).await
}

fn parse_fabric(bytes: &[u8], version: &str) -> Result<VersionProfile> {
    let profile: VersionProfile = serde_json::from_slice(bytes)?;
    anyhow::ensure!(
        profile.inherits_from.as_deref() == Some(version),
        "Fabric profile does not target Minecraft {}",
        version
    );
    Ok(profile)
}

async fn cached_manifest(required: Option<&str>) -> Result<VersionManifest, String> {
    use std::time::{Duration, Instant};
    static CACHE: tokio::sync::Mutex<Option<(Instant, VersionManifest)>> =
        tokio::sync::Mutex::const_new(None);
    let mut slot = CACHE.lock().await;
    if let Some((loaded, manifest)) = slot.as_ref() {
        if loaded.elapsed() < Duration::from_secs(300)
            && required.is_none_or(|id| manifest.versions.iter().any(|v| v.id == id))
        {
            return Ok(manifest.clone());
        }
    }
    let fresh = fetch_manifest().await?;
    if fresh.versions.is_empty() || !fresh.versions.iter().any(|v| v.id == fresh.latest.release) {
        return Err("Incomplete Minecraft version manifest".into());
    }
    *slot = Some((Instant::now(), fresh.clone()));
    Ok(fresh)
}

async fn fetch_manifest() -> Result<VersionManifest, String> {
    let http = Client::builder()
        .user_agent("PerchClient/1.1.0")
        .connect_timeout(std::time::Duration::from_secs(5))
        .timeout(std::time::Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;

    let mut response = http
        .get(VERSION_MANIFEST)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;

    if !crate::assets::is_allowed_download_host(response.url()) {
        return Err("Mojang version manifest resolved to an unapproved host".to_string());
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_VERSION_MANIFEST_BYTES)
    {
        return Err("Mojang version manifest exceeds the size limit".to_string());
    }

    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        let new_len = bytes
            .len()
            .checked_add(chunk.len())
            .ok_or_else(|| "Version manifest size overflow".to_string())?;
        if new_len as u64 > MAX_VERSION_MANIFEST_BYTES {
            return Err("Mojang version manifest exceeds the size limit".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }

    serde_json::from_slice(&bytes).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn cmd_get_instances(app: AppHandle) -> Result<Vec<Instance>, String> {
    let config = crate::config::read_metadata(&app)
        .await
        .map_err(|e| e.to_string())?;
    Ok(config.instances)
}

#[tauri::command]
pub async fn cmd_create_instance(
    app: AppHandle,
    mut instance: Instance,
    custom_root: Option<String>,
    copy_from: Option<String>,
    backup_name: Option<String>,
    import_key: Option<String>,
) -> Result<(), String> {
    crate::config::validate_instance(&instance).map_err(|error| error.to_string())?;
    let _guard = crate::config::acquire_config_lock().await;
    let mut config = crate::config::load_config(&app)
        .await
        .map_err(|e| e.to_string())?;
    crate::config::validate_instances(&config.instances).map_err(|error| error.to_string())?;
    if config
        .instances
        .iter()
        .any(|existing| existing.id == instance.id)
    {
        return Err("An instance with this ID already exists".to_string());
    }
    if config.archived.iter().any(|p| p.id == instance.id) {
        return Err("Profile ID is archived".into());
    }
    let id = instance.id.clone();
    if instance.game_dir.is_some() {
        return Err("Select a parent folder for a new custom profile".into());
    }
    let mut custom = None;
    if let Some(base) = custom_root {
        validate_instance_id(&id).map_err(|e| e.to_string())?;
        let root = PathBuf::from(base);
        if !root.is_absolute()
            || !tools::directory(&root)
            || copy_from.is_some()
            || import_key.is_some()
        {
            return Err("Choose an existing ordinary directory for a fresh profile".into());
        }
        let folder = root.join(format!("Perch-{id}"));
        instance.game_dir = Some(folder.to_str().ok_or("Unsupported folder name")?.to_owned());
        custom = Some(folder);
    }
    if import_key.is_some()
        && (copy_from.is_some() || backup_name.is_some() || instance.game_dir.is_some())
    {
        return Err("Select one source and a managed destination".into());
    }
    if let Some(ref src) = copy_from {
        if instance.game_dir.is_some()
            || !config
                .instances
                .iter()
                .any(|i| i.id == *src && i.game_dir.is_none())
        {
            return Err("Expected managed source and destination".into());
        }
        validate_instance_id(src).map_err(|e| e.to_string())?;
    }
    config.instances.push(instance);
    crate::config::validate_instances(&config.instances).map_err(|error| error.to_string())?;
    let _session = if copy_from.is_some() || import_key.is_some() {
        Some(
            SESSION
                .try_lock()
                .map_err(|_| "Close Minecraft before copying worlds")?,
        )
    } else {
        None
    };
    let mut created = None;
    if copy_from.is_some() || import_key.is_some() {
        let roots = crate::config::storage_dir(&app)
            .map_err(|e| e.to_string())?
            .join("instances");
        let dest = roots.join(id);
        let target = dest.clone();
        tokio::task::spawn_blocking(move || {
            if let Some(key) = import_key {
                discovery::import(&key, &roots, &target)
            } else {
                tools::copy_profile(
                    &roots,
                    copy_from.as_deref().ok_or_else(|| anyhow!("No source"))?,
                    &target,
                    backup_name.as_deref(),
                )
            }
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
        created = Some(dest);
    }
    if let Some(path) = custom.as_ref() {
        tokio::fs::create_dir(path)
            .await
            .map_err(|e| format!("Cannot create game folder: {e}"))?;
    }
    if let Err(e) = crate::config::save_config(&app, &config).await {
        if let Some(path) = custom {
            let _ = tokio::fs::remove_dir(path).await;
        }
        if let Some(dest) = created {
            if tokio::fs::remove_dir_all(dest).await.is_err() {
                return Err(format!("Save failed and duplicate cleanup failed: {e}"));
            }
        }
        return Err(e.to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn cmd_delete_instance(app: AppHandle, id: String) -> Result<(), String> {
    archive_change(app, id, false, None).await
}

#[tauri::command]
pub async fn cmd_restore_instance(
    app: AppHandle,
    id: String,
    swap_id: Option<String>,
) -> Result<(), String> {
    archive_change(app, id, true, swap_id).await
}

async fn archive_change(
    app: AppHandle,
    id: String,
    restore: bool,
    swap_id: Option<String>,
) -> Result<(), String> {
    let _session = SESSION
        .try_lock()
        .map_err(|_| "Close Minecraft before moving profiles".to_string())?;
    uuid::Uuid::parse_str(&id).map_err(|_| "Invalid instance ID".to_string())?;
    let _guard = crate::config::acquire_config_lock().await;
    let mut config = crate::config::load_config(&app)
        .await
        .map_err(|e| e.to_string())?;
    if let Some(active) = swap_id {
        crate::config::swap_profiles(&mut config, &active, &id)
    } else {
        crate::config::move_profile(&mut config, &id, restore)
    }
    .map_err(|e| e.to_string())?;
    crate::config::save_config(&app, &config)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cmd_update_instance(
    app: AppHandle,
    instance: Instance,
    expected: Instance,
) -> Result<(), String> {
    crate::config::validate_instance(&instance).map_err(|error| error.to_string())?;
    let _guard = crate::config::acquire_config_lock().await;
    let mut config = crate::config::load_config(&app)
        .await
        .map_err(|e| e.to_string())?;
    crate::config::validate_instances(&config.instances).map_err(|error| error.to_string())?;
    let Some(existing) = config.instances.iter_mut().find(|i| i.id == instance.id) else {
        return Err("Instance not found".to_string());
    };
    if *existing != expected {
        return Err("Profile changed during save. Reopen it and try again.".into());
    }
    if existing.game_dir != instance.game_dir {
        return Err("Create a new profile to change the game directory".into());
    }
    let version_change = existing.version != instance.version
        || existing.loader != instance.loader
        || existing.loader_version != instance.loader_version;
    let replacing_mods = existing.game_dir.is_none()
        && existing
            .custom_mods
            .iter()
            .any(|old| !instance.custom_mods.contains(old))
        && instance
            .custom_mods
            .iter()
            .any(|new| !existing.custom_mods.contains(new));
    if version_change || replacing_mods {
        let _session = SESSION
            .try_lock()
            .map_err(|_| "Close Minecraft before switching versions".to_string())?;
        if existing.game_dir.is_some() {
            return Err(
                "Use a new profile for a different version with a custom game folder.".into(),
            );
        }
        let root = crate::config::storage_dir(&app)
            .map_err(|e| e.to_string())?
            .join("instances")
            .join(&existing.id);
        tokio::task::spawn_blocking(move || tools::backup(&root))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("World backup failed. Profile unchanged. {e}"))?;
    }
    *existing = instance;
    crate::config::save_config(&app, &config)
        .await
        .map_err(|e| e.to_string())
}

fn automatic_heap(total: u64, mods: usize) -> u32 {
    let desired = match mods {
        0..=9 => 3072,
        10..=39 => 4096,
        40..=99 => 6144,
        _ => 8192,
    };
    desired.min((total / 512 * 256).clamp(512, 8192) as u32)
}
#[test]
fn heap_respects_machine_and_enabled_mods() {
    assert_eq!(automatic_heap(4096, 200), 2048);
    assert_eq!(automatic_heap(16384, 3), 3072);
    assert_eq!(automatic_heap(16384, 40), 6144);
    assert_eq!(automatic_heap(65536, 500), 8192);
}
fn validate_instance_id(value: &str) -> Result<()> {
    uuid::Uuid::parse_str(value)
        .map(|_| ())
        .map_err(|_| anyhow!("Invalid instance ID"))
}

fn validate_path_component(value: &str, label: &str) -> Result<()> {
    if value.is_empty()
        || value.len() > 128
        || value == "."
        || value == ".."
        || !value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+'))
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
            || !segment
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | '+'))
    }) {
        bail!("Unsafe relative library path");
    }

    Ok(segments.into_iter().collect())
}

#[cfg(test)]
mod library_path_tests {
    use super::*;

    #[tokio::test]
    async fn cached_libraries_preserve_manifest_order_across_multiple_windows() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        tokio::fs::create_dir(&dir).await.unwrap();
        let mut libraries = Vec::new();
        let mut expected = Vec::new();
        for index in (0..21).rev() {
            let name = format!("library-{index}.jar");
            let path = dir.join(&name);
            tokio::fs::write(&path, b"abc").await.unwrap();
            expected.push(path.to_string_lossy().into_owned());
            libraries.push(Library {
                name: name.clone(),
                rules: None,
                url: None,
                downloads: Some(LibraryDownloads {
                    artifact: Some(Download {
                        path: Some(name),
                        url: format!("https://libraries.minecraft.net/{index}.jar"),
                        sha1: Some("a9993e364706816aba3e25717850c26c9cd0d89d".into()),
                    }),
                }),
            });
        }
        let paths = GameLauncher::download_libraries(&Client::new(), &dir, &libraries)
            .await
            .unwrap();
        assert_eq!(paths, expected);
        tokio::fs::remove_dir_all(dir).await.unwrap();
    }

    #[test]
    fn reject_corrupt_and_wrong_version_metadata() {
        let json = br#"{"id":"fabric-loader-0.19.3-26.3","mainClass":"KnotClient","libraries":[],"inheritsFrom":"26.3"}"#;
        assert!(parse_fabric(json, "26.3").is_ok());
        assert!(parse_fabric(json, "26.4").is_err());
        assert!(parse_fabric(&json[..20], "26.3").is_err());
    }

    #[test]
    fn heap_starts_small_and_respects_the_configured_limit() {
        let args = GameLauncher::heap_args(8192);
        assert!(args.contains(&"-Xms512M".to_string()));
        assert!(args.contains(&"-Xmx8192M".to_string()));
        assert!(!args.iter().any(|arg| arg.contains("AlwaysPreTouch")));
    }

    #[tokio::test]
    async fn mod_copy_preserves_existing_files_on_failure_or_self_copy() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        tokio::fs::create_dir(&dir).await.unwrap();
        let jar = dir.join("mod.jar");
        let source = dir.join("source.jar");
        tokio::fs::write(&jar, b"original").await.unwrap();
        install_jar(&jar, &jar).await.unwrap();
        tokio::fs::write(&source, b"").await.unwrap();
        assert!(install_jar(&source, &jar).await.is_err());
        assert_eq!(tokio::fs::read(&jar).await.unwrap(), b"original");
        tokio::fs::write(&source, b"updated").await.unwrap();
        install_jar(&source, &jar).await.unwrap();
        assert_eq!(tokio::fs::read(&jar).await.unwrap(), b"updated");
        tokio::fs::remove_dir_all(dir).await.unwrap();
    }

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

pub(crate) fn java_major(version: &str) -> Option<u8> {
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
        java::background_command(path)
            .kill_on_drop(true)
            .arg("-version")
            .output(),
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
    fn skips_preview_loaders_and_requires_a_stable_candidate() {
        let loaders: Vec<FabricLoaderVersion> = serde_json::from_str(
            r#"[
                {"loader":{"version":"preview","stable":false}},
                {"loader":{"version":"recommended","stable":true}}
            ]"#,
        )
        .unwrap();
        assert_eq!(stable_loader(&loaders), Some("recommended"));
        assert_eq!(stable_loader(&loaders[..1]), None);
    }

    #[test]
    fn selects_only_the_matching_fabric_jar() {
        for (version, file) in [
            ("1.21.6", "perch-1.21.6.jar"),
            ("1.21.7", "perch-1.21.7.jar"),
            ("1.21.8", "perch-1.21.8.jar"),
            ("1.21.9", "perch-1.21.9.jar"),
            ("1.21.10", "perch-1.21.10.jar"),
            ("1.21.11", "perch-1.21.11.jar"),
            ("26.1", "perch-26.1.jar"),
            ("26.1.1", "perch-26.1.1.jar"),
            ("26.1.2", "perch-client-mod.jar"),
            ("26.2", "perch-26.2.jar"),
            ("26.3", "perch-26.3.jar"),
            ("26.4", "perch-26.4.jar"),
            ("26.4.1", "perch-26.4.1.jar"),
        ] {
            let mut profile = Instance {
                version: version.into(),
                ..Instance::default()
            };
            assert_eq!(bundled_jar(&profile), Some(file));
            profile.loader = LoaderType::Vanilla;
            assert_eq!(bundled_jar(&profile), None);
        }
        for version in ["1.19", "1.21.5", "26.2.1", "26.2-pre1", "../26.2"] {
            let profile = Instance {
                version: version.into(),
                ..Instance::default()
            };
            assert_eq!(bundled_jar(&profile), None);
        }
    }

    #[test]
    fn parses_legacy_and_modern_java_major_versions() {
        assert_eq!(java_major("1.8.0_402"), Some(8));
        assert_eq!(java_major("17.0.12"), Some(17));
        assert_eq!(java_major("21.0.2"), Some(21));
        assert_eq!(java_major("25.0.1"), Some(25));
        assert_eq!(java_major("unknown"), None);
    }
}
