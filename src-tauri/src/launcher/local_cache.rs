// Cache immutable metadata and Maven artifacts between authenticated launches.
// Entries lacking upstream hashes reuse only bytes observed on a prior successful transfer.
use super::{managed_mods, tools, VersionProfile};
use anyhow::{ensure, Result};
use std::path::Path;
use tokio::io::AsyncWriteExt;

pub(super) async fn replace(path: &Path, bytes: &[u8]) -> Result<()> {
    let dir = path
        .parent()
        .ok_or_else(|| anyhow::anyhow!("No cache directory"))?;
    tokio::fs::create_dir_all(dir).await?;
    ensure!(tools::directory(dir), "Invalid cache directory");
    let temp = dir.join(format!(".perch-{}.tmp", uuid::Uuid::new_v4()));
    let mut output = tokio::fs::File::create_new(&temp).await?;
    let result = async {
        output.write_all(bytes).await?;
        output.flush().await?;
        drop(output);
        tokio::fs::rename(&temp, path).await
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(temp).await;
    }
    Ok(result?)
}
pub(super) async fn small(path: &Path) -> Option<String> {
    if !tools::regular(path) || tokio::fs::metadata(path).await.ok()?.len() > 4096 {
        return None;
    }
    tokio::fs::read_to_string(path).await.ok()
}
pub(super) async fn vanilla(path: &Path, id: &str) -> Result<VersionProfile> {
    use sha1::{Digest, Sha1};
    let expected = small(&path.with_extension("json.perch-sha1"))
        .await
        .ok_or_else(|| anyhow::anyhow!("No cached version receipt"))?;
    ensure!(
        tools::regular(path) && tokio::fs::metadata(path).await?.len() <= 4 << 20,
        "Invalid cached version"
    );
    let bytes = tokio::fs::read(path).await?;
    ensure!(
        hex::encode(Sha1::digest(&bytes)).eq_ignore_ascii_case(&expected),
        "Cached metadata changed"
    );
    let profile: VersionProfile = serde_json::from_slice(&bytes)?;
    ensure!(profile.id == id, "Different game version");
    Ok(profile)
}
pub(super) async fn matches(path: &Path, url: &str) -> bool {
    if url.contains("SNAPSHOT") || !tools::regular(path) {
        return false;
    }
    let Some(receipt) = small(&path.with_extension("jar.perch-receipt")).await else {
        return false;
    };
    let Some((source, hash)) = receipt.split_once('\n') else {
        return false;
    };
    source == url && managed_mods::digest(path).await.is_ok_and(|v| v == hash)
}
pub(super) async fn remember(path: &Path, url: &str) {
    if let Ok(hash) = managed_mods::digest(path).await {
        let _ = replace(
            &path.with_extension("jar.perch-receipt"),
            format!("{url}\n{hash}").as_bytes(),
        )
        .await;
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn cache_requires_matching_source_and_content() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let file = dir.join("lib.jar");
        replace(&file, b"test").await.unwrap();
        assert!(!matches(&file, "source").await);
        remember(&file, "source").await;
        assert!(matches(&file, "source").await);
        assert!(!matches(&file, "other").await);
        replace(&file, b"changed").await.unwrap();
        assert!(!matches(&file, "source").await);
        tokio::fs::remove_dir_all(dir).await.unwrap();
    }
    #[tokio::test]
    async fn cached_version_matches_id_and_receipt() {
        use sha1::{Digest, Sha1};
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let file = dir.join("v.json");
        let body = br#"{"id":"26.2","mainClass":"test","libraries":[],"type":"release"}"#;
        replace(&file, body).await.unwrap();
        assert!(vanilla(&file, "26.2").await.is_err());
        replace(
            &file.with_extension("json.perch-sha1"),
            hex::encode(Sha1::digest(body)).as_bytes(),
        )
        .await
        .unwrap();
        assert!(vanilla(&file, "26.2").await.is_ok());
        assert!(vanilla(&file, "26.3").await.is_err());
        replace(&file, b"changed").await.unwrap();
        assert!(vanilla(&file, "26.2").await.is_err());
        tokio::fs::remove_dir_all(dir).await.unwrap();
    }
}
