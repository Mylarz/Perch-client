use super::tools::{copy_worlds, directory, regular};
use anyhow::{ensure, Result};
use std::{
    fs,
    path::{Path, PathBuf},
};

#[derive(serde::Serialize)]
pub(crate) struct Game {
    key: String,
    label: String,
    version: Option<String>,
    fabric: bool,
    #[serde(skip)]
    path: PathBuf,
}
fn metadata(path: PathBuf) -> Option<serde_json::Value> {
    if !regular(&path) || fs::metadata(&path).ok()?.len() > 1024 * 1024 {
        return None;
    }
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}
fn release(id: &str) -> Option<String> {
    let parts: Vec<_> = id.split('.').collect();
    ((2..=3).contains(&parts.len())
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.len() <= 4 && p.bytes().all(|b| b.is_ascii_digit())))
    .then(|| id.to_string())
}
fn scan(root: &Path) -> Vec<Game> {
    let mut games = Vec::new();
    let vanilla = root.join(".minecraft");
    if directory(&vanilla) && directory(&vanilla.join("saves")) {
        let mut versions = metadata(vanilla.join("launcher_profiles.json"))
            .and_then(|v| {
                let mut versions = v["profiles"]
                    .as_object()?
                    .values()
                    .filter_map(|p| release(p["lastVersionId"].as_str()?))
                    .collect::<Vec<_>>();
                versions.sort();
                versions.dedup();
                Some(versions)
            })
            .unwrap_or_default();
        games.push(Game {
            key: "vanilla".into(),
            label: "Minecraft".into(),
            version: if versions.len() == 1 {
                versions.pop()
            } else {
                None
            },
            fabric: false,
            path: vanilla,
        });
    }
    let prism = root.join("PrismLauncher");
    let parent = prism.join("instances");
    if directory(&prism) && directory(&parent) {
        for item in fs::read_dir(parent)
            .into_iter()
            .flatten()
            .flatten()
            .take(128)
        {
            let folder = item.path();
            if !directory(&folder) {
                continue;
            }
            let Ok(name) = item.file_name().into_string() else {
                continue;
            };
            let Some(pack) = metadata(folder.join("mmc-pack.json")) else {
                continue;
            };
            let Some(parts) = pack["components"].as_array() else {
                continue;
            };
            let Some(mc) = parts.iter().find(|p| p["uid"] == "net.minecraft") else {
                continue;
            };
            let Some(path) = [".minecraft", "minecraft"]
                .map(|s| folder.join(s))
                .into_iter()
                .find(|p| directory(p) && directory(&p.join("saves")))
            else {
                continue;
            };
            games.push(Game {
                key: format!("prism:{name}"),
                label: format!("Prism • {name}"),
                version: mc["version"].as_str().and_then(release),
                fabric: parts
                    .iter()
                    .any(|p| p["uid"] == "net.fabricmc.fabric-loader"),
                path,
            });
        }
    }
    games
}
fn installed() -> Vec<Game> {
    std::env::var_os("APPDATA")
        .map(|path| scan(Path::new(&path)))
        .unwrap_or_default()
}
#[tauri::command]
pub(crate) async fn cmd_local_games() -> Result<Vec<Game>, String> {
    tokio::task::spawn_blocking(installed)
        .await
        .map_err(|e| e.to_string())
}
pub(super) fn import(key: &str, roots: &Path, dest: &Path) -> Result<()> {
    let game = installed()
        .into_iter()
        .find(|g| g.key == key)
        .ok_or_else(|| anyhow::anyhow!("Installation unavailable"))?;
    fs::create_dir_all(roots)?;
    ensure!(directory(roots), "Invalid profile folder");
    fs::create_dir(dest)?;
    match copy_worlds(&game.path, &dest.join("saves")) {
        Ok(n) if n > 0 => Ok(()),
        result => {
            let _ = fs::remove_dir_all(dest);
            result?;
            anyhow::bail!("No world data found")
        }
    }
}
#[cfg(test)]
#[test]
fn detects_only_known_roots() {
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    let prism = root.join("PrismLauncher/instances/Example");
    fs::create_dir_all(prism.join(".minecraft/saves")).unwrap();
    fs::write(prism.join("mmc-pack.json"),r#"{"components":[{"uid":"net.minecraft","version":"1.21.11"},{"uid":"net.fabricmc.fabric-loader"}]}"#).unwrap();
    fs::create_dir_all(root.join(".minecraft/saves")).unwrap();
    let list = scan(&root);
    assert_eq!(list.len(), 2);
    assert_eq!(list[1].version.as_deref(), Some("1.21.11"));
    assert!(list[1].fabric);
    assert!(!serde_json::to_string(&list).unwrap().contains("saves"));
    assert!(release("../bad").is_none());
    fs::remove_dir_all(root).unwrap();
}
