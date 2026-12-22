use crate::dto::AppError;
use crate::gitlab_api::{endpoint, read_limited, status_error, transport_error, validate_id};
use crate::native::UploadInput;
use reqwest::{Client, StatusCode};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use url::Url;

pub const MAX_UPLOAD_BYTES: usize = 10 * 1024 * 1024;
/// Uploads assume at least 512 kbit/s upstream, so a 10 MiB file is not cut
/// off (and turned into an ambiguous write) by the session's 20 s timeout.
const UPLOAD_BASE_TIMEOUT_SECS: u64 = 20;
const UPLOAD_MIN_BYTES_PER_SEC: u64 = 64 * 1024;

fn upload_timeout(len: usize) -> Duration {
    Duration::from_secs(UPLOAD_BASE_TIMEOUT_SECS + (len as u64).div_ceil(UPLOAD_MIN_BYTES_PER_SEC))
}

pub fn validate_filename(name: &str) -> Result<(), AppError> {
    if name.is_empty()
        || name.len() > 255
        || matches!(name, "." | "..")
        || name
            .chars()
            .any(|c| c.is_control() || matches!(c, '/' | '\\' | '"'))
    {
        return Err(AppError::new("INVALID_INPUT", "添付ファイル名が不正です。")
            .key("native.attachment.invalidName"));
    }
    Ok(())
}

fn too_large() -> AppError {
    AppError::new("TOO_LARGE", "添付は10MiBまでです。").key("native.attachment.tooLarge")
}

/// Checks a file before it is recorded as an operation and sent.
pub fn check_upload(name: &str, data: &[u8]) -> Result<(), AppError> {
    validate_filename(name)?;
    if data.len() > MAX_UPLOAD_BYTES {
        return Err(too_large());
    }
    Ok(())
}

pub fn invalid_data() -> AppError {
    AppError::new("INVALID_INPUT", "添付データが不正です。").key("native.attachment.invalidData")
}

/// An upload arrives as raw IPC bytes, the file itself, with its other fields
/// form-encoded in one header (src/lib/attachments.ts).
pub fn upload_input(fields: Option<&[u8]>, data: Vec<u8>) -> Result<UploadInput, AppError> {
    let mut values: HashMap<_, _> = url::form_urlencoded::parse(fields.ok_or_else(invalid_data)?)
        .into_owned()
        .collect();
    let mut take = |name: &str| values.remove(name).ok_or_else(invalid_data);
    Ok(UploadInput {
        session_id: take("sessionId")?,
        request_id: take("requestId")?,
        project_id: take("projectId")?,
        iid: take("iid")?,
        file_name: take("fileName")?,
        data,
    })
}

fn unknown_upload() -> AppError {
    AppError::new(
        "UNKNOWN_OUTCOME",
        "添付がGitLabに届いた可能性があります。再送せずGitLabで確認してください。",
    )
    .key("native.attachment.unknownOutcome")
}

/// Send once. Filename/data are supplied by the file picker, never an arbitrary
/// filesystem path. The native session supplies credentials and the API origin.
pub async fn upload(
    client: &Client,
    api_base: &Url,
    project_id: &str,
    file_name: &str,
    data: Vec<u8>,
) -> Result<String, AppError> {
    validate_id(project_id, "projectId")?;
    check_upload(file_name, &data)?;
    let boundary = format!("gitlab-desktop-{}", uuid::Uuid::new_v4());
    let mut body = format!("--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{file_name}\"\r\nContent-Type: application/octet-stream\r\n\r\n").into_bytes();
    body.extend_from_slice(&data);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    let response = client
        .post(endpoint(api_base, &["projects", project_id, "uploads"])?)
        .timeout(upload_timeout(body.len()))
        .header(
            reqwest::header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await
        .map_err(|_| unknown_upload())?;
    let status = response.status();
    if !matches!(status, StatusCode::OK | StatusCode::CREATED) {
        return Err(
            if status.is_success()
                || status.is_server_error()
                || status == StatusCode::REQUEST_TIMEOUT
            {
                unknown_upload()
            } else {
                status_error(status, response.headers(), true)
            },
        );
    }
    let bytes = read_limited(response, 64 * 1024)
        .await
        .map_err(|_| unknown_upload())?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| unknown_upload())?;
    upload_markdown(api_base, file_name, &value)
}

