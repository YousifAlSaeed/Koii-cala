//! Checks GitHub for a newer release and installs it, only when the user asks.
//! Every download must carry a signature made with the key that belongs to `pubkey` in tauri.conf.json.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[cfg(windows)]
use crate::portable;
use crate::window;

/// The update found by the last check.
#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: String,
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    found: State<'_, Found>,
) -> Result<Option<UpdateInfo>, String> {
    let builder = app.updater_builder();
    #[cfg(windows)]
    let builder = if portable::is_portable(&current_exe()?) {
        builder.target("windows-x86_64-portable")
    } else {
        builder
    };
    let update = builder
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    });
    *found.0.lock().unwrap() = update;
    Ok(info)
}

/// Downloads, verifies and installs the update, then restarts. Save first. Reports 0-100 while downloading.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    found: State<'_, Found>,
    progress: Channel<u8>,
) -> Result<(), String> {
    let update = found.0.lock().unwrap().clone();
    let update = update.ok_or("Check for updates first")?;

    let mut received = 0;
    let mut shown = 0;
    let file = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                let percent = total.map_or(0, |t| (received * 100 / t.max(1)).min(100) as u8);
                if percent != shown {
                    shown = percent;
                    let _ = progress.send(percent);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;

    window::write_places(&app);
    #[cfg(windows)]
    {
        let exe = current_exe()?;
        if !portable::is_portable(&exe) {
            // Closes the app; the installer opens the new version.
            return update.install(file).map_err(|e| e.to_string());
        }
        portable::install(&exe, &file)?;
    }
    // Swaps the Mac app or the AppImage in place. A .deb asks for the password first.
    #[cfg(not(windows))]
    update.install(file).map_err(|e| e.to_string())?;
    app.request_restart();
    Ok(())
}

#[cfg(windows)]
fn current_exe() -> Result<std::path::PathBuf, String> {
    std::env::current_exe().map_err(|e| e.to_string())
}
