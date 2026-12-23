//! Git 2.56 binary rename acceleration for two pinned commits. Any failed
//! precondition returns None and the caller runs the original full git diff.
use super::*;
use binary_renames::Signature;
use std::io::{BufRead, BufReader, Read};

static SLOT: Semaphore = Semaphore::const_new(1);
// Git 2.56's default renameLimit. Decline custom limits below.
const MAX_PATHS: usize = 1000;
const MIN_GROUP: usize = 64;
const MIN_SIZE: usize = 480 * 1024;
const MAX_BLOB: usize = 8 * 1024 * 1024;

struct File {
    oid: String,
    path: String,
    size: usize,
    // Position among all unmatched deletions, including the small files.
    position: usize,
}

pub(super) struct Group {
    pub(super) modified: Vec<String>,
    old: Vec<File>,
    new: Vec<File>,
}

fn candidates(raw: &[u8]) -> Option<Group> {
    let mut old = Vec::new();
    let mut new = Vec::new();
    let mut modified = Vec::new();
    let mut exact = HashSet::new();
    let mut names = HashSet::new();
    let mut paths = HashSet::new();
    let mut fields = std::str::from_utf8(raw)
        .ok()?
        .strip_suffix('\0')?
        .split('\0');
    while let Some(record) = fields.next() {
        let mut meta = record.strip_prefix(':')?.split(' ');
        let (before, after, a, b, code) = (
            meta.next()?,
            meta.next()?,
            meta.next()?,
            meta.next()?,
            meta.next()?,
        );
        let path = fields.next()?;
        paths.insert(path);
        let (list, oid) = match code {
            "R100" => {
                paths.insert(fields.next()?);
                exact.insert(a);
                continue;
            }
            "M" => {
                modified.push(path.to_owned());
                continue;
            }
            "A" if after == "100644" => (&mut new, b),
            "D" if before == "100644" => (&mut old, a),
            _ => return None,
        };
        if !valid_sha(oid) || path.is_empty() || list.len() >= MAX_PATHS {
            return None;
        }
        list.push(File {
            oid: oid.into(),
            path: path.into(),
            size: 0,
            position: list.len(),
        });
    }
    if old.len().min(new.len()) < MIN_GROUP {
        return None;
    }
    // A literal pathspec would also exclude a directory at the same
    // path on the opposite side of a file/directory replacement.
    if paths.iter().any(|path| {
        path.match_indices('/')
            .any(|(i, _)| paths.contains(&path[..i]))
    }) {
        return None;
    }
    // A shared basename can trigger Git's separate basename pass. Keep
    // exact-match duplicates out of the partition as well.
    for f in &old {
        names.insert(f.path.rsplit('/').next()?);
    }
    if new
        .iter()
        .any(|f| names.contains(f.path.rsplit('/').next().unwrap()))
    {
        return None;
    }
    if old
        .iter()
        .chain(&new)
        .any(|f| exact.contains(f.oid.as_str()))
    {
        return None;
    }
    Some(Group { old, new, modified })
}

fn object_list<'a>(files: impl Iterator<Item = &'a File>) -> Vec<u8> {
    let mut input = Vec::new();
    for f in files {
        input.extend_from_slice(f.oid.as_bytes());
        input.push(b'\n');
    }
    input
}

