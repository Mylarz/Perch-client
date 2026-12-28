use super::*;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::sync::{LazyLock, Mutex};
use std::time::Instant;

type Stages = Vec<(String, u64)>;
static LAST: LazyLock<Mutex<HashMap<String, Stages>>> = LazyLock::new(Default::default);
pub(super) struct Timings(Instant, Stages);
impl Timings {
    pub fn new() -> Self {
        Self(Instant::now(), vec![])
    }
    pub fn mark(&mut self, label: &str) {
        self.1
            .push((label.to_owned(), self.0.elapsed().as_millis() as u64));
        self.0 = Instant::now();
    }
    pub fn finish(self, id: String) {
        if let Ok(mut map) = LAST.lock() {
            if map.len() >= 64 {
                map.clear();
            }
            map.insert(id, self.1);
        }
    }
}

fn diagnosis(text: &str) -> Vec<&'static str> {
    let s = text.to_ascii_lowercase();
    [
        (
            "gc overhead limit exceeded",
            "Excessive garbage collection. Reduce heavy packs and compare peak heap with the profile limit.",
        ),
        ("unable to create native thread","Native thread allocation failed. Close other games and check system memory."),
        ("could not reserve enough space","Java failed to reserve the heap. Lower the profile memory limit."),
        ("missing mandatory dependencies","Missing mod dependencies. Check required projects and exact loader versions."),
        ("nosuchmethoderror","Runtime API mismatch. Check game, mod and library versions together."),
        ("classnotfoundexception","Missing class. Check dependencies and repair managed game files."),
        ("unrecognized vm option","Unsupported Java option. Test a clean profile without custom JVM flags."),
        (
            "outofmemoryerror",
            "Memory pressure. Check heap limits and resource packs.",
        ),
        (
            "unsupportedclassversionerror",
            "Java version mismatch. Check the profile runtime.",
        ),
        (
            "incompatible mod",
            "Incompatible mods. Review versions and dependencies.",
        ),
        (
            "mixin apply failed",
            "Mixin failure. Check recently updated mods.",
        ),
        (
            "vulkan",
            "Vulkan appears in the log. If graphics initialization failed, test OpenGL.",
        ),
        (
            "glfw error",
            "Window or graphics initialization error. Check graphics drivers.",
        ),
        ("no space left", "Disk space exhausted."),
        (
            "accessdeniedexception",
            "A file was locked or inaccessible.",
        ),
        (
            "duplicate mod",
            "Duplicate mods detected. Compare local and managed JARs.",
        ),
    ]
    .into_iter()
    .filter_map(|(key, msg)| s.contains(key).then_some(msg))
    .collect()
}

pub(crate) fn directory(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.is_dir() && !linked(&m))
}
#[cfg(windows)]
fn linked(m: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    m.file_attributes() & 0x400 != 0
}
#[cfg(not(windows))]
fn linked(m: &fs::Metadata) -> bool {
    m.is_symlink()
}

pub(crate) fn regular(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.is_file() && !linked(&m))
}

fn files(path: &Path) -> Vec<PathBuf> {
    if !directory(path) {
        return vec![];
    }
    fs::read_dir(path)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| regular(p))
        .collect()
}
fn bytes(dir: &Path, depth: u8, budget: &mut usize) -> u64 {
    if depth == 0 || !directory(dir) {
        return 0;
    }
    let mut total = 0;
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if *budget == 0 {
            break;
        }
        *budget -= 1;
        let path = entry.path();
        if let Ok(m) = fs::symlink_metadata(&path) {
            if linked(&m) {
                continue;
            }
            if m.is_file() {
                total += m.len()
            } else if m.is_dir() {
                total += bytes(&path, depth - 1, budget)
            }
        }
    }
    total
}

