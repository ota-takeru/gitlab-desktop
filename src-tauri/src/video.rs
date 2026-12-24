//! Videos for the player in the window. A video is too large to pass whole as a `data:` address, so the
//! player reads it in parts through an address of the app's own scheme, and Rust fetches each part.

use reqwest::{header, Client, StatusCode};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::http::{Request, Response};
use url::{form_urlencoded, Url};

/// The scheme the CSP's `media-src` allows (`tauri.conf.json`) and `src/lib/videos.ts` writes.
pub const SCHEME: &str = "gitlab-video";
/// How much one answer carries at most. The player asks for the next part by itself.
const PART_BYTES: u64 = 2 * 1024 * 1024;
/// The largest file kept in memory when it cannot be read in parts: git gives a file of a commit
/// whole, and so may a GitLab or a proxy that ignores the range asked for.
pub const WHOLE_MAX_BYTES: usize = 50 * 1024 * 1024;
/// The longest a read may take in all, and may wait for its next bytes.
const TIMEOUT: Duration = Duration::from_secs(10 * 60);
const STALL: Duration = Duration::from_secs(20);

pub enum VideoSource {
    /// An address on the connected GitLab.
    GitLab(String),
    /// A file of the linked clone, as `NativeState::local_image` takes it.
    Clone {
        project: String,
        path: String,
        source_branch: Option<String>,
        revision: Option<String>,
    },
}

pub struct VideoInput {
    pub session_id: String,
    pub source: VideoSource,
}

/// Reads the address `src/lib/videos.ts` writes: the fields as a form, encoded once more as the
/// only segment of the path.
fn video_input(path: &str) -> Option<VideoInput> {
    // The segment holds no bare `&`, `=` or `+`, so reading it as a form only decodes it.
    let segment = path.strip_prefix('/')?;
    let (form, _) = form_urlencoded::parse(segment.as_bytes()).next()?;
    let mut fields: HashMap<_, _> = form_urlencoded::parse(form.as_bytes())
        .into_owned()
        .collect();
    let session_id = fields.remove("sessionId")?;
    let source = match fields.remove("url") {
        Some(url) => VideoSource::GitLab(url),
        None => VideoSource::Clone {
            project: fields.remove("projectId")?,
            path: fields.remove("path")?,
            source_branch: fields.remove("sourceBranch"),
            revision: fields.remove("revision"),
        },
    };
    Some(VideoInput { session_id, source })
}

/// The part of a file to read: from `start` to `last`, both included.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Range {
    pub start: u64,
    pub last: u64,
}

impl Range {
    /// `bytes=<start>-` or `bytes=<start>-<last>`, no longer than one answer. The player always
    /// sends one of these; anything else asking for the address gets nothing.
    fn asked(header: &str) -> Option<Self> {
        let (start, last) = header.strip_prefix("bytes=")?.split_once('-')?;
        let start: u64 = start.parse().ok()?;
        let longest = start.checked_add(PART_BYTES - 1)?;
        let last = if last.is_empty() {
            longest
        } else {
            longest.min(last.parse().ok()?)
        };
        (start <= last).then_some(Self { start, last })
    }

    pub fn length(self) -> u64 {
        self.last - self.start + 1
    }
}

#[derive(Debug, PartialEq)]
pub struct VideoPart {
    pub bytes: Vec<u8>,
    pub start: u64,
    /// The size of the whole file.
    pub total: u64,
}

pub fn part_of(whole: &[u8], range: Range) -> Result<VideoPart, StatusCode> {
    let total = whole.len() as u64;
    if range.start >= total {
        return Err(StatusCode::RANGE_NOT_SATISFIABLE);
    }
    let end = range.last.min(total - 1);
    Ok(VideoPart {
        bytes: whole[range.start as usize..=end as usize].to_vec(),
        start: range.start,
        total,
    })
}

/// Whether a file begins as MP4 and QuickTime, WebM or Ogg files do. GitLab names no type for
/// a repository file, and a sign-in page or a Git LFS pointer is no video.
pub fn begins_like_video(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
        || bytes.starts_with(b"OggS")
        || bytes.get(4..8).is_some_and(|kind| {
            matches!(
                kind,
                b"ftyp" | b"moov" | b"mdat" | b"free" | b"skip" | b"wide" | b"pnot"
            )
        })
}

