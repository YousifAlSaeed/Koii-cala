/// The name the user signs in to this computer with, or nothing if the system does not say.
#[tauri::command]
pub fn user_name() -> String {
    let keys: &[&str] = if cfg!(windows) {
        &["USERNAME"]
    } else {
        &["USER", "LOGNAME"]
    };
    keys.iter()
        .filter_map(|key| std::env::var(key).ok())
        .find(|name| !name.trim().is_empty())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    #[test]
    fn finds_the_signed_in_user() {
        assert!(!super::user_name().trim().is_empty());
    }
}
