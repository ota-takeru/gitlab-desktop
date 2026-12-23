//! Reads of real, throwaway repositories in the states local work leaves them
//! in: moved files, other encodings, huge files, a rebase, a nested clone.
use super::*;
use std::process::Command as StdCommand;

struct Repo {
    program: PathBuf,
    root: PathBuf,
}

impl Drop for Repo {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

impl Repo {
    /// None when no git is installed.
    fn new() -> Option<Self> {
        let program = resolve_program().ok()?;
        let root =
            std::env::temp_dir().join(format!("gitlab-desktop-work-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let repo = Self { program, root };
        repo.git(&["init", "-q", "-b", "feature"]);
        repo.git(&["config", "core.autocrlf", "false"]);
        Some(repo)
    }

    fn output_in(&self, folder: &Path, args: &[&str]) -> std::process::Output {
        StdCommand::new(&self.program)
            .arg("-C")
            .arg(folder)
            .args(["-c", "user.name=t", "-c", "user.email=t@example.com"])
            .args(["-c", "commit.gpgsign=false", "-c", "core.editor=true"])
            .args([
                "-c",
                "core.autocrlf=false",
                "-c",
                "advice.addEmbeddedRepo=false",
            ])
            .args(args)
            .output()
            .unwrap()
    }

    fn git_in(&self, folder: &Path, args: &[&str]) -> String {
        let output = self.output_in(folder, args);
        assert!(
            output.status.success(),
            "{args:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8(output.stdout).unwrap().trim().to_owned()
    }

    fn git(&self, args: &[&str]) -> String {
        self.git_in(&self.root, args)
    }

    fn write(&self, path: &str, bytes: impl AsRef<[u8]>) {
        let path = self.root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, bytes).unwrap();
    }

    fn remove(&self, path: &str) {
        std::fs::remove_file(self.root.join(path)).unwrap();
    }

    /// Commits everything in the work tree and names the commit.
    fn commit(&self, message: &str) -> String {
        self.git(&["add", "-A"]);
        self.git(&["commit", "-q", "--allow-empty", "-m", message]);
        self.git(&["rev-parse", "HEAD"])
    }

    async fn read(&self, head: &str, scope: LocalScope<'_>) -> Value {
        local_changes(
            &Default::default(),
            &HeadRead::default(),
            &self.root,
            head,
            None,
            scope,
            None,
        )
        .await
        .unwrap()
    }

    async fn status(&self, head: &str) -> Value {
        local_status(&HeadRead::default(), &self.root, head)
            .await
            .unwrap()
    }

    fn objects(&self) -> usize {
        fn count(folder: &Path) -> usize {
            std::fs::read_dir(folder)
                .unwrap()
                .map(|entry| entry.unwrap())
                .map(|entry| {
                    if entry.file_type().unwrap().is_dir() {
                        count(&entry.path())
                    } else {
                        1
                    }
                })
                .sum()
        }
        count(&self.root.join(".git/objects"))
    }
}

fn paths(changes: &Value) -> Vec<&str> {
    changes["diffs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|diff| diff["newPath"].as_str().unwrap())
        .collect()
}

fn entry<'a>(changes: &'a Value, path: &str) -> &'a Value {
    changes["diffs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|diff| diff["newPath"] == path)
        .unwrap_or_else(|| panic!("{path} is not in {:?}", paths(changes)))
}

fn numbered(count: usize) -> String {
    (1..=count)
        .map(|line| format!("line {line} of the file\n"))
        .collect()
}

#[tokio::test]
async fn an_uncommitted_move_is_read_as_a_rename() {
    let Some(repo) = Repo::new() else { return };
    let text = numbered(40);
    repo.write("src/old.txt", &text);
    repo.write("src/顧客 一覧.txt", text.replace("file", "list"));
    repo.write("gone.txt", "nothing like it\n");
    let head = repo.commit("first");
    std::fs::create_dir_all(repo.root.join("new")).unwrap();
    repo.remove("src/old.txt");
    repo.write("new/moved.txt", text.replace("line 3 ", "line three "));
    repo.remove("src/顧客 一覧.txt");
    repo.write("new/顧客 一覧.txt", text.replace("file", "list"));
    repo.remove("gone.txt");
    repo.write("fresh.txt", "fresh\n");
    let index = std::fs::read(repo.root.join(".git/index")).unwrap();
    let objects = repo.objects();
    for scope in [LocalScope::All, LocalScope::Uncommitted] {
        let changes = repo.read(&head, scope).await;
        assert_eq!(
            paths(&changes),
            [
                "fresh.txt",
                "gone.txt",
                "new/moved.txt",
                "new/顧客 一覧.txt"
            ]
        );
        let moved = entry(&changes, "new/moved.txt");
        assert_eq!(moved["oldPath"], "src/old.txt");
        assert_eq!(moved["renamedFile"], true);
        assert_eq!(moved["newFile"], false);
        assert!(moved.get("untracked").is_none());
        let diff = moved["diff"].as_str().unwrap();
        assert!(diff.contains("-line 3 of the file\n+line three of the file\n"));
        assert!(!diff.contains("line 20 "), "{diff}");
        let exact = entry(&changes, "new/顧客 一覧.txt");
        assert_eq!(exact["oldPath"], "src/顧客 一覧.txt");
        assert_eq!(exact["renamedFile"], true);
        assert_eq!(exact["diff"], "");
        assert_eq!(entry(&changes, "gone.txt")["deletedFile"], true);
        assert_eq!(entry(&changes, "fresh.txt")["untracked"], true);
        // Every untracked file is shown, two of them as moves.
        assert_eq!(changes["untrackedCount"], 3);
        assert_eq!(changes["untrackedIncluded"], 3);
    }
    // Reading leaves the repository as it was.
    assert_eq!(std::fs::read(repo.root.join(".git/index")).unwrap(), index);
    assert_eq!(repo.objects(), objects);
}

#[tokio::test]
async fn one_huge_file_does_not_hide_the_files_after_it() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.txt", "a\n");
    repo.write("huge.txt", "small\n");
    repo.write("z.txt", "z\n");
    let head = repo.commit("first");
    repo.write("a.txt", "a\nchanged\n");
    repo.write(
        "huge.txt",
        "0123456789abcde\n".repeat(MAX_DIFF_BYTES / 16 + 1),
    );
    repo.write("z.txt", "z\nchanged\n");
    repo.write("zz-new.txt", "new\n");
    let changes = repo.read(&head, LocalScope::All).await;
    assert_eq!(
        paths(&changes),
        ["a.txt", "huge.txt", "z.txt", "zz-new.txt"]
    );
    assert_eq!(entry(&changes, "huge.txt")["tooLarge"], true);
    assert_eq!(entry(&changes, "huge.txt")["diff"], "");
    assert_eq!(
        entry(&changes, "z.txt")["diff"],
        "@@ -1 +1,2 @@\n z\n+changed\n"
    );
    assert_eq!(entry(&changes, "zz-new.txt")["untracked"], true);
    assert_eq!(changes["truncated"], false);
}

#[tokio::test]
async fn an_amended_commit_reports_both_sides_of_the_history() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.txt", "a\n");
    repo.commit("first");
    repo.write("a.txt", "a\nb\n");
    let head = repo.commit("second");
    repo.git(&["commit", "-q", "--amend", "-m", "second, amended"]);
    let status = repo.status(&head).await;
    assert_eq!(status["containsMrHead"], false);
    assert_eq!(status["aheadCount"], 1);
    assert_eq!(status["behindCount"], 1);
    let changes = repo.read(&head, LocalScope::All).await;
    assert_eq!(changes["aheadCount"], 1);
    assert_eq!(changes["behindCount"], 1);
    // Only behind: a pull brings it up to date.
    repo.git(&["reset", "-q", "--hard", &format!("{head}^")]);
    let status = repo.status(&head).await;
    assert_eq!(status["aheadCount"], 0);
    assert_eq!(status["behindCount"], 1);
}

#[tokio::test]
async fn nested_repositories_are_not_counted_as_untracked_files() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.txt", "a\n");
    let head = repo.commit("first");
    repo.git(&[
        "worktree",
        "add",
        "-q",
        ".claude/worktrees/one",
        "-b",
        "one",
    ]);
    let nested = repo.root.join("nested");
    std::fs::create_dir(&nested).unwrap();
    repo.git_in(&nested, &["init", "-q"]);
    std::fs::write(nested.join("b.txt"), "b\n").unwrap();
    repo.write("memo.txt", "memo\n");
    let changes = repo.read(&head, LocalScope::All).await;
    assert_eq!(paths(&changes), ["memo.txt"]);
    assert_eq!(changes["untrackedCount"], 1);
    assert_eq!(changes["untrackedIncluded"], 1);
    assert_eq!(changes["untrackedMore"], false);
    assert_eq!(repo.status(&head).await["untrackedCount"], 1);
    // A folder with a file of its own beside a work tree still counts.
    repo.write(".claude/notes.txt", "notes\n");
    assert_eq!(repo.status(&head).await["untrackedCount"], 2);
}

