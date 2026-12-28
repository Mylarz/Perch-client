use super::{install_jar, Instance};
use anyhow::{bail, Result};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::io::Read;
use std::path::Path;
use tokio::fs;

pub(super) async fn digest(path: &Path) -> Result<String> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || hash_jar(&path)).await?
}

fn hash_jar(path: &Path) -> Result<String> {
    let mut input = std::fs::File::open(path)?;
    if !input.metadata()?.is_file() {
        bail!("Expected a regular mod file");
    }
    let mut hash = Sha256::new();
    let mut buffer = [0; 65536];
    loop {
        let n = input.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
    }
    Ok(hex::encode(hash.finalize()))
}

// Only retire copies Perch named for this profile whose bytes still match.
// Never remove a source JAR, a manual mod, or a modified copy.
pub(super) async fn sync(game: &Path, profile: &Instance) -> Result<()> {
    let dir = game.join("mods");
    if !dir.try_exists()? && profile.custom_mods.is_empty() {
        return Ok(());
    }
    fs::create_dir_all(&dir).await?;
    if !fs::symlink_metadata(&dir).await?.is_dir() {
        bail!("Expected a regular mods directory");
    }
    let prefix = format!("perch-{}-", profile.id);
    let mut active = HashSet::new();
    let checks = profile.custom_mods.iter().map(|path| async move {
        if profile.disabled_mods.contains(path) {
            return Ok((path, None));
        }
        Ok((path, Some(digest(Path::new(path)).await?)))
    });
    let mut verified = Vec::new();
    crate::assets::run_downloads(checks, 3, |item| verified.push(item)).await?;
    for (path, hash) in verified {
        let src = Path::new(path);
        let name = src
            .file_name()
            .ok_or_else(|| anyhow::anyhow!("Missing mod name"))?;
        if dir.join(name).try_exists()? {
            bail!(
                "Move the existing {} outside mods before managing it in Perch",
                name.to_string_lossy()
            );
        }
        let Some(hash) = hash else { continue };
        let filename = format!("{prefix}{hash}.jar");
        if !active.insert(filename.clone()) {
            continue;
        }
        let dest = dir.join(filename);
        if dest.try_exists()? {
            if !fs::symlink_metadata(&dest).await?.is_file() || digest(&dest).await? != hash {
                bail!("A managed mod was modified. Move it out of mods before launching.");
            }
        } else {
            install_jar(src, &dest).await?;
            if digest(&dest).await? != hash {
                bail!("Source mod changed while copying");
            }
        }
    }

    let mut entries = fs::read_dir(&dir).await?;
    while let Some(entry) = entries.next_entry().await? {
        let name = entry.file_name().to_string_lossy().into_owned();
        if active.contains(&name) || !entry.file_type().await?.is_file() {
            continue;
        }
        let Some(id) = name
            .strip_prefix(&prefix)
            .and_then(|n| n.strip_suffix(".jar"))
        else {
            continue;
        };
        if id.len() != 64 || !id.bytes().all(|c| c.is_ascii_hexdigit()) {
            continue;
        }
        if digest(&entry.path()).await? != id {
            bail!("A managed mod was modified. Move it out of mods before launching.");
        }
        let archive = game.join("perch-disabled");
        fs::create_dir_all(&archive).await?;
        if !fs::symlink_metadata(&archive).await?.is_dir() {
            bail!("Expected a regular archive directory");
        }
        let target = archive.join(&name);
        if target.try_exists()? {
            if !fs::symlink_metadata(&target).await?.is_file() || digest(&target).await? != id {
                bail!("A different file already occupies the mod archive path");
            }
            fs::remove_file(entry.path()).await?;
        } else {
            fs::rename(entry.path(), target).await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn disabling_and_removing_preserve_sources_and_manual_mods() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(root.join("mods")).await.unwrap();
        let source = root.join("input.jar");
        let manual = root.join("mods/manual.jar");
        fs::write(&source, b"source").await.unwrap();
        fs::write(&manual, b"manual").await.unwrap();
        let mut profile = Instance {
            custom_mods: vec![source.to_string_lossy().into_owned()],
            ..Default::default()
        };
        sync(&root, &profile).await.unwrap();
        assert_eq!(root.join("mods").read_dir().unwrap().count(), 2);
        profile.disabled_mods = profile.custom_mods.clone();
        sync(&root, &profile).await.unwrap();
        assert_eq!(root.join("mods").read_dir().unwrap().count(), 1);
        profile.disabled_mods.clear();
        sync(&root, &profile).await.unwrap();
        profile.custom_mods.clear();
        sync(&root, &profile).await.unwrap();
        assert_eq!(root.join("mods").read_dir().unwrap().count(), 1);
        assert_eq!(fs::read(&source).await.unwrap(), b"source");
        assert_eq!(fs::read(&manual).await.unwrap(), b"manual");
        fs::remove_dir_all(root).await.unwrap();
    }
}
