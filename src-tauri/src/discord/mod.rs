// Discord Rich Presence — minimal IPC implementation
//
// Discord exposes a local IPC endpoint:
//   Windows: \\.\pipe\discord-ipc-{0..9}
//   Linux/Mac: $XDG_RUNTIME_DIR/discord-ipc-{0..9}  (or /tmp/)
//
// Protocol: each message is a frame [op: u32 LE][len: u32 LE][json: utf-8]
// Opcodes: 0=HANDSHAKE, 1=FRAME, 2=CLOSE, 3=PING, 4=PONG

use anyhow::Result;
use serde_json::json;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::oneshot;

// ─── Public API ───────────────────────────────────────────────────────────────

/// Active Discord RPC session. Drop or call `.stop()` to cleanly disconnect.
pub struct DiscordHandle {
    stop_tx: oneshot::Sender<()>,
}

impl DiscordHandle {
    pub fn stop(self) {
        let _ = self.stop_tx.send(());
    }
}

/// Start a Discord Rich Presence session.
/// Returns `Err` if Discord is not running or the app_id is empty.
pub async fn start_rpc(app_id: &str, mc_version: String) -> Result<DiscordHandle> {
    if app_id.is_empty() {
        return Err(anyhow::anyhow!("Discord App ID not set"));
    }
    start_rpc_inner(app_id.to_string(), mc_version).await
}

// ─── Platform implementation ──────────────────────────────────────────────────

#[cfg(windows)]
async fn start_rpc_inner(app_id: String, mc_version: String) -> Result<DiscordHandle> {
    use tokio::net::windows::named_pipe::ClientOptions;

    // Try pipes 0..9
    let pipe = {
        let mut result = None;
        for i in 0..10u8 {
            let path = format!(r"\\.\pipe\discord-ipc-{}", i);
            match ClientOptions::new().open(&path) {
                Ok(p) => { result = Some(p); break; }
                Err(_) => {}
            }
        }
        result.ok_or_else(|| anyhow::anyhow!("Discord not running (no IPC pipe found)"))?
    };

    let (mut reader, mut writer) = tokio::io::split(pipe);

    // Handshake
    send_frame(&mut writer, 0, &json!({"v": 1, "client_id": &app_id}).to_string()).await?;
    recv_frame(&mut reader).await?;  // READY

    // Set initial activity
    let start_ts = unix_now();
    let nonce = uuid::Uuid::new_v4().to_string();
    send_frame(&mut writer, 1, &build_activity(&mc_version, start_ts, &nonce)).await?;
    recv_frame(&mut reader).await?;  // DATA

    tracing::info!("[Discord] Rich Presence active — {}", mc_version);

    let (stop_tx, stop_rx) = oneshot::channel();
    tokio::spawn(keep_alive_windows(reader, writer, mc_version, start_ts, stop_rx));

    Ok(DiscordHandle { stop_tx })
}

#[cfg(windows)]
async fn keep_alive_windows(
    mut reader: tokio::io::ReadHalf<tokio::net::windows::named_pipe::NamedPipeClient>,
    mut writer: tokio::io::WriteHalf<tokio::net::windows::named_pipe::NamedPipeClient>,
    mc_version: String,
    start_ts: u64,
    mut stop_rx: oneshot::Receiver<()>,
) {
    let mut interval = tokio::time::interval(std::time::Duration::from_secs(15));
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    interval.tick().await; // consume immediate first tick

    loop {
        tokio::select! {
            _ = &mut stop_rx => {
                // Graceful close
                let _ = send_frame(&mut writer, 2, r#"{"v":1}"#).await;
                tracing::info!("[Discord] RPC disconnected");
                break;
            }
            _ = interval.tick() => {
                let nonce = uuid::Uuid::new_v4().to_string();
                let payload = build_activity(&mc_version, start_ts, &nonce);
                if send_frame(&mut writer, 1, &payload).await.is_err() {
                    tracing::warn!("[Discord] Pipe write failed — Discord may have closed");
                    break;
                }
                // Non-blocking drain: read any pending frames (PINGs, confirmations)
                let mut buf = [0u8; 4096];
                let _ = tokio::time::timeout(
                    std::time::Duration::from_millis(100),
                    reader.read(&mut buf),
                ).await;
            }
        }
    }
}

// Non-Windows stub (macOS / Linux use Unix sockets — implement if needed)
#[cfg(not(windows))]
async fn start_rpc_inner(_app_id: String, _mc_version: String) -> Result<DiscordHandle> {
    Err(anyhow::anyhow!("Discord RPC is only supported on Windows in this build"))
}

// ─── IPC helpers ─────────────────────────────────────────────────────────────

async fn send_frame(writer: &mut (impl AsyncWriteExt + Unpin), op: u32, payload: &str) -> Result<()> {
    let bytes = payload.as_bytes();
    let len = bytes.len() as u32;
    let mut frame = Vec::with_capacity(8 + bytes.len());
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&len.to_le_bytes());
    frame.extend_from_slice(bytes);
    writer.write_all(&frame).await?;
    writer.flush().await?;
    Ok(())
}

async fn recv_frame(reader: &mut (impl AsyncReadExt + Unpin)) -> Result<(u32, serde_json::Value)> {
    let mut header = [0u8; 8];
    reader.read_exact(&mut header).await?;
    let op  = u32::from_le_bytes(header[..4].try_into().unwrap());
    let len = u32::from_le_bytes(header[4..].try_into().unwrap()) as usize;
    let mut body = vec![0u8; len];
    reader.read_exact(&mut body).await?;
    let value: serde_json::Value = serde_json::from_slice(&body).unwrap_or(serde_json::Value::Null);
    tracing::debug!("[Discord] recv op={} payload={}", op, &value);
    Ok((op, value))
}

// ─── Activity builder ─────────────────────────────────────────────────────────

fn build_activity(mc_version: &str, start_ts: u64, nonce: &str) -> String {
    json!({
        "cmd": "SET_ACTIVITY",
        "nonce": nonce,
        "args": {
            "pid": std::process::id(),
            "activity": {
                "state": format!("Minecraft {}", mc_version),
                "details": "Blossom Client",
                "timestamps": { "start": start_ts },
                "assets": {
                    "large_image": "blossom_logo",
                    "large_text": "Blossom Client — a high-performance Minecraft launcher"
                },
                "type": 0
            }
        }
    })
    .to_string()
}

fn unix_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
