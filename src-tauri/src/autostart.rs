/// Whether the desktop's own startup settings switched the app off. They keep the app's
/// file and add a line to it, which the autostart plugin takes for "on".
#[tauri::command]
pub fn autostart_blocked(app: tauri::AppHandle) -> bool {
    #[cfg(target_os = "linux")]
    {
        use tauri::Manager;
        app.path().config_dir().is_ok_and(|dir| {
            let file = format!("autostart/{}.desktop", app.package_info().name);
            std::fs::read_to_string(dir.join(file)).is_ok_and(|text| blocked(&text))
        })
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        false
    }
}

#[cfg(any(target_os = "linux", test))]
fn blocked(desktop_file: &str) -> bool {
    desktop_file.lines().any(|line| {
        let line = line.replace(' ', "").to_lowercase();
        line == "hidden=true" || line == "x-gnome-autostart-enabled=false"
    })
}

#[cfg(test)]
mod tests {
    use super::blocked;

    #[test]
    fn sees_what_the_desktop_switched_off() {
        assert!(blocked("[Desktop Entry]\nExec=koi\nHidden=true\n"));
        assert!(blocked("[Desktop Entry]\nX-GNOME-Autostart-enabled=false"));
        assert!(!blocked(
            "[Desktop Entry]\nExec=koi\nX-GNOME-Autostart-enabled=true"
        ));
    }
}
