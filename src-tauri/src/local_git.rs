//! Read-only access to the user's own clone of a project, to show how its
//! working tree differs from the MR head. Nothing here fetches, checks out,
//! commits or writes the index: only read commands of the installed `git` run,
//! in the folder the user linked, with a bounded output and time.
use crate::dto::AppError;
use crate::text_encoding::{decode_lossy, decode_text};
use serde_json::{json, Value};
use std::collections::{HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;
use tokio::sync::Semaphore;
use url::Url;

mod aside;
#[cfg(windows)]
mod binary;
mod nested;
mod patch;
mod process;
mod rebase;
mod utf16;
#[cfg(test)]
mod work_tests;

use patch::{file_entry, leave_out_lines, read_patch, unquote, Patch};
use process::GitProcess;
use rebase::Rebase;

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
    run_command(
        git_command(program, repository, args),
        repository,
        limit,
        false,
        TIMEOUT,
    )
    .await
    .map(|(output, _)| output)
}

fn git_command(program: &Path, repository: &Path, args: &[&str]) -> Command {
    let mut command = Command::new(program);
    command
        .arg("-C")
        .arg(repository)
        // Paths are shown as written, without octal escapes. A file-system
        // monitor configured for the clone is used, as by the user's own git.
        .args(["-c", "core.quotepath=off"])
        .args(["-c", "color.ui=false", "--no-pager"])
        // An empty line of a diff keeps the space that marks it as unchanged.
        .args(["-c", "diff.suppressBlankEmpty=false"])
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
    command
}

/// A diff in one form, whatever the settings of the clone or the user say.
const DIFF: [&str; 9] = [
    "diff",
    "--full-index",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--submodule=short",
    "-M",
    "--src-prefix=a/",
    "--dst-prefix=b/",
];

// Waiting for a slot does not count toward the command's time limit.
async fn git_task<T>(task: impl std::future::Future<Output = Option<T>>) -> Option<T> {
    let _slot = GIT_SLOTS.acquire().await.ok()?;
    tokio::time::timeout(TIMEOUT, task).await.ok().flatten()
}

async fn write_git_input(mut stdin: tokio::process::ChildStdin, input: &[u8]) -> Option<()> {
    stdin.write_all(input).await.ok()
}

async fn git_input(
    program: &Path,
    root: &Path,
    args: &[&str],
    input: &[u8],
    limit: usize,
) -> Option<Vec<u8>> {
    input_command(git_command(program, root, args), input, limit).await
}

/// The output of a command that reads `input`; None unless it succeeds within `limit`.
async fn input_command(mut command: Command, input: &[u8], limit: usize) -> Option<Vec<u8>> {
    git_task(async {
        let mut process = GitProcess::spawn(command.stdin(Stdio::piped())).ok()?;
        let stdin = process.child.stdin.take()?;
        let stdout = process.child.stdout.take()?;
        let stderr = process.child.stderr.take()?;
        let (written, output, errors) = tokio::join!(
            write_git_input(stdin, input),
            read_limited(stdout, limit),
            read_limited(stderr, MAX_ERROR_OUTPUT),
        );
        written?;
        let (output, truncated) = output.ok()?;
        errors.ok()?;
        if truncated || !process.wait().await.ok()?.success() {
            return None;
        }
        Some(output)
    })
    .await
}

#[cfg(windows)]
async fn git_blob_batch<T: Send + 'static>(
    program: &Path,
    root: &Path,
    input: &[u8],
    consume: impl FnOnce(std::fs::File) -> Option<T> + Send + 'static,
) -> Option<T> {
    git_task(async {
        let mut command = git_command(program, root, &["cat-file", "--batch"]);
        let mut process = GitProcess::spawn(command.stdin(Stdio::piped())).ok()?;
        let stdin = process.child.stdin.take()?;
        let stdout = process.child.stdout.take()?.into_owned_handle().ok()?;
        let stdout = std::fs::File::from(stdout);
        let stderr = process.child.stderr.take()?;
        let reader = tokio::task::spawn_blocking(move || consume(stdout));
        let (written, result, errors) = tokio::join!(
            write_git_input(stdin, input),
            reader,
            read_limited(stderr, MAX_ERROR_OUTPUT),
        );
        written?;
        errors.ok()?;
        let result = result.ok()??;
        if !process.wait().await.ok()?.success() {
            return None;
        }
        Some(result)
    })
    .await
}

/// Runs one command that writes a patch of `repository`, and reads its files.
async fn run_patch(
    program: &Path,
    repository: &Path,
    args: &[&str],
) -> Result<(Output, Patch), AppError> {
    let command = git_command(program, repository, args);
    run_command(command, repository, MAX_DIFF_BYTES, true, TIMEOUT).await
}

