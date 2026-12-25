//! Hyprland places and sizes windows itself. It also tells every window that it is maximized, and takes
//! "unmaximize" as a switch between two sizes. So there the app leaves its window alone, and has no title bar.

/// Never changes while the app runs. Always false on other systems.
#[tauri::command]
pub fn on_hyprland() -> bool {
    #[cfg(target_os = "linux")]
    {
        static FOUND: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        *FOUND.get_or_init(|| find().unwrap_or(false))
    }
    #[cfg(not(target_os = "linux"))]
    false
}

/// The variable alone is not enough: it can outlive Hyprland and reach the next desktop the user signs in to.
#[cfg(target_os = "linux")]
fn find() -> Option<bool> {
    let var = |key| std::env::var(key).ok().filter(|v| !v.is_empty());
    let signature = var("HYPRLAND_INSTANCE_SIGNATURE")?;
    let lock = std::path::Path::new(&var("XDG_RUNTIME_DIR")?)
        .join("hypr")
        .join(signature)
        .join("hyprland.lock");
    let pid = owner(
        &std::fs::read_to_string(lock).ok()?,
        &var("WAYLAND_DISPLAY")?,
    )?;
    Some(std::path::Path::new("/proc").join(pid.to_string()).exists())
}

/// The process in Hyprland's lock file, if it runs the display this app is on.
/// The file holds the process number, then the display's name.
#[cfg(any(target_os = "linux", test))]
fn owner(lock: &str, display: &str) -> Option<u32> {
    let mut lines = lock.lines();
    let pid = lines.next()?.trim().parse().ok()?;
    (lines.next()?.trim() == display).then_some(pid)
}

#[cfg(test)]
mod tests {
    use super::owner;

    #[test]
    fn knows_its_own_display() {
        assert_eq!(owner("4242\nwayland-1\n", "wayland-1"), Some(4242));
    }

    #[test]
    fn ignores_another_display_or_a_broken_file() {
        assert_eq!(owner("4242\nwayland-1\n", "wayland-0"), None);
        assert_eq!(owner("4242", "wayland-1"), None);
        assert_eq!(owner("", "wayland-1"), None);
    }
}
