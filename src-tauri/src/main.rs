#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod autostart;
mod hyprland;
#[cfg(target_os = "macos")]
mod mac_menu;
#[cfg(windows)]
mod portable;
mod storage;
mod tray;
mod updates;
mod user;
mod window;

use tauri::AppHandle;
use tauri_plugin_autostart::MacosLauncher;

/// Called by the page once its pending changes are saved.
#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// Must run before the first window exists.
#[cfg(target_os = "linux")]
fn prepare_display() {
    let set = |key: &str, value: &str| {
        if std::env::var_os(key).is_none() {
            std::env::set_var(key, value);
        }
    };
    // Wayland does not let an app place its own window or keep it above or below others, so go through X11.
    if std::env::var_os("DISPLAY").is_some() {
        set("GDK_BACKEND", "x11");
    }
    // WebKit often shows an empty window with NVIDIA's own driver otherwise.
    if std::path::Path::new("/proc/driver/nvidia/version").exists() {
        set("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    prepare_display();

    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(mac_menu::build);
    builder
        // Must be registered first so a second launch stops before doing anything else.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            window::show(app)
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Found::default())
        .invoke_handler(tauri::generate_handler![
            storage::load_state,
            storage::save_state,
            storage::save_year,
            storage::save_picture,
            storage::load_picture,
            storage::remove_picture,
            window::apply_window,
            window::set_theme,
            window::hide_window,
            window::minimize_window,
            updates::check_update,
            updates::install_update,
            user::user_name,
            autostart::autostart_blocked,
            hyprland::on_hyprland,
            quit
        ])
        .setup(|app| {
            #[cfg(windows)]
            portable::clean_up();
            window::setup(app.handle())?;
            // The app works without a tray icon.
            if let Err(err) = tray::setup(app.handle()) {
                eprintln!("No tray icon: {err}");
            }
            Ok(())
        })
        .on_window_event(window::on_event)
        .build(tauri::generate_context!())
        .expect("Koi Calendar could not start")
        .run(|app, event| match event {
            // Also when the system ends the app, as when signing out.
            tauri::RunEvent::Exit => window::write_places(app),
            // A click on the Dock icon brings a hidden window back.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => window::show(app),
            _ => {}
        });
}