async fn select_group(program: &Path, root: &Path, group: &mut Group) -> Option<()> {
    let input = object_list(group.old.iter().chain(&group.new));
    let sizes = git_input(
        program,
        root,
        &["cat-file", "--batch-check=%(objectsize)"],
        &input,
        MAX_SMALL_OUTPUT,
    )
    .await?;
    let mut lines = std::str::from_utf8(&sizes).ok()?.lines();
    let mut largest_small = 0;
    let mut smallest_large = usize::MAX;
    let mut total = 0;
    for f in group.old.iter_mut().chain(&mut group.new) {
        f.size = lines.next()?.parse().ok()?;
        if f.size > MAX_BLOB {
            return None;
        }
        if f.size < MIN_SIZE {
            largest_small = largest_small.max(f.size);
        } else {
            smallest_large = smallest_large.min(f.size);
            total += f.size;
        }
    }
    // No cross-group pair can share half of the larger file's bytes.
    if largest_small * 2 >= smallest_large || total > 1024 * 1024 * 1024 {
        return None;
    }
    group.old.retain(|f| f.size >= MIN_SIZE);
    group.new.retain(|f| f.size >= MIN_SIZE);
    // At most 145 MiB of frequency tables, one comparison at a time.
    if group.old.len().min(group.new.len()) < MIN_GROUP || group.old.len() + group.new.len() > 352 {
        return None;
    }
    let mut paths = Vec::new();
    for f in group.old.iter().chain(&group.new) {
        if !f.path.is_ascii()
            || f.path
                .bytes()
                .any(|b| b.is_ascii_control() || b == b'"' || b == b'\\')
        {
            return None;
        }
        paths.extend_from_slice(f.path.as_bytes());
        paths.push(0);
    }
    if paths.len() + 20 * (group.old.len() + group.new.len()) > 29000 {
        return None;
    }
    let attrs = git_input(
        program,
        root,
        &["check-attr", "-z", "--stdin", "diff"],
        &paths,
        MAX_SMALL_OUTPUT,
    )
    .await?;
    let mut fields = attrs.split(|b| *b == 0);
    for f in group.old.iter().chain(&group.new) {
        if fields.next()? != f.path.as_bytes()
            || fields.next()? != b"diff"
            || fields.next()? != b"unset"
        {
            return None;
        }
    }
    Some(())
}

async fn load(program: &Path, root: &Path, files: &[File]) -> Option<Vec<Signature>> {
    let input = object_list(files.iter());
    let expected: Vec<_> = files
        .iter()
        .map(|f| (format!("{} blob {}\n", f.oid, f.size), f.size))
        .collect();
    git_blob_batch(program, root, &input, move |pipe| {
        let mut reader = BufReader::new(pipe);
        // Reuse one bounded buffer. Resizing it down to the next header
        // would zero-fill almost the entire blob just before read_exact.
        let capacity = expected.iter().map(|(h, n)| h.len().max(n + 1)).max()?;
        let mut buf = vec![0; capacity];
        let mut result = Vec::with_capacity(expected.len());
        for (header, size) in expected {
            reader.read_exact(&mut buf[..header.len()]).ok()?;
            if &buf[..header.len()] != header.as_bytes() {
                return None;
            }
            reader.read_exact(&mut buf[..=size]).ok()?;
            if buf[size] != b'\n' {
                return None;
            }
            result.push(Signature::binary(&buf[..size]));
        }
        reader.fill_buf().ok()?.is_empty().then_some(result)
    })
    .await
}

pub(super) async fn probe(program: &Path, root: &Path, base: &str, target: &str) -> Option<Group> {
    let raw = run(
        program,
        root,
        &[
            "diff",
            "--raw",
            "--no-abbrev",
            "-z",
            "-M100%",
            "--no-ext-diff",
            "--no-textconv",
            base,
            target,
            "--",
        ],
        MAX_UNTRACKED_BYTES,
    )
    .await
    .ok()?;
    if !raw.success || raw.truncated {
        return None;
    }
    candidates(&raw.stdout)
}

async fn eligible(program: &Path, root: &Path, mut group: Group) -> Option<Group> {
    let (version, settings) = tokio::join!(
        run(program, root, &["--version"], 256),
        diff_settings(program, root)
    );
    let version = version.ok()?;
    if !version.success || !version.stdout.starts_with(b"git version 2.56.1.windows.") {
        return None;
    }
    for pair in settings?.split(|byte| *byte == 0) {
        if pair.starts_with(b"diff.renamelimit\n") || pair.starts_with(b"diff.orderfile\n") {
            return None;
        }
    }
    select_group(program, root, &mut group).await?;
    Some(group)
}