fn upload_markdown(api_base: &Url, file_name: &str, value: &Value) -> Result<String, AppError> {
    let relative = value
        .get("url")
        .and_then(Value::as_str)
        .ok_or_else(unknown_upload)?;
    let full = value
        .get("full_path")
        .and_then(Value::as_str)
        .ok_or_else(unknown_upload)?;
    if !relative.starts_with("/uploads/")
        || !full.starts_with('/')
        || full.starts_with("//")
        || !full.ends_with(relative)
        || full.len() > 4096
        || full
            .chars()
            .any(|c| c.is_control() || matches!(c, '\\' | '?' | '#' | '(' | ')' | ' '))
        || full.split('/').any(|part| matches!(part, "." | ".."))
    {
        return Err(unknown_upload());
    }
    let base_path = api_base
        .path()
        .strip_suffix("api/v4/")
        .ok_or_else(unknown_upload)?;
    let mut url = api_base.clone();
    let path = if base_path != "/" && full.starts_with(base_path) {
        full.to_owned()
    } else {
        format!("{}{full}", base_path.trim_end_matches('/'))
    };
    url.set_path(&path);
    url.set_query(None);
    url.set_fragment(None);
    let label = file_name
        .replace('\\', "\\\\")
        .replace('[', "\\[")
        .replace(']', "\\]");
    let image = value
        .get("markdown")
        .and_then(Value::as_str)
        .is_some_and(|s| s.starts_with("!["));
    Ok(format!("{}[{label}]({url})", if image { "!" } else { "" }))
}

/// The longest a download may take in all, and may wait for its next bytes.
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(30 * 60);
const DOWNLOAD_STALL: Duration = Duration::from_secs(30);

/// The attached file's name as Windows accepts it, offered in the save dialog.
pub fn suggested_file_name(name: &str) -> String {
    let safe: String = name
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let safe = safe.trim_end_matches(['.', ' ']);
    if safe.is_empty() { "attachment" } else { safe }.to_owned()
}

fn save_failed() -> AppError {
    AppError::new("STORAGE", "ファイルを保存できませんでした。").key("native.attachment.saveFailed")
}

/// A partly downloaded file, removed unless it became the saved one, also when the
/// download is cancelled.
struct PartialFile(PathBuf);
impl Drop for PartialFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Downloads an attached file to `place`, writing it as it arrives. It is written
/// beside `place` first, so a failure leaves a file already there as it was.
pub async fn download(client: &Client, url: &Url, place: &Path) -> Result<(), AppError> {
    let mut response = client
        .get(url.clone())
        .timeout(DOWNLOAD_TIMEOUT)
        .send()
        .await
        .map_err(|error| transport_error(&error))?;
    let status = response.status();
    if !status.is_success() {
        return Err(status_error(status, response.headers(), false));
    }
    let partial = PartialFile(place.with_file_name(format!("{}.part", uuid::Uuid::new_v4())));
    let mut file = tokio::fs::File::create_new(&partial.0)
        .await
        .map_err(|_| save_failed())?;
    let written = async {
        loop {
            let chunk = tokio::time::timeout(DOWNLOAD_STALL, response.chunk())
                .await
                .map_err(|_| {
                    AppError::new("TIMEOUT", "接続がタイムアウトしました。")
                        .key("native.connection.timeout")
                })?
                .map_err(|error| transport_error(&error))?;
            let Some(chunk) = chunk else { break };
            file.write_all(&chunk).await.map_err(|_| save_failed())?;
        }
        file.flush().await.map_err(|_| save_failed())
    }
    .await;
    // Closed before it is renamed or removed.
    drop(file.into_std().await);
    written?;
    mark_from_internet(&partial.0);
    tokio::fs::rename(&partial.0, place)
        .await
        .map_err(|_| save_failed())
}