/// Runs a read command. A patch is returned as its files, other output as it is.
async fn run_command(
    mut command: Command,
    root: &Path,
    limit: usize,
    is_patch: bool,
    time: Duration,
) -> Result<(Output, Patch), AppError> {
    // Waiting for a slot does not count toward the command's time limit.
    let _slot = GIT_SLOTS.acquire().await.map_err(|_| git_failed())?;
    // At the time limit the command is dropped, which stops it and what it started.
    tokio::time::timeout(time, async {
        let mut process = GitProcess::spawn(&mut command).map_err(|_| git_failed())?;
        let stdout = process.child.stdout.take().ok_or_else(git_failed)?;
        let stderr = process.child.stderr.take().ok_or_else(git_failed)?;
        let (out, err) = tokio::join!(
            async {
                if is_patch {
                    read_patch(stdout, root, limit)
                        .await
                        .map(|(cut, patch)| (Vec::new(), cut, patch))
                } else {
                    read_limited(stdout, limit)
                        .await
                        .map(|(data, cut)| (data, cut, Patch::default()))
                }
            },
            read_limited(stderr, MAX_ERROR_OUTPUT)
        );
        let (stdout, truncated, patch) = out.map_err(|_| git_failed())?;
        let (stderr, _) = err.map_err(|_| git_failed())?;
        if truncated {
            // The rest is not read; the process is stopped instead of blocking on a full pipe.
            process.stop();
        }
        let status = process.wait().await.map_err(|_| git_failed())?;
        Ok((
            Output {
                stdout,
                truncated,
                success: status.success(),
                stderr: String::from_utf8_lossy(&stderr).into_owned(),
            },
            patch,
        ))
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
/// output, whose entries are separated by empty lines. A rebase detaches the
/// work tree it runs in, which is still the one of the branch it rebases.
fn worktree_with_branch(bytes: &[u8], branch: &str) -> Option<PathBuf> {
    let wanted = format!("refs/heads/{branch}");
    let text = decode_lossy(bytes);
    let mut detached = Vec::new();
    for entry in text.split("\n\n") {
        let mut path = None;
        for line in entry.lines() {
            if let Some(value) = line.strip_prefix("worktree ") {
                path = Some(PathBuf::from(unquote(value)));
            } else if line.strip_prefix("branch ") == Some(&wanted) {
                return path;
            } else if line == "detached" {
                detached.extend(path.take());
            }
        }
    }
    detached.into_iter().find(|path| {
        Rebase::of(path).is_some_and(|rebase| rebase.branch.as_deref() == Some(branch))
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

/// Where HEAD of a work tree is.
#[derive(Clone, Debug, Default)]
struct HeadDetails {
    sha: Option<String>,
    /// The branch HEAD is on, or the one that a rebase under way will move.
    branch: Option<String>,
    time: Option<u64>,
    rebase: Option<Rebase>,
}

/// How many commits only the MR head has, and how many only HEAD has. None when unknown.
type HeadFacts = Option<(u64, u64)>;

/// Shared only by overlapping reads of the same worktree and MR head.
#[derive(Default)]
pub struct HeadRead {
    details: tokio::sync::OnceCell<Result<HeadDetails, AppError>>,
    facts: tokio::sync::OnceCell<Result<HeadFacts, AppError>>,
    status: tokio::sync::OnceCell<Result<Output, AppError>>,
}

impl HeadRead {
    async fn status(&self, program: &Path, root: &Path) -> Result<&Output, AppError> {
        self.status
            .get_or_init(|| {
                run(
                    program,
                    root,
                    &["status", "--porcelain=v1", "-z", "--untracked-files=normal"],
                    MAX_UNTRACKED_BYTES,
                )
            })
            .await
            .as_ref()
            .map_err(Clone::clone)
    }

    async fn details(&self, program: &Path, root: &Path) -> Result<HeadDetails, AppError> {
        self.details
            .get_or_init(|| head_details(program, root))
            .await
            .clone()
    }

    async fn facts(
        &self,
        program: &Path,
        root: &Path,
        head_sha: &str,
        local: Option<&str>,
    ) -> Result<HeadFacts, AppError> {
        self.facts
            .get_or_init(|| head_facts(program, root, head_sha, local))
            .await
            .clone()
    }
}

/// Only a slow, complete comparison of two immutable commits is reusable.
/// This single entry is in memory for the live session, never in SQLite.
#[derive(Default)]
pub struct PatchCache(Mutex<Option<Arc<SavedPatch>>>);

struct SavedPatch {
    #[cfg(windows)]
    reserved_headers: bool,
    root: PathBuf,
    base: String,
    target: String,
    created: Instant,
    settings: Vec<u8>,
    bytes: usize,
    files: Vec<Value>,
}

impl PatchCache {
    fn find(&self, root: &Path, base: &str, target: &str) -> Option<Arc<SavedPatch>> {
        let mut slot = self.0.lock().ok()?;
        let saved = slot.as_ref()?;
        if saved.created.elapsed() > Duration::from_secs(120) {
            *slot = None;
            return None;
        }
        (saved.root == root && saved.base == base && saved.target == target).then(|| saved.clone())
    }
}

// A repository's rename limit and diff options can change independently
// of its commits. Only read the relevant settings, never credential config.
async fn diff_settings(program: &Path, root: &Path) -> Option<Vec<u8>> {
    let settings = run(program, root, &[
        "config", "-z", "--get-regexp",
        r"^(core\.(repositoryformatversion|abbrev|attributesfile|bigfilethreshold)|diff\.(renamelimit|renames|algorithm|context|interhunkcontext|indentheuristic|orderfile|submodule|ignoresubmodules|.*\.binary))$",
    ], MAX_SMALL_OUTPUT).await.ok()?;
    (settings.success && !settings.truncated).then_some(settings.stdout)
}

/// The working tree of `root` against `head_sha`, or against `from_sha` when it
/// is given (the commit a range of the MR's commits starts after), with the
/// facts needed to read it truthfully: the local branch and HEAD, whether HEAD
/// contains the MR head, and how many untracked files could be added as new
/// files. Those facts are always about the MR head. `scope` narrows the changes
/// to the uncommitted work against HEAD, or to one local commit against its
/// parent; the local commits are listed in either case so another can be chosen.
pub async fn local_changes(
    cache: &Arc<PatchCache>,
    shared: &HeadRead,
    root: &Path,
    head_sha: &str,
    from_sha: Option<&str>,
    scope: LocalScope<'_>,
    _preview: Option<&(dyn Fn(Vec<String>) + Send + Sync)>,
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
        "--no-show-signature",
        &commits_limit,
        // Commits a local merge brought in are on the merged branch, not local work of their own.
        "--first-parent",
        "--format=%H%x1f%P%x1f%ct%x1f%s",
        &commits_range,
        "--",
    ];
    let mut diff_args = DIFF.to_vec();
    let parent = match scope {
        LocalScope::Commit(sha) => format!("{sha}^"),
        _ => String::new(),
    };
    match scope {
        LocalScope::All => diff_args.push(from_sha.unwrap_or(head_sha)),
        LocalScope::Uncommitted => diff_args.push("HEAD"),
        LocalScope::Commit(sha) => diff_args.extend([parent.as_str(), sha]),
    }
    diff_args.push("--");
    let large_worktree = !matches!(scope, LocalScope::Commit(_)) && large_index(root);
    let get_diff = || async {
        // Probe the immutable pair while status scans the worktree. Only a
        // clean status may use that comparison or a saved patch.
        let base = from_sha.unwrap_or(head_sha);
        let mut target = None;
        let mut saved = None;
        #[cfg(windows)]
        let mut group = None;
        let status = if large_worktree {
            let (status, ()) = tokio::join!(shared.status(&program, root), async {
                if scope == LocalScope::All {
                    target = shared
                        .details(&program, root)
                        .await
                        .ok()
                        .and_then(|head| head.sha)
                        .filter(|sha| sha != base);
                    if let Some(sha) = target.as_deref() {
                        saved = cache.find(root, base, sha);
                        #[cfg(windows)]
                        if saved.is_none() {
                            group = binary::probe(&program, root, base, sha).await;
                        }
                    }
                }
            });
            status.ok().filter(|status| tracked_clean(status))
        } else {
            None
        };
        if let Some(_status) = status {
            let mut cached = diff_args.clone();
            if let Some(target) = &target {
                #[cfg(windows)]
                let saved = saved
                    .filter(|patch| !patch.reserved_headers || binary::fits_untracked(_status));
                if let Some(saved) = saved {
                    if diff_settings(&program, root).await.as_ref() == Some(&saved.settings) {
                        return Ok((
                            Output {
                                stdout: vec![],
                                truncated: false,
                                success: true,
                                stderr: String::new(),
                            },
                            Patch::default(),
                            Some(saved),
                            None,
                        ));
                    }
                }
                // Pin both endpoints so that a checkout while Git is running
                // cannot put a patch under the wrong commit pair.
                cached.insert(cached.len() - 1, target);
            } else {
                cached.insert(1, "--cached");
            }
            let started = Instant::now();
            #[cfg(windows)]
            let accelerated = match group {
                Some(mut group) => {
                    if let Some(send) = _preview {
                        if !group.modified.is_empty() {
                            send(std::mem::take(&mut group.modified));
                        }
                    }
                    binary::try_patch(&program, root, &cached, group, _status).await
                }
                None => None,
            };
            #[cfg(not(windows))]
            let accelerated = None;
            let (output, patch) = match accelerated {
                Some(result) => result,
                None => run_patch(&program, root, &cached).await?,
            };
            if output.success || output.truncated {
                let save = match target {
                    Some(sha)
                        if !output.truncated && started.elapsed() >= Duration::from_secs(2) =>
                    {
                        diff_settings(&program, root)
                            .await
                            .map(|settings| (sha, settings))
                    }
                    _ => None,
                };
                return Ok((output, patch, None, save));
            }
        }
        run_patch(&program, root, &diff_args)
            .await
            .map(|(output, patch)| (output, patch, None, None))
    };
    let early_diff = scope == LocalScope::All && from_sha.is_none();
    // Start the usual diff as soon as the inputs are validated. Git's slot
    // limit also applies to the other reads in this join.
    let (diff, history, listing, from_present) = tokio::join!(
        async {
            if early_diff {
                get_diff().await.map(Some)
            } else {
                Ok(None)
            }
        },
        async {
            let head = shared.details(&program, root).await?;
            let same_head = head
                .sha
                .as_deref()
                .is_some_and(|local| local.eq_ignore_ascii_case(head_sha));
            let (commits, facts) = tokio::join!(
                async {
                    if same_head {
                        Ok(None)
                    } else {
                        run(&program, root, &commits_args, MAX_SMALL_OUTPUT)
                            .await
                            .map(Some)
                    }
                },
                shared.facts(&program, root, head_sha, head.sha.as_deref())
            );
            Ok::<_, AppError>((head, commits?, facts))
        },
        async {
            if matches!(scope, LocalScope::Commit(_)) {
                return Ok(Listing::default());
            }
            if large_worktree {
                if let Some(listing) = shared
                    .status(&program, root)
                    .await
                    .ok()
                    .and_then(Listing::from_status)
                {
                    return Ok(listing);
                }
            }
            let listing = run(
                &program,
                root,
                &[
                    "ls-files",
                    "-z",
                    "--others",
                    "--unmerged",
                    "--exclude-standard",
                ],
                MAX_UNTRACKED_BYTES,
            )
            .await?;
            if !listing.success && !listing.truncated {
                return Err(explain(&listing));
            }
            Ok(Listing::from_files(&listing))
        },
        async {
            match from_sha {
                Some(from_sha) => commit_present(&program, root, from_sha).await.map(Some),
                None => Ok(None),
            }
        }
    );
    let (head, commits, facts) = history?;
    let head_present = match commits.as_ref() {
        None => true,
        Some(commits) if commits.success || commits.truncated => true,
        Some(_) => commit_present(&program, root, head_sha).await?,
    };
    if !head_present {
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
    // A listing cut at the size limit stopped git; the commits read before that are still listed.
    let local_commits = commits
        .as_ref()
        .filter(|commits| commits.success || commits.truncated)
        .map(parse_local_commits)
        .unwrap_or_default();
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
    let (diff, patch, reuse, save) = match diff? {
        Some(diff) => diff,
        None => get_diff().await?,
    };
    let facts = facts?;
    let contains_head = facts.is_some_and(|(behind, _)| behind == 0);
    // Unpushed commits are local work too; pushed ones are not counted, nor are they in the uncommitted work.
    let head_time = head.time.filter(|_| {
        scope == LocalScope::All && contains_head && facts.is_some_and(|(_, ahead)| ahead > 0)
    });
    let listing = listing?;
    if !diff.success && !diff.truncated {
        return Err(explain(&diff));
    }
    let folder = root.to_path_buf();
    // Save only tracked changes. Untracked files and timestamps are
    // always read again, including on a cache hit.
    if let Some((target, settings)) = save {
        let saved = SavedPatch {
            #[cfg(windows)]
            reserved_headers: patch.reserved_headers,
            root: folder.clone(),
            base: from_sha.unwrap_or(head_sha).to_owned(),
            target,
            created: Instant::now(),
            settings,
            bytes: patch.bytes,
            files: patch.diffs.clone(),
        };
        if let Ok(mut entry) = cache.0.lock() {
            *entry = Some(Arc::new(saved));
        }
    }
    let (mut diffs, used, tracked_time) = match reuse {
        Some(saved) => (saved.files.clone(), saved.bytes, None),
        None => (patch.diffs, patch.bytes, Some(patch.modified)),
    };
    let mut budget = MAX_DIFF_BYTES.saturating_sub(used);
    let compared = match scope {
        LocalScope::All => from_sha.unwrap_or(head_sha).to_owned(),
        LocalScope::Uncommitted => head.sha.clone().unwrap_or_default(),
        LocalScope::Commit(_) => parent.clone(),
    };
    let target = match scope {
        LocalScope::Commit(sha) => Some(sha),
        _ => None,
    };
    let read_again = if target.is_none() {
        aside::settle(&program, root, &compared, &listing, &mut diffs, &mut budget).await
    } else {
        HashSet::new()
    };
    utf16::read_text(&program, root, &compared, target, &mut diffs, &mut budget).await;
    let (untracked_count, untracked_more) = (listing.untracked.len(), listing.more);
    // Reading untracked files runs off the async workers.
    let (diffs, included, modified) = tokio::task::spawn_blocking(move || {
        // Files read a second time are not in the time of the first read.
        let again = |entry: &&Value| {
            entry["newPath"]
                .as_str()
                .is_some_and(|path| read_again.contains(path))
        };
        let modified = match tracked_time {
            Some(time) => time.max(last_modified(&folder, diffs.iter().filter(again))),
            None => last_modified(&folder, &diffs),
        };
        let base = std::cell::OnceCell::new();
        let untracked: Vec<Value> = listing
            .untracked
            .iter()
            .filter(|path| !read_again.contains(*path))
            .take(MAX_UNTRACKED_FILES)
            .filter_map(|path| {
                let mut entry = untracked_diff(&folder, &base, path)?;
                fit(&mut entry, &mut budget);
                Some(entry)
            })
            .collect();
        let modified = modified.max(last_modified(&folder, &untracked));
        // Those read again are shown as moved files.
        let included = untracked.len()
            + listing
                .untracked
                .iter()
                .filter(|path| read_again.contains(*path))
                .count();
        diffs.extend(untracked);
        diffs.sort_by(|left, right| {
            let left = left["newPath"].as_str().unwrap_or_default();
            left.cmp(right["newPath"].as_str().unwrap_or_default())
        });
        (diffs, included, modified)
    })
    .await
    .map_err(|_| git_failed())?;
    // The files of a commit may have changed since; the commit's own time stands for it.
    let modified = modified.filter(|_| commit_time.is_none());
    let updated_at = modified
        .into_iter()
        .chain(head_time)
        .chain(commit_time)
        .max();
    Ok(json!({
        "repositoryPath": root.to_string_lossy(),
        "comparedSha": compared,
        "localCommits": local_commits,
        "localHead": head.sha,
        "branch": head.branch,
        "rebase": head.rebase.as_ref().map(Rebase::to_json),
        "containsMrHead": contains_head,
        "aheadCount": facts.map(|(_, ahead)| ahead),
        "behindCount": facts.map(|(behind, _)| behind),
        "untrackedCount": untracked_count,
        "untrackedMore": untracked_more,
        "untrackedIncluded": included,
        "diffs": diffs,
        "truncated": diff.truncated,
        "updatedAt": updated_at,
    }))
}

/// When the newest file in `diffs` was last written in the work tree, in
/// milliseconds since the Unix epoch. Deleted files have no time to read.
fn last_modified<'a>(root: &Path, diffs: impl IntoIterator<Item = &'a Value>) -> Option<u64> {
    diffs
        .into_iter()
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

/// Read HEAD and its time in one command. An unborn HEAD has neither.
async fn head_details(program: &Path, root: &Path) -> Result<HeadDetails, AppError> {
    let (local_head, branch) = tokio::join!(
        run(
            program,
            root,
            &[
                "log",
                "-1",
                "--no-show-signature",
                "--format=%H%x1f%ct",
                "HEAD",
                "--",
            ],
            MAX_SMALL_OUTPUT,
        ),
        run(
            program,
            root,
            &["symbolic-ref", "--short", "-q", "HEAD"],
            MAX_SMALL_OUTPUT,
        )
    );
    let details = single_line(&local_head?);
    let (sha, time) = match details
        .as_deref()
        .and_then(|line| line.split_once('\u{1f}'))
    {
        Some((sha, seconds)) if valid_sha(sha) => (
            Some(sha.to_owned()),
            seconds.parse::<u64>().ok().map(|seconds| seconds * 1000),
        ),
        _ => (None, None),
    };
    let branch = single_line(&branch?);
    let rebase = Rebase::of(root);
    Ok(HeadDetails {
        sha,
        branch: branch.or_else(|| rebase.as_ref()?.branch.clone()),
        time,
        rebase,
    })
}

/// The first count is zero exactly when HEAD contains the MR head.
async fn head_facts(
    program: &Path,
    root: &Path,
    head_sha: &str,
    local_head: Option<&str>,
) -> Result<HeadFacts, AppError> {
    match local_head {
        Some(local) if head_sha.eq_ignore_ascii_case(local) => Ok(Some((0, 0))),
        Some(_) => {
            let range = format!("{head_sha}...HEAD");
            let count = run(
                program,
                root,
                &["rev-list", "--left-right", "--count", &range],
                MAX_SMALL_OUTPUT,
            )
            .await?;
            Ok(single_line(&count).and_then(|line| {
                let mut fields = line.split_whitespace();
                Some((fields.next()?.parse().ok()?, fields.next()?.parse().ok()?))
            }))
        }
        None => Ok(None),
    }
}

/// A short summary of the clone against the MR head, read without building a
/// diff: the branch, unpushed commits and how many paths are changed or
/// untracked. It is cheap enough to read whenever the MR is opened.
pub async fn local_status(
    shared: &HeadRead,
    root: &Path,
    head_sha: &str,
) -> Result<Value, AppError> {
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
    let (head, status) = tokio::join!(
        shared.details(&program, root),
        shared.status(&program, root)
    );
    let head = head?;
    let facts = shared
        .facts(&program, root, head_sha, head.sha.as_deref())
        .await?;
    // A successful count resolves both commits. Only probe separately when
    // there is no count, e.g. when the local branch has no commits yet.
    let present = facts.is_some() || commit_present(&program, root, head_sha).await?;
    let status = status?;
    if !status.success && !status.truncated {
        return Err(explain(status));
    }
    let counts = count_status(&status.stdout);
    let nested = nested::repositories(&program, root, &status.stdout).await;
    Ok(json!({
        "localHead": head.sha,
        "branch": head.branch,
        "rebase": head.rebase.as_ref().map(Rebase::to_json),
        "mrHeadPresent": present,
        "containsMrHead": facts.is_some_and(|(behind, _)| behind == 0),
        "aheadCount": facts.map(|(_, ahead)| ahead),
        "behindCount": facts.map(|(behind, _)| behind),
        "changedCount": counts.changed,
        "conflictCount": counts.conflicts,
        "untrackedCount": counts.untracked.saturating_sub(nested),
        "countMore": status.truncated,
    }))
}

fn tracked_clean(status: &Output) -> bool {
    status.success
        && !status.truncated
        && status_entries(&status.stdout)
            .all(|entry| entry.is_some_and(|entry| entry.starts_with(b"?? ")))
}

/// A rename or copy has a second field for its source, even if that path
/// happens to start with "?? ". An incomplete record prevents reuse.
fn status_entries(bytes: &[u8]) -> impl Iterator<Item = Option<&[u8]>> {
    let mut fields = bytes.split_inclusive(|byte| *byte == 0);
    std::iter::from_fn(move || {
        let raw = fields.next()?;
        let Some(entry) = raw.strip_suffix(&[0]) else {
            return Some(None);
        };
        if entry.len() < 4 || entry[2] != b' ' {
            return Some(None);
        }
        if (entry[..2].contains(&b'R') || entry[..2].contains(&b'C'))
            && !fields
                .next()
                .is_some_and(|source| source.len() > 1 && source.ends_with(&[0]))
        {
            return Some(None);
        }
        Some(Some(entry))
    })
}

#[derive(Debug, Default, PartialEq, Eq)]
struct StatusCounts {
    changed: usize,
    /// Those of the changed paths whose conflict is not settled.
    conflicts: usize,
    untracked: usize,
}

/// Whether a path's two status letters name an unsettled conflict.
fn unmerged(code: &[u8]) -> bool {
    code.contains(&b'U') || code == b"AA" || code == b"DD"
}

/// Changed and untracked paths, excluding incomplete records at the output limit.
fn count_status(bytes: &[u8]) -> StatusCounts {
    let mut counts = StatusCounts::default();
    for entry in status_entries(bytes).map_while(|entry| entry) {
        match &entry[..2] {
            b"??" => counts.untracked += 1,
            b"!!" => {}
            code => {
                counts.changed += 1;
                counts.conflicts += usize::from(unmerged(code));
            }
        }
    }
    counts
}

/// The files that git does not track, and those whose conflict is not settled.
#[derive(Default)]
struct Listing {
    untracked: Vec<String>,
    /// The listing was cut off: there are more untracked files.
    more: bool,
    unmerged: Vec<String>,
}

impl Listing {
    fn from_status(status: &Output) -> Option<Self> {
        let untracked = status_untracked(status)?;
        Some(Self {
            untracked: untracked
                .split(|byte| *byte == 0)
                .filter(|path| !path.is_empty())
                .map(decode_lossy)
                .collect(),
            more: false,
            unmerged: status_entries(&status.stdout)
                .flatten()
                .filter(|entry| unmerged(&entry[..2]))
                .map(|entry| decode_lossy(&entry[3..]))
                .collect(),
        })
    }

    /// From `git ls-files -z --others --unmerged`: an unmerged path is listed
    /// once for each of its versions, after `<mode> <object> <stage>` and a tab.
    fn from_files(output: &Output) -> Self {
        let mut listing = Self {
            more: output.truncated,
            ..Self::default()
        };
        let mut records: Vec<&[u8]> = output.stdout.split(|byte| *byte == 0).collect();
        // Complete output ends in a separator, a cut-off one in a partial path.
        records.pop();
        for record in records {
            let path = decode_lossy(record);
            if let Some((version, path)) = path.split_once('\t') {
                let fields: Vec<&str> = version.split(' ').collect();
                if fields.len() == 3 && valid_sha(fields[1]) {
                    if listing.unmerged.last().map(String::as_str) != Some(path) {
                        listing.unmerged.push(path.to_owned());
                    }
                    continue;
                }
            }
            // A repository or work tree inside the clone is one entry with a
            // trailing slash. Its files are not part of this clone.
            if !path.ends_with('/') {
                listing.untracked.push(path);
            }
        }
        listing
    }
}

/// Normal status can use Git's untracked cache. A trailing slash means
/// Git collapsed a directory, so fall back to ls-files for its children.
fn status_untracked(status: &Output) -> Option<Vec<u8>> {
    if !status.success || status.truncated {
        return None;
    }
    let mut paths = Vec::new();
    for entry in status_entries(&status.stdout) {
        if let Some(path) = entry?.strip_prefix(b"?? ") {
            if path.ends_with(b"/") {
                return None;
            }
            paths.extend_from_slice(path);
            paths.push(0);
        }
    }
    Some(paths)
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

// On small repositories the cost of waiting for status can outweigh
// the worktree scan. Index size is a cheap hint, never a cleanliness check.
fn large_index(root: &Path) -> bool {
    git_dir(root)
        .and_then(|dir| std::fs::metadata(dir.join("index")).ok())
        .is_some_and(|index| index.len() >= 2 * 1024 * 1024)
}

/// The folder with the index and HEAD of the work tree at `root`.
fn git_dir(root: &Path) -> Option<PathBuf> {
    let git = root.join(".git");
    if git.is_file() {
        linked_git_dir(root, &git)
    } else {
        Some(git)
    }
}

fn linked_git_dir(folder: &Path, git_file: &Path) -> Option<PathBuf> {
    let small =
        std::fs::metadata(git_file).is_ok_and(|metadata| metadata.len() <= MAX_SMALL_OUTPUT as u64);
    let text = small
        .then(|| std::fs::read_to_string(git_file).ok())
        .flatten()?;
    Some(folder.join(text.trim().strip_prefix("gitdir:")?.trim()))
}

/// The config file of the repository a `.git` file (`gitdir: <path>`) points
/// to: the clone's own config for a `git worktree`, whose git folder names the
/// clone's in `commondir`.
fn linked_git_config(folder: &Path, git_file: &Path) -> Option<PathBuf> {
    let git_dir = linked_git_dir(folder, git_file)?;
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

/// Reads the whole of `relative` (a git path with `/` separators): in the work
/// tree at `root`, or as the commit `revision` has it. Paths that leave the
/// work tree, directly or through a linked folder, are refused.
pub async fn read_file(
    root: &Path,
    relative: &str,
    revision: Option<&str>,
) -> Result<WorktreeFile, AppError> {
    let Some(revision) = revision else {
        let (root, relative) = (root.to_path_buf(), relative.to_owned());
        return tokio::task::spawn_blocking(move || {
            read_inside(&root, &std::cell::OnceCell::new(), &relative)
        })
        .await
        .map_err(|_| git_failed())?;
    };
    let output = read_revision(root, relative, revision, MAX_FILE_BYTES as usize).await?;
    if output.truncated {
        return Ok(WorktreeFile::TooLarge);
    }
    if !output.success {
        return Err(
            AppError::new("NOT_FOUND", "このコミットにはこのファイルがありません。")
                .key("native.localGit.fileNotInCommit"),
        );
    }
    Ok(decode_text(&output.stdout).map_or(WorktreeFile::Binary, WorktreeFile::Text))
}

/// A file as a commit, or a commit's parent as `<sha>^`, has it.
async fn read_revision(
    root: &Path,
    relative: &str,
    revision: &str,
    limit: usize,
) -> Result<Output, AppError> {
    if !valid_relative_path(relative) {
        return Err(path_outside());
    }
    if !valid_sha(revision.strip_suffix('^').unwrap_or(revision)) {
        return Err(
            AppError::new("INVALID_INPUT", "比較の起点のコミットが正しくありません。")
                .key("native.localGit.invalidStart"),
        );
    }
    // `cat-file` runs no filter and no textconv, so nothing configured in the clone is started.
    let object = format!("{revision}:{relative}");
    let program = resolve_program()?;
    run(&program, root, &["cat-file", "blob", &object], limit).await
}

fn read_inside(
    root: &Path,
    base: &std::cell::OnceCell<Option<PathBuf>>,
    relative: &str,
) -> Result<WorktreeFile, AppError> {
    Ok(
        match read_bytes_inside(root, base, relative, MAX_FILE_BYTES)? {
            // git records a link as the text of its target, so it is shown the same way.
            WorktreeBytes::Link(target) => WorktreeFile::Text(target),
            WorktreeBytes::TooLarge => WorktreeFile::TooLarge,
            WorktreeBytes::File(bytes) => {
                decode_text(&bytes).map_or(WorktreeFile::Binary, WorktreeFile::Text)
            }
        },
    )
}

/// The bytes of a working-tree file, read without following a symbolic link.
enum WorktreeBytes {
    Link(String),
    File(Vec<u8>),
    TooLarge,
}

fn path_outside() -> AppError {
    AppError::new(
        "INVALID_INPUT",
        "リポジトリ内のファイルを指定してください。",
    )
    .key("native.localGit.pathOutside")
}

/// Whether `relative` is a git path (with `/` separators) that stays inside a repository.
fn valid_relative_path(relative: &str) -> bool {
    !relative.is_empty()
        && relative.len() <= 4096
        && !relative
            .chars()
            .any(|c| c.is_control() || c == '\\' || c == ':')
        && !relative
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == "..")
}

/// Where a working-tree file is, checked to be inside the clone.
enum WorktreePlace {
    /// A symbolic link, by its target. It is not followed.
    Link(String),
    /// A file with its size.
    File(PathBuf, u64),
}

fn file_missing() -> AppError {
    AppError::new("NOT_FOUND", "作業ツリーにこのファイルがありません。")
        .key("native.localGit.fileMissing")
}

fn locate_inside(
    root: &Path,
    base: &std::cell::OnceCell<Option<PathBuf>>,
    relative: &str,
) -> Result<WorktreePlace, AppError> {
    if !valid_relative_path(relative) {
        return Err(path_outside());
    }
    let path = relative
        .split('/')
        .fold(root.to_path_buf(), |path, part| path.join(part));
    let metadata = std::fs::symlink_metadata(&path).map_err(|_| file_missing())?;
    let base = base
        .get_or_init(|| root.canonicalize().ok())
        .as_ref()
        .ok_or_else(file_missing)?;
    let parent = path
        .parent()
        .and_then(|parent| parent.canonicalize().ok())
        .ok_or_else(file_missing)?;
    if !parent.starts_with(base) {
        return Err(path_outside());
    }
    if metadata.file_type().is_symlink() {
        let target = std::fs::read_link(&path).map_err(|_| file_missing())?;
        return Ok(WorktreePlace::Link(
            target.to_string_lossy().replace('\\', "/"),
        ));
    }
    if !metadata.is_file() {
        return Err(file_missing());
    }
    Ok(WorktreePlace::File(path, metadata.len()))
}

fn read_bytes_inside(
    root: &Path,
    base: &std::cell::OnceCell<Option<PathBuf>>,
    relative: &str,
    limit: u64,
) -> Result<WorktreeBytes, AppError> {
    let (path, size) = match locate_inside(root, base, relative)? {
        WorktreePlace::Link(target) => return Ok(WorktreeBytes::Link(target)),
        WorktreePlace::File(path, size) => (path, size),
    };
    if size > limit {
        return Ok(WorktreeBytes::TooLarge);
    }
    let bytes = std::fs::read(&path).map_err(|_| file_missing())?;
    if bytes.len() as u64 > limit {
        return Ok(WorktreeBytes::TooLarge);
    }
    Ok(WorktreeBytes::File(bytes))
}

/// Up to `length` bytes of a working-tree file from `start` on, with the file's size, for playing
/// a video of any size. `None` for a link.
pub async fn read_worktree_part(
    root: &Path,
    relative: &str,
    start: u64,
    length: u64,
) -> Result<Option<(Vec<u8>, u64)>, AppError> {
    use std::io::{Read, Seek, SeekFrom};
    let root = root.to_path_buf();
    let relative = relative.to_owned();
    tokio::task::spawn_blocking(move || {
        let place = locate_inside(&root, &std::cell::OnceCell::new(), &relative)?;
        let WorktreePlace::File(path, size) = place else {
            return Ok(None);
        };
        let read = || {
            let mut file = std::fs::File::open(&path)?;
            file.seek(SeekFrom::Start(start))?;
            let mut bytes = Vec::new();
            file.take(length).read_to_end(&mut bytes)?;
            Ok::<_, std::io::Error>(bytes)
        };
        Ok(Some((read().map_err(|_| file_missing())?, size)))
    })
    .await
    .map_err(|_| git_failed())?
}

/// The bytes of a file for showing it as an image or a video: from the working tree, or as it was in
/// `revision`, the `comparedSha` of the local changes (a commit, or a commit's parent as `<sha>^`).
/// `None` when it is larger than `limit`, a link, or not in that commit.
pub async fn read_image_bytes(
    root: &Path,
    relative: &str,
    revision: Option<&str>,
    limit: usize,
) -> Result<Option<Vec<u8>>, AppError> {
    let Some(revision) = revision else {
        let root = root.to_path_buf();
        let relative = relative.to_owned();
        return tokio::task::spawn_blocking(move || {
            read_bytes_inside(&root, &std::cell::OnceCell::new(), &relative, limit as u64)
        })
        .await
        .map_err(|_| git_failed())?
        .map(|read| match read {
            WorktreeBytes::File(bytes) => Some(bytes),
            WorktreeBytes::Link(_) | WorktreeBytes::TooLarge => None,
        });
    };
    let output = read_revision(root, relative, revision, limit).await?;
    Ok((output.success && !output.truncated).then_some(output.stdout))
}

/// Takes the lines of a file from what is left to show, or leaves them out.
fn fit(entry: &mut Value, budget: &mut usize) {
    let size = entry["diff"].as_str().map_or(0, str::len);
    match budget.checked_sub(size) {
        Some(left) => *budget = left,
        None => leave_out_lines(entry),
    }
}

/// An untracked file as a new-file diff, in git's format; `None` for a file
/// that can no longer be read.
fn untracked_diff(
    root: &Path,
    base: &std::cell::OnceCell<Option<PathBuf>>,
    path: &str,
) -> Option<Value> {
    let file = read_inside(root, base, path).ok()?;
    let mut entry = file_entry(path, path, "", true, false, false);
    entry["untracked"] = true.into();
    match file {
        WorktreeFile::Text(text) if text.is_empty() => entry["note"] = "empty".into(),
        WorktreeFile::Text(text) => entry["diff"] = new_file_diff(&text).into(),
        without_lines => {
            if without_lines == WorktreeFile::Binary {
                entry["note"] = "binary".into();
            } else {
                entry["tooLarge"] = true.into();
            }
            // Stands for the content, which git has not named yet.
            let size = std::fs::symlink_metadata(root.join(path)).map_or(0, |file| file.len());
            let time = last_modified(root, std::slice::from_ref(&entry)).unwrap_or_default();
            entry["contentId"] = format!("{size}-{time}").into();
        }
    }
    Some(entry)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matching_heads_need_no_git_command() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let head = "a".repeat(40);
        let local = head.to_ascii_uppercase();
        let missing_program = Path::new("nonexistent-git-executable");
        let root = Path::new("nonexistent-repository");
        let facts = runtime
            .block_on(head_facts(missing_program, root, &head, Some(&local)))
            .unwrap();
        assert_eq!(facts, Some((0, 0)));
        let unborn = runtime
            .block_on(head_facts(missing_program, root, &head, None))
            .unwrap();
        assert_eq!(unborn, None);
    }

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
            .block_on(local_changes(
                &Default::default(),
                &HeadRead::default(),
                &root,
                &head,
                None,
                LocalScope::All,
                None,
            ))
            .unwrap();
        // The second commit as the MR head, and the first commit as the start of a range.
        let from_head = runtime
            .block_on(local_changes(
                &Default::default(),
                &HeadRead::default(),
                &root,
                &second,
                None,
                LocalScope::All,
                None,
            ))
            .unwrap();
        let from_first = runtime
            .block_on(local_changes(
                &Default::default(),
                &HeadRead::default(),
                &root,
                &second,
                Some(&head),
                LocalScope::All,
                None,
            ))
            .unwrap();
        let missing = runtime.block_on(local_changes(
            &Default::default(),
            &HeadRead::default(),
            &root,
            &"0".repeat(40),
            None,
            LocalScope::All,
            None,
        ));
        let start_missing = runtime.block_on(local_changes(
            &Default::default(),
            &HeadRead::default(),
            &root,
            &head,
            Some(&"0".repeat(40)),
            LocalScope::All,
            None,
        ));
        let uncommitted = runtime
            .block_on(local_changes(
                &Default::default(),
                &HeadRead::default(),
                &root,
                &head,
                None,
                LocalScope::Uncommitted,
                None,
            ))
            .unwrap();
        let one_commit = runtime
            .block_on(local_changes(
                &Default::default(),
                &HeadRead::default(),
                &root,
                &head,
                None,
                LocalScope::Commit(&second),
                None,
            ))
            .unwrap();
        // The MR head itself is not a local commit.
        let not_local = runtime.block_on(local_changes(
            &Default::default(),
            &HeadRead::default(),
            &root,
            &head,
            None,
            LocalScope::Commit(&head),
            None,
        ));
        let status = runtime
            .block_on(local_status(&HeadRead::default(), &root, &head))
            .unwrap();
        let other = git(&["commit-tree", "HEAD^{tree}", "-p", &head, "-m", "other"]);
        let divergent = runtime
            .block_on(local_status(&HeadRead::default(), &root, other.trim()))
            .unwrap();
        assert_eq!(divergent["mrHeadPresent"], true);
        assert_eq!(divergent["containsMrHead"], false);
        assert_eq!(divergent["aheadCount"], 1);
        let status_missing = runtime
            .block_on(local_status(&HeadRead::default(), &root, &"0".repeat(40)))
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
        assert_eq!(from_head["localHead"], second.as_str());
        assert_eq!(from_head["containsMrHead"], true);
        assert_eq!(from_head["aheadCount"], 0);
        assert_eq!(from_head["localCommits"], json!([]));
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
        let read = |path: &str| read_inside(&root, &std::cell::OnceCell::new(), path);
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
    fn saved_patch_is_bound_to_the_worktree_and_both_commits_and_expires() {
        let cache = PatchCache::default();
        let root = Path::new("worktree");
        let saved = SavedPatch {
            #[cfg(windows)]
            reserved_headers: false,
            root: root.to_owned(),
            base: "base".into(),
            target: "head".into(),
            created: Instant::now(),
            settings: vec![],
            bytes: 0,
            files: vec![],
        };
        *cache.0.lock().unwrap() = Some(Arc::new(saved));
        assert!(cache.find(root, "base", "head").is_some());
        assert!(cache.find(root, "other", "head").is_none());
        assert!(cache.find(root, "base", "next").is_none());
        assert!(cache.find(Path::new("other"), "base", "head").is_none());
        Arc::get_mut(cache.0.lock().unwrap().as_mut().unwrap())
            .unwrap()
            .created -= Duration::from_secs(121);
        assert!(cache.find(root, "base", "head").is_none());
        assert!(cache.0.lock().unwrap().is_none());
    }

    #[test]
    fn index_size_is_checked_in_the_selected_worktree() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let main = root.join(".git");
        let linked = root.join("linked");
        let info = main.join("worktrees/linked");
        std::fs::create_dir_all(&info).unwrap();
        std::fs::create_dir(&linked).unwrap();
        std::fs::write(linked.join(".git"), "gitdir: ../.git/worktrees/linked\n").unwrap();
        std::fs::write(main.join("index"), b"small").unwrap();
        std::fs::File::create(info.join("index"))
            .unwrap()
            .set_len(2 * 1024 * 1024)
            .unwrap();
        assert!(!large_index(&root));
        assert!(large_index(&linked));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn status_counts_skip_rename_sources_and_cut_off_entries() {
        let counts = |bytes: &[u8]| {
            let counts = count_status(bytes);
            (counts.changed, counts.conflicts, counts.untracked)
        };
        let listing = b" M a.txt\0R  new.txt\0old.txt\0?? b.txt\0?? dir/\0!! ignored\0";
        assert_eq!(counts(listing), (2, 0, 2));
        assert_eq!(counts(b" M a.txt\0?? par"), (1, 0, 0));
        assert_eq!(counts(b"?? complete\0"), (0, 0, 1));
        assert_eq!(counts(b"R  new\0old"), (0, 0, 0));
        assert_eq!(counts(b""), (0, 0, 0));
        assert_eq!(counts(b"UU a\0DU b\0AA c\0DD d\0A  e\0"), (5, 4, 0));
    }

    #[test]
    fn file_listings_tell_conflicts_and_nested_repositories_from_untracked_files() {
        let id = "a".repeat(40);
        let mut stdout = "new.txt\0nested/\0".to_owned();
        for stage in 1..=3 {
            stdout.push_str(&format!("100644 {id} {stage}\tb c.txt\0"));
        }
        let output = |stdout: &str, truncated| Output {
            stdout: stdout.as_bytes().to_vec(),
            success: true,
            truncated,
            stderr: String::new(),
        };
        let listing = Listing::from_files(&output(&stdout, false));
        assert_eq!(listing.untracked, ["new.txt"]);
        assert_eq!(listing.unmerged, ["b c.txt"]);
        assert!(!listing.more);
        // The partial path at the end of a cut-off listing is not read.
        let cut = Listing::from_files(&output("a.txt\0b.t", true));
        assert_eq!(cut.untracked, ["a.txt"]);
        assert!(cut.more);
    }

    #[test]
    fn status_untracked_uses_only_complete_file_records() {
        let output = |bytes: &[u8]| Output {
            stdout: bytes.to_vec(),
            success: true,
            truncated: false,
            stderr: String::new(),
        };
        let status_untracked = |bytes: &[u8]| super::status_untracked(&output(bytes));
        assert!(tracked_clean(&output(b"")));
        assert!(tracked_clean(&output(b"?? file\0")));
        assert!(tracked_clean(&output(b"?? dir/\0")));
        for bytes in [
            b" M a\0".as_slice(),
            b"M  b\0",
            b"?? cut",
            b"UU a\0",
            b"R  new\0old\0",
        ] {
            assert!(!tracked_clean(&output(bytes)));
        }
        for status in [
            Output {
                success: false,
                ..output(b"")
            },
            Output {
                truncated: true,
                ..output(b"?? file\0")
            },
        ] {
            assert!(!tracked_clean(&status));
            assert!(super::status_untracked(&status).is_none());
        }
        assert_eq!(status_untracked(b""), Some(Vec::new()));
        let listing = b"R  new\0?? old\0 C copy\0?? dir/\0?? a\nfile\0?? b\0";
        assert_eq!(count_status(listing).untracked, 2);
        assert_eq!(status_untracked(listing), Some(b"a\nfile\0b\0".to_vec()));
        assert_eq!(status_untracked(b"?? dir/\0"), None);
        assert_eq!(status_untracked(b"?? file"), None);
        assert_eq!(status_untracked(b"R  new\0"), None);
        assert_eq!(status_untracked(b"bad\0"), None);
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

    #[tokio::test]
    async fn reads_an_image_from_the_work_tree_and_from_before_the_changes() {
        let root =
            std::env::temp_dir().join(format!("gitlab-desktop-image-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("img")).unwrap();
        let git = |args: &[&str]| {
            let output = std::process::Command::new("git")
                .arg("-C")
                .arg(&root)
                .args(["-c", "user.name=t", "-c", "user.email=t@example.test"])
                .args(["-c", "core.autocrlf=false", "-c", "commit.gpgsign=false"])
                .args(args)
                .output()
                .unwrap();
            assert!(output.status.success(), "{args:?}");
            String::from_utf8(output.stdout).unwrap().trim().to_owned()
        };
        git(&["init", "-q"]);
        std::fs::write(root.join("img/a.gif"), b"GIF89a\0old").unwrap();
        git(&["add", "."]);
        git(&["commit", "-q", "-m", "first"]);
        let first = git(&["rev-parse", "HEAD"]);
        std::fs::write(root.join("img/a.gif"), b"GIF89a\0new").unwrap();
        git(&["commit", "-q", "-am", "second"]);
        let parent = format!("{}^", git(&["rev-parse", "HEAD"]));
        std::fs::write(root.join("img/a.gif"), b"GIF89a\0now").unwrap();

        let read = async |path: &str, revision: Option<&str>, limit: usize| {
            read_image_bytes(&root, path, revision, limit).await
        };
        let bytes = |text: &[u8]| Some(text.to_vec());
        assert_eq!(
            read("img/a.gif", None, 100).await.unwrap(),
            bytes(b"GIF89a\0now")
        );
        assert_eq!(
            read("img/a.gif", Some(&first), 100).await.unwrap(),
            bytes(b"GIF89a\0old")
        );
        assert_eq!(
            read("img/a.gif", Some(&parent), 100).await.unwrap(),
            bytes(b"GIF89a\0old")
        );
        // A part of the working tree's file, with the size of all of it.
        let part = |path: &'static str, start, length| {
            let root = root.clone();
            async move { read_worktree_part(&root, path, start, length).await }
        };
        assert_eq!(
            part("img/a.gif", 7, 100).await.unwrap(),
            Some((b"now".to_vec(), 10))
        );
        assert_eq!(
            part("img/a.gif", 0, 3).await.unwrap(),
            Some((b"GIF".to_vec(), 10))
        );
        assert!(part("../a.gif", 0, 3).await.is_err());
        // Too large, or not in that commit.
        assert_eq!(read("img/a.gif", None, 5).await.unwrap(), None);
        assert_eq!(read("img/a.gif", Some(&first), 5).await.unwrap(), None);
        assert_eq!(read("img/b.gif", Some(&first), 100).await.unwrap(), None);
        for (path, revision) in [
            ("../a.gif", None),
            ("../a.gif", Some(first.as_str())),
            ("img/a.gif", Some("HEAD")),
            ("img/a.gif", Some("--help")),
            ("img/a.gif", Some("")),
        ] {
            assert!(
                read(path, revision, 100).await.is_err(),
                "{path} {revision:?}"
            );
        }
        std::fs::remove_dir_all(&root).unwrap();
    }
}