/// The type by the file's name. Chromium plays what is inside a QuickTime file only when it is
/// not told that it is one.
fn content_type(source: &VideoSource) -> &'static str {
    let name = match source {
        // A repository file's address goes on after its name.
        VideoSource::GitLab(url) => url
            .split(['?', '#'])
            .next()
            .unwrap_or_default()
            .trim_end_matches("/raw"),
        VideoSource::Clone { path, .. } => path,
    }
    .to_ascii_lowercase();
    if name.ends_with(".webm") {
        "video/webm"
    } else if name.ends_with(".ogv") {
        "video/ogg"
    } else {
        "video/mp4"
    }
}

pub enum Fetched {
    Part(VideoPart),
    /// The server sent the file whole instead.
    Whole(Vec<u8>),
}

async fn send(client: &Client, url: Url, range: Range) -> Result<reqwest::Response, StatusCode> {
    let request = client
        .get(url)
        .timeout(TIMEOUT)
        .header(
            header::RANGE,
            format!("bytes={}-{}", range.start, range.last),
        )
        // A range of a compressed answer would not be a range of the file.
        .header(header::ACCEPT_ENCODING, "identity")
        .send();
    tokio::time::timeout(STALL, request)
        .await
        .map_err(|_| StatusCode::GATEWAY_TIMEOUT)?
        .map_err(|_| StatusCode::BAD_GATEWAY)
}

/// `bytes <start>-<last>/<total>`.
fn content_range(response: &reqwest::Response) -> Option<(u64, u64)> {
    let value = response
        .headers()
        .get(header::CONTENT_RANGE)?
        .to_str()
        .ok()?;
    let (range, total) = value.strip_prefix("bytes ")?.split_once('/')?;
    let (start, _) = range.split_once('-')?;
    Some((start.parse().ok()?, total.parse().ok()?))
}

/// Reads a part of the file at `url`. `storage` names where a redirect may be followed to,
/// without the token.
pub async fn fetch(
    client: &Client,
    url: Url,
    range: Range,
    storage: impl Fn(&Url, Option<&str>) -> Option<(Client, Url)>,
) -> Result<Fetched, StatusCode> {
    let mut response = send(client, url.clone(), range).await?;
    if response.status().is_redirection() {
        let location = response
            .headers()
            .get(header::LOCATION)
            .and_then(|value| value.to_str().ok());
        let (client, address) = storage(&url, location).ok_or(StatusCode::NOT_FOUND)?;
        response = send(&client, address, range).await?;
    }
    let (limit, part) = match response.status() {
        StatusCode::PARTIAL_CONTENT => {
            let (start, total) = content_range(&response)
                .filter(|(start, _)| *start == range.start)
                .ok_or(StatusCode::BAD_GATEWAY)?;
            (range.length() as usize, Some((start, total)))
        }
        StatusCode::OK => (WHOLE_MAX_BYTES, None),
        status if status.is_success() => return Err(StatusCode::NOT_FOUND),
        status => return Err(status),
    };
    if response
        .content_length()
        .is_some_and(|size| size > limit as u64)
    {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = tokio::time::timeout(STALL, response.chunk())
        .await
        .map_err(|_| StatusCode::GATEWAY_TIMEOUT)?
        .map_err(|_| StatusCode::BAD_GATEWAY)?
    {
        if bytes.len() + chunk.len() > limit {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(match part {
        Some((start, total)) => Fetched::Part(VideoPart {
            bytes,
            start,
            total,
        }),
        None => Fetched::Whole(bytes),
    })
}

/// How many files read whole are kept, enough for the two versions of a diff, and for how
/// long after their last use.
const KEPT_FILES: usize = 2;
const KEPT_FOR: Duration = Duration::from_secs(2 * 60);

struct Kept {
    key: String,
    bytes: Arc<Vec<u8>>,
    used: Instant,
}

/// The files that could only be read whole, so that each further part does not read them again.
#[derive(Default)]
pub struct WholeVideos(Mutex<Vec<Kept>>);

impl WholeVideos {
    pub fn get(&self, key: &str) -> Option<Arc<Vec<u8>>> {
        let mut files = self.0.lock().ok()?;
        let file = files.iter_mut().find(|file| file.key == key)?;
        file.used = Instant::now();
        Some(file.bytes.clone())
    }

    pub fn keep(self: &Arc<Self>, key: String, bytes: Vec<u8>) -> Arc<Vec<u8>> {
        let bytes = Arc::new(bytes);
        let Ok(mut files) = self.0.lock() else {
            return bytes;
        };
        let first = files.is_empty();
        files.retain(|file| file.key != key);
        files.sort_by_key(|file| std::cmp::Reverse(file.used));
        files.truncate(KEPT_FILES - 1);
        files.push(Kept {
            key,
            bytes: bytes.clone(),
            used: Instant::now(),
        });
        if first {
            let files = Arc::downgrade(self);
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(KEPT_FOR).await;
                    // Gone with the session.
                    let Some(files) = files.upgrade() else { return };
                    if files.drop_unused(KEPT_FOR) {
                        return;
                    }
                }
            });
        }
        bytes
    }

    /// Whether none is left.
    fn drop_unused(&self, after: Duration) -> bool {
        self.0.lock().map_or(true, |mut files| {
            files.retain(|file| file.used.elapsed() < after);
            files.is_empty()
        })
    }

    pub fn clear(&self) {
        if let Ok(mut files) = self.0.lock() {
            files.clear();
        }
    }
}

