// Fixed release source. Never execute downloaded files or trust a URL from the webview.
use super::{tools, AppHandle, Manager};
use anyhow::{anyhow, ensure, Result};
use sha2::{Digest, Sha256};
use std::path::Path;
use tokio::io::AsyncWriteExt;
const REPO: &str = "https://api.github.com/repositories/1224898299";
const CURRENT: &str = concat!(env!("CARGO_PKG_VERSION"), "-rc.1");
const MAX: u64 = 192 * 1024 * 1024;
static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
type Version = (u32, u32, u32, u32);
fn version(text: &str) -> Option<Version> {
    fn part(s: &str) -> Option<u32> {
        if s.len() > 1 && s.starts_with('0') || !s.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        s.parse().ok()
    }
    let (base, beta) = if let Some((base, n)) = text.split_once("-rc.") {
        let n = part(n)?;
        if n == 0 || n == u32::MAX {
            return None;
        }
        (base, n)
    } else {
        (text, u32::MAX)
    };
    let mut nums = base.split('.');
    let result = (
        part(nums.next()?)?,
        part(nums.next()?)?,
        part(nums.next()?)?,
        beta,
    );
    nums.next().is_none().then_some(result)
}
struct Candidate {
    asset_id: u64,
    label: String,
    name: String,
    size: u64,
    digest: String,
    rank: Version,
}
fn candidate(r: &serde_json::Value) -> Option<Candidate> {
    if r["draft"] != false {
        return None;
    }
    let label = r["tag_name"].as_str()?.strip_prefix('v')?;
    let rank = version(label)?;
    if r["prerelease"].as_bool()? != (rank.3 != u32::MAX) {
        return None;
    }
    let name = format!("Perch-Setup-{label}-x64.exe");
    let mut files = r["assets"]
        .as_array()?
        .iter()
        .filter(|a| a["name"] == name.as_str());
    let file = files.next()?;
    let size = file["size"].as_u64()?;
    let digest = file["digest"].as_str()?.strip_prefix("sha256:")?;
    if files.next().is_some()
        || file["state"] != "uploaded"
        || size == 0
        || size > MAX
        || digest.len() != 64
        || !digest.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return None;
    }
    Some(Candidate {
        asset_id: file["id"].as_u64()?,
        label: label.into(),
        rank,
        name,
        size,
        digest: digest.to_ascii_lowercase(),
    })
}
fn select(list: &[serde_json::Value], rollback: bool) -> Option<Candidate> {
    let current = version(CURRENT)?;
    list.iter()
        .filter_map(candidate)
        .filter(|x| {
            if rollback {
                x.rank < current
            } else {
                x.rank > current
            }
        })
        .max_by_key(|x| x.rank)
}
#[cfg(windows)]
fn signature(path: &Path, pin: &str, label: &str) -> Result<()> {
    use std::os::windows::process::CommandExt;
    let shell =
        std::env::var_os("SystemRoot").ok_or_else(|| anyhow!("Missing Windows directory"))?;
    let status=std::process::Command::new(Path::new(&shell).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"))
        .args(["-NoProfile","-NonInteractive","-Command",r#"
        $ErrorActionPreference='Stop'
        $s=Get-AuthenticodeSignature -LiteralPath $env:PERCH_PACKAGE
        $v=[Diagnostics.FileVersionInfo]::GetVersionInfo($env:PERCH_PACKAGE)
        if($s.Status -ne 'Valid' -or $s.SignerCertificate.Thumbprint -ne $env:PERCH_PIN -or $v.ProductName -ne 'Perch Client' -or $v.FileDescription -ne 'Perch Setup' -or $v.ProductVersion -ne $env:PERCH_LABEL){exit 1}
        exit 0"#])
        .env("PERCH_PACKAGE",path).env("PERCH_PIN",pin).env("PERCH_LABEL",label)
        .creation_flags(0x08000000).status()?;
    ensure!(
        status.success(),
        "Installer identity or Windows signature check failed"
    );
    Ok(())
}
#[cfg(not(windows))]
fn signature(_: &Path, _: &str, _: &str) -> Result<()> {
    anyhow::bail!("Windows required")
}

async fn check(app: AppHandle, rollback: bool, reveal: bool) -> Result<String> {
    let _guard = BUSY
        .try_lock()
        .map_err(|_| anyhow!("Update check already running"))?;
    let pin = option_env!("PERCH_SIGN_THUMBPRINT").unwrap_or("").trim();
    ensure!(
        cfg!(windows) && pin.len() == 40 && pin.bytes().all(|b| b.is_ascii_hexdigit()),
        "Signed updates unavailable in this build"
    );
    let client = reqwest::Client::builder()
        .https_only(true)
        .user_agent("PerchClient/1.1")
        .timeout(std::time::Duration::from_secs(180))
        .build()?;
    let mut response = client
        .get(format!("{REPO}/releases?per_page=20"))
        .send()
        .await?
        .error_for_status()?;
    let mut body = Vec::new();
    while let Some(bytes) = response.chunk().await? {
        ensure!(
            body.len() + bytes.len() <= 4 * 1024 * 1024,
            "Release index too large"
        );
        body.extend_from_slice(&bytes);
    }
    let releases: Vec<serde_json::Value> = serde_json::from_slice(&body)?;
    let Some(c) = select(&releases, rollback) else {
        return Ok(if rollback {
            "No prior compatible release."
        } else {
            "No newer compatible release."
        }
        .into());
    };
    let root = app.path().app_cache_dir()?.join("verified-updates");
    tokio::fs::create_dir_all(&root).await?;
    ensure!(tools::directory(&root), "Invalid update folder");
    let dest = root.join(&c.name);
    let pending = app.path().app_cache_dir()?.join("pending-updates");
    tokio::fs::create_dir_all(&pending).await?;
    ensure!(tools::directory(&pending), "Invalid staging folder");
    let temp = pending.join(format!("pending-{}.exe", uuid::Uuid::new_v4()));
    let result: Result<()> = async {
        let mut hash = Sha256::new();
        let cached = dest.try_exists()?;
        if cached {
            ensure!(
                tools::regular(&dest) && dest.metadata()?.len() == c.size,
                "Remove the damaged cached installer first"
            );
            use tokio::io::AsyncReadExt;
            let mut input = tokio::fs::File::open(&dest).await?;
            let mut buf = vec![0; 65536];
            loop {
                let n = input.read(&mut buf).await?;
                if n == 0 {
                    break;
                }
                hash.update(&buf[..n]);
            }
        } else {
            let url = format!("{REPO}/releases/assets/{}", c.asset_id);
            let mut res = client
                .get(url)
                .header("Accept", "application/octet-stream")
                .send()
                .await?
                .error_for_status()?;
            let mut f = tokio::fs::File::create_new(&temp).await?;
            let mut total = 0;
            while let Some(chunk) = res.chunk().await? {
                total += chunk.len() as u64;
                ensure!(total <= c.size, "Unexpected update length");
                f.write_all(&chunk).await?;
                hash.update(&chunk);
            }
            ensure!(total == c.size, "Incomplete update");
            f.sync_all().await?;
        }
        ensure!(
            hex::encode(hash.finalize()) == c.digest,
            "Installer checksum mismatch"
        );
        let p = if cached { dest.clone() } else { temp.clone() };
        let label = c.label.clone();
        tokio::task::spawn_blocking(move || signature(&p, pin, &label)).await??;
        if !cached {
            tokio::fs::rename(&temp, &dest).await?;
        }
        Ok(())
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(&temp).await;
    }
    result?;
    if reveal {
        open::that(root)?;
    }
    Ok(format!(
        "Verified {}. Close Perch before running setup.",
        c.name
    ))
}
#[tauri::command]
pub(crate) async fn cmd_signed_update(
    app: AppHandle,
    rollback: bool,
    reveal: bool,
) -> Result<String, String> {
    check(app, rollback, reveal)
        .await
        .map_err(|e| e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    fn row(tag: &str) -> serde_json::Value {
        serde_json::json!({"draft":false,"prerelease":tag.contains("-rc."),"tag_name":format!("v{tag}"),"assets":[{"id":42,"state":"uploaded","size":50,"digest":format!("sha256:{}","a".repeat(64)),"name":format!("Perch-Setup-{tag}-x64.exe")}]})
    }
    #[test]
    fn ordered_updates() {
        let releases = [
            row("1.0.8"),
            row("1.1.0-rc.11"),
            row("1.1.0-rc.4"),
            row("1.0.9"),
        ];
        assert_eq!(select(&releases, false).unwrap().label, "1.1.0-rc.11");
        assert_eq!(select(&releases, true).unwrap().label, "1.0.9");
        assert!(version("1.1.0") > version("1.1.0-rc.11"));
        assert!(select(&[row(CURRENT)], false).is_none());
    }
    #[test]
    fn rejects_bad_releases() {
        for bad in [
            "../x",
            "1.1.1-rc.0",
            "1.2.0-beta.4",
            "1.01.2",
            "1.2.3-rc",
            "1.2.3+4",
        ] {
            assert!(candidate(&row(bad)).is_none());
        }
        let mut r = row("2.0.0");
        r["assets"][0]["digest"] = serde_json::Value::Null;
        assert!(candidate(&r).is_none());
        let mut r = row("2.0.0");
        r["draft"] = serde_json::Value::Bool(true);
        assert!(candidate(&r).is_none());
    }
}
