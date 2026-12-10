//! Read-only access to the user's own clone of a project, to show how its
//! working tree differs from the MR head. Nothing here fetches, checks out,
//! commits or writes the index: only read commands of the installed `git` run,
//! in the folder the user linked, with a bounded output and time.
use crate::dto::AppError;
use crate::text_encoding::{decode_lossy, decode_text};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::process::Command;
use tokio::sync::Semaphore;
use url::Url;

const MAX_DIFF_BYTES: usize = 16 * 1024 * 1024;
const MAX_SMALL_OUTPUT: usize = 64 * 1024;
const MAX_UNTRACKED_BYTES: usize = 1024 * 1024;
/// Untracked files shown as new files; more are only counted.
const MAX_UNTRACKED_FILES: usize = 300;
/// One working-tree file read for a new-file diff or the whole-file view.
pub const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_ERROR_OUTPUT: usize = 8 * 1024;
const TIMEOUT: Duration = Duration::from_secs(30);
/// At most this many git processes run at once, across every clone, so reads
/// started together do not crowd the disk and the same repository.
static GIT_SLOTS: Semaphore = Semaphore::const_new(2);
const SAFE_ENV: &[&str] = &[
    "PATH",
    "SystemRoot",
    "WINDIR",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "HOMEDRIVE",
    "HOMEPATH",
    "HOME",
    "XDG_CONFIG_HOME",
    "TEMP",
    "TMP",
];

fn git_failed() -> AppError {
    AppError::new(
        "UNSUPPORTED",
        "ローカルリポジトリをgitで読み取れませんでした。",
    )
    .key("native.localGit.readFailed")
}

fn resolve_program() -> Result<PathBuf, AppError> {
    let name = if cfg!(windows) { "git.exe" } else { "git" };
    std::env::var_os("PATH")
        .into_iter()
        .flat_map(|path| std::env::split_paths(&path).collect::<Vec<_>>())
        .filter(|directory| directory.is_absolute())
        .map(|directory| directory.join(name))
        .find(|path| path.is_file())
        .ok_or_else(|| {
            AppError::new(
                "UNSUPPORTED",
                "gitが見つかりません。Git for WindowsをインストールしてPATHへ追加してください。",
            )
            .key("native.localGit.gitMissing")
        })
}

struct Output {
    stdout: Vec<u8>,
    /// More than the limit was written; `stdout` holds only the limit.
    truncated: bool,
    success: bool,
    stderr: String,
}

async fn read_limited(
    mut reader: impl AsyncRead + Unpin,
    limit: usize,
) -> std::io::Result<(Vec<u8>, bool)> {
    let mut bytes = Vec::new();
    (&mut reader)
        .take((limit + 1) as u64)
        .read_to_end(&mut bytes)
        .await?;
    let truncated = bytes.len() > limit;
    bytes.truncate(limit);
    Ok((bytes, truncated))
}

/// Runs one read command in `repository`. The executable and every argument
/// come from this module; the frontend only chooses the folder.
async fn run(
    program: &Path,
    repository: &Path,
    args: &[&str],
    limit: usize,
) -> Result<Output, AppError> {
    let mut command = Command::new(program);
    command
        .arg("-C")
        .arg(repository)
        // Paths are shown as written, without octal escapes. A file-system
        // monitor configured for the clone is used, as by the user's own git.
        .args(["-c", "core.quotepath=off"])
        .args(["-c", "color.ui=false", "--no-pager"])
        .args(args)
        .env_clear();
    for name in SAFE_ENV {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    // Inherited GIT_DIR/GIT_WORK_TREE and similar never redirect the command.
    // Optional locks off: reading the status does not rewrite the index.
    command
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        // A partial clone would fetch a missing object from the remote, which can
        // open a credential prompt; reads stay local. Git before 2.44 ignores it.
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        // CREATE_NO_WINDOW: reading the clone must not open a console window.
        command.creation_flags(0x0800_0000);
    }
    // Waiting for a slot does not count toward the command's time limit.
    let _slot = GIT_SLOTS.acquire().await.map_err(|_| git_failed())?;
    tokio::time::timeout(TIMEOUT, async {
        let mut child = command.spawn().map_err(|_| git_failed())?;
        let stdout = child.stdout.take().ok_or_else(git_failed)?;
        let stderr = child.stderr.take().ok_or_else(git_failed)?;
        let (out, err) = tokio::join!(
            read_limited(stdout, limit),
            read_limited(stderr, MAX_ERROR_OUTPUT)
        );
        let (stdout, truncated) = out.map_err(|_| git_failed())?;
        let (stderr, _) = err.map_err(|_| git_failed())?;
        if truncated {
            // The rest is not read; the process is stopped instead of blocking on a full pipe.
            let _ = child.start_kill();
        }
        let status = child.wait().await.map_err(|_| git_failed())?;
        Ok(Output {
            stdout,
            truncated,
            success: status.success(),
            stderr: String::from_utf8_lossy(&stderr).into_owned(),
        })
    })
    .await
    .map_err(|_| {
        AppError::new(
            "TIMEOUT",
            "ローカルリポジトリの読み取りがタイムアウトしました。",
        )
        .key("native.localGit.timeout")
    })?
}

/// git's own message is not shown: it can hold paths and configuration. Only
/// the causes the user can act on are named.
fn explain(output: &Output) -> AppError {
    let message = output.stderr.to_ascii_lowercase();
    if message.contains("dubious ownership") || message.contains("safe.directory") {
        AppError::new("FORBIDDEN", "gitがこのフォルダの所有者を信頼していないため読み取れません。git config --global --add safe.directory でこのフォルダを登録してください。").key("native.localGit.unsafeOwner")
    } else if message.contains("not a git repository") {
        AppError::new(
            "INVALID_INPUT",
            "このフォルダはgitリポジトリではありません。",
        )
        .key("native.localGit.notRepository")
    } else {
        git_failed()
    }
}

fn single_line(output: &Output) -> Option<String> {
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.trim_end_matches(['\r', '\n']);
    (output.success && !line.is_empty() && !line.contains('\n')).then(|| line.to_owned())
}

/// The top folder of the work tree that contains `input`, as git names it.
pub async fn repository_root(input: &str) -> Result<PathBuf, AppError> {
    // Explorer's "Copy as path" wraps the path in quotes.
    let trimmed = input.trim().trim_matches('"').trim();
    let path = PathBuf::from(trimmed);
    if trimmed.is_empty() || trimmed.chars().any(char::is_control) || !path.is_absolute() {
        return Err(AppError::new(
            "INVALID_INPUT",
            "ローカルリポジトリのフォルダを絶対パスで指定してください。",
        )
        .key("native.localGit.absolutePath"));
    }
    if !path.is_dir() {
        return Err(
            AppError::new("NOT_FOUND", "指定したフォルダが見つかりません。")
                .key("native.localGit.folderNotFound"),
        );
    }
    let program = resolve_program()?;
    let output = run(
        &program,
        &path,
        &["rev-parse", "--show-toplevel"],
        MAX_SMALL_OUTPUT,
    )
    .await?;
    let root = single_line(&output).ok_or_else(|| explain(&output))?;
    Ok(PathBuf::from(root))
}