fn recent_hints(root: &Path, since: u64) -> Vec<&'static str> {
    let mut hints = vec![];
    let logs = root.join("logs");
    let latest = logs.join("latest.log");
    if directory(&logs)
        && regular(&latest)
        && latest
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .is_some_and(|t| t.as_secs() >= since)
    {
        if let Ok(mut file) = fs::File::open(latest) {
            let len = file.metadata().map_or(0, |m| m.len());
            let _ = file.seek(SeekFrom::Start(len.saturating_sub(524288)));
            let mut buf = vec![];
            if file.take(524288).read_to_end(&mut buf).is_ok() {
                hints = diagnosis(&String::from_utf8_lossy(&buf));
            }
        }
    }
    hints
}
fn summary(data: &Path, root: &Path, id: &str) -> serde_json::Value {
    let mut backups = backup_names(root);
    backups.reverse();
    let mut usage = Vec::new();
    let mut budget = 50000;
    for (base, folders) in [
        (
            root,
            &[
                "saves",
                "mods",
                "screenshots",
                "resourcepacks",
                "shaderpacks",
                "perch-benchmarks",
                "perch-backups",
            ][..],
        ),
        (data, &["versions", "assets", "libraries"][..]),
    ] {
        for name in folders {
            usage.push((name, bytes(&base.join(name), 12, &mut budget)));
        }
    }
    let hints = recent_hints(root, 0);
    let mut crashes = files(&root.join("crash-reports"));
    crashes.retain(|p| p.extension().is_some_and(|ext| ext == "txt"));
    crashes
        .sort_unstable_by_key(|p| std::cmp::Reverse(p.metadata().and_then(|m| m.modified()).ok()));
    let history = crashes
        .iter()
        .take(5)
        .filter_map(|path| {
            let file = fs::File::open(path).ok()?;
            let stamp = file
                .metadata()
                .ok()?
                .modified()
                .ok()?
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_secs();
            let mut buf = Vec::new();
            file.take(262144).read_to_end(&mut buf).ok()?;
            Some((stamp, diagnosis(&String::from_utf8_lossy(&buf))))
        })
        .collect::<Vec<_>>();
    let mut shots = files(&root.join("screenshots"));
    shots.retain(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("png")));
    shots.sort_unstable_by(|a, b| b.cmp(a));
    let names = |dir: &str| {
        files(&root.join(dir))
            .into_iter()
            .filter_map(|p| Some(p.file_name()?.to_str()?.to_owned()))
            .take(128)
            .collect::<Vec<_>>()
    };
    let screenshots = shots
        .iter()
        .take(36)
        .filter_map(|p| p.file_name()?.to_str())
        .collect::<Vec<_>>();
    let stages = LAST
        .lock()
        .ok()
        .and_then(|m| m.get(id).cloned())
        .unwrap_or_default();
    let recordings = files(&root.join("replay_recordings"))
        .into_iter()
        .filter(|p| p.extension().is_some_and(|ext| ext == "mcpr"))
        .count();
    serde_json::json!({"recordings":recordings,"backups":backups,"history":history,"usage":usage,"truncated":budget==0,"hints":hints,"screenshots":screenshots,
        "resources":names("resourcepacks"),"shaders":names("shaderpacks"),"stages":stages})
}

fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T> {
    anyhow::ensure!(
        regular(path) && fs::metadata(path)?.len() <= 16 * 1024 * 1024,
        "Missing or oversized local metadata"
    );
    Ok(serde_json::from_reader(
        fs::File::open(path)?.take(16 * 1024 * 1024),
    )?)
}

// Count only objects absent from every installed index. Do not remove shared data.
fn orphan_assets(data: &Path) -> Option<(usize, u64)> {
    let dir = data.join("assets");
    let mut used = std::collections::HashSet::new();
    let mut count = 0;
    for file in files(&dir.join("indexes")) {
        if !file.extension().is_some_and(|v| v == "json") {
            continue;
        }
        count += 1;
        if count > 128 {
            return None;
        }
        let index: AssetIndex = read_json(&file).ok()?;
        used.extend(
            index
                .objects
                .into_values()
                .map(|o| o.hash.to_ascii_lowercase()),
        );
        if used.len() > 250000 {
            return None;
        }
    }
    if used.is_empty() {
        return None;
    }
    let mut extra = 0;
    let mut size = 0;
    for n in 0..256 {
        for p in files(&dir.join("objects").join(format!("{n:02x}"))) {
            let h = p.file_name()?.to_str()?;
            if h.len() == 40
                && h.bytes().all(|b| b.is_ascii_hexdigit())
                && !used.contains(&h.to_ascii_lowercase())
            {
                extra += 1;
                size += p.metadata().ok()?.len();
            }
        }
    }
    Some((extra, size))
}