#[tokio::test]
async fn stopping_a_read_stops_everything_git_started() {
    let Some(repo) = Repo::new() else { return };
    // An alias makes git start a shell, as the launcher `cmd\git.exe` starts the git that does the work.
    let alias = "alias.wait=!echo > started; sleep 2; echo > late";
    let args = ["-c", alias, "wait"];
    let started = repo.root.join("started");
    let read = run(&repo.program, &repo.root, &args, MAX_SMALL_OUTPUT);
    tokio::select! {
        _ = read => panic!("the command ended before it was stopped"),
        _ = async {
            while !started.exists() {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        } => {}
    }
    tokio::time::sleep(Duration::from_millis(3_000)).await;
    assert!(!repo.root.join("late").exists());
}

#[tokio::test]
async fn settings_that_change_the_output_do_not_break_the_reads() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.txt", "a\n\nb\n");
    let sub = repo.root.join("sub");
    std::fs::create_dir(&sub).unwrap();
    repo.git_in(&sub, &["init", "-q"]);
    std::fs::write(sub.join("s.txt"), "s\n").unwrap();
    repo.git_in(&sub, &["add", "."]);
    repo.git_in(&sub, &["commit", "-q", "-m", "sub"]);
    let head = repo.commit("first");
    // A signed commit, whose signature a stand-in for gpg comments on.
    let object = repo.root.join(".git/signed");
    let tree = repo.git(&["rev-parse", "HEAD^{tree}"]);
    std::fs::write(&object, format!("tree {tree}\nparent {head}\nauthor t <t@example.com> 1700000000 +0000\ncommitter t <t@example.com> 1700000000 +0000\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n iQ\n -----END PGP SIGNATURE-----\n\nsigned\n")).unwrap();
    let signed = repo.git(&["hash-object", "-t", "commit", "-w", ".git/signed"]);
    repo.git(&["reset", "-q", "--hard", &signed]);
    let gpg = repo.root.join(".git/fake-gpg");
    std::fs::write(&gpg, "#!/bin/sh\necho 'gpg: a comment' >&2\nexit 1\n").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&gpg, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    let gpg = gpg.to_string_lossy().replace('\\', "/");
    for (name, value) in [
        ("gpg.program", gpg.as_str()),
        ("log.showSignature", "true"),
        ("diff.submodule", "log"),
        ("diff.suppressBlankEmpty", "true"),
    ] {
        repo.git(&["config", name, value]);
    }
    repo.write("a.txt", "a\n\nB\n");
    repo.git_in(&sub, &["commit", "-q", "--allow-empty", "-m", "next"]);
    let changes = repo.read(&head, LocalScope::All).await;
    assert_eq!(changes["localHead"], signed.as_str());
    assert_eq!(changes["localCommits"][0]["sha"], signed.as_str());
    assert_eq!(paths(&changes), ["a.txt", "sub"]);
    assert_eq!(
        entry(&changes, "a.txt")["diff"],
        "@@ -1,3 +1,3 @@\n a\n \n-b\n+B\n"
    );
    assert!(entry(&changes, "sub")["diff"]
        .as_str()
        .unwrap()
        .contains("+Subproject commit "));
}