/// The fetch URLs of the clone's remotes.
pub async fn remote_urls(root: &Path) -> Result<Vec<String>, AppError> {
    let program = resolve_program()?;
    let output = run(
        &program,
        root,
        &["config", "--get-regexp", r"^remote\..*\.url$"],
        MAX_SMALL_OUTPUT,
    )
    .await?;
    // Exit code 1 means no remote is configured.
    if !output.success && !output.stderr.trim().is_empty() {
        return Err(explain(&output));
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.split_once(' ').map(|(_, url)| url.trim().to_owned()))
        .filter(|url| !url.is_empty())
        .collect())
}

/// Whether a remote URL names `project_path` on the connected instance, over
/// HTTPS (with the instance's own subpath) or SSH.
pub fn remote_matches(remote: &str, instance: &Url, project_path: &str) -> bool {
    let Some(host) = instance.host_str() else {
        return false;
    };
    let (remote_host, path) = if remote.contains("://") {
        let Ok(url) = Url::parse(remote) else {
            return false;
        };
        let path = match url.scheme() {
            "https" | "http" => {
                if url.port_or_known_default() != instance.port_or_known_default() {
                    return false;
                }
                let prefix = instance.path().trim_end_matches('/');
                match url.path().strip_prefix(prefix) {
                    Some(rest) if rest.starts_with('/') => rest.to_owned(),
                    _ => return false,
                }
            }
            "ssh" => url.path().to_owned(),
            _ => return false,
        };
        (url.host_str().unwrap_or_default().to_owned(), path)
    } else {
        // scp-like: [user@]host:group/project.git
        let Some((authority, path)) = remote.split_once(':') else {
            return false;
        };
        let host = authority.rsplit('@').next().unwrap_or_default();
        (host.to_owned(), path.to_owned())
    };
    let path = path.trim_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    remote_host.eq_ignore_ascii_case(host) && path.eq_ignore_ascii_case(project_path)
}

/// The work tree of `root`'s repository that has `branch` checked out: the
/// clone itself or one of its `git worktree`s. None when no work tree is on it.
pub async fn worktree_for_branch(root: &Path, branch: &str) -> Result<Option<PathBuf>, AppError> {
    let program = resolve_program()?;
    let output = run(
        &program,
        root,
        &["worktree", "list", "--porcelain"],
        MAX_SMALL_OUTPUT,
    )
    .await?;
    if !output.success {
        return Err(explain(&output));
    }
    Ok(worktree_with_branch(&output.stdout, branch).filter(|path| path.is_dir()))
}

/// The work tree on `refs/heads/<branch>` in `git worktree list --porcelain`
/// output, whose entries are separated by empty lines.
fn worktree_with_branch(bytes: &[u8], branch: &str) -> Option<PathBuf> {
    let wanted = format!("refs/heads/{branch}");
    let text = decode_lossy(bytes);
    text.split("\n\n").find_map(|entry| {
        let mut path = None;
        let mut on_branch = false;
        for line in entry.lines() {
            if let Some(value) = line.strip_prefix("worktree ") {
                path = Some(unquote(value));
            } else if let Some(value) = line.strip_prefix("branch ") {
                on_branch = value == wanted;
            }
        }
        path.filter(|_| on_branch).map(PathBuf::from)
    })
}

