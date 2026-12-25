#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod storage;
mod tray;
mod updates;
mod window;

use tauri::AppHandle;
use tauri_plugin_autostart::MacosLauncher;

/// Called by the page once its pending changes are saved.
#[tauri::command]
fn quit(app: AppHandle) {
    window::write_places(&app);
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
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
            window::apply_window,
            window::hide_window,
            window::minimize_window,
            updates::check_update,
            updates::install_update,
            quit
        ])
        .setup(|app| {
            updates::clean_up();
            window::setup(app.handle())?;
            tray::setup(app.handle())?;
            Ok(())
        })
        .on_window_event(window::on_event)
        .run(tauri::generate_context!())
        .expect("Koi Calendar could not start");
}