/// Marks the file as downloaded, as a browser does, so Windows warns before it runs a
/// program and Office opens it protected. A drive without such marks saves the file all the same.
#[cfg(windows)]
fn mark_from_internet(file: &Path) {
    let mut stream = file.as_os_str().to_owned();
    stream.push(":Zone.Identifier");
    let _ = std::fs::write(stream, "[ZoneTransfer]\r\nZoneId=3\r\n");
}
#[cfg(not(windows))]
fn mark_from_internet(_file: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_paths_header_injection_and_oversized_uploads() {
        for name in ["../secret", "C:\\secret", "a\r\nb", "a\"b", ""] {
            assert_eq!(check_upload(name, b"").unwrap_err().code, "INVALID_INPUT");
        }
        let oversized = vec![0; MAX_UPLOAD_BYTES + 1];
        assert_eq!(
            check_upload("ok.txt", &oversized).unwrap_err().code,
            "TOO_LARGE"
        );
        assert!(check_upload("ok.txt", &vec![0; MAX_UPLOAD_BYTES]).is_ok());
    }

    #[test]
    fn reads_the_fields_header_beside_the_raw_bytes() {
        // As URLSearchParams writes it: a space becomes `+`, other non-ASCII is percent-encoded.
        let fields = b"fileName=%E7%94%BB%E9%9D%A2+1.png&iid=4&projectId=7&requestId=attachment-1&sessionId=s";
        let input = upload_input(Some(fields), b"abc".to_vec()).unwrap();
        assert_eq!(input.file_name, "画面 1.png");
        assert_eq!(
            (
                input.session_id.as_str(),
                input.request_id.as_str(),
                input.project_id.as_str(),
                input.iid.as_str()
            ),
            ("s", "attachment-1", "7", "4")
        );
        assert_eq!(input.data, b"abc");
        assert_eq!(
            upload_input(None, Vec::new()).err().unwrap().code,
            "INVALID_INPUT"
        );
        assert_eq!(
            upload_input(Some(b"fileName=a.png"), Vec::new())
                .err()
                .unwrap()
                .code,
            "INVALID_INPUT"
        );
    }

    #[test]
    fn upload_timeout_grows_with_size_beyond_session_timeout() {
        assert_eq!(upload_timeout(0), Duration::from_secs(20));
        assert_eq!(upload_timeout(MAX_UPLOAD_BYTES), Duration::from_secs(180));
    }

    #[test]
    fn normalizes_safe_upload_links_with_self_managed_subpath() {
        let api = Url::parse("https://example.test/GitLab/api/v4/").unwrap();
        let value = serde_json::json!({"url":"/uploads/abc/test.png","full_path":"/-/project/7/uploads/abc/test.png","markdown":"![test](/uploads/abc/test.png)"});
        assert_eq!(
            upload_markdown(&api, "test[1].png", &value).unwrap(),
            "![test\\[1\\].png](https://example.test/GitLab/-/project/7/uploads/abc/test.png)"
        );
        for path in [
            "//evil.test/uploads/abc/test.png",
            "/../uploads/abc/test.png",
            "https://evil.test/uploads/abc/test.png",
        ] {
            let mut bad = value.clone();
            bad["full_path"] = Value::String(path.into());
            assert_eq!(
                upload_markdown(&api, "test.png", &bad).unwrap_err().code,
                "UNKNOWN_OUTCOME"
            );
        }
    }

    #[test]
    fn suggests_a_file_name_windows_accepts() {
        assert_eq!(suggested_file_name("調査 メモ.md"), "調査 メモ.md");
        assert_eq!(suggested_file_name("..\\a/b:c?.txt. "), ".._a_b_c_.txt");
        assert_eq!(suggested_file_name("..."), "attachment");
    }

    /// Answers one request with `response`, then closes the connection.
    fn serve_once(response: Vec<u8>) -> Url {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/file", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = stream.read(&mut [0u8; 4096]).unwrap();
            stream.write_all(&response).unwrap();
        });
        Url::parse(&url).unwrap()
    }

    #[tokio::test]
    async fn saves_a_download_whole_and_keeps_the_old_file_when_it_fails() {
        let folder = std::env::temp_dir().join(format!("gitlab-desktop-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&folder).unwrap();
        let place = folder.join("結果.zip");
        let data: Vec<u8> = (0..300_000).map(|i| (i % 251) as u8).collect();
        let mut whole = b"HTTP/1.1 200 OK\r\nContent-Length: 300000\r\n\r\n".to_vec();
        whole.extend_from_slice(&data);
        std::fs::write(&place, "old").unwrap();
        // Refused, and cut off halfway.
        let refused = b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".to_vec();
        for (response, code) in [
            (refused, "NOT_FOUND"),
            (whole[..100_000].to_vec(), "NETWORK"),
        ] {
            let error = download(&Client::new(), &serve_once(response), &place)
                .await
                .unwrap_err();
            assert_eq!(error.code, code);
            assert_eq!(std::fs::read(&place).unwrap(), b"old");
        }
        download(&Client::new(), &serve_once(whole), &place)
            .await
            .unwrap();
        assert_eq!(std::fs::read(&place).unwrap(), data);
        #[cfg(windows)]
        assert!(
            std::fs::read_to_string(folder.join("結果.zip:Zone.Identifier"))
                .unwrap()
                .contains("ZoneId=3")
        );
        // No partly downloaded file is left.
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[tokio::test]
    async fn posts_binary_file_as_one_multipart_request() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let api = Url::parse(&format!(
            "http://{}/api/v4/",
            listener.local_addr().unwrap()
        ))
        .unwrap();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(5)))
                .unwrap();
            let mut request = Vec::new();
            loop {
                let mut chunk = [0u8; 4096];
                let count = stream.read(&mut chunk).unwrap();
                assert!(count > 0);
                request.extend_from_slice(&chunk[..count]);
                if let Some(end) = request.windows(4).position(|part| part == b"\r\n\r\n") {
                    let headers = String::from_utf8_lossy(&request[..end]);
                    let length: usize = headers
                        .lines()
                        .find_map(|line| {
                            line.to_ascii_lowercase()
                                .strip_prefix("content-length:")
                                .map(|s| s.trim().parse().unwrap())
                        })
                        .unwrap();
                    if request.len() >= end + 4 + length {
                        break;
                    }
                }
            }
            let body = r#"{"url":"/uploads/abc/test.bin","full_path":"/-/project/7/uploads/abc/test.bin","markdown":"[test](/uploads/abc/test.bin)"}"#;
            write!(
                stream,
                "HTTP/1.1 201 Created\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            request
        });
        // A file at the limit, read the way the IPC command reads it.
        let data: Vec<u8> = (0..MAX_UPLOAD_BYTES).map(|i| (i % 251) as u8).collect();
        let fields = b"fileName=test.bin&iid=1&projectId=7&requestId=r&sessionId=s";
        let input = upload_input(Some(fields), data.clone()).unwrap();
        check_upload(&input.file_name, &input.data).unwrap();
        let markdown = upload(&Client::new(), &api, "7", &input.file_name, input.data)
            .await
            .unwrap();
        assert!(markdown.starts_with("[test.bin](http://"));
        let request = server.join().unwrap();
        assert!(request.starts_with(b"POST /api/v4/projects/7/uploads HTTP/1.1"));
        let text = String::from_utf8_lossy(&request);
        assert!(text.contains("multipart/form-data; boundary="));
        assert!(text.contains("name=\"file\"; filename=\"test.bin\""));
        let start = request
            .windows(4)
            .rposition(|part| part == b"\r\n\r\n")
            .unwrap()
            + 4;
        assert_eq!(&request[start..start + data.len()], &data[..]);
    }
}