fn valid_sha(value: &str) -> bool {
    matches!(value.len(), 40 | 64) && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

/// Local commits listed beside the changes, newest first; older ones are not offered alone.
const MAX_LOCAL_COMMITS: usize = 100;

/// Which part of the local work is read: all of it, only what is not
/// committed, or one of the commits on HEAD that the MR head does not have.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LocalScope<'a> {
    All,
    Uncommitted,
    Commit(&'a str),
}

impl<'a> LocalScope<'a> {
    /// `uncommitted`, a commit SHA, or nothing for all of the work.
    pub fn parse(value: Option<&'a str>) -> Result<Self, AppError> {
        match value {
            None => Ok(Self::All),
            Some("uncommitted") => Ok(Self::Uncommitted),
            Some(sha) if valid_sha(sha) => Ok(Self::Commit(sha)),
            Some(_) => Err(AppError::new(
                "INVALID_INPUT",
                "ローカルの変更の表示範囲が正しくありません。",
            )
            .key("native.localGit.invalidScope")),
        }
    }
}

/// The commits on HEAD that `head_sha` does not have, newest first, from
/// `git log -z --format=%H%x1f%P%x1f%ct%x1f%s`. A cut-off listing drops its
/// partial last entry. A commit without a parent has nothing to be read
/// against, so it is left out.
fn parse_local_commits(output: &Output) -> Vec<Value> {
    let mut records: Vec<&[u8]> = output
        .stdout
        .split(|byte| *byte == 0)
        .filter(|record| !record.is_empty())
        .collect();
    if output.truncated {
        records.pop();
    }
    records
        .into_iter()
        .filter_map(|record| {
            let text = decode_lossy(record);
            let mut fields = text.trim_start_matches('\n').splitn(4, '\u{1f}');
            let sha = fields.next()?.to_owned();
            if fields.next()?.trim().is_empty() {
                return None;
            }
            let seconds = fields.next()?.parse::<u64>().ok()?;
            let title = fields.next().unwrap_or_default().to_owned();
            valid_sha(&sha)
                .then(|| json!({ "sha": sha, "title": title, "committedAt": seconds * 1000 }))
        })
        .collect()
}

/// The working tree of `root` against `head_sha`, or against `from_sha` when it
/// is given (the commit a range of the MR's commits starts after), with the
/// facts needed to read it truthfully: the local branch and HEAD, whether HEAD
/// contains the MR head, and how many untracked files could be added as new
/// files. Those facts are always about the MR head. `scope` narrows the changes
/// to the uncommitted work against HEAD, or to one local commit against its
/// parent; the local commits are listed in either case so another can be chosen.
pub async fn local_changes(
    root: &Path,
    head_sha: &str,
    from_sha: Option<&str>,
    scope: LocalScope<'_>,
) -> Result<Value, AppError> {
    if !valid_sha(head_sha) {
        return Err(
            AppError::new("INVALID_INPUT", "MRの最新コミットが正しくありません。")
                .key("native.localGit.invalidHead"),
        );
    }
    if from_sha.is_some_and(|sha| !valid_sha(sha)) {
        return Err(
            AppError::new("INVALID_INPUT", "比較の起点のコミットが正しくありません。")
                .key("native.localGit.invalidStart"),
        );
    }
    if !root.is_dir() {
        return Err(AppError::new(
            "NOT_FOUND",
            "紐付けたローカルリポジトリのフォルダが見つかりません。紐付けをやり直してください。",
        )
        .key("native.localGit.linkedFolderMissing"));
    }
    let program = resolve_program()?;
    let commits_range = format!("{head_sha}..HEAD");
    let commits_limit = format!("-n{MAX_LOCAL_COMMITS}");
    let commits_args = [
        "log",
        "-z",
        "--no-color",
        &commits_limit,
        // Commits a local merge brought in are on the merged branch, not local work of their own.
        "--first-parent",
        "--format=%H%x1f%P%x1f%ct%x1f%s",
        &commits_range,
        "--",
    ];
    // Reads that do not use each other's results run together; their results
    // are checked in the order they used to run, so the same error is reported.
    let (head_present, from_present, commits) = tokio::join!(
        commit_present(&program, root, head_sha),
        async {
            match from_sha {
                Some(from_sha) => commit_present(&program, root, from_sha).await.map(Some),
                None => Ok(None),
            }
        },
        run(&program, root, &commits_args, MAX_SMALL_OUTPUT)
    );
    if !head_present? {
        return Err(AppError::new(
            "NOT_FOUND",
            &format!(
                "MRの最新コミット {} がローカルにありません。git fetchしてから再読み込みしてください。",
                &head_sha[..8]
            ),
        )
        .key("native.localGit.headMissing")
        .value("sha", &head_sha[..8]));
    }
    if let (Some(from_sha), Some(present)) = (from_sha, from_present?) {
        if !present {
            return Err(AppError::new(
                "NOT_FOUND",
                &format!(
                    "比較の起点のコミット {} がローカルにありません。git fetchしてから再読み込みしてください。",
                    &from_sha[..8]
                ),
            )
            .key("native.localGit.startMissing")
            .value("sha", &from_sha[..8]));
        }
    }
    // A repository without commits has no history to list.
    let commits = commits?;
    // A listing cut at the size limit stopped git; the commits read before that are still listed.
    let local_commits = if commits.success || commits.truncated {
        parse_local_commits(&commits)
    } else {
        Vec::new()
    };
    // Only a commit the MR head does not have is read alone: the MR's own commits are read from GitLab.
    let commit_time = match scope {
        LocalScope::Commit(sha) => Some(
            local_commits
                .iter()
                .find(|commit| commit["sha"] == sha)
                .and_then(|commit| commit["committedAt"].as_u64())
                .ok_or_else(|| {
                    AppError::new(
                        "NOT_FOUND",
                        "選んだコミットはローカルのブランチにありません。再読み込みしてください。",
                    )
                    .key("native.localGit.commitNotLocal")
                })?,
        ),
        _ => None,
    };
    let parent = match scope {
        LocalScope::Commit(sha) => format!("{sha}^"),
        _ => String::new(),
    };
    let mut diff_args = vec![
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "-M",
        "--src-prefix=a/",
        "--dst-prefix=b/",
    ];
    match scope {
        LocalScope::All => diff_args.push(from_sha.unwrap_or(head_sha)),
        LocalScope::Uncommitted => diff_args.push("HEAD"),
        LocalScope::Commit(sha) => diff_args.extend([parent.as_str(), sha]),
    }
    diff_args.push("--");
    let (facts, head_time, untracked, diff) = tokio::join!(
        head_facts(&program, root, Some(head_sha)),
        run(
            &program,
            root,
            &["log", "-1", "--format=%ct", "HEAD"],
            MAX_SMALL_OUTPUT,
        ),
        // A commit holds no untracked files, so they are not listed for one.
        async {
            match scope {
                LocalScope::Commit(_) => Ok(None),
                _ => run(
                    &program,
                    root,
                    &["ls-files", "-z", "--others", "--exclude-standard"],
                    MAX_UNTRACKED_BYTES,
                )
                .await
                .map(Some),
            }
        },
        run(&program, root, &diff_args, MAX_DIFF_BYTES)
    );
    let (local_head, branch, contains_head, ahead) = facts?;
    // Unpushed commits are local work too; pushed ones are not counted, nor are they in the uncommitted work.
    let head_time =
        if scope == LocalScope::All && contains_head && ahead.is_some_and(|count| count > 0) {
            single_line(&head_time?)
                .and_then(|text| text.parse::<u64>().ok())
                .map(|seconds| seconds * 1000)
        } else {
            None
        };
    let untracked = untracked?.unwrap_or(Output {
        stdout: Vec::new(),
        truncated: false,
        success: true,
        stderr: String::new(),
    });
    if !untracked.success && !untracked.truncated {
        return Err(explain(&untracked));
    }
    let untracked_paths: Vec<String> = untracked
        .stdout
        .split(|byte| *byte == 0)
        .filter(|path| !path.is_empty())
        .map(decode_lossy)
        .collect();
    // A cut-off listing ends in a partial path, which is not read.
    let complete_paths = if untracked.truncated {
        untracked_paths.len().saturating_sub(1)
    } else {
        untracked_paths.len()
    };
    let diff = diff?;
    if !diff.success && !diff.truncated {
        return Err(explain(&diff));
    }
    // Parsing the patch and reading untracked files run off the async workers.
    let folder = root.to_path_buf();
    let (diffs, truncated, included, modified) = tokio::task::spawn_blocking(move || {
        let (mut diffs, truncated) = parse_patch(&diff.stdout, diff.truncated);
        // Untracked files join as new files while the size budget lasts.
        let mut budget = MAX_DIFF_BYTES.saturating_sub(diff.stdout.len());
        let mut included = 0;
        if !truncated {
            for path in untracked_paths
                .iter()
                .take(complete_paths.min(MAX_UNTRACKED_FILES))
            {
                match untracked_diff(&folder, path, &mut budget) {
                    Ok(Some(entry)) => {
                        diffs.push(entry);
                        included += 1;
                    }
                    Ok(None) => {}
                    Err(()) => break,
                }
            }
        }
        diffs.sort_by(|left, right| {
            let left = left["newPath"].as_str().unwrap_or_default();
            left.cmp(right["newPath"].as_str().unwrap_or_default())
        });
        // The files of a commit may have changed since; the commit's own time stands for it.
        let modified = if commit_time.is_some() {
            None
        } else {
            last_modified(&folder, &diffs)
        };
        (diffs, truncated, included, modified)
    })
    .await
    .map_err(|_| git_failed())?;
    let updated_at = modified
        .into_iter()
        .chain(head_time)
        .chain(commit_time)
        .max();
    let compared = match scope {
        LocalScope::All => from_sha.unwrap_or(head_sha).to_owned(),
        LocalScope::Uncommitted => local_head.clone().unwrap_or_default(),
        LocalScope::Commit(_) => parent.clone(),
    };
    Ok(json!({
        "repositoryPath": root.to_string_lossy(),
        "comparedSha": compared,
        "localCommits": local_commits,
        "localHead": local_head,
        "branch": branch,
        "containsMrHead": contains_head,
        "aheadCount": ahead,
        "untrackedCount": complete_paths,
        "untrackedMore": untracked.truncated,
        "untrackedIncluded": included,
        "diffs": diffs,
        "truncated": truncated,
        "updatedAt": updated_at,
    }))
}

/// When the newest file in `diffs` was last written in the work tree, in
/// milliseconds since the Unix epoch. Deleted files have no time to read.
fn last_modified(root: &Path, diffs: &[Value]) -> Option<u64> {
    diffs
        .iter()
        .filter(|diff| diff["deletedFile"] != true)
        .filter_map(|diff| diff["newPath"].as_str())
        .filter_map(|path| {
            let path = path
                .split('/')
                .fold(root.to_path_buf(), |path, part| path.join(part));
            let modified = std::fs::symlink_metadata(path).ok()?.modified().ok()?;
            let millis = modified
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_millis();
            u64::try_from(millis).ok()
        })
        .max()
}

/// Whether `sha` names a commit in the clone. A failure other than a missing
/// object is reported as it is.
async fn commit_present(program: &Path, root: &Path, sha: &str) -> Result<bool, AppError> {
    let commit = format!("{sha}^{{commit}}");
    let present = run(
        program,
        root,
        &["cat-file", "-e", &commit],
        MAX_SMALL_OUTPUT,
    )
    .await?;
    if !present.success && !present.stderr.trim().is_empty() && !present.stderr.contains(sha) {
        let error = explain(&present);
        if error.code != "UNSUPPORTED" {
            return Err(error);
        }
    }
    Ok(present.success)
}

/// The clone's HEAD and branch, and, when the MR head is present locally,
/// whether HEAD contains it and how many commits HEAD has beyond it.
async fn head_facts(
    program: &Path,
    root: &Path,
    head_sha: Option<&str>,
) -> Result<(Option<String>, Option<String>, bool, Option<u64>), AppError> {
    let (local_head, branch) = tokio::join!(
        run(
            program,
            root,
            &["rev-parse", "--verify", "-q", "HEAD"],
            MAX_SMALL_OUTPUT,
        ),
        run(
            program,
            root,
            &["symbolic-ref", "--short", "-q", "HEAD"],
            MAX_SMALL_OUTPUT,
        )
    );
    let local_head = single_line(&local_head?);
    let branch = single_line(&branch?);
    let (contains_head, ahead) = match head_sha {
        Some(head_sha) if local_head.is_some() => {
            let range = format!("{head_sha}..HEAD");
            let ancestor_args = ["merge-base", "--is-ancestor", head_sha, "HEAD"];
            let count_args = ["rev-list", "--count", &range];
            let (ancestor, count) = tokio::join!(
                run(program, root, &ancestor_args, MAX_SMALL_OUTPUT),
                run(program, root, &count_args, MAX_SMALL_OUTPUT)
            );
            let ancestor = ancestor?;
            let count = single_line(&count?).and_then(|text| text.parse::<u64>().ok());
            (ancestor.success, count)
        }
        _ => (false, None),
    };
    Ok((local_head, branch, contains_head, ahead))
}

/// A short summary of the clone against the MR head, read without building a
/// diff: the branch, unpushed commits and how many paths are changed or
/// untracked. It is cheap enough to read whenever the MR is opened.
pub async fn local_status(root: &Path, head_sha: &str) -> Result<Value, AppError> {
    if !valid_sha(head_sha) {
        return Err(
            AppError::new("INVALID_INPUT", "MRの最新コミットが正しくありません。")
                .key("native.localGit.invalidHead"),
        );
    }
    if !root.is_dir() {
        return Err(AppError::new(
            "NOT_FOUND",
            "紐付けたローカルリポジトリのフォルダが見つかりません。紐付けをやり直してください。",
        )
        .key("native.localGit.linkedFolderMissing"));
    }
    let program = resolve_program()?;
    let commit = format!("{head_sha}^{{commit}}");
    let (facts, status) = tokio::join!(
        async {
            let present = run(
                &program,
                root,
                &["cat-file", "-e", &commit],
                MAX_SMALL_OUTPUT,
            )
            .await?
            .success;
            head_facts(&program, root, present.then_some(head_sha))
                .await
                .map(|facts| (present, facts))
        },
        run(
            &program,
            root,
            &["status", "--porcelain=v1", "-z", "--untracked-files=normal"],
            MAX_UNTRACKED_BYTES,
        )
    );
    let (present, (local_head, branch, contains_head, ahead)) = facts?;
    let status = status?;
    if !status.success && !status.truncated {
        return Err(explain(&status));
    }
    let (changed, untracked) = count_status(&status.stdout, status.truncated);
    Ok(json!({
        "localHead": local_head,
        "branch": branch,
        "mrHeadPresent": present,
        "containsMrHead": contains_head,
        "aheadCount": ahead,
        "changedCount": changed,
        "untrackedCount": untracked,
        "countMore": status.truncated,
    }))
}

/// Changed and untracked paths in `git status --porcelain=v1 -z` output. A
/// rename or copy is followed by its source path, which is not counted again;
/// a cut-off listing drops its partial last entry.
fn count_status(bytes: &[u8], cut_off: bool) -> (usize, usize) {
    let mut entries: Vec<&[u8]> = bytes.split(|byte| *byte == 0).collect();
    if cut_off || entries.last().is_some_and(|last| last.is_empty()) {
        entries.pop();
    }
    let (mut changed, mut untracked) = (0, 0);
    let mut entries = entries.into_iter();
    while let Some(entry) = entries.next() {
        if entry.len() < 4 {
            continue;
        }
        match &entry[..2] {
            b"??" => untracked += 1,
            b"!!" => {}
            code => {
                changed += 1;
                if code.contains(&b'R') || code.contains(&b'C') {
                    entries.next();
                }
            }
        }
    }
    (changed, untracked)
}

/// Folders looked at in one search, at any depth below the scan folders, so
/// a large tree added by mistake (a drive or the home folder) is not walked
/// every time an MR is opened.
const MAX_SCANNED_FOLDERS: usize = 50_000;

/// The first clone below `roots` whose `.git/config` has a remote naming
/// `project_path` on the instance. Only folder names and that small file are
/// read; linked folders, hidden folders and the inside of a clone are skipped.
/// The match is checked again with git when it is linked.
pub fn find_clone(roots: &[PathBuf], instance: &Url, project_path: &str) -> Option<PathBuf> {
    let mut queue: VecDeque<PathBuf> = roots.iter().cloned().collect();
    let mut scanned = 0;
    while let Some(folder) = queue.pop_front() {
        scanned += 1;
        if scanned > MAX_SCANNED_FOLDERS {
            break;
        }
        let git = folder.join(".git");
        // A `.git` folder without HEAD is not a repository: a tool can leave
        // one holding only `info/exclude`, and the folders below it are searched.
        if git.is_file() || git.join("HEAD").is_file() {
            // A `git worktree` has a `.git` file that points into its clone.
            let config = if git.is_dir() {
                Some(git.join("config"))
            } else {
                linked_git_config(&folder, &git)
            };
            if config.is_some_and(|config| {
                config_remotes(&config)
                    .iter()
                    .any(|remote| remote_matches(remote, instance, project_path))
            }) {
                return Some(folder);
            }
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&folder) else {
            continue;
        };
        let mut children: Vec<PathBuf> = entries
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
            .filter(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
            .map(|entry| entry.path())
            .collect();
        children.sort();
        queue.extend(children);
    }
    None
}

/// The config file of the repository a `.git` file (`gitdir: <path>`) points
/// to: the clone's own config for a `git worktree`, whose git folder names the
/// clone's in `commondir`.
fn linked_git_config(folder: &Path, git_file: &Path) -> Option<PathBuf> {
    let small =
        std::fs::metadata(git_file).is_ok_and(|metadata| metadata.len() <= MAX_SMALL_OUTPUT as u64);
    let text = small
        .then(|| std::fs::read_to_string(git_file).ok())
        .flatten()?;
    let git_dir = folder.join(text.trim().strip_prefix("gitdir:")?.trim());
    let common = std::fs::read_to_string(git_dir.join("commondir"))
        .ok()
        .map(|common| git_dir.join(common.trim()))
        .unwrap_or(git_dir);
    Some(common.join("config"))
}

/// The remote URLs in a git config file of at most 64 KiB.
fn config_remotes(path: &Path) -> Vec<String> {
    let small =
        std::fs::metadata(path).is_ok_and(|metadata| metadata.len() <= MAX_SMALL_OUTPUT as u64);
    let Some(text) = small.then(|| std::fs::read_to_string(path).ok()).flatten() else {
        return Vec::new();
    };
    let mut in_remote = false;
    let mut urls = Vec::new();
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            in_remote = line.starts_with("[remote ");
        } else if let Some((key, value)) = line.split_once('=').filter(|_| in_remote) {
            let url = value.trim().trim_matches('"').trim();
            if key.trim().eq_ignore_ascii_case("url") && !url.is_empty() {
                urls.push(url.to_owned());
            }
        }
    }
    urls
}

