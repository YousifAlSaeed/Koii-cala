//! The menu bar at the top of a Mac's screen. Without its Edit menu, Command-C and Command-V would do nothing.
//! Clicks on Quit, Minimize and Close arrive in tray.rs, which handles every menu.

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Wry,
};

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let line = || PredefinedMenuItem::separator(app);
    let item = |id, text, keys| MenuItem::with_id(app, id, text, true, Some(keys));
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                "Koi Calendar",
                true,
                &[
                    &PredefinedMenuItem::about(app, None, None)?,
                    &line()?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &line()?,
                    // The system's own Quit would not wait for the last change to be saved.
                    &item("quit", "Quit Koi Calendar", "Cmd+Q")?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(app, None)?,
                    &PredefinedMenuItem::redo(app, None)?,
                    &line()?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &item("minimize", "Minimize", "Cmd+M")?,
                    &item("close", "Close", "Cmd+W")?,
                ],
            )?,
        ],
    )
}
