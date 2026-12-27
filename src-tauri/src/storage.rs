use std::{
    fs::{self, File},
    io::{self, ErrorKind, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::de::IgnoredAny;
use tauri::{ipc::Response, AppHandle, Manager};

const STATE: &str = "state.json";
const BACKUP: &str = "state.backup.json";
const DAMAGED: &str = "state.damaged.json";
/// In the user's documents or downloads.
const FOLDER: &str = "Koi Calendar";
/// The vision board's, beside the save file.
const PICTURES: &str = "pictures";

static WRITING: Mutex<()> = Mutex::new(());

pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn load_state(app: AppHandle) -> Result<Option<String>, String> {
    load(&data_dir(&app)?)
}

#[tauri::command(async)]
pub fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    save(&data_dir(&app)?, &json)
}

/// Puts a year of good things in the user's documents, and gives back where it is.
/// Windows' ransomware protection keeps unknown programs out of there, and on a Mac the user can say no.
/// Then it goes to the downloads, or else beside the save file.
#[tauri::command(async)]
pub fn save_year(app: AppHandle, year: u16, pdf: Vec<u8>) -> Result<String, String> {
    let path = app.path();
    let places = [path.document_dir(), path.download_dir()]
        .into_iter()
        .flatten()
        .map(|dir| dir.join(FOLDER))
        .chain([data_dir(&app)?]);
    save_pdf(places, year, &pdf).map(|path| path.display().to_string())
}

fn save_pdf(
    places: impl IntoIterator<Item = PathBuf>,
    year: u16,
    pdf: &[u8],
) -> Result<PathBuf, String> {
    let mut problem = "There is no folder for it".to_string();
    for dir in places {
        let path = dir.join(format!("Good things {year}.pdf"));
        match fs::create_dir_all(&dir).and_then(|_| write_atomic(&path, pdf)) {
            Ok(()) => return Ok(path),
            Err(e) => problem = format!("{} could not be saved: {e}", path.display()),
        }
    }
    Err(problem)
}

#[tauri::command(async)]
pub fn save_picture(app: AppHandle, id: String, jpeg: Vec<u8>) -> Result<(), String> {
    let path = picture_path(&data_dir(&app)?, &id)?;
    fs::create_dir_all(path.parent().unwrap())
        .and_then(|_| write_atomic(&path, jpeg))
        .map_err(|e| format!("{} could not be saved: {e}", path.display()))
}

/// Empty when there is no such picture.
#[tauri::command(async)]
pub fn load_picture(app: AppHandle, id: String) -> Result<Response, String> {
    let path = picture_path(&data_dir(&app)?, &id)?;
    match fs::read(&path) {
        Err(e) if e.kind() != ErrorKind::NotFound => {
            Err(format!("{} could not be read: {e}", path.display()))
        }
        jpeg => Ok(Response::new(jpeg.unwrap_or_default())),
    }
}

#[tauri::command(async)]
pub fn remove_picture(app: AppHandle, id: String) -> Result<(), String> {
    let path = picture_path(&data_dir(&app)?, &id)?;
    match fs::remove_file(&path) {
        Err(e) if e.kind() != ErrorKind::NotFound => {
            Err(format!("{} could not be removed: {e}", path.display()))
        }
        _ => Ok(()),
    }
}

/// An id is only letters, digits and dashes, so it can never lead out of the folder.
fn picture_path(dir: &Path, id: &str) -> Result<PathBuf, String> {
    let plain = |c: char| c.is_ascii_alphanumeric() || c == '-';
    if id.is_empty() || !id.chars().all(plain) {
        return Err(format!("{id:?} is not the name of a picture"));
    }
    Ok(dir.join(PICTURES).join(format!("{id}.jpg")))
}

/// None only when nothing was ever saved. A file that cannot be read is an error,
/// so the page can refuse to write over it. A damaged one is replaced by the
/// backup, one change older, if that is intact.
fn load(dir: &Path) -> Result<Option<String>, String> {
    let state = dir.join(STATE);
    let backup = dir.join(BACKUP);
    match read_json(&state) {
        Ok(None) => read_json(&backup),
        Err(e) if e.kind() == ErrorKind::InvalidData => match read_json(&backup) {
            // Moved aside, or the next save would copy it over the good backup.
            Ok(Some(text)) => fs::rename(&state, dir.join(DAMAGED)).map(|_| Some(text)),
            _ => Err(e),
        },
        other => other,
    }
    .map_err(|e| format!("{} could not be read: {e}", state.display()))
}

/// Damaged contents give ErrorKind::InvalidData, as read_to_string does for bad UTF-8.
fn read_json(path: &Path) -> io::Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => match serde_json::from_str::<IgnoredAny>(&text) {
            Ok(_) => Ok(Some(text)),
            Err(e) => Err(io::Error::new(ErrorKind::InvalidData, e)),
        },
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn save(dir: &Path, json: &str) -> Result<(), String> {
    let state = dir.join(STATE);
    let backup = || match fs::copy(&state, dir.join(BACKUP)) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    };
    fs::create_dir_all(dir)
        .and_then(|_| {
            let _guard = WRITING.lock().unwrap();
            backup()?;
            write_atomic(&state, json)
        })
        .map_err(|e| format!("{} could not be saved: {e}", state.display()))
}