/// A working-tree file as read for display, without following a symbolic link.
#[derive(Debug, PartialEq, Eq)]
pub enum WorktreeFile {
    Text(String),
    /// Not text in any encoding (for example an image).
    Binary,
    TooLarge,
}

/// Reads `relative` (a git path with `/` separators) inside `root`. Paths
/// that leave the work tree, directly or through a linked folder, are refused.
pub fn read_worktree_file(root: &Path, relative: &str) -> Result<WorktreeFile, AppError> {
    let invalid = || {
        AppError::new(
            "INVALID_INPUT",
            "リポジトリ内のファイルを指定してください。",
        )
        .key("native.localGit.pathOutside")
    };
    if relative.is_empty()
        || relative.len() > 4096
        || relative
            .chars()
            .any(|c| c.is_control() || c == '\\' || c == ':')
        || relative
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == "..")
    {
        return Err(invalid());
    }
    let path = relative
        .split('/')
        .fold(root.to_path_buf(), |path, part| path.join(part));
    let missing = || {
        AppError::new("NOT_FOUND", "作業ツリーにこのファイルがありません。")
            .key("native.localGit.fileMissing")
    };
    let metadata = std::fs::symlink_metadata(&path).map_err(|_| missing())?;
    let base = root.canonicalize().map_err(|_| missing())?;
    let parent = path
        .parent()
        .and_then(|parent| parent.canonicalize().ok())
        .ok_or_else(missing)?;
    if !parent.starts_with(&base) {
        return Err(invalid());
    }
    // git records a link as the text of its target, so it is shown the same way.
    if metadata.file_type().is_symlink() {
        let target = std::fs::read_link(&path).map_err(|_| missing())?;
        return Ok(WorktreeFile::Text(
            target.to_string_lossy().replace('\\', "/"),
        ));
    }
    if !metadata.is_file() {
        return Err(missing());
    }
    if metadata.len() > MAX_FILE_BYTES {
        return Ok(WorktreeFile::TooLarge);
    }
    let bytes = std::fs::read(&path).map_err(|_| missing())?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Ok(WorktreeFile::TooLarge);
    }
    Ok(decode_text(&bytes).map_or(WorktreeFile::Binary, WorktreeFile::Text))
}

