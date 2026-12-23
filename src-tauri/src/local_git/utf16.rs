//! UTF-16 text in a diff. Git takes it for binary because of its NUL bytes, so
//! both versions of such a file are compared again as UTF-8.
use super::aside::TempFolder;
use super::*;
use crate::text_encoding::starts_utf16;
use std::collections::HashMap;
use std::io::Read;

/// Binary files looked at in one diff.
const MAX_FILES: usize = 200;
/// Contents read from the repository for them in all.
const MAX_BYTES: u64 = 32 * 1024 * 1024;
/// What is read of a work tree file to tell text from binary, as git does.
const SNIFFED: u64 = 8000;

/// Where one version of a file is read.
enum Side {
    Missing,
    WorkTree(String),
    /// `<commit>:<path>`.
    Commit(String),
}

/// Both versions of one file.
struct Candidate {
    /// Its place among the diffs.
    at: usize,
    old: Side,
    new: Side,
}

fn may_be_text(root: &Path, path: &str) -> bool {
    let mut start = Vec::new();
    let read = std::fs::File::open(root.join(path))
        .and_then(|file| file.take(SNIFFED).read_to_end(&mut start));
    read.is_ok() && (starts_utf16(&start) || !start.contains(&0))
}

/// The binary files of `diffs`, whose contents were not read yet.
fn candidates(base: &str, target: Option<&str>, diffs: &[Value]) -> Vec<Candidate> {
    diffs
        .iter()
        .enumerate()
        .filter(|(_, diff)| diff["note"] == "binary")
        .filter_map(|(at, diff)| {
            let (old, new) = (diff["oldPath"].as_str()?, diff["newPath"].as_str()?);
            // The paths become lines of git's input.
            if !valid_relative_path(old) || !valid_relative_path(new) {
                return None;
            }
            Some(Candidate {
                at,
                old: if diff["newFile"] == true {
                    Side::Missing
                } else {
                    Side::Commit(format!("{base}:{old}"))
                },
                new: match target {
                    _ if diff["deletedFile"] == true => Side::Missing,
                    Some(commit) => Side::Commit(format!("{commit}:{new}")),
                    None => Side::WorkTree(new.to_owned()),
                },
            })
        })
        .collect()
}

/// The contents of the named blobs, in order; None for one that is missing or too large.
async fn blobs(program: &Path, root: &Path, names: &[&str]) -> Option<Vec<Option<Vec<u8>>>> {
    let list = |names: &[&str]| {
        names
            .iter()
            .flat_map(|name| [name, "\n"])
            .collect::<String>()
            .into_bytes()
    };
    if names.is_empty() {
        return Some(Vec::new());
    }
    let sizes = git_input(
        program,
        root,
        &["cat-file", "--batch-check=%(objecttype) %(objectsize)"],
        &list(names),
        MAX_UNTRACKED_BYTES,
    )
    .await?;
    let mut left = MAX_BYTES;
    let sizes: Vec<Option<usize>> = String::from_utf8_lossy(&sizes)
        .lines()
        .map(|line| {
            let size: u64 = line.strip_prefix("blob ")?.parse().ok()?;
            left = left.checked_sub(size).filter(|_| size <= MAX_FILE_BYTES)?;
            usize::try_from(size).ok()
        })
        .collect();
    if sizes.len() != names.len() {
        return None;
    }
    let read: Vec<&str> = names
        .iter()
        .zip(&sizes)
        .filter_map(|(name, size)| size.map(|_| *name))
        .collect();
    if read.is_empty() {
        return Some(vec![None; names.len()]);
    }
    let bytes = git_input(
        program,
        root,
        &["cat-file", "--batch=%(objectsize)"],
        &list(&read),
        MAX_BYTES as usize + MAX_SMALL_OUTPUT,
    )
    .await?;
    let mut rest = bytes.as_slice();
    sizes
        .into_iter()
        .map(|size| {
            let Some(size) = size else {
                return Some(None);
            };
            // A line with the size, the contents and a line break.
            rest = rest.strip_prefix(format!("{size}\n").as_bytes())?;
            let contents = rest.get(..size)?.to_vec();
            rest = rest.get(size + 1..)?;
            Some(Some(contents))
        })
        .collect()
}

/// Both versions as text, when at least one is UTF-16. A missing version is empty.
fn texts(old: &[u8], new: &[u8]) -> Option<(String, String)> {
    if !starts_utf16(old) && !starts_utf16(new) {
        return None;
    }
    Some((decode_text(old)?, decode_text(new)?))
}