fn refused(status: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = status;
    response
}

/// Answers a request of the window's player with the part `read` returns.
pub async fn respond<F>(
    request: Request<Vec<u8>>,
    read: impl FnOnce(VideoInput, Range) -> F,
) -> Response<Vec<u8>>
where
    F: std::future::Future<Output = Result<VideoPart, StatusCode>>,
{
    let range = request
        .headers()
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(Range::asked);
    let (Some(input), Some(range)) = (video_input(request.uri().path()), range) else {
        return refused(StatusCode::BAD_REQUEST);
    };
    let content_type = content_type(&input.source);
    let part = match read(input, range).await {
        Ok(part) if !part.bytes.is_empty() => part,
        Ok(_) => return refused(StatusCode::RANGE_NOT_SATISFIABLE),
        Err(status) => return refused(status),
    };
    let last = part.start + part.bytes.len() as u64 - 1;
    Response::builder()
        .status(StatusCode::PARTIAL_CONTENT)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::ACCEPT_RANGES, "bytes")
        .header(
            header::CONTENT_RANGE,
            format!("bytes {}-{last}/{}", part.start, part.total),
        )
        .header(header::CONTENT_LENGTH, part.bytes.len())
        // Private files stay out of the WebView's cache on disk.
        .header(header::CACHE_CONTROL, "no-store")
        .body(part.bytes)
        .unwrap_or_else(|_| refused(StatusCode::INTERNAL_SERVER_ERROR))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn address(form: &[(&str, &str)]) -> String {
        let form = form_urlencoded::Serializer::new(String::new())
            .extend_pairs(form)
            .finish();
        // As `encodeURIComponent` writes it.
        let segment: String = form
            .bytes()
            .map(|byte| match byte {
                b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'*' => {
                    char::from(byte).to_string()
                }
                _ => format!("%{byte:02X}"),
            })
            .collect();
        format!("/{segment}")
    }

    #[test]
    fn reads_the_address_the_window_writes() {
        let url = "https://gitlab.example/g/p/uploads/ab/%E7%94%BB%E9%9D%A2+1.mp4";
        let input = video_input(&address(&[("sessionId", "s"), ("url", url)])).unwrap();
        assert_eq!(input.session_id, "s");
        assert!(matches!(input.source, VideoSource::GitLab(read) if read == url));
        let input = video_input(&address(&[
            ("sessionId", "s"),
            ("projectId", "7"),
            ("path", "docs/画面 1&2.webm"),
            ("revision", "abc^"),
        ]))
        .unwrap();
        assert_eq!(content_type(&input.source), "video/webm");
        assert!(matches!(
            input.source,
            VideoSource::Clone { project, path, source_branch: None, revision: Some(revision) }
                if project == "7" && path == "docs/画面 1&2.webm" && revision == "abc^"
        ));
        assert!(video_input("/").is_none());
        assert!(video_input(&address(&[("url", url)])).is_none());
    }

    #[test]
    fn asks_for_no_more_than_one_part() {
        let range = |start, last| Some(Range { start, last });
        assert_eq!(Range::asked("bytes=0-"), range(0, PART_BYTES - 1));
        assert_eq!(Range::asked("bytes=5-9"), range(5, 9));
        assert_eq!(Range::asked("bytes=5-99999999"), range(5, PART_BYTES + 4));
        for wrong in [
            "",
            "bytes=-5",
            "bytes=9-5",
            "items=0-",
            "bytes=0-1,3-4",
            "bytes=18446744073709551615-",
        ] {
            assert_eq!(Range::asked(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn names_the_type_by_the_file() {
        for (url, kind) in [
            ("https://a.example/uploads/ab/a.MP4", "video/mp4"),
            ("https://a.example/uploads/ab/a.mov", "video/mp4"),
            (
                "https://a.example/api/v4/projects/7/repository/files/a%2Fb.webm/raw?ref=main",
                "video/webm",
            ),
            ("https://a.example/uploads/ab/a.ogv", "video/ogg"),
        ] {
            assert_eq!(
                content_type(&VideoSource::GitLab(url.into())),
                kind,
                "{url}"
            );
        }
    }

    #[test]
    fn tells_a_video_from_a_page() {
        for video in [
            &b"\0\0\0\x20ftypisom"[..],
            b"\x1a\x45\xdf\xa3\x01",
            b"OggS\0",
            b"\0\0\0\x08wide",
        ] {
            assert!(begins_like_video(video));
        }
        for other in [
            &b"<!DOCTYPE html>"[..],
            b"version https://git-lfs.github.com/spec/v1",
            b"",
        ] {
            assert!(!begins_like_video(other));
        }
    }

    #[tokio::test]
    async fn keeps_the_two_files_used_last_until_they_are_idle() {
        let files = Arc::new(WholeVideos::default());
        files.keep("a".into(), vec![1]);
        files.keep("b".into(), vec![2]);
        assert!(files.get("a").is_some());
        files.keep("c".into(), vec![3]);
        assert!(files.get("b").is_none());
        assert_eq!(files.get("a").as_deref(), Some(&vec![1]));
        assert!(!files.drop_unused(KEPT_FOR));
        assert!(files.drop_unused(Duration::ZERO));
        assert!(files.get("a").is_none());
    }

    #[tokio::test]
    async fn answers_the_player_with_the_part_it_asked_for() {
        let request = |range: Option<&str>| {
            let mut request = Request::builder().uri(format!(
                "gitlab-video://localhost{}",
                address(&[("sessionId", "s"), ("url", "https://a.example/a.webm")])
            ));
            if let Some(range) = range {
                request = request.header(header::RANGE, range);
            }
            request.body(Vec::new()).unwrap()
        };
        let whole = b"0123456789";
        let answer = respond(request(Some("bytes=4-")), |_, range| async move {
            part_of(whole, range)
        })
        .await;
        assert_eq!(answer.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(answer.headers()[header::CONTENT_RANGE], "bytes 4-9/10");
        assert_eq!(answer.headers()[header::CONTENT_TYPE], "video/webm");
        assert_eq!(answer.body(), b"456789");
        let answer = respond(request(Some("bytes=10-")), |_, range| async move {
            part_of(whole, range)
        })
        .await;
        assert_eq!(answer.status(), StatusCode::RANGE_NOT_SATISFIABLE);
        // Not the player: a file cut off at one part must not pass for the whole.
        let answer = respond(
            request(None),
            |_, range| async move { part_of(whole, range) },
        )
        .await;
        assert_eq!(answer.status(), StatusCode::BAD_REQUEST);
    }
}
