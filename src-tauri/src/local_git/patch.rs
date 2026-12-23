//! `git diff` output as files in the shape of GitLab's MR diffs. It is read
//! within bounds, and a file that does not fit is still listed, without its lines.
use super::*;

const PATCH_CHUNK: usize = 256 * 1024;
/// How far output is looked through for the files after one that did not fit,
/// as a multiple of what is kept, and for how long.
const SCANNED: usize = 16;
const SCAN_TIME: Duration = Duration::from_secs(10);
const NEXT_FILE: &[u8] = b"\ndiff --git ";

/// The files of a patch, parsed while git still writes the rest of it.
#[derive(Default)]
pub(super) struct Patch {
    #[cfg(windows)]
    pub(super) reserved_headers: bool,
    /// The size of the files shown with their lines.
    pub(super) bytes: usize,
    pub(super) diffs: Vec<Value>,
    pub(super) modified: Option<u64>,
    /// At least one file is listed without its lines for want of room.
    pub(super) oversized: bool,
}

impl Patch {
    fn add(mut self, files: Vec<Value>, root: &Path) -> Self {
        self.modified = self.modified.max(last_modified(root, &files));
        self.diffs.extend(files);
        self
    }
}

/// What is left for the files of one patch.
struct Room {
    files: usize,
    /// For the headers of files whose lines are left out.
    headers: usize,
}

fn find(bytes: &[u8], wanted: &[u8]) -> Option<usize> {
    let first = *wanted.first()?;
    let mut from = 0;
    while let Some(at) = bytes[from..].iter().position(|byte| *byte == first) {
        if bytes[from + at..].starts_with(wanted) {
            return Some(from + at);
        }
        from += at + 1;
    }
    None
}

// A header must follow a newline. A header straddling two reads stays
// in the tail until the next complete boundary or the end of the patch.
fn last_patch_header(chunk: &[u8]) -> Option<usize> {
    let mut offset = chunk.len();
    for line in chunk.rsplit(|byte| *byte == b'\n') {
        offset -= line.len();
        if offset == 0 {
            break;
        }
        if line.starts_with(b"diff --git ") {
            return Some(offset);
        }
        offset -= 1;
    }
    None
}

/// The part of a patch about each file.
fn patch_files(bytes: &[u8]) -> Vec<&[u8]> {
    let mut starts = Vec::new();
    let mut offset = 0;
    for line in bytes.split_inclusive(|byte| *byte == b'\n') {
        if line.starts_with(b"diff --git ") {
            starts.push(offset);
        }
        offset += line.len();
    }
    starts
        .iter()
        .enumerate()
        .map(|(index, start)| &bytes[*start..starts.get(index + 1).copied().unwrap_or(bytes.len())])
        .collect()
}

/// Where the lines of a file start in its part of a patch.
fn first_hunk(file: &[u8]) -> Option<usize> {
    find(file, b"\n@@").map(|at| at + 1)
}

/// A file there is no room for, by its header alone. None when even those are too many.
fn header_only(file: &[u8], room: &mut Room) -> Option<Value> {
    let hunk = first_hunk(file);
    let header = &file[..hunk.unwrap_or(file.len())];
    room.headers = room.headers.checked_sub(header.len())?;
    let mut entry = parse_file(header);
    if hunk.is_some() {
        leave_out_lines(&mut entry);
    }
    Some(entry)
}

/// Marks a file as too large to show, in place of its lines.
pub(super) fn leave_out_lines(entry: &mut Value) {
    entry["diff"] = "".into();
    entry["tooLarge"] = true.into();
    if let Some(entry) = entry.as_object_mut() {
        entry.remove("note");
    }
}

