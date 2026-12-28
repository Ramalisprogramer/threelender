use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

#[derive(Default)]
struct StartupFileState {
    path: Mutex<Option<PathBuf>>,
}

#[derive(Serialize)]
struct StartupTlndrPayload {
    name: String,
    bytes: Vec<u8>,
}

const MAX_STARTUP_FILE_BYTES: u64 = 128 * 1024 * 1024;

#[tauri::command]
fn take_startup_tlndr(state: State<'_, StartupFileState>) -> Option<StartupTlndrPayload> {
    let maybe_path = {
        let mut guard = state.path.lock().ok()?;
        guard.take()
    }?;

    if !maybe_path.is_file() {
        return None;
    }
    let meta = std::fs::metadata(&maybe_path).ok()?;
    if meta.len() == 0 || meta.len() > MAX_STARTUP_FILE_BYTES {
        return None;
    }
    let bytes = std::fs::read(&maybe_path).ok()?;
    let name = maybe_path
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "scene.tlndr".to_string());

    Some(StartupTlndrPayload { name, bytes })
}

fn find_startup_tlndr_arg() -> Option<PathBuf> {
    for arg in std::env::args_os().skip(1) {
        let candidate = PathBuf::from(arg);
        let is_tlndr = candidate
            .extension()
            .map(|ext| ext.eq_ignore_ascii_case("tlndr"))
            .unwrap_or(false);
        if is_tlndr && candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup_path = find_startup_tlndr_arg();

    tauri::Builder::default()
        .manage(StartupFileState {
            path: Mutex::new(startup_path),
        })
        .invoke_handler(tauri::generate_handler![take_startup_tlndr])
        .run(tauri::generate_context!())
        .expect("error while running Threelender desktop application");
}