fn utf16(text: &str) -> Vec<u8> {
    let mut bytes = vec![0xff, 0xfe];
    bytes.extend(text.encode_utf16().flat_map(u16::to_le_bytes));
    bytes
}

#[tokio::test]
async fn a_file_without_lines_says_why_and_utf16_text_is_read() {
    let Some(repo) = Repo::new() else { return };
    repo.write("binary.bin", [0u8, 1, 2]);
    repo.write("eol.txt", "one\ntwo\n");
    repo.write("mode.sh", "echo\n");
    repo.write("moved.txt", numbered(5));
    repo.write("query.sql", utf16("SELECT 1\r\n-- 顧客\r\nGO\r\n"));
    repo.write("to-utf8.sql", utf16("SELECT 2\n"));
    let head = repo.commit("first");
    repo.write("binary.bin", [0u8, 1, 3]);
    repo.write("empty.txt", "");
    repo.write("eol.txt", "one\r\ntwo\r\n");
    repo.git(&["mv", "moved.txt", "there.txt"]);
    repo.write("query.sql", utf16("SELECT 1\r\n-- 取引先\r\nGO\r\n"));
    repo.write("to-utf8.sql", "SELECT 2\n");
    repo.write("new.sql", utf16("SELECT 3\n"));
    repo.write("new.bin", [0u8, 9]);
    repo.git(&["update-index", "--chmod=+x", "mode.sh"]);
    let changes = repo.read(&head, LocalScope::All).await;
    let check = |changes: &Value, untracked: bool| {
        let note = |path: &str| entry(changes, path)["note"].clone();
        assert_eq!(note("binary.bin"), "binary");
        assert_eq!(note("mode.sh"), "mode");
        assert_eq!(note("there.txt"), "moved");
        assert_eq!(note("empty.txt"), "empty");
        assert_eq!(note("eol.txt"), "lineEndings");
        assert_eq!(note("new.bin"), "binary");
        assert_eq!(note("to-utf8.sql"), "encoding");
        let query = entry(changes, "query.sql");
        assert_eq!(
            query["diff"],
            "@@ -1,3 +1,3 @@\n SELECT 1\r\n--- 顧客\r\n+-- 取引先\r\n GO\r\n"
        );
        assert!(query.get("note").is_none());
        assert_eq!(
            entry(changes, "new.sql")["diff"],
            "@@ -0,0 +1 @@\n+SELECT 3\n"
        );
        assert_eq!(entry(changes, "new.sql")["untracked"] == true, untracked);
        // What stands for a file without lines changes with its content.
        assert!(entry(changes, "binary.bin")["contentId"].is_string());
        assert!(entry(changes, "new.bin")["contentId"].is_string());
    };
    check(&changes, true);
    let before = entry(&changes, "binary.bin")["contentId"].clone();
    repo.write("binary.bin", [0u8, 1, 4]);
    let again = repo.read(&head, LocalScope::All).await;
    assert_ne!(entry(&again, "binary.bin")["contentId"], before);
    // The same for a commit, whose files are read from the repository. `add -A`
    // would take the mode of the work tree back on a file system that has none.
    repo.git(&["add", "."]);
    repo.git(&["update-index", "--chmod=+x", "mode.sh"]);
    repo.git(&["commit", "-q", "-m", "second"]);
    let commit = repo.git(&["rev-parse", "HEAD"]);
    repo.write("query.sql", "later\n");
    check(&repo.read(&head, LocalScope::Commit(&commit)).await, false);
}