fn readiness(data: &Path, instance: &Instance) -> Result<Vec<String>> {
    let version = &instance.version;
    let base = data.join("versions").join(version);
    let mut v: VersionProfile = read_json(&base.join(format!("{version}.json")))?;
    let mut issues = Vec::new();
    if !regular(&base.join(format!("{version}.jar"))) {
        issues.push("Missing base client".into());
    }
    if matches!(instance.loader, LoaderType::Fabric) {
        let prefix = "fabric-loader-";
        let wanted = instance
            .loader_version
            .as_ref()
            .map(|l| format!("{prefix}{l}-{version}"));
        let fabric = fs::read_dir(data.join("versions"))?
            .flatten()
            .find_map(|e| {
                let name = e.file_name().to_str()?.to_owned();
                if !name.starts_with(prefix)
                    || !name.ends_with(&format!("-{version}"))
                    || wanted.as_ref().is_some_and(|w| w != &name)
                {
                    return None;
                }
                let f: VersionProfile = read_json(&e.path().join(format!("{name}.json"))).ok()?;
                (f.inherits_from.as_deref() == Some(version)).then_some(f)
            });
        if let Some(f) = fabric {
            v.libraries.extend(f.libraries);
        } else {
            issues.push("Missing Fabric metadata".into());
        }
    }
    let mut missing = 0;
    for lib in v
        .libraries
        .iter()
        .filter(|l| GameLauncher::library_applies(l))
    {
        let path = if let Some(downloads) = &lib.downloads {
            let Some(artifact) = &downloads.artifact else {
                continue;
            };
            safe_relative_path(artifact.path.as_deref().unwrap_or(""))?
        } else if lib.url.is_some() {
            safe_relative_path(&GameLauncher::maven_path(&lib.name)?)?
        } else {
            continue;
        };
        if !regular(&data.join("libraries").join(path)) {
            missing += 1;
        }
    }
    if missing > 0 {
        issues.push(format!("{missing} missing libraries"));
    }
    let index = v
        .asset_index
        .ok_or_else(|| anyhow!("Missing asset index"))?;
    validate_path_component(&index.id, "Asset index")?;
    let assets = data.join("assets");
    let index: AssetIndex = read_json(&assets.join("indexes").join(format!("{}.json", index.id)))?;
    let mut unique = std::collections::HashSet::new();
    let mut absent = 0;
    for o in index.objects.values() {
        let h = &o.hash;
        anyhow::ensure!(
            h.len() == 40 && h.bytes().all(|c| c.is_ascii_hexdigit()),
            "Invalid asset path"
        );
        if !unique.insert(h) {
            continue;
        }
        let path = assets.join("objects").join(&h[..2]).join(h);
        if !fs::symlink_metadata(path).is_ok_and(|m| m.is_file() && m.len() == o.size) {
            absent += 1;
        }
    }
    if absent > 0 {
        issues.push(format!("{absent} missing or wrong-sized assets"));
    }
    let missing_mods = instance
        .custom_mods
        .iter()
        .filter(|p| !instance.disabled_mods.contains(p) && !regular(Path::new(p)))
        .count();
    if missing_mods > 0 {
        issues.push(format!("{missing_mods} missing mod sources"));
    }
    Ok(issues)
}

fn leaf(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains(['/', '\\', ':'])
        && !name.chars().any(char::is_control)
}

