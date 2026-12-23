//! Repositories and work trees inside the clone, such as those of coding
//! agents. Git names their folder among the untracked paths without looking
//! inside, but their files are not work on this clone.
use super::*;

/// Entries looked at in one untracked folder before it is taken for files.
const MAX_ENTRIES: usize = 2000;

#[derive(Debug, PartialEq, Eq)]
enum Holds {
    Files,
    Repositories,
    /// Files beside repositories; only git knows whether it ignores them.
    Both,
}

fn is_repository(folder: &Path) -> bool {
    let git = folder.join(".git");
    let dir = if git.is_file() {
        linked_git_dir(folder, &git)
    } else {
        Some(git)
    };
    dir.is_some_and(|dir| dir.join("HEAD").is_file())
}

fn holds(folder: PathBuf) -> Holds {
    let mut queue = vec![folder];
    let (mut files, mut repositories) = (false, false);
    let mut seen = 0;
    while let Some(folder) = queue.pop() {
        if is_repository(&folder) {
            repositories = true;
        } else {
            for entry in std::fs::read_dir(folder)
                .into_iter()
                .flatten()
                .filter_map(Result::ok)
            {
                seen += 1;
                match entry.file_type() {
                    Ok(kind) if kind.is_dir() => queue.push(entry.path()),
                    _ => files = true,
                }
            }
        }
        if files && repositories {
            return Holds::Both;
        }
        if seen > MAX_ENTRIES {
            return Holds::Files;
        }
    }
    if repositories {
        Holds::Repositories
    } else {
        Holds::Files
    }
}

/// How many of the untracked paths in `status` are folders without a file of this clone.
pub(super) async fn repositories(program: &Path, root: &Path, status: &[u8]) -> usize {
    let folders: Vec<String> = status_entries(status)
        .map_while(|entry| entry)
        .filter_map(|entry| entry.strip_prefix(b"?? "))
        .filter(|path| path.ends_with(b"/"))
        .map(decode_lossy)
        .collect();
    if folders.is_empty() {
        return 0;
    }
    let base = root.to_owned();
    let Ok((count, mixed)) = tokio::task::spawn_blocking(move || {
        let (mut count, mut mixed) = (0, Vec::new());
        for folder in folders {
            match holds(base.join(&folder)) {
                Holds::Files => {}
                Holds::Repositories => count += 1,
                Holds::Both => mixed.push(folder),
            }
        }
        (count, mixed)
    })
    .await
    else {
        return 0;
    };
    let mut without_files = 0;
    for folder in mixed {
        let args = [
            "--literal-pathspecs",
            "ls-files",
            "-z",
            "--others",
            "--exclude-standard",
            "--",
            &folder,
        ];
        let listed = run(program, root, &args, MAX_UNTRACKED_BYTES).await;
        without_files += usize::from(listed.is_ok_and(|output| {
            output.success && !output.truncated && Listing::from_files(&output).untracked.is_empty()
        }));
    }
    count + without_files
}
