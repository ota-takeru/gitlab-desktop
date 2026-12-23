//! A rebase that is under way. It detaches HEAD and keeps the branch it will
//! move in files of the work tree's git folder.
use super::*;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Rebase {
    /// The branch being rebased; None when it was started from a detached HEAD.
    pub(super) branch: Option<String>,
    step: Option<u64>,
    total: Option<u64>,
}

impl Rebase {
    /// The rebase the work tree at `root` is in the middle of.
    pub(super) fn of(root: &Path) -> Option<Self> {
        let git = git_dir(root)?;
        // The merge backend, and the apply backend; `git am` uses the second folder without a branch name.
        [
            ("rebase-merge", "msgnum", "end"),
            ("rebase-apply", "next", "last"),
        ]
        .into_iter()
        .find_map(|(folder, step, total)| {
            let read = |name: &str| {
                let path = git.join(folder).join(name);
                let small = std::fs::metadata(&path)
                    .is_ok_and(|metadata| metadata.len() <= MAX_SMALL_OUTPUT as u64);
                small.then(|| std::fs::read_to_string(path).ok()).flatten()
            };
            let head = read("head-name")?;
            let number = |name: &str| read(name)?.trim().parse().ok();
            Some(Self {
                branch: head.trim().strip_prefix("refs/heads/").map(str::to_owned),
                step: number(step),
                total: number(total),
            })
        })
    }

    pub(super) fn to_json(&self) -> Value {
        json!({ "step": self.step, "total": self.total })
    }
}