fn local(root: &Path, action: &str, name: &str) -> Result<serde_json::Value> {
    if action == "diagnose" {
        let since = name.parse::<u64>()?;
        return Ok(serde_json::json!(recent_hints(root, since)));
    }
    if action == "runs" {
        let dir = root.join("perch-benchmarks");
        let mut runs = files(&dir);
        runs.retain(|p| {
            p.file_name().and_then(|n| n.to_str()).is_some_and(|n| {
                n.strip_prefix("run-")
                    .and_then(|s| s.strip_suffix(".csv"))
                    .is_some_and(|s| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit()))
            })
        });
        runs.sort_by(|a, b| b.cmp(a));
        let summaries: Vec<_> = runs
            .into_iter()
            .take(40)
            .filter_map(|path| {
                let mut text = String::new();
                fs::File::open(&path)
                    .ok()?
                    .take(4097)
                    .read_to_string(&mut text)
                    .ok()?;
                if !text.starts_with("frames,avg_fps,")
                    || text.len() > 4096
                    || text.lines().count() != 2
                {
                    return None;
                }
                Some((path.file_name()?.to_str()?.to_owned(), text))
            })
            .collect();
        return Ok(serde_json::json!(summaries));
    }
    if action == "image" {
        use base64::Engine;
        let dir = root.join("screenshots");
        let p = dir.join(name);
        anyhow::ensure!(
            leaf(name)
                && name.to_ascii_lowercase().ends_with(".png")
                && directory(&dir)
                && regular(&p),
            "Invalid screenshot"
        );
        let mut buf = Vec::new();
        fs::File::open(p)?
            .take(12 * 1024 * 1024 + 1)
            .read_to_end(&mut buf)?;
        anyhow::ensure!(
            buf.len() <= 12 * 1024 * 1024 && buf.starts_with(b"\x89PNG\r\n\x1a\n"),
            "Unsupported screenshot"
        );
        return Ok(serde_json::Value::String(
            base64::engine::general_purpose::STANDARD.encode(buf),
        ));
    }
    let (toggle, dir) = match action {
        "resources" => (false, "resourcepacks"),
        "shaders" => (false, "shaderpacks"),
        "screenshots" => (false, "screenshots"),
        "replays" => (false, "replay_recordings"),
        "toggleResources" => (true, "resourcepacks"),
        "toggleShaders" => (true, "shaderpacks"),
        "backups" => (false, "perch-backups"),
        "worlds" => (false, "saves"),
        "benchmarks" => (false, "perch-benchmarks"),
        _ => bail!("Unknown profile action"),
    };
    let dir = root.join(dir);
    if !dir.exists() {
        fs::create_dir(&dir)?;
    }
    anyhow::ensure!(directory(&dir), "Expected an ordinary folder");
    if toggle {
        let other = if let Some(original) = name.strip_suffix(".zip.perch-disabled") {
            format!("{original}.zip")
        } else {
            anyhow::ensure!(name.ends_with(".zip"), "Only ZIP packs are supported");
            format!("{name}.perch-disabled")
        };
        let from = dir.join(name);
        let to = dir.join(other);
        anyhow::ensure!(
            leaf(name) && regular(&from) && !to.try_exists()?,
            "Pack missing or destination already exists"
        );
        // Never overwrite another pack, even if a concurrent operation creates the target.
        fs::hard_link(&from, &to)?;
        fs::remove_file(from)?;
    } else {
        open::that(dir)?;
    }
    Ok(serde_json::Value::Null)
}