#[tokio::test]
async fn a_rebase_in_progress_and_its_conflicts_are_reported() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.txt", "a\n");
    repo.write("b.txt", "one\ntwo\nthree\n");
    repo.commit("first");
    repo.git(&["branch", "main"]);
    repo.write("b.txt", "one\nfeature\nthree\n");
    repo.commit("on the feature");
    repo.write("a.txt", "a\nmore\n");
    let head = repo.commit("more");
    repo.git(&["checkout", "-q", "main"]);
    repo.write("b.txt", "one\nmain\nthree\n");
    repo.commit("on main");
    repo.git(&["checkout", "-q", "feature"]);
    assert!(!repo
        .output_in(&repo.root, &["rebase", "-q", "main"])
        .status
        .success());
    let changes = repo.read(&head, LocalScope::All).await;
    assert_eq!(changes["branch"], "feature");
    assert_eq!(changes["rebase"], json!({ "step": 1, "total": 2 }));
    assert_eq!(entry(&changes, "b.txt")["conflicted"], true);
    assert!(entry(&changes, "a.txt").get("conflicted").is_none());
    let status = repo.status(&head).await;
    assert_eq!(status["branch"], "feature");
    assert_eq!(status["rebase"], json!({ "step": 1, "total": 2 }));
    assert_eq!(status["conflictCount"], 1);
    // The work tree being rebased is still the one of the branch.
    let found = worktree_for_branch(&repo.root, "feature").await.unwrap();
    assert_eq!(
        found.and_then(|path| path.canonicalize().ok()),
        repo.root.canonicalize().ok()
    );
    repo.git(&["rebase", "--abort"]);
    let changes = repo.read(&head, LocalScope::All).await;
    assert_eq!(changes["rebase"], Value::Null);
    assert_eq!(repo.status(&head).await["conflictCount"], 0);
}