pub(super) fn fits_untracked(status: &Output) -> bool {
    status_untracked(status).is_some_and(|paths| paths.iter().filter(|&&b| b == 0).count() <= 1)
}

/// One binary file as git's own patch would describe it.
fn entry(old: Option<&File>, new: Option<&File>) -> Option<Value> {
    let file = new.or(old)?;
    let mut entry = file_entry(
        &old.unwrap_or(file).path,
        &file.path,
        "",
        old.is_none(),
        new.is_none(),
        old.is_some() && new.is_some(),
    );
    let oid = |side: Option<&File>| side.map_or("0".repeat(file.oid.len()), |f| f.oid.clone());
    entry["note"] = "binary".into();
    entry["contentId"] = format!("{}..{}", oid(old), oid(new)).into();
    Some(entry)
}

pub(super) async fn try_patch(
    program: &Path,
    root: &Path,
    args: &[&str],
    group: Group,
    status: &Output,
) -> Option<(Output, Patch)> {
    let _slot = SLOT.try_acquire().ok()?;
    if crate::memory::memory_constrained() {
        return None;
    }
    if !fits_untracked(status) {
        return None;
    }
    let group = eligible(program, root, group).await?;
    let (old, new) = tokio::join!(
        load(program, root, &group.old),
        load(program, root, &group.new)
    );
    let (old, new) = (old?, new?);
    let positions: Vec<_> = group.old.iter().map(|f| f.position).collect();
    // Retain the first four source slots even if they score zero for
    // the small files, preserving Git's tie order. Remove their plain
    // deletion records below once the large pairs are known.
    let keep: HashSet<_> = group
        .old
        .iter()
        .filter(|f| f.position < 4)
        .map(|f| f.path.as_str())
        .collect();
    let exclude: Vec<_> = group
        .old
        .iter()
        .filter(|f| f.position >= 4)
        .chain(&group.new)
        .map(|f| format!(":(exclude,literal){}", f.path))
        .collect();
    let mut smaller = args.to_vec();
    smaller.extend(exclude.iter().map(String::as_str));
    let (matches, patch) = tokio::join!(
        tokio::task::spawn_blocking(move || binary_renames::matches(&old, &positions, &new)),
        run_patch(program, root, &smaller)
    );
    let matches = matches.ok()?;
    let (output, mut patch) = patch.ok()?;
    if !output.success || output.truncated || patch.oversized {
        return None;
    }
    // Leave room for the binary headers and the largest possible decoded
    // untracked patch. Near the limit Git must decide the exact cut point.
    let reserve: usize = group
        .old
        .iter()
        .chain(&group.new)
        .map(|f| 512 + 4 * f.path.len())
        .sum();
    let used = patch.bytes + reserve;
    if used + 4 * MAX_FILE_BYTES as usize + 512 > MAX_DIFF_BYTES {
        return None;
    }
    tokio::task::spawn_blocking({
        let folder = root.to_owned();
        let keep: HashSet<String> = keep.into_iter().map(str::to_owned).collect();
        move || {
            patch.bytes = used;
            patch.reserved_headers = true;
            let before = patch.diffs.len();
            patch.diffs.retain(|entry| {
                !(entry["deletedFile"] == true
                    && entry["oldPath"].as_str().is_some_and(|p| keep.contains(p)))
            });
            if before - patch.diffs.len() != keep.len() {
                return None;
            }

            let mut paired = vec![false; group.old.len()];
            for (file, matched) in group.new.iter().zip(matches) {
                let old = matched.map(|(i, _)| {
                    paired[i] = true;
                    &group.old[i]
                });
                patch.diffs.push(entry(old, Some(file))?);
            }
            for (file, matched) in group.old.iter().zip(paired) {
                if !matched {
                    patch.diffs.push(entry(Some(file), None)?);
                }
            }
            // The tail and the large paths were not part of the streamed timestamps.
            patch.modified = last_modified(&folder, &patch.diffs);
            Some((output, patch))
        }
    })
    .await
    .ok()?
}

#[cfg(test)]
mod tests;