// Never follow a link out of a save tree. Stage a complete copy before publishing it.
fn enumerate_saves(
    root: &Path,
    rel: &Path,
    depth: u8,
    entries: &mut Vec<(PathBuf, Option<u64>)>,
) -> Result<()> {
    anyhow::ensure!(
        depth <= 48 && directory(&root.join(rel)),
        "Unsupported world folder or link"
    );
    for entry in fs::read_dir(root.join(rel))? {
        let entry = entry?;
        let path = rel.join(entry.file_name());
        let meta = fs::symlink_metadata(entry.path())?;
        anyhow::ensure!(
            !linked(&meta) && (meta.is_file() || meta.is_dir()),
            "World contains a link or unsupported file"
        );
        anyhow::ensure!(
            entries.len() < 500_000,
            "Too many world files for automatic backup"
        );
        entries.push((path.clone(), meta.is_file().then_some(meta.len())));
        if meta.is_dir() {
            enumerate_saves(root, &path, depth + 1, entries)?;
        }
    }
    Ok(())
}
#[cfg(windows)]
pub(crate) fn require_space(dir: &Path, bytes: u64) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    let wide: Vec<_> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut free = 0u64;
    // SAFETY: wide is null-terminated and free is writable for the duration of this call.
    let ok = unsafe {
        windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    anyhow::ensure!(
        ok != 0 && free >= bytes.saturating_add(64 * 1024 * 1024),
        "Check free disk space before copying worlds"
    );
    Ok(())
}
pub(super) fn copy_profile(
    roots: &Path,
    src: &str,
    dest: &Path,
    backup_name: Option<&str>,
) -> Result<()> {
    fs::create_dir_all(roots)?;
    anyhow::ensure!(directory(roots), "Invalid profile folder");
    let root = roots.join(src);
    if !root.try_exists()? && backup_name.is_none() {
        fs::create_dir(dest)?;
        return Ok(());
    }
    anyhow::ensure!(directory(&root), "Invalid source profile");
    let source = if let Some(name) = backup_name {
        let folder = root.join("perch-backups");
        anyhow::ensure!(
            leaf(name)
                && name.starts_with("worlds-")
                && directory(&folder)
                && directory(&folder.join(name)),
            "Missing backup"
        );
        folder.join(name)
    } else {
        root.join("saves")
    };
    fs::create_dir(dest)?;
    if let Err(e) = copy_tree(&root, source, &dest.join("saves")) {
        let _ = fs::remove_dir(dest);
        return Err(e);
    }
    Ok(())
}
pub(super) fn copy_worlds(root: &Path, dest: &Path) -> Result<u64> {
    copy_tree(root, root.join("saves"), dest)
}
fn copy_tree(root: &Path, saves: PathBuf, dest: &Path) -> Result<u64> {
    match fs::symlink_metadata(&saves) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(e) => return Err(e.into()),
        _ => {}
    }
    anyhow::ensure!(directory(root) && directory(&saves), "Invalid saves path");
    let mut entries = Vec::new();
    enumerate_saves(&saves, Path::new(""), 0, &mut entries)?;
    if entries.is_empty() {
        return Ok(0);
    }
    let bytes = entries
        .iter()
        .try_fold(0u64, |sum, (_, n)| sum.checked_add(n.unwrap_or_default()))
        .ok_or_else(|| anyhow!("Save size overflow"))?;
    let parent = dest
        .parent()
        .ok_or_else(|| anyhow!("Invalid destination"))?;
    anyhow::ensure!(
        directory(parent) && !dest.try_exists()?,
        "World destination is unavailable"
    );
    #[cfg(windows)]
    require_space(parent, bytes)?;
    let tmp = parent.join(format!(".copy-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&tmp)?;
    let result = (|| -> Result<()> {
        for (rel, size) in entries {
            let from = saves.join(&rel);
            let to = tmp.join(rel);
            if let Some(size) = size {
                anyhow::ensure!(
                    regular(&from) && fs::copy(from, to)? == size,
                    "Save changed while copying"
                );
            } else {
                fs::create_dir(to)?;
            }
        }
        fs::rename(&tmp, dest)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&tmp);
    }
    result?;
    Ok(bytes)
}
fn backup_names(root: &Path) -> Vec<String> {
    let folder = root.join("perch-backups");
    if !directory(&folder) {
        return vec![];
    }
    let mut names: Vec<_> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| directory(&e.path()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| n.starts_with("worlds-") && leaf(n))
        .collect();
    names.sort();
    names
}
pub(super) fn backup(root: &Path) -> Result<u64> {
    if !root.try_exists()? {
        return Ok(0);
    }
    anyhow::ensure!(
        directory(root)
            && directory(
                root.parent()
                    .ok_or_else(|| anyhow!("Missing profile root"))?
            ),
        "Invalid profile path"
    );
    let folder = root.join("perch-backups");
    if !folder.try_exists()? {
        fs::create_dir(&folder)?;
    }
    anyhow::ensure!(directory(&folder), "Invalid backup directory");
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?
        .as_secs();
    let output = folder.join(format!("worlds-{stamp}-{}", uuid::Uuid::new_v4()));
    let bytes = copy_worlds(root, &output)?;
    let retain = crate::assets::RETAIN.load(std::sync::atomic::Ordering::Relaxed);
    if retain > 0 && output.exists() {
        let older = folder.join("older");
        if !older.try_exists()? {
            fs::create_dir(&older)?;
        }
        anyhow::ensure!(directory(&older), "Invalid backup archive");
        let mut names = backup_names(root);
        names.retain(|n| folder.join(n) != output);
        let count = names.len().saturating_sub(retain - 1);
        for n in names.into_iter().take(count) {
            let path = older.join(&n);
            if !path.try_exists()? {
                fs::rename(folder.join(n), path)?;
            }
        }
    }
    Ok(bytes)
}

async fn execute(
    app: AppHandle,
    id: String,
    action: String,
    name: String,
) -> Result<serde_json::Value> {
    let data = crate::config::storage_dir(&app)?;
    let instance = crate::config::read_metadata(&app)
        .await?
        .instances
        .into_iter()
        .find(|i| i.id == id)
        .ok_or_else(|| anyhow!("Profile missing"))?;
    crate::config::validate_instance(&instance)?;
    if action == "repair" {
        let _session = SESSION
            .try_lock()
            .map_err(|_| anyhow!("Close Minecraft before repairing"))?;
        let http = launch_http()?;
        let v = GameLauncher::resolve_version_profile(&http, &app, &data, &instance).await?;
        let index = v
            .asset_index
            .as_ref()
            .ok_or_else(|| anyhow!("Missing asset index"))?;
        GameLauncher::download_libraries(&http, &data.join("libraries"), &v.libraries).await?;
        GameLauncher::download_client_jar(&http, &data.join("versions"), &v).await?;
        GameLauncher::ensure_assets(&http, &app, &data.join("assets"), index).await?;
        return Ok(serde_json::Value::Null);
    }
    anyhow::ensure!(
        instance.game_dir.is_none(),
        "Local file tools require a launcher-managed game directory"
    );
    let roots = data.join("instances");
    let root = roots.join(&id);
    if !roots.exists() {
        fs::create_dir_all(&roots)?;
    }
    anyhow::ensure!(directory(&roots), "Invalid profile folder");
    if !root.exists() {
        fs::create_dir(&root)?;
    }
    anyhow::ensure!(directory(&root), "Invalid game directory");
    tokio::task::spawn_blocking(move || {
        if action == "audit" {
            let issues = readiness(&data, &instance).unwrap_or_else(|_| {
                vec!["Missing or invalid local metadata. Run repair.".to_owned()]
            });
            return Ok(serde_json::json!({"issues":issues,"unused":orphan_assets(&data)}));
        }
        if action == "summary" {
            return Ok(summary(&data, &root, &id));
        }
        if action == "backup" {
            let _guard = SESSION
                .try_lock()
                .map_err(|_| anyhow!("Close Minecraft before copying worlds"))?;
            return Ok(serde_json::json!(backup(&root)?));
        }
        let _guard = if action.starts_with("toggle") {
            Some(
                SESSION
                    .try_lock()
                    .map_err(|_| anyhow!("Close Minecraft before changing packs"))?,
            )
        } else {
            None
        };
        local(&root, &action, &name)
    })
    .await?
}

#[tauri::command]
pub async fn cmd_profile_tools(
    app: AppHandle,
    id: String,
    action: String,
    name: String,
) -> Result<serde_json::Value, String> {
    execute(app, id, action, name)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_exposes_only_fixed_hints() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(root.join("crash-reports")).unwrap();
        for i in 0..7 {
            fs::write(
                root.join(format!("crash-reports/private-{i}.txt")),
                b"private-user OutOfMemoryError",
            )
            .unwrap();
        }
        let report = summary(&root, &root, "uuid");
        assert_eq!(report["history"].as_array().unwrap().len(), 5);
        assert!(report.to_string().contains("Memory pressure"));
        assert!(!report.to_string().contains("private"));
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn absent_source_never_adopts_an_existing_destination() {
        let roots = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let target = roots.join("existing");
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("keep"), "existing").unwrap();
        assert!(copy_profile(&roots, "missing", &target, None).is_err());
        assert!(target.join("keep").exists());
        fs::remove_dir_all(roots).unwrap();
    }
    #[test]
    fn restore_never_overwrites_current_world() {
        let roots = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let src = roots.join("source");
        fs::create_dir_all(src.join("saves/example")).unwrap();
        let level = src.join("saves/example/level.dat");
        fs::write(&level, b"first").unwrap();
        backup(&src).unwrap();
        fs::write(&level, b"second").unwrap();
        let name = backup_names(&src).pop().unwrap();
        copy_profile(&roots, "source", &roots.join("copy"), Some(&name)).unwrap();
        assert_eq!(
            fs::read(roots.join("copy/saves/example/level.dat")).unwrap(),
            b"first"
        );
        assert_eq!(fs::read(level).unwrap(), b"second");
        assert!(copy_profile(&roots, "source", &src, Some(&name)).is_err());
        fs::remove_dir_all(roots).unwrap();
    }
    #[test]
    fn world_copy_is_independent_and_rejects_overwrite() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(root.join("saves/test")).unwrap();
        let file = root.join("saves/test/level.dat");
        fs::write(&file, b"old").unwrap();
        let dest = root.join("copy");
        assert_eq!(copy_worlds(&root, &dest).unwrap(), 3);
        fs::write(&file, b"changed").unwrap();
        assert!(copy_worlds(&root, &dest).is_err());
        assert_eq!(fs::read(dest.join("test/level.dat")).unwrap(), b"old");
        assert_eq!(backup(&root).unwrap(), 7);
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&file, root.join("saves/link")).unwrap();
            assert!(backup(&root).is_err());
        }
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn asset_scan_retains_shared_files() {
        let data = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let index = data.join("assets/indexes");
        let objects = data.join("assets/objects/aa");
        fs::create_dir_all(&index).unwrap();
        fs::create_dir_all(&objects).unwrap();
        let hash = "a".repeat(40);
        let orphan = format!("aa{}", "b".repeat(38));
        fs::write(objects.join(&hash), b"abc").unwrap();
        fs::write(objects.join(&orphan), b"four").unwrap();
        assert_eq!(orphan_assets(&data), None);
        fs::write(
            index.join("1.json"),
            serde_json::json!({"objects":{"x":{"hash":hash,"size":3}}}).to_string(),
        )
        .unwrap();
        assert_eq!(orphan_assets(&data), Some((1, 4)));
        assert!(objects.join(&orphan).exists());
        fs::remove_dir_all(data).unwrap();
    }
    #[test]
    fn tools_keep_logs_private_and_bound_names() {
        assert!(!leaf("../a.png") && !leaf("a:b") && !leaf("..\\a.png"));
        let text = diagnosis("OutOfMemoryError token=FAKE");
        assert_eq!(text.len(), 1);
        assert!(!text[0].contains("FAKE"));
    }
    #[test]
    fn pack_toggle_is_reversible_and_never_replaces() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let dir = root.join("shaderpacks");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("a.zip"), b"pack").unwrap();
        local(&root, "toggleShaders", "a.zip").unwrap();
        assert!(!dir.join("a.zip").exists());
        fs::write(dir.join("a.zip"), b"other").unwrap();
        assert!(local(&root, "toggleShaders", "a.zip.perch-disabled").is_err());
        assert_eq!(fs::read(dir.join("a.zip")).unwrap(), b"other");
        fs::remove_file(dir.join("a.zip")).unwrap();
        local(&root, "toggleShaders", "a.zip.perch-disabled").unwrap();
        assert_eq!(fs::read(dir.join("a.zip")).unwrap(), b"pack");
        fs::remove_dir_all(root).unwrap();
    }
}

#[test]
fn old_log_does_not_explain_a_new_crash() {
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    fs::create_dir_all(root.join("logs")).unwrap();
    fs::write(
        root.join("logs/latest.log"),
        "OutOfMemoryError token=hidden",
    )
    .unwrap();
    assert!(recent_hints(&root, u64::MAX).is_empty());
    let hints = recent_hints(&root, 0);
    assert!(!hints.is_empty() && !hints.join(" ").contains("hidden"));
    fs::remove_dir_all(root).unwrap();
}
