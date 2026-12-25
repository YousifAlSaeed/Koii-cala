//! Checks GitHub for a newer release and installs it, only when the user asks.
//! Every download must carry a signature made with the key that belongs to `pubkey` in tauri.conf.json.

use std::{
    fs,
    io::{Cursor, Read},
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::window;

/// The update found by the last check.
#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: String,
}

/// The installer leaves an uninstaller beside the program. A copy without one came from the zip.
fn is_portable(exe: &Path) -> bool {
    !exe.with_file_name("uninstall.exe").exists()
}

fn old_copy(exe: &Path) -> PathBuf {
    exe.with_extension("old")
}

/// Removes what an earlier update left. The previous program can only go once it has stopped running.
pub fn clean_up() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = fs::remove_file(old_copy(&exe));
        let _ = fs::remove_file(exe.with_extension("new"));
    }
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    found: State<'_, Found>,
) -> Result<Option<UpdateInfo>, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut builder = app.updater_builder();
    if is_portable(&exe) {
        builder = builder.target("windows-x86_64-portable");
    }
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
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    if is_portable(&exe) {
        replace(&exe, &program_in(&file)?).map_err(|e| e.to_string())?;
        app.request_restart();
        Ok(())
    } else {
        // Closes the app; the installer opens the new version.
        update.install(file).map_err(|e| e.to_string())
    }
}

fn program_in(zip: &[u8]) -> Result<Vec<u8>, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|e| e.to_string())?;
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
        if file.name().map_err(|e| e.to_string())?.ends_with(".exe") {
            let mut program = Vec::new();
            file.read_to_end(&mut program).map_err(|e| e.to_string())?;
            return Ok(program);
        }
    }
    Err("The update holds no program".into())
}

/// Windows lets a running program be renamed but not overwritten.
fn replace(exe: &Path, program: &[u8]) -> std::io::Result<()> {
    let new = exe.with_extension("new");
    let old = old_copy(exe);
    fs::write(&new, program)?;
    let _ = fs::remove_file(&old);
    fs::rename(exe, &old)?;
    if let Err(err) = fs::rename(&new, exe) {
        fs::rename(&old, exe)?;
        return Err(err);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("koi-update-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn swaps_the_program_and_keeps_the_old_one_until_restart() {
        let dir = folder("swap");
        let exe = dir.join("Koi Calendar.exe");
        fs::write(&exe, "one").unwrap();
        replace(&exe, b"two").unwrap();
        replace(&exe, b"three").unwrap();
        assert_eq!(fs::read(&exe).unwrap(), b"three");
        assert_eq!(fs::read(old_copy(&exe)).unwrap(), b"two");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn tells_an_installed_copy_from_a_zip_copy() {
        let dir = folder("kind");
        let exe = dir.join("koi-calendar.exe");
        assert!(is_portable(&exe));
        fs::write(dir.join("uninstall.exe"), "").unwrap();
        assert!(!is_portable(&exe));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn finds_the_program_in_the_zip() {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default();
        zip.start_file("Koi Calendar/Read me.txt", options).unwrap();
        zip.write_all(b"text").unwrap();
        zip.start_file("Koi Calendar/Koi Calendar.exe", options)
            .unwrap();
        zip.write_all(b"program").unwrap();
        let bytes = zip.finish().unwrap().into_inner();
        assert_eq!(program_in(&bytes).unwrap(), b"program");
        assert!(program_in(b"not a zip").is_err());
    }
}