/// Reads a patch until it ends (false) or is given up (true). Parsing and
/// worktree timestamps overlap with git's next write, with at most one
/// blocking task in flight even for a patch with many files.
pub(super) async fn read_patch(
    mut reader: impl AsyncRead + Unpin,
    root: &Path,
    limit: usize,
) -> std::io::Result<(bool, Patch)> {
    let mut room = Room {
        files: limit,
        headers: limit / 4,
    };
    let mut tail = Vec::new();
    let mut scanned = 0;
    // The file being read is already listed without its lines.
    let mut skipping = false;
    let mut listed = Vec::new();
    let mut deadline = None;
    let mut pending: Option<tokio::task::JoinHandle<Patch>> = None;
    let given_up = loop {
        let mut chunk = (&mut reader).take(PATCH_CHUNK as u64);
        let read = chunk.read_to_end(&mut tail);
        let got = match deadline {
            None => read.await?,
            Some(deadline) => match tokio::time::timeout_at(deadline, read).await {
                Ok(got) => got?,
                Err(_) => break true,
            },
        };
        let ended = got < PATCH_CHUNK;
        scanned += got;
        // Search only the latest chunk. A file spanning many chunks must
        // not cause the same bytes to be scanned over and over.
        let mut searched = tail.len() - got;
        if skipping {
            if let Some(at) = find(&tail, NEXT_FILE) {
                tail.drain(..=at);
                searched = 0;
                skipping = false;
            } else {
                keep_header_start(&mut tail);
            }
        }
        if !skipping {
            // A header across two reads leaves the end of one file before the next.
            if tail.len() > room.files {
                searched = 0;
            }
            let end = if ended {
                tail.len()
            } else {
                last_patch_header(&tail[searched..]).map_or(0, |at| searched + at)
            };
            let rest = tail.split_off(end);
            let mut complete = std::mem::replace(&mut tail, rest);
            if complete.len() <= room.files {
                room.files -= complete.len();
            } else {
                let mut kept = Vec::new();
                for file in patch_files(&complete) {
                    if let Some(left) = room.files.checked_sub(file.len()) {
                        room.files = left;
                        kept.extend_from_slice(file);
                    } else if let Some(entry) = header_only(file, &mut room) {
                        listed.push(entry);
                    } else {
                        // Every later file would be left out as well.
                        room.files = 0;
                        room.headers = 0;
                        break;
                    }
                }
                complete = kept;
            }
            if !complete.is_empty() {
                let patch = finished(pending.take()).await?;
                let folder = root.to_owned();
                pending = Some(tokio::task::spawn_blocking(move || {
                    patch.add(parse_patch(&complete), &folder)
                }));
            }
            if tail.len() > room.files && first_hunk(&tail).is_some() {
                let Some(entry) = header_only(&tail, &mut room) else {
                    break true;
                };
                listed.push(entry);
                skipping = true;
                keep_header_start(&mut tail);
            }
            if room.headers == 0 {
                break true;
            }
            if deadline.is_none() && !listed.is_empty() {
                deadline = Some(tokio::time::Instant::now() + SCAN_TIME);
            }
        }
        if ended {
            break false;
        }
        if scanned >= limit * SCANNED {
            break true;
        }
    };
    // git ends when it cannot write the rest.
    drop(reader);
    let mut patch = finished(pending).await?;
    patch.bytes = limit - room.files;
    if !listed.is_empty() {
        patch.oversized = true;
        let folder = root.to_owned();
        patch = tokio::task::spawn_blocking(move || patch.add(listed, &folder))
            .await
            .map_err(std::io::Error::other)?;
    }
    Ok((given_up, patch))
}

/// Drops what was skipped except for bytes that can begin the next file's header.
fn keep_header_start(tail: &mut Vec<u8>) {
    tail.drain(..tail.len().saturating_sub(NEXT_FILE.len() - 1));
}

async fn finished(task: Option<tokio::task::JoinHandle<Patch>>) -> std::io::Result<Patch> {
    match task {
        Some(task) => task.await.map_err(std::io::Error::other),
        None => Ok(Patch::default()),
    }
}

/// git's C-style quoting of a path with special characters.
pub(super) fn unquote(value: &str) -> String {
    let Some(inner) = value
        .strip_prefix('"')
        .and_then(|rest| rest.strip_suffix('"'))
    else {
        return value.to_owned();
    };
    let mut bytes = Vec::new();
    let mut chars = inner.bytes().peekable();
    while let Some(byte) = chars.next() {
        if byte != b'\\' {
            bytes.push(byte);
            continue;
        }
        match chars.next() {
            Some(b'n') => bytes.push(b'\n'),
            Some(b't') => bytes.push(b'\t'),
            Some(b'r') => bytes.push(b'\r'),
            Some(digit @ b'0'..=b'7') => {
                let mut code = u32::from(digit - b'0');
                for _ in 0..2 {
                    match chars.peek() {
                        Some(next @ b'0'..=b'7') => {
                            code = code * 8 + u32::from(next - b'0');
                            chars.next();
                        }
                        _ => break,
                    }
                }
                bytes.push(code as u8);
            }
            Some(other) => bytes.push(other),
            None => {}
        }
    }
    decode_lossy(&bytes)
}

fn strip_side(path: &str, prefix: &str) -> Option<String> {
    let path = unquote(path.trim_end_matches('\t'));
    (path != "/dev/null").then(|| path.strip_prefix(prefix).unwrap_or(&path).to_owned())
}

/// Splits complete `git diff` output into the same file shape as GitLab's MR diffs.
pub(super) fn parse_patch(bytes: &[u8]) -> Vec<Value> {
    patch_files(bytes).into_iter().map(parse_file).collect()
}