/// An untracked file as a new-file diff, in git's format. `Err` once the
/// size budget is spent, so later files are only counted; `None` for a file
/// that can no longer be read.
fn untracked_diff(root: &Path, path: &str, budget: &mut usize) -> Result<Option<Value>, ()> {
    let Ok(file) = read_worktree_file(root, path) else {
        return Ok(None);
    };
    let mut entry = json!({
        "oldPath": path,
        "newPath": path,
        "diff": "",
        "newFile": true,
        "deletedFile": false,
        "renamedFile": false,
        "tooLarge": false,
        "collapsed": false,
        "untracked": true,
    });
    match file {
        WorktreeFile::Text(text) => {
            let diff = new_file_diff(&text);
            *budget = budget.checked_sub(diff.len()).ok_or(())?;
            entry["diff"] = diff.into();
        }
        WorktreeFile::TooLarge => entry["tooLarge"] = true.into(),
        WorktreeFile::Binary => {}
    }
    Ok(Some(entry))
}

fn new_file_diff(text: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let body = text.strip_suffix('\n').unwrap_or(text);
    let lines: Vec<&str> = body.split('\n').collect();
    let mut diff = if lines.len() == 1 {
        "@@ -0,0 +1 @@\n".to_owned()
    } else {
        format!("@@ -0,0 +1,{} @@\n", lines.len())
    };
    for line in &lines {
        diff.push('+');
        diff.push_str(line);
        diff.push('\n');
    }
    if !text.ends_with('\n') {
        diff.push_str("\\ No newline at end of file\n");
    }
    diff
}

