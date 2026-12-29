use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;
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

#[derive(Clone, Serialize, Deserialize)]
struct PendingMcpCmd {
    id: String,
    action: String,
    params: Value,
}

#[derive(Default)]
struct McpBridgeState {
    seq: u64,
    queue: Vec<PendingMcpCmd>,
    waiters: HashMap<String, mpsc::Sender<Value>>,
}

const MAX_STARTUP_FILE_BYTES: u64 = 128 * 1024 * 1024;
const MCP_BIND_ADDR: &str = "127.0.0.1:3847";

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

fn write_http_response(stream: &mut TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: application/json\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n{body}",
        body.as_bytes().len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn read_http_request(stream: &mut TcpStream) -> Option<(String, String, String)> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut buf = Vec::with_capacity(4096);
    let mut temp = [0u8; 2048];
    let header_end;
    loop {
        let n = stream.read(&mut temp).ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&temp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return None;
        }
    }

    let header_str = std::str::from_utf8(&buf[..header_end]).ok()?;
    let mut lines = header_str.split("\r\n");
    let request_line = lines.next()?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next()?.to_string();
    let path = parts.next()?.split('?').next().unwrap_or("/").to_string();

    let mut content_length: usize = 0;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }

    let max_body = 4 * 1024 * 1024;
    if content_length > max_body {
        return None;
    }

    while buf.len() < header_end + content_length {
        let n = stream.read(&mut temp).ok()?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&temp[..n]);
    }

    let body_end = (header_end + content_length).min(buf.len());
    let body = String::from_utf8_lossy(&buf[header_end..body_end]).into_owned();
    Some((method, path, body))
}

