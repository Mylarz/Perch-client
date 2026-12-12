// Blossom Client — Tauri Backend Entry Point
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod launcher;
mod config;
mod java;
mod assets;
pub mod discord;
mod modrinth;

use tauri::{
    Manager, AppHandle, WindowEvent,
};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tracing_subscriber::{fmt, EnvFilter};

pub use config::AppConfig;
pub use auth::{AuthAccount, AuthManager};
pub use launcher::{LaunchOptions, GameLauncher};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("blossom_client=debug".parse().unwrap()))
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            // Build system tray
            let quit = MenuItem::with_id(app, "quit", "Quit Blossom", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Show Launcher", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&show, &separator, &quit])?;

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Blossom Client");
                
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            
            tray.on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        tracing::info!("Quitting Blossom Client");
                        app.exit(0);
                    }
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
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
                window.hide().unwrap();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Auth commands
            auth::cmd_start_auth,
            auth::cmd_cancel_auth,
            auth::cmd_get_accounts,
            auth::cmd_remove_account,
            auth::cmd_refresh_account,
            // Launcher commands
            launcher::cmd_launch_game,
            launcher::cmd_get_versions,
            launcher::cmd_get_instances,
            launcher::cmd_create_instance,
            launcher::cmd_delete_instance,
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
            modrinth::cmd_search_modrinth,
            modrinth::cmd_get_mod_versions,
            modrinth::cmd_get_modrinth_version,
            modrinth::cmd_download_mod_file,
            // Window commands
            cmd_minimize_window,
            cmd_close_to_tray,
            cmd_maximize_window,
            // System commands
            cmd_get_system_ram,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Blossom Client");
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
        struct MEMORYSTATUSEX {
            dwLength:                 u32,
            dwMemoryLoad:             u32,
            ullTotalPhys:             u64,
            ullAvailPhys:             u64,
            ullTotalPageFile:         u64,
            ullAvailPageFile:         u64,
            ullTotalVirtual:          u64,
            ullAvailVirtual:          u64,
            ullAvailExtendedVirtual:  u64,
        }
        extern "system" {
            fn GlobalMemoryStatusEx(lpBuffer: *mut MEMORYSTATUSEX) -> i32;
        }
        unsafe {
            let mut status: MEMORYSTATUSEX = mem::zeroed();
            status.dwLength = mem::size_of::<MEMORYSTATUSEX>() as u32;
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