/// The old file stays complete until the new one is fully on disk.
pub fn write_atomic(path: &Path, contents: impl AsRef<[u8]>) -> std::io::Result<()> {
    let temp = path.with_extension("tmp");
    let mut file = File::create(&temp)?;
    file.write_all(contents.as_ref())?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("koi-calendar-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn missing_file_is_none_and_saves_round_trip_with_a_backup() {
        let dir = temp_dir("round-trip");
        assert_eq!(load(&dir), Ok(None));
        save(&dir, r#"{"n":1}"#).unwrap();
        save(&dir, r#"{"n":"سمك"}"#).unwrap();
        assert_eq!(load(&dir).unwrap().unwrap(), r#"{"n":"سمك"}"#);
        assert_eq!(fs::read_to_string(dir.join(BACKUP)).unwrap(), r#"{"n":1}"#);
        fs::remove_file(dir.join(STATE)).unwrap();
        assert_eq!(load(&dir).unwrap().unwrap(), r#"{"n":1}"#);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_year_goes_to_the_first_folder_that_works() {
        let dir = temp_dir("year");
        fs::create_dir_all(&dir).unwrap();
        // A file, so no folder can be made inside it.
        let blocked = dir.join("blocked");
        fs::write(&blocked, "").unwrap();
        let places = [blocked.join("inside"), dir.join("free")];
        let path = save_pdf(places, 2026, b"%PDF").unwrap();
        assert_eq!(path, dir.join("free").join("Good things 2026.pdf"));
        assert_eq!(fs::read(path).unwrap(), b"%PDF");
        assert!(save_pdf([blocked.join("inside")], 2026, b"%PDF").is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn pictures_stay_in_their_folder() {
        let dir = Path::new("data");
        let id = "652e290b-de60-41d8-9cda-5c0714c257bd";
        let path = dir.join("pictures").join(format!("{id}.jpg"));
        assert_eq!(picture_path(dir, id), Ok(path));
        for bad in ["", "..", "../state", "a/b", "a\\b", "C:a", "a.b"] {
            assert!(picture_path(dir, bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn damaged_files_are_errors() {
        let dir = temp_dir("damaged");
        fs::create_dir_all(&dir).unwrap();
        for bad in ["", "{\"n\":", "\0\0\0\0"] {
            fs::write(dir.join(STATE), bad).unwrap();
            assert!(load(&dir).is_err(), "{bad:?}");
        }
        fs::write(dir.join(STATE), [0xff, 0xfe]).unwrap();
        assert!(load(&dir).is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_damaged_file_falls_back_to_the_backup_and_is_kept() {
        let dir = temp_dir("recover");
        save(&dir, r#"{"n":1}"#).unwrap();
        save(&dir, r#"{"n":2}"#).unwrap();
        fs::write(dir.join(STATE), "\0\0").unwrap();
        assert_eq!(load(&dir).unwrap().unwrap(), r#"{"n":1}"#);
        assert_eq!(fs::read_to_string(dir.join(DAMAGED)).unwrap(), "\0\0");
        save(&dir, r#"{"n":3}"#).unwrap();
        assert_eq!(fs::read_to_string(dir.join(BACKUP)).unwrap(), r#"{"n":1}"#);
        assert_eq!(load(&dir).unwrap().unwrap(), r#"{"n":3}"#);
        fs::remove_dir_all(dir).unwrap();
    }
}