#[tokio::test]
async fn a_conflict_over_a_deleted_file_is_listed() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.txt", "a\n");
    repo.write("b.txt", "one\n");
    repo.commit("first");
    repo.git(&["branch", "main"]);
    repo.git(&["rm", "-q", "b.txt"]);
    let head = repo.commit("delete");
    repo.git(&["checkout", "-q", "main"]);
    repo.write("b.txt", "two\n");
    repo.commit("change");
    repo.git(&["checkout", "-q", "feature"]);
    assert!(!repo
        .output_in(&repo.root, &["merge", "-q", "main"])
        .status
        .success());
    let changes = repo.read(&head, LocalScope::All).await;
    let conflict = entry(&changes, "b.txt");
    assert_eq!(conflict["conflicted"], true);
    assert_eq!(conflict["diff"], "@@ -0,0 +1 @@\n+two\n");
}

#[tokio::test]
async fn a_whole_file_is_read_as_a_commit_has_it() {
    let Some(repo) = Repo::new() else { return };
    repo.write("a.sql", utf16("SELECT 1\n"));
    repo.write("b.bin", [0u8, 1]);
    repo.write("large.txt", vec![b'a'; MAX_FILE_BYTES as usize + 1]);
    let commit = repo.commit("first");
    repo.write("a.sql", "SELECT 2\n");
    let read = |path: &'static str, revision: Option<String>| {
        let root = repo.root.clone();
        async move { read_file(&root, path, revision.as_deref()).await }
    };
    let text = |text: &str| WorktreeFile::Text(text.to_owned());
    let at = Some(commit.clone());
    assert_eq!(read("a.sql", None).await.unwrap(), text("SELECT 2\n"));
    assert_eq!(read("a.sql", at.clone()).await.unwrap(), text("SELECT 1\n"));
    assert_eq!(
        read("b.bin", at.clone()).await.unwrap(),
        WorktreeFile::Binary
    );
    assert_eq!(
        read("large.txt", at.clone()).await.unwrap(),
        WorktreeFile::TooLarge
    );
    assert_eq!(
        read("none.txt", at.clone()).await.unwrap_err().code,
        "NOT_FOUND"
    );
    for (path, revision) in [("../a.sql", at), ("a.sql", Some("HEAD".to_owned()))] {
        assert_eq!(
            read(path, revision).await.unwrap_err().code,
            "INVALID_INPUT"
        );
    }
}
