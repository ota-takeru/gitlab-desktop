//! Diffs read through a copy of the index, so that files git does not track
//! yet, or whose conflict is not settled, are compared like tracked ones. The
//! copy is a temporary file: the real index and the repository stay as they are.
use super::*;

/// Untracked files tried as the new place of a deleted one: git's own default
/// limit for pairing files by likeness.
const MAX_MOVED_FILES: usize = 1000;
/// Their size in all, as git reads each of them to compare it.
const MAX_MOVED_BYTES: u64 = 64 * 1024 * 1024;
/// Characters of paths given on a command line, which Windows limits to 32 Ki.
const MAX_PATHSPECS: usize = 29_000;
/// Comparing the files is given up after this long; moved ones are then deleted and new files.
const TIME: Duration = Duration::from_secs(10);

/// A folder of its own below the user's temporary folder, removed when dropped.
pub(super) struct TempFolder(PathBuf);

impl TempFolder {
    pub(super) fn new() -> Option<Self> {
        let path = std::env::temp_dir().join(format!("gitlab-desktop-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&path).ok()?;
        Some(Self(path))
    }

    pub(super) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempFolder {
    fn drop(&mut self) {
        if std::fs::remove_dir_all(&self.0).is_ok() {
            return;
        }
        // A git that was just stopped can hold its files for a moment longer.
        let path = std::mem::take(&mut self.0);
        std::thread::spawn(move || {
            for _ in 0..20 {
                std::thread::sleep(Duration::from_millis(100));
                if std::fs::remove_dir_all(&path).is_ok() {
                    break;
                }
            }
        });
    }
}

/// The empty file in the object format whose IDs are as long as `commit`. It only
/// fills the entry: without a file's times in it, git reads the work tree.
fn empty_blob(commit: &str) -> &'static str {
    if commit.len() == 64 {
        "473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813"
    } else {
        "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
    }
}

/// `base` against the work tree with `added` in the index, for `added` and `others` only.
async fn diff_with(
    program: &Path,
    root: &Path,
    base: &str,
    added: &[&str],
    others: &[&str],
    filter: Option<&str>,
) -> Option<Vec<Value>> {
    let folder = TempFolder::new()?;
    let index = folder.path().join("index");
    tokio::fs::copy(git_dir(root)?.join("index"), &index)
        .await
        .ok()?;
    let mut entries = Vec::new();
    for path in added {
        entries.extend_from_slice(format!("100644 {}\t{path}\0", empty_blob(base)).as_bytes());
    }
    // A split index or a file-system monitor would write to, or ask about, the real one.
    let mut update = git_command(
        program,
        root,
        &[
            "-c",
            "core.splitIndex=false",
            "-c",
            "core.fsmonitor=false",
            "update-index",
            "-z",
            "--index-info",
        ],
    );
    update.env("GIT_INDEX_FILE", &index);
    input_command(update, &entries, MAX_SMALL_OUTPUT).await?;
    let mut args = vec!["--literal-pathspecs", "-c", "core.fsmonitor=false"];
    args.extend(DIFF);
    args.extend(filter);
    args.extend([base, "--"]);
    let named = added.iter().chain(others);
    // Without the paths the whole tree is compared, and only the named files are used.
    if named.clone().map(|path| path.len() + 3).sum::<usize>() <= MAX_PATHSPECS {
        args.extend(named);
    }
    let mut diff = git_command(program, root, &args);
    diff.env("GIT_INDEX_FILE", &index);
    let (output, patch) = run_command(diff, root, MAX_DIFF_BYTES, true, TIME)
        .await
        .ok()?;
    if !output.success && !output.truncated {
        return None;
    }
    let added: HashSet<&str> = added.iter().copied().collect();
    let mut files = patch.diffs;
    files.retain(|file| {
        file["newPath"]
            .as_str()
            .is_some_and(|path| added.contains(path))
    });
    Some(files)
}

/// The sizes of the named files of the work tree; None for what is not a file.
async fn sizes(root: &Path, paths: &[&str]) -> Vec<Option<u64>> {
    let paths: Vec<PathBuf> = paths.iter().map(|path| root.join(path)).collect();
    tokio::task::spawn_blocking(move || {
        paths
            .into_iter()
            .map(|path| {
                let metadata = std::fs::symlink_metadata(path).ok()?;
                metadata.is_file().then_some(metadata.len())
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

/// The untracked files that are a deleted file in a new place, as git pairs them.
async fn moved_files(
    program: &Path,
    root: &Path,
    base: &str,
    deleted: &[&str],
    untracked: &[String],
) -> Option<Vec<Value>> {
    fn name(path: &str) -> &str {
        path.rsplit('/').next().unwrap_or_default()
    }
    let names: HashSet<&str> = deleted.iter().map(|path| name(path)).collect();
    // Files that kept their name come first, so that many others do not crowd them out.
    let (mut candidates, others): (Vec<&str>, Vec<&str>) = untracked
        .iter()
        .map(String::as_str)
        .filter(|path| valid_relative_path(path))
        .partition(|path| names.contains(name(path)));
    candidates.extend(others);
    candidates.truncate(MAX_MOVED_FILES);
    let mut left = MAX_MOVED_BYTES;
    let candidates: Vec<&str> = sizes(root, &candidates)
        .await
        .into_iter()
        .zip(candidates)
        .filter_map(|(size, path)| {
            left = left.checked_sub(size?)?;
            Some(path)
        })
        .collect();
    if candidates.is_empty() {
        return None;
    }
    // A second file like the same deleted one is a copy to git: its diff is against that file too.
    let filter = Some("--diff-filter=RC");
    diff_with(program, root, base, &candidates, deleted, filter).await
}

/// Completes the changes from `base` to the work tree with what git leaves out
/// of them: a deleted file that is untracked in a new place is one moved file,
/// and every unsettled conflict is listed and marked. Returns the files read here.
pub(super) async fn settle(
    program: &Path,
    root: &Path,
    base: &str,
    listing: &Listing,
    diffs: &mut Vec<Value>,
    budget: &mut usize,
) -> HashSet<String> {
    let unmerged: HashSet<&str> = listing.unmerged.iter().map(String::as_str).collect();
    let mut read = Vec::new();
    let deleted: Vec<&str> = diffs
        .iter()
        .filter(|diff| diff["deletedFile"] == true)
        .filter_map(|diff| diff["oldPath"].as_str())
        .filter(|path| !unmerged.contains(path))
        .collect();
    if !base.is_empty() && !deleted.is_empty() && !listing.untracked.is_empty() {
        let moved = moved_files(program, root, base, &deleted, &listing.untracked).await;
        read.extend(moved.unwrap_or_default());
    }
    // One side of a conflict deleted these: git takes the file in the work tree for untracked.
    let untouched = |path: &&str| {
        !diffs
            .iter()
            .any(|diff| diff["newPath"] == **path && diff["deletedFile"] != true)
    };
    let kept: Vec<&str> = unmerged
        .iter()
        .copied()
        .filter(untouched)
        .filter(|path| valid_relative_path(path))
        .take(MAX_UNTRACKED_FILES)
        .collect();
    let kept: Vec<&str> = sizes(root, &kept)
        .await
        .into_iter()
        .zip(kept)
        .filter_map(|(size, path)| size.map(|_| path))
        .collect();
    if !base.is_empty() && !kept.is_empty() {
        let files = diff_with(program, root, base, &kept, &[], None).await;
        read.extend(files.unwrap_or_default());
    }
    let mut paths = HashSet::new();
    for mut entry in read {
        // It takes the place of the deleted file it was read for.
        diffs.retain(|diff| diff["deletedFile"] != true || diff["oldPath"] != entry["oldPath"]);
        fit(&mut entry, budget);
        paths.extend(entry["newPath"].as_str().map(str::to_owned));
        diffs.push(entry);
    }
    let listed: HashSet<String> = diffs
        .iter()
        .filter_map(|diff| Some(diff["newPath"].as_str()?.to_owned()))
        .collect();
    // The work tree can already hold the text of `base` while the conflict is still unsettled.
    for path in unmerged.iter().filter(|path| !listed.contains(**path)) {
        diffs.push(file_entry(path, path, "", false, false, false));
    }
    for diff in diffs {
        if diff["newPath"]
            .as_str()
            .is_some_and(|path| unmerged.contains(path))
        {
            diff["conflicted"] = true.into();
        }
    }
    paths
}