/// Writes both versions of the UTF-16 files to `a` and `b` in a temporary
/// folder, each named by its place among the diffs.
fn write_texts(
    root: &Path,
    candidates: &[Candidate],
    contents: Vec<Option<Vec<u8>>>,
) -> Option<(TempFolder, Vec<usize>)> {
    let mut contents = contents.into_iter();
    let real = std::cell::OnceCell::new();
    let folder = TempFolder::new()?;
    for side in ["a", "b"] {
        std::fs::create_dir(folder.path().join(side)).ok()?;
    }
    let mut written = Vec::new();
    for candidate in candidates {
        let mut read = |side: &Side| match side {
            Side::Missing => Some(Vec::new()),
            Side::Commit(_) => contents.next().flatten(),
            Side::WorkTree(path) => {
                match read_bytes_inside(root, &real, path, MAX_FILE_BYTES).ok()? {
                    WorktreeBytes::File(bytes) => Some(bytes),
                    _ => None,
                }
            }
        };
        // Both are read before either is looked at, to keep the contents in step.
        let (old, new) = (read(&candidate.old), read(&candidate.new));
        let Some((old, new)) = old.zip(new).and_then(|(old, new)| texts(&old, &new)) else {
            continue;
        };
        for (side, place, text) in [("a", &candidate.old, old), ("b", &candidate.new, new)] {
            if !matches!(place, Side::Missing) {
                let path = folder.path().join(side).join(candidate.at.to_string());
                std::fs::write(path, text).ok()?;
            }
        }
        written.push(candidate.at);
    }
    (!written.is_empty()).then_some((folder, written))
}

/// Replaces the binary entries of `diffs` that are UTF-16 text by their lines,
/// within `budget` bytes. `target` is the later commit, or None for the work tree.
pub(super) async fn read_text(
    program: &Path,
    root: &Path,
    base: &str,
    target: Option<&str>,
    diffs: &mut [Value],
    budget: &mut usize,
) -> Option<()> {
    let found = candidates(base, target, diffs);
    if found.is_empty() {
        return None;
    }
    let worktree = root.to_owned();
    let found = tokio::task::spawn_blocking(move || {
        found
            .into_iter()
            .filter(|candidate| match &candidate.new {
                Side::WorkTree(path) => may_be_text(&worktree, path),
                _ => true,
            })
            .take(MAX_FILES)
            .collect::<Vec<_>>()
    })
    .await
    .ok()?;
    let names: Vec<&str> = found
        .iter()
        .flat_map(|candidate| [&candidate.old, &candidate.new])
        .filter_map(|side| match side {
            Side::Commit(name) => Some(name.as_str()),
            _ => None,
        })
        .collect();
    let contents = blobs(program, root, &names).await?;
    let worktree = root.to_owned();
    let (folder, written) =
        tokio::task::spawn_blocking(move || write_texts(&worktree, &found, contents))
            .await
            .ok()??;
    // The user's own attributes could change line endings on the way in.
    let mut args = vec![
        "-c",
        "core.autocrlf=false",
        "-c",
        "core.attributesFile=none",
    ];
    args.extend(DIFF);
    args.extend(["--no-index", "--no-renames", "--", "a", "b"]);
    let mut command = git_command(program, folder.path(), &args);
    command.env("GIT_ATTR_NOSYSTEM", "1");
    let (output, patch) = run_command(command, folder.path(), MAX_DIFF_BYTES, true, TIMEOUT)
        .await
        .ok()?;
    // Exit code 1 only says that there are differences.
    if !output.success && !output.truncated && patch.diffs.is_empty() {
        return None;
    }
    let mut compared: HashMap<usize, Value> = patch
        .diffs
        .into_iter()
        .filter_map(|file| {
            let at = file["newPath"].as_str()?.rsplit('/').next()?.parse().ok()?;
            Some((at, file))
        })
        .collect();
    for at in written {
        let compared = compared.remove(&at);
        if compared.is_none() && output.truncated {
            continue;
        }
        let diff = &mut diffs[at];
        let entry = diff.as_object_mut()?;
        entry.remove("note");
        let Some(mut file) = compared else {
            // The same text, written in another encoding.
            entry.insert("note".into(), "encoding".into());
            continue;
        };
        if file["tooLarge"] == true {
            leave_out_lines(diff);
            continue;
        }
        entry.remove("contentId");
        entry.insert("diff".into(), file["diff"].take());
        if let Some(note) = file.get("note") {
            entry.insert("note".into(), note.clone());
        }
        fit(diff, budget);
    }
    Some(())
}