fn handle_mcp_client(mut stream: TcpStream, state: Arc<Mutex<McpBridgeState>>) {
    let Some((method, path, body)) = read_http_request(&mut stream) else {
        return;
    };

    if method == "OPTIONS" {
        write_http_response(&mut stream, "204 No Content", "");
        return;
    }

    match (method.as_str(), path.as_str()) {
        ("GET", "/api/mcp/poll") => {
            let cmds = if let Ok(mut st) = state.lock() {
                std::mem::take(&mut st.queue)
            } else {
                Vec::new()
            };
            let json_body = json!({ "commands": cmds }).to_string();
            write_http_response(&mut stream, "200 OK", &json_body);
        }
        ("POST", "/api/mcp/result") => {
            let Ok(val) = serde_json::from_str::<Value>(&body) else {
                write_http_response(&mut stream, "400 Bad Request", r#"{"error":"Invalid JSON"}"#);
                return;
            };
            let id = val.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let result = val.get("result").cloned().unwrap_or(Value::Null);
            if let Ok(mut st) = state.lock() {
                if let Some(tx) = st.waiters.remove(id) {
                    let _ = tx.send(result);
                }
            }
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#);
        }
        ("POST", "/api/mcp/command") => {
            let Ok(val) = serde_json::from_str::<Value>(&body) else {
                write_http_response(&mut stream, "400 Bad Request", r#"{"error":"Invalid JSON"}"#);
                return;
            };
            let action = val
                .get("action")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if action.is_empty() {
                write_http_response(&mut stream, "400 Bad Request", r#"{"error":"Missing action"}"#);
                return;
            }
            let params = val
                .get("params")
                .filter(|v| v.is_object())
                .cloned()
                .unwrap_or_else(|| json!({}));

            let (tx, rx) = mpsc::channel::<Value>();
            let id = if let Ok(mut st) = state.lock() {
                st.seq += 1;
                let id = format!("mcp_{}", st.seq);
                st.waiters.insert(id.clone(), tx);
                st.queue.push(PendingMcpCmd {
                    id: id.clone(),
                    action,
                    params,
                });
                id
            } else {
                write_http_response(&mut stream, "500 Internal Server Error", r#"{"error":"Lock failed"}"#);
                return;
            };

            match rx.recv_timeout(Duration::from_secs(10)) {
                Ok(result) => {
                    write_http_response(&mut stream, "200 OK", &result.to_string());
                }
                Err(_) => {
                    if let Ok(mut st) = state.lock() {
                        st.waiters.remove(&id);
                    }
                    write_http_response(&mut stream, "504 Gateway Timeout", r#"{"error":"TIMEOUT"}"#);
                }
            }
        }
        ("GET", "/api/mcp/health") => {
            write_http_response(
                &mut stream,
                "200 OK",
                r#"{"ok":true,"service":"threelender-desktop-mcp","port":3847}"#,
            );
        }
        _ => {
            write_http_response(&mut stream, "404 Not Found", r#"{"error":"Not Found"}"#);
        }
    }
}

fn spawn_mcp_http_server() {
    let state = Arc::new(Mutex::new(McpBridgeState::default()));
    std::thread::spawn(move || {
        let Ok(listener) = TcpListener::bind(MCP_BIND_ADDR) else {
            return;
        };
        for conn in listener.incoming().flatten() {
            let st = Arc::clone(&state);
            std::thread::spawn(move || handle_mcp_client(conn, st));
        }
    });
}

#[tauri::command]
fn tlndr_brotli_compress(bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    if bytes.is_empty() || bytes.len() > MAX_STARTUP_FILE_BYTES as usize {
        return Err("INVALID_SIZE".to_string());
    }
    let mut out = Vec::with_capacity(bytes.len() / 2);
    let mut params = brotli::enc::BrotliEncoderParams::default();
    params.quality = 11;
    params.lgwin = 22;
    brotli::BrotliCompress(&mut bytes.as_slice(), &mut out, &params)
        .map_err(|e| format!("BROTLI_COMPRESS_ERROR:{e}"))?;
    Ok(out)
}

struct BoundedWriter {
    buf: Vec<u8>,
    max: usize,
}

impl Write for BoundedWriter {
    fn write(&mut self, data: &[u8]) -> std::io::Result<usize> {
        if self.buf.len().saturating_add(data.len()) > self.max {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "DECOMPRESSION_LIMIT_EXCEEDED",
            ));
        }
        self.buf.extend_from_slice(data);
        Ok(data.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[tauri::command]
fn tlndr_brotli_decompress(bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    if bytes.is_empty() || bytes.len() > MAX_STARTUP_FILE_BYTES as usize {
        return Err("INVALID_SIZE".to_string());
    }
    let mut out = BoundedWriter {
        buf: Vec::new(),
        max: MAX_STARTUP_FILE_BYTES as usize,
    };
    brotli::BrotliDecompress(&mut bytes.as_slice(), &mut out)
        .map_err(|e| format!("BROTLI_DECOMPRESS_ERROR:{e}"))?;
    Ok(out.buf)
}

#[tauri::command]
fn tlndr_lzma2_compress(bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    if bytes.is_empty() || bytes.len() > MAX_STARTUP_FILE_BYTES as usize {
        return Err("INVALID_SIZE".to_string());
    }
    let mut out = Vec::with_capacity(bytes.len() / 2);
    let mut cursor = std::io::Cursor::new(bytes.as_slice());
    lzma_rs::lzma2_compress(&mut cursor, &mut out)
        .map_err(|e| format!("LZMA2_COMPRESS_ERROR:{e}"))?;
    Ok(out)
}

#[tauri::command]
fn tlndr_lzma2_decompress(bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    if bytes.is_empty() || bytes.len() > MAX_STARTUP_FILE_BYTES as usize {
        return Err("INVALID_SIZE".to_string());
    }
    let mut out = BoundedWriter {
        buf: Vec::new(),
        max: MAX_STARTUP_FILE_BYTES as usize,
    };
    let mut cursor = std::io::Cursor::new(bytes.as_slice());
    lzma_rs::lzma2_decompress(&mut cursor, &mut out)
        .map_err(|e| format!("LZMA2_DECOMPRESS_ERROR:{e}"))?;
    Ok(out.buf)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup_path = find_startup_tlndr_arg();
    spawn_mcp_http_server();

    tauri::Builder::default()
        .manage(StartupFileState {
            path: Mutex::new(startup_path),
        })
        .invoke_handler(tauri::generate_handler![
            take_startup_tlndr,
            tlndr_brotli_compress,
            tlndr_brotli_decompress,
            tlndr_lzma2_compress,
            tlndr_lzma2_decompress
        ])
        .run(tauri::generate_context!())
        .expect("error while running Threelender desktop application");
}