/// git's C-style quoting of a path with special characters.
fn unquote(value: &str) -> String {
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

/// Splits `git diff` output into the same file shape as GitLab's MR diffs.
/// A cut-off output drops its last, incomplete file and says so.
pub fn parse_patch(bytes: &[u8], cut_off: bool) -> (Vec<Value>, bool) {
    let mut starts = Vec::new();
    let mut offset = 0;
    for line in bytes.split_inclusive(|byte| *byte == b'\n') {
        if line.starts_with(b"diff --git ") {
            starts.push(offset);
        }
        offset += line.len();
    }
    let mut blocks: Vec<&[u8]> = starts
        .iter()
        .enumerate()
        .map(|(index, start)| &bytes[*start..starts.get(index + 1).copied().unwrap_or(bytes.len())])
        .collect();
    let truncated = cut_off && blocks.pop().is_some();
    let diffs = blocks
        .into_iter()
        .map(|block| parse_file(&decode_lossy(block)))
        .collect();
    (diffs, truncated || (cut_off && starts.is_empty()))
}

fn parse_file(text: &str) -> Value {
    let (header, body) = match text.find("\n@@") {
        Some(index) => (&text[..index], &text[index + 1..]),
        None => (text, ""),
    };
    let mut lines = header.lines();
    let first = lines
        .next()
        .unwrap_or_default()
        .trim_start_matches("diff --git ");
    let (mut old_path, mut new_path) = (None, None);
    let (mut new_file, mut deleted_file, mut renamed_file) = (false, false, false);
    for line in lines {
        if line.starts_with("new file mode") {
            new_file = true;
        } else if line.starts_with("deleted file mode") {
            deleted_file = true;
        } else if let Some(path) = line.strip_prefix("rename from ") {
            renamed_file = true;
            old_path = Some(unquote(path));
        } else if let Some(path) = line.strip_prefix("rename to ") {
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
    json!({
        "oldPath": old_path,
        "newPath": new_path,
        "diff": body,
        "newFile": new_file,
        "deletedFile": deleted_file,
        "renamedFile": renamed_file,
        "tooLarge": false,
        "collapsed": false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remotes_match_only_the_project_on_the_instance() {
        let instance = Url::parse("https://gitlab.example.com").unwrap();
        for remote in [
            "https://gitlab.example.com/group/app.git",
            "https://user@gitlab.example.com/Group/App",
            "git@gitlab.example.com:group/app.git",
            "ssh://git@gitlab.example.com:2222/group/app.git",
        ] {
            assert!(remote_matches(remote, &instance, "group/app"), "{remote}");
        }
        for remote in [
            "https://github.com/group/app.git",
            "git@github.com:group/app.git",
            "https://gitlab.example.com/group/app-other.git",
            "https://gitlab.example.com:8443/group/app.git",
            "file:///C:/repos/group/app",
            "C:/repos/group/app",
        ] {
            assert!(!remote_matches(remote, &instance, "group/app"), "{remote}");
        }
        let subpath = Url::parse("https://example.com/gitlab").unwrap();
        assert!(remote_matches(
            "https://example.com/gitlab/group/app.git",
            &subpath,
            "group/app"
        ));
        assert!(!remote_matches(
            "https://example.com/group/app.git",
            &subpath,
            "group/app"
        ));
    }

    #[test]
    fn patch_files_take_the_merge_request_diff_shape() {
        let patch = "diff --git a/src/main.rs b/src/main.rs\nindex 1111111..2222222 100644\n--- a/src/main.rs\n+++ b/src/main.rs\n@@ -1,2 +1,2 @@\n fn main() {\n-    old();\n+    new();\ndiff --git a/new file.txt b/new file.txt\nnew file mode 100644\nindex 0000000..3333333\n--- /dev/null\n+++ b/new file.txt\t\n@@ -0,0 +1 @@\n+hello\ndiff --git a/gone.txt b/gone.txt\ndeleted file mode 100644\nindex 4444444..0000000\n--- a/gone.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\ndiff --git a/old.rs b/renamed.rs\nsimilarity index 100%\nrename from old.rs\nrename to renamed.rs\ndiff --git a/logo.png b/logo.png\nindex 5555555..6666666 100644\nBinary files a/logo.png and b/logo.png differ\ndiff --git \"a/\\346\\227\\245\\346\\234\\254.txt\" \"b/\\346\\227\\245\\346\\234\\254.txt\"\nindex 7777777..8888888 100644\n--- \"a/\\346\\227\\245\\346\\234\\254.txt\"\n+++ \"b/\\346\\227\\245\\346\\234\\254.txt\"\n@@ -1 +1 @@\n-a\n+b\n";
        let (diffs, truncated) = parse_patch(patch.as_bytes(), false);
        assert!(!truncated);
        assert_eq!(diffs.len(), 6);
        assert_eq!(diffs[0]["newPath"], "src/main.rs");
        assert_eq!(
            diffs[0]["diff"],
            "@@ -1,2 +1,2 @@\n fn main() {\n-    old();\n+    new();\n"
        );
        assert_eq!(diffs[1]["oldPath"], "new file.txt");
        assert_eq!(diffs[1]["newPath"], "new file.txt");
        assert_eq!(diffs[1]["newFile"], true);
        assert_eq!(diffs[2]["newPath"], "gone.txt");
        assert_eq!(diffs[2]["deletedFile"], true);
        assert_eq!(diffs[3]["oldPath"], "old.rs");
        assert_eq!(diffs[3]["newPath"], "renamed.rs");
        assert_eq!(diffs[3]["renamedFile"], true);
        assert_eq!(diffs[3]["diff"], "");
        assert_eq!(diffs[4]["newPath"], "logo.png");
        assert_eq!(diffs[5]["newPath"], "日本.txt");
    }

    #[test]
    fn a_cut_off_patch_drops_its_incomplete_last_file() {
        let patch = "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/b.txt b/b.txt\n--- a/b.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-a\n";
        let (diffs, truncated) = parse_patch(patch.as_bytes(), true);
        assert!(truncated);
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0]["newPath"], "a.txt");
    }

    #[test]
    fn shift_jis_files_are_decoded() {
        // A Japanese interface reads Shift_JIS first whatever the system code page.
        crate::text_encoding::set_language("ja");
        let (bytes, _, _) = encoding_rs::SHIFT_JIS.encode("+日本語\n");
        let mut patch =
            b"diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -0,0 +1 @@\n".to_vec();
        patch.extend_from_slice(&bytes);
        let (diffs, _) = parse_patch(&patch, false);
        assert_eq!(diffs[0]["diff"], "@@ -0,0 +1 @@\n+日本語\n");
    }

    /// Runs the real `git` on a temporary repository when one is installed.
    #[test]
    fn local_changes_compare_the_working_tree_with_the_head() {
        let Ok(program) = resolve_program() else {
            return;
        };
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-local-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let git = |args: &[&str]| {
            let status = std::process::Command::new(&program)
                .arg("-C")
                .arg(&directory)
                .args([
                    "-c",
                    "user.name=t",
                    "-c",
                    "user.email=t@example.com",
                    "-c",
                    "commit.gpgsign=false",
                ])
                .args(args)
                .output()
                .unwrap();
            assert!(status.status.success(), "{args:?}");
            String::from_utf8(status.stdout).unwrap()
        };
        let started_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;
        git(&["init", "-q"]);
        std::fs::write(directory.join("a.txt"), "one\n").unwrap();
        git(&["add", "a.txt"]);
        git(&["commit", "-q", "-m", "first"]);
        let head = git(&["rev-parse", "HEAD"]).trim().to_owned();
        std::fs::write(directory.join("a.txt"), "one\ntwo\n").unwrap();
        git(&["commit", "-q", "-am", "second"]);
        let second = git(&["rev-parse", "HEAD"]).trim().to_owned();
        std::fs::write(directory.join("a.txt"), "one\ntwo\nthree\n").unwrap();
        std::fs::write(directory.join("untracked.txt"), "x\ny").unwrap();
        std::fs::write(directory.join("image.bin"), [0u8, 1, 2]).unwrap();
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let root = runtime
            .block_on(repository_root(directory.to_str().unwrap()))
            .unwrap();
        let result = runtime
            .block_on(local_changes(&root, &head, None, LocalScope::All))
            .unwrap();
        // The second commit as the MR head, and the first commit as the start of a range.
        let from_head = runtime
            .block_on(local_changes(&root, &second, None, LocalScope::All))
            .unwrap();
        let from_first = runtime
            .block_on(local_changes(&root, &second, Some(&head), LocalScope::All))
            .unwrap();
        let missing =
            runtime.block_on(local_changes(&root, &"0".repeat(40), None, LocalScope::All));
        let start_missing = runtime.block_on(local_changes(
            &root,
            &head,
            Some(&"0".repeat(40)),
            LocalScope::All,
        ));
        let uncommitted = runtime
            .block_on(local_changes(&root, &head, None, LocalScope::Uncommitted))
            .unwrap();
        let one_commit = runtime
            .block_on(local_changes(
                &root,
                &head,
                None,
                LocalScope::Commit(&second),
            ))
            .unwrap();
        // The MR head itself is not a local commit.
        let not_local =
            runtime.block_on(local_changes(&root, &head, None, LocalScope::Commit(&head)));
        let status = runtime.block_on(local_status(&root, &head)).unwrap();
        let status_missing = runtime
            .block_on(local_status(&root, &"0".repeat(40)))
            .unwrap();
        std::fs::remove_dir_all(&directory).ok();
        assert_eq!(status["mrHeadPresent"], true);
        assert_eq!(status["containsMrHead"], true);
        assert_eq!(status["aheadCount"], 1);
        assert_eq!(status["changedCount"], 1);
        assert_eq!(status["untrackedCount"], 2);
        assert_eq!(status["countMore"], false);
        // An MR head that was not fetched still reports the working tree.
        assert_eq!(status_missing["mrHeadPresent"], false);
        assert_eq!(status_missing["aheadCount"], Value::Null);
        assert_eq!(status_missing["changedCount"], 1);
        assert_eq!(result["containsMrHead"], true);
        assert_eq!(result["aheadCount"], 1);
        assert_eq!(result["untrackedCount"], 2);
        assert_eq!(result["untrackedIncluded"], 2);
        assert_eq!(result["truncated"], false);
        // The newest of the changed files and the unpushed commit, within the test's run.
        let updated_at = result["updatedAt"].as_u64().unwrap();
        assert!(updated_at >= started_at - 2_000 && updated_at <= started_at + 600_000);
        assert_eq!(result["diffs"][0]["newPath"], "a.txt");
        assert_eq!(
            result["diffs"][0]["diff"],
            "@@ -1 +1,3 @@\n one\n+two\n+three\n"
        );
        // Untracked files are new files, in path order; binary ones have no lines.
        assert_eq!(result["diffs"][1]["newPath"], "image.bin");
        assert_eq!(result["diffs"][1]["newFile"], true);
        assert_eq!(result["diffs"][1]["untracked"], true);
        assert!(result["diffs"][0].get("untracked").is_none());
        assert_eq!(result["diffs"][1]["diff"], "");
        assert_eq!(result["diffs"][2]["newPath"], "untracked.txt");
        assert_eq!(
            result["diffs"][2]["diff"],
            "@@ -0,0 +1,2 @@\n+x\n+y\n\\ No newline at end of file\n"
        );
        assert_eq!(missing.unwrap_err().code, "NOT_FOUND");
        assert_eq!(from_head["comparedSha"], second.as_str());
        assert_eq!(
            from_head["diffs"][0]["diff"],
            "@@ -1,2 +1,3 @@\n one\n two\n+three\n"
        );
        assert_eq!(from_first["comparedSha"], head.as_str());
        assert_eq!(
            from_first["diffs"][0]["diff"],
            "@@ -1 +1,3 @@\n one\n+two\n+three\n"
        );
        // The facts stay about the MR head.
        assert_eq!(from_first["aheadCount"], 0);
        let start_missing = start_missing.unwrap_err();
        assert_eq!(start_missing.code, "NOT_FOUND");
        // The local commits are listed with every scope, newest first.
        assert_eq!(result["localCommits"][0]["sha"], second.as_str());
        assert_eq!(result["localCommits"][0]["title"], "second");
        assert_eq!(result["localCommits"].as_array().unwrap().len(), 1);
        // The uncommitted work is read against HEAD, with the untracked files.
        assert_eq!(uncommitted["comparedSha"], second.as_str());
        assert_eq!(
            uncommitted["diffs"][0]["diff"],
            "@@ -1,2 +1,3 @@\n one\n two\n+three\n"
        );
        assert_eq!(uncommitted["untrackedIncluded"], 2);
        // One commit is read against its parent, without untracked files.
        assert_eq!(one_commit["diffs"].as_array().unwrap().len(), 1);
        assert_eq!(
            one_commit["diffs"][0]["diff"],
            "@@ -1 +1,2 @@\n one\n+two\n"
        );
        assert_eq!(one_commit["untrackedCount"], 0);
        assert_eq!(not_local.unwrap_err().code, "NOT_FOUND");
    }

    #[test]
    fn local_scopes_are_parsed_strictly() {
        assert_eq!(LocalScope::parse(None).unwrap(), LocalScope::All);
        assert_eq!(
            LocalScope::parse(Some("uncommitted")).unwrap(),
            LocalScope::Uncommitted
        );
        let sha = "a".repeat(40);
        assert_eq!(
            LocalScope::parse(Some(&sha)).unwrap(),
            LocalScope::Commit(&sha)
        );
        assert_eq!(
            LocalScope::parse(Some("HEAD~1")).unwrap_err().code,
            "INVALID_INPUT"
        );
    }

    #[test]
    fn worktree_files_stay_inside_the_repository() {
        crate::text_encoding::set_language("ja");
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-file-{}", uuid::Uuid::new_v4()));
        let root = directory.join("repo");
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::write(root.join("src/main.rs"), "fn main() {}\n").unwrap();
        std::fs::write(directory.join("secret.txt"), "outside\n").unwrap();
        let (sjis, _, _) = encoding_rs::SHIFT_JIS.encode("日本語\n");
        std::fs::write(root.join("sjis.txt"), &sjis).unwrap();
        std::fs::write(root.join("binary.bin"), [0u8, 1]).unwrap();
        std::fs::write(
            root.join("large.txt"),
            vec![b'a'; MAX_FILE_BYTES as usize + 1],
        )
        .unwrap();
        let read = |path: &str| read_worktree_file(&root, path);
        assert_eq!(
            read("src/main.rs").unwrap(),
            WorktreeFile::Text("fn main() {}\n".into())
        );
        assert_eq!(
            read("sjis.txt").unwrap(),
            WorktreeFile::Text("日本語\n".into())
        );
        assert_eq!(read("binary.bin").unwrap(), WorktreeFile::Binary);
        assert_eq!(read("large.txt").unwrap(), WorktreeFile::TooLarge);
        for path in [
            "../secret.txt",
            "src/../../secret.txt",
            "/etc/passwd",
            "C:/Windows/win.ini",
            "src\\main.rs",
            "",
            "src//main.rs",
        ] {
            assert_eq!(read(path).unwrap_err().code, "INVALID_INPUT", "{path}");
        }
        assert_eq!(read("missing.txt").unwrap_err().code, "NOT_FOUND");
        assert_eq!(read("src").unwrap_err().code, "NOT_FOUND");
        std::fs::remove_dir_all(&directory).ok();
    }

    #[test]
    fn new_file_diffs_follow_git() {
        assert_eq!(new_file_diff(""), "");
        assert_eq!(new_file_diff("a\n"), "@@ -0,0 +1 @@\n+a\n");
        assert_eq!(new_file_diff("a\nb\n"), "@@ -0,0 +1,2 @@\n+a\n+b\n");
        assert_eq!(
            new_file_diff("a"),
            "@@ -0,0 +1 @@\n+a\n\\ No newline at end of file\n"
        );
    }

    #[test]
    fn status_counts_skip_rename_sources_and_cut_off_entries() {
        let listing = b" M a.txt\0R  new.txt\0old.txt\0?? b.txt\0?? dir/\0!! ignored\0";
        assert_eq!(count_status(listing, false), (2, 2));
        assert_eq!(count_status(b" M a.txt\0?? par", true), (1, 0));
        assert_eq!(count_status(b"", false), (0, 0));
    }

    #[test]
    fn clones_are_found_by_their_remote_below_scan_folders() {
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-scan-{}", uuid::Uuid::new_v4()));
        let clone = |path: &str, url: &str| {
            let git = directory.join(path).join(".git");
            std::fs::create_dir_all(&git).unwrap();
            std::fs::write(
                git.join("HEAD"),
                "ref: refs/heads/main
",
            )
            .unwrap();
            std::fs::write(
                git.join("config"),
                format!("[core]\n\tbare = false\n[remote \"origin\"]\n\turl = {url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n"),
            )
            .unwrap();
        };
        // A `.git` folder holding only `info/exclude`, left in the scan folder
        // by a tool, is not a clone: the folders below it are still searched.
        std::fs::create_dir_all(directory.join(".git").join("info")).unwrap();
        std::fs::write(
            directory.join(".git").join("info").join("exclude"),
            "*.log
",
        )
        .unwrap();
        clone("other", "https://gitlab.example.com/group/other.git");
        clone("group/app", "git@gitlab.example.com:group/app.git");
        clone("a/b/c/deep", "https://gitlab.example.com/group/deep.git");
        // Hidden or inside another clone: not searched.
        clone(
            ".hidden/secret",
            "https://gitlab.example.com/group/secret.git",
        );
        clone(
            "other/nested",
            "https://gitlab.example.com/group/nested.git",
        );
        let instance = Url::parse("https://gitlab.example.com").unwrap();
        let roots = [directory.clone()];
        let found = find_clone(&roots, &instance, "group/app");
        let deep = find_clone(&roots, &instance, "group/deep");
        let hidden = find_clone(&roots, &instance, "group/secret");
        let nested = find_clone(&roots, &instance, "group/nested");
        let elsewhere = find_clone(
            &roots,
            &Url::parse("https://gitlab.com").unwrap(),
            "group/app",
        );
        std::fs::remove_dir_all(&directory).ok();
        assert_eq!(found, Some(directory.join("group").join("app")));
        assert_eq!(
            deep,
            Some(directory.join("a").join("b").join("c").join("deep"))
        );
        assert_eq!(hidden, None);
        assert_eq!(nested, None);
        assert_eq!(elsewhere, None);
    }

    #[test]
    fn worktrees_are_found_through_their_clone_config() {
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-worktree-{}", uuid::Uuid::new_v4()));
        // The clone is outside the scan folder; only its worktree is below it.
        let common = directory.join("elsewhere").join("app").join(".git");
        let git_dir = common.join("worktrees").join("feature");
        std::fs::create_dir_all(&git_dir).unwrap();
        std::fs::write(
            common.join("config"),
            "[remote \"origin\"]
	url = https://gitlab.example.com/group/app.git
",
        )
        .unwrap();
        std::fs::write(
            git_dir.join("commondir"),
            "../..
",
        )
        .unwrap();
        let worktree = directory.join("scan").join("app-feature");
        std::fs::create_dir_all(&worktree).unwrap();
        std::fs::write(
            worktree.join(".git"),
            format!(
                "gitdir: {}
",
                git_dir.display()
            ),
        )
        .unwrap();
        let instance = Url::parse("https://gitlab.example.com").unwrap();
        let roots = [directory.join("scan")];
        let found = find_clone(&roots, &instance, "group/app");
        let other = find_clone(&roots, &instance, "group/other");
        std::fs::remove_dir_all(&directory).ok();
        assert_eq!(found, Some(worktree));
        assert_eq!(other, None);
    }

    #[test]
    fn worktree_listings_name_the_tree_on_the_branch() {
        let listing = b"worktree /repo
HEAD 1111111111111111111111111111111111111111
branch refs/heads/main

worktree /repo-wt
HEAD 2222222222222222222222222222222222222222
branch refs/heads/feature/x

worktree /repo-detached
HEAD 3333333333333333333333333333333333333333
detached

";
        assert_eq!(
            worktree_with_branch(listing, "feature/x"),
            Some(PathBuf::from("/repo-wt"))
        );
        assert_eq!(
            worktree_with_branch(listing, "main"),
            Some(PathBuf::from("/repo"))
        );
        // A branch name is matched whole, not as a prefix of another.
        assert_eq!(worktree_with_branch(listing, "feature"), None);
    }

    /// Runs the real `git` when one is installed.
    #[test]
    fn worktree_for_branch_finds_a_git_worktree() {
        let Ok(program) = resolve_program() else {
            return;
        };
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-wt-{}", uuid::Uuid::new_v4()));
        let clone = directory.join("clone");
        std::fs::create_dir_all(&clone).unwrap();
        let git = |args: &[&str]| {
            let output = std::process::Command::new(&program)
                .arg("-C")
                .arg(&clone)
                .args([
                    "-c",
                    "user.name=t",
                    "-c",
                    "user.email=t@example.com",
                    "-c",
                    "commit.gpgsign=false",
                ])
                .args(args)
                .output()
                .unwrap();
            assert!(output.status.success(), "{args:?}");
        };
        git(&["init", "-q", "-b", "main"]);
        std::fs::write(
            clone.join("a.txt"),
            "one
",
        )
        .unwrap();
        git(&["add", "a.txt"]);
        git(&["commit", "-q", "-m", "first"]);
        let worktree = directory.join("feature tree");
        git(&[
            "worktree",
            "add",
            "-q",
            "-b",
            "feature",
            worktree.to_str().unwrap(),
        ]);
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let (feature, main, missing) = runtime.block_on(async {
            (
                worktree_for_branch(&clone, "feature").await.unwrap(),
                worktree_for_branch(&worktree, "main").await.unwrap(),
                worktree_for_branch(&clone, "other").await.unwrap(),
            )
        });
        let real = |path: Option<PathBuf>| path.and_then(|path| path.canonicalize().ok());
        let (feature, main) = (real(feature), real(main));
        let (expected_feature, expected_main) =
            (worktree.canonicalize().ok(), clone.canonicalize().ok());
        std::fs::remove_dir_all(&directory).ok();
        assert!(feature.is_some());
        assert_eq!(feature, expected_feature);
        assert_eq!(main, expected_main);
        assert_eq!(missing, None);
    }
}
