// Perch Client — Tauri Backend Entry Point

mod assets;
mod auth;
mod config;
pub mod discord;
mod java;
mod launcher;
mod modrinth;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};
use tracing_subscriber::EnvFilter;

pub use auth::{AuthAccount, AuthManager};
pub use config::AppConfig;
pub use launcher::{GameLauncher, LaunchOptions};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::from_default_env().add_directive("blossom_client=debug".parse().unwrap()),
        )
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Build system tray
            let quit = MenuItem::with_id(app, "quit", "Quit Perch", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Show Launcher", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&show, &separator, &quit])?;

            let mut tray = TrayIconBuilder::new().menu(&menu).tooltip("Perch Client");

            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }

            tray.on_menu_event(|app, event| match event.id.as_ref() {
                "quit" => {
                    tracing::info!("Quitting Perch Client");
                    app.exit(0);
                }
                "show" => {
                    if let Some(win) = app.get_webview_window("main") {
                        webview_power(&win, false);
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                }
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    let app = tray.app_handle();
                    if let Some(window) = app.get_webview_window("main") {
                        webview_power(&window, false);
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            })
            .build(app)?;

            // Initialize config
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = config::ensure_config_dir(&app_handle).await {
                    tracing::error!("Failed to init config: {}", e);
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Minimize to tray instead of closing
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Auth commands
            auth::cmd_start_auth,
            auth::cmd_open_device_login,
            auth::cmd_cancel_auth,
            auth::cmd_get_accounts,
            auth::cmd_remove_account,
            auth::cmd_refresh_account,
            // Launcher commands
            launcher::cmd_launch_game,
            launcher::tools::cmd_profile_tools,
            launcher::discovery::cmd_local_games,
            launcher::updates::cmd_signed_update,
            assets::cmd_local_limits,
            assets::cmd_pause_queue,
            launcher::cmd_get_versions,
            launcher::cmd_get_instances,
            launcher::cmd_create_instance,
            launcher::cmd_delete_instance,
            launcher::cmd_restore_instance,
            launcher::cmd_update_instance,
            // Config commands
            config::cmd_get_config,
            config::cmd_save_config,
            config::cmd_get_mod_config,
            config::cmd_save_mod_config,
            // Java commands
            java::cmd_detect_java,
            java::cmd_download_java,
            // Assets commands
            assets::cmd_check_assets,
            // Modrinth commands
            modrinth::cmd_open_hotwire_page,
            modrinth::cmd_search_modrinth,
            modrinth::cmd_get_mod_versions,
            modrinth::cmd_download_mod_file,
            // Window commands
            cmd_minimize_window,
            cmd_close_to_tray,
            cmd_maximize_window,
            // System commands
            cmd_get_system_ram,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Perch Client");
}

/// Returns total physical RAM in MB. Uses Windows GlobalMemoryStatusEx so no extra
/// crate is needed. Falls back to 16 384 MB on non-Windows or if the call fails.
#[tauri::command]
async fn cmd_get_system_ram() -> u64 {
    #[cfg(target_os = "windows")]
    {
        use std::mem;
        #[repr(C)]
        #[allow(non_snake_case, dead_code)]
        struct MemoryStatusEx {
            dwLength: u32,
            dwMemoryLoad: u32,
            ullTotalPhys: u64,
            ullAvailPhys: u64,
            ullTotalPageFile: u64,
            ullAvailPageFile: u64,
            ullTotalVirtual: u64,
            ullAvailVirtual: u64,
            ullAvailExtendedVirtual: u64,
        }
        extern "system" {
            fn GlobalMemoryStatusEx(lpBuffer: *mut MemoryStatusEx) -> i32;
        }
        unsafe {
            let mut status: MemoryStatusEx = mem::zeroed();
            status.dwLength = mem::size_of::<MemoryStatusEx>() as u32;
            if GlobalMemoryStatusEx(&mut status) != 0 {
                return status.ullTotalPhys / (1024 * 1024);
            }
        }
    }
    16_384 // safe fallback
}

#[tauri::command]
async fn cmd_minimize_window(window: tauri::Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
async fn cmd_close_to_tray(window: tauri::Window) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
}

#[tauri::command]
async fn cmd_maximize_window(window: tauri::Window) -> Result<(), String> {
    if window.is_maximized().unwrap_or(false) {
        window.unmaximize().map_err(|e| e.to_string())
    } else {
        window.maximize().map_err(|e| e.to_string())
    }
}

// Suspend only a hidden game-launch window. Tray downloads and sign-in stay active.
#[cfg(windows)]
fn webview_power(window: &tauri::WebviewWindow, hidden: bool) {
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::ICoreWebView2_3, TrySuspendCompletedHandler,
    };
    use windows_core::Interface;
    let win = window.clone();
    let _ = window.with_webview(move |platform| {
        // SAFETY: Tauri invokes this closure on the owning UI thread. No COM pointer escapes it.
        unsafe {
            let Ok(core) = platform.controller().CoreWebView2() else {
                return;
            };
            let Ok(view) = core.cast::<ICoreWebView2_3>() else {
                return;
            };
            if hidden && matches!(win.is_visible(), Ok(false)) {
                let callback = TrySuspendCompletedHandler::create(Box::new(move |_, _| {
                    if win.is_visible().unwrap_or(true) {
                        webview_power(&win, false);
                    }
                    Ok(())
                }));
                let _ = view.TrySuspend(&callback);
            } else {
                let _ = view.Resume();
            }
        }
    });
}

#[cfg(not(windows))]
fn webview_power(_: &tauri::WebviewWindow, _: bool) {}
