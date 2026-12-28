const APP_COMMANDS: &[&str] = &[
    "cmd_start_auth",
    "cmd_open_device_login",
    "cmd_cancel_auth",
    "cmd_get_accounts",
    "cmd_remove_account",
    "cmd_refresh_account",
    "cmd_launch_game",
    "cmd_profile_tools",
    "cmd_local_games",
    "cmd_signed_update",
    "cmd_local_limits",
    "cmd_pause_queue",
    "cmd_get_versions",
    "cmd_get_instances",
    "cmd_create_instance",
    "cmd_delete_instance",
    "cmd_restore_instance",
    "cmd_update_instance",
    "cmd_get_config",
    "cmd_save_config",
    "cmd_get_mod_config",
    "cmd_save_mod_config",
    "cmd_detect_java",
    "cmd_download_java",
    "cmd_check_assets",
    "cmd_open_hotwire_page",
    "cmd_search_modrinth",
    "cmd_get_mod_versions",
    "cmd_download_mod_file",
    "cmd_minimize_window",
    "cmd_close_to_tray",
    "cmd_maximize_window",
    "cmd_get_system_ram",
];

fn main() {
    println!("cargo:rerun-if-env-changed=PERCH_SIGN_THUMBPRINT");
    println!("cargo:rerun-if-env-changed=PERCH_MS_CLIENT_ID");
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        if let Ok(id) = std::env::var("PERCH_MS_CLIENT_ID") {
            let registered = include_str!("src/auth/mod.rs")
                .split("const PERCH_APP_ID: &str = \"")
                .nth(1)
                .and_then(|s| s.split('"').next())
                .expect("Perch app ID");
            assert!(
                id.trim().is_empty() || id.trim().eq_ignore_ascii_case(registered),
                "Release app ID differs from the registered Perch app ID."
            );
        }
    }
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(APP_COMMANDS)),
    )
    .expect("failed to build Tauri application metadata");
}