fn parse_file(file: &[u8]) -> Value {
    let (header, mut body) = file.split_at(first_hunk(file).unwrap_or(file.len()));
    // The paths are UTF-8 whatever the encoding of the lines below them.
    let header = decode_lossy(header);
    // git names the files of an unsettled conflict between the others.
    while let Some(start) = body
        .strip_suffix(b"\n")
        .map(|rest| {
            rest.iter()
                .rposition(|byte| *byte == b'\n')
                .map_or(0, |at| at + 1)
        })
        .filter(|start| body[*start..].starts_with(b"* Unmerged path "))
    {
        body = &body[..start];
    }
    let body = decode_lossy(body);
    let mut lines = header.lines();
    let first = lines
        .next()
        .unwrap_or_default()
        .trim_start_matches("diff --git ");
    let (mut old_path, mut new_path) = (None, None);
    let (mut new_file, mut deleted_file, mut renamed_file) = (false, false, false);
    let (mut binary, mut mode, mut content) = (false, false, None);
    for line in lines {
        if line.starts_with("new file mode") {
            new_file = true;
        } else if line.starts_with("deleted file mode") {
            deleted_file = true;
        } else if line.starts_with("old mode ") {
            mode = true;
        } else if line.starts_with("Binary files ") {
            binary = true;
        } else if let Some(ids) = line.strip_prefix("index ") {
            // The mode after them is not part of the content.
            content = ids.split(' ').next().map(str::to_owned);
        } else if let Some(path) = line
            .strip_prefix("rename from ")
            .or_else(|| line.strip_prefix("copy from "))
        {
            // Without `-C` only a deleted file is copied, to several places.
            renamed_file = true;
            old_path = Some(unquote(path));
        } else if let Some(path) = line
            .strip_prefix("rename to ")
            .or_else(|| line.strip_prefix("copy to "))
        {
            renamed_file = true;
            new_path = Some(unquote(path));
        } else if let Some(path) = line.strip_prefix("--- ") {
            old_path = old_path.or_else(|| strip_side(path, "a/"));
        } else if let Some(path) = line.strip_prefix("+++ ") {
            new_path = new_path.or_else(|| strip_side(path, "b/"));
        }
    }
    // Binary or mode-only changes have no ---/+++ lines: the header names one
    // unchanged path as "a/<path> b/<path>".
    if old_path.is_none() && new_path.is_none() {
        let path = if first.starts_with('"') {
            first
                .split_once("\" ")
                .map(|(left, _)| unquote(&format!("{left}\"")))
                .unwrap_or_default()
        } else {
            let length = first.len().saturating_sub(5) / 2;
            first.get(2..2 + length).unwrap_or_default().to_owned()
        };
        let path = path.strip_prefix("a/").unwrap_or(&path).to_owned();
        old_path = Some(path.clone());
        new_path = Some(path);
    }
    let old_path = old_path.or_else(|| new_path.clone()).unwrap_or_default();
    let new_path = new_path.unwrap_or_else(|| old_path.clone());
    let note = if !body.is_empty() {
        only_line_endings(&body).then_some("lineEndings")
    } else if binary {
        Some("binary")
    } else if renamed_file {
        Some("moved")
    } else if mode {
        Some("mode")
    } else if new_file || deleted_file {
        Some("empty")
    } else {
        None
    };
    // Without lines to compare, the contents' IDs tell one version from another.
    let content = content.filter(|_| body.is_empty());
    let mut entry = file_entry(
        &old_path,
        &new_path,
        body,
        new_file,
        deleted_file,
        renamed_file,
    );
    if let Some(note) = note {
        entry["note"] = note.into();
    }
    if let Some(content) = content {
        entry["contentId"] = content.into();
    }
    entry
}

/// Whether the added lines are the removed ones with another line ending, so
/// that they look the same on the screen.
fn only_line_endings(body: &str) -> bool {
    let mut removed: Vec<&str> = Vec::new();
    let mut added = 0;
    let mut changed = false;
    let mut adding = false;
    for line in body.split('\n').chain([""]) {
        let text = line.get(1..).unwrap_or_default().trim_end_matches('\r');
        // "\ No newline at end of file" is about the line before it.
        let to_removed = line.starts_with('-') || (line.starts_with('\\') && !adding);
        let to_added = line.starts_with('+') || (line.starts_with('\\') && adding);
        if to_added {
            if removed.get(added) != Some(&text) {
                return false;
            }
            added += 1;
            adding = true;
            changed = true;
            continue;
        }
        // The lines added so far must be all of those removed before them.
        if (adding || !to_removed) && removed.len() != added {
            return false;
        }
        if adding || !to_removed {
            removed.clear();
            added = 0;
            adding = false;
        }
        if to_removed {
            removed.push(text);
        }
    }
    changed
}

pub(super) fn file_entry(
    old_path: &str,
    new_path: &str,
    body: impl Into<String>,
    new_file: bool,
    deleted_file: bool,
    renamed_file: bool,
) -> Value {
    json!({
        "oldPath": old_path,
        "newPath": new_path,
        "diff": body.into(),
        "newFile": new_file,
        "deletedFile": deleted_file,
        "renamedFile": renamed_file,
        "tooLarge": false,
        "collapsed": false,
    })
}

#[cfg(test)]
mod tests;
