use super::*;
use std::path::PathBuf;
use std::process::Command as StdCommand;

fn raw_candidates() -> String {
    let mut raw = String::new();
    let sha = "a".repeat(40);
    let zero = "0".repeat(40);
    for i in 0..MIN_GROUP {
        raw.push_str(&format!(":100644 000000 {sha} {zero} D\0old-{i}\0"));
        raw.push_str(&format!(":000000 100644 {zero} {sha} A\0new-{i}\0"));
    }
    raw
}

#[test]
fn candidate_groups_require_distinct_names_and_objects() {
    assert!(candidates(b"").is_none());
    assert!(candidates(b"invalid\0").is_none());
    let raw = raw_candidates();
    let group = candidates(raw.as_bytes()).unwrap();
    assert_eq!((group.old.len(), group.new.len()), (MIN_GROUP, MIN_GROUP));
    assert!(candidates(raw.replace("new-0\0", "old-0\0").as_bytes()).is_none());
    assert!(candidates(raw.replace("new-0\0", "old-0/nested\0").as_bytes()).is_none());
    assert!(candidates(raw.replace(":100644", ":120000").as_bytes()).is_none());
    assert!(candidates(raw.trim_end_matches('\0').as_bytes()).is_none());
    let sha = "a".repeat(40);
    let exact = format!(":100644 100644 {sha} {sha} R100\0before\0after\0");
    assert!(candidates(format!("{raw}{exact}").as_bytes()).is_none());
}

#[test]
fn preview_only_includes_modified_paths() {
    let raw = format!(
        "{}:100644 100644 {} {} M\0src/changed.rs\0",
        raw_candidates(),
        "a".repeat(40),
        "b".repeat(40)
    );
    assert_eq!(
        candidates(raw.as_bytes()).unwrap().modified,
        ["src/changed.rs"]
    );
}

#[test]
fn repeated_binary_spans_preserve_counts_above_u16() {
    // End spans with LF so the repeated A and B runs hash to different bins.
    let span = |byte| [vec![byte; 63], vec![b'\n']].concat();
    let old = Signature::binary(&span(b'A').repeat(4096));
    let mut data = span(b'A').repeat(3072);
    data.extend(span(b'B').repeat(1024));
    let new = Signature::binary(&data);
    assert_eq!(
        binary_renames::matches(&[old], &[0], &[new]),
        vec![Some((0, 75))]
    );
}

#[test]
fn similarity_includes_half_and_counts_lf_and_the_final_span() {
    // Runs of a single repeated byte can have identical Git span values.
    // Use distinct LF-terminated spans and check each threshold separately.
    let span = |byte| [vec![byte; 63], vec![b'\n']].concat();
    let old = Signature::binary(&[span(b'A'), span(b'B')].concat());
    let half = Signature::binary(&[span(b'A'), span(b'C')].concat());
    let below = Signature::binary(&[span(b'A'), span(b'C'), vec![b'x']].concat());
    assert_eq!(
        binary_renames::matches(std::slice::from_ref(&old), &[0], &[half]),
        vec![Some((0, 50))]
    );
    assert_eq!(binary_renames::matches(&[old], &[0], &[below]), vec![None]);

    let old = Signature::binary(b"\0a\n\0b");
    let reordered = Signature::binary(b"\0b\0a\n");
    let same = Signature::binary(b"\0a\n\0b");
    assert_eq!(
        binary_renames::matches(&[old], &[0], &[reordered, same]),
        vec![None, Some((0, 100))]
    );
    let old = Signature::binary(b"\0a\n\0b\n\0tail");
    let reordered = Signature::binary(b"\0b\n\0a\n\0tail");
    assert_eq!(
        binary_renames::matches(&[old], &[0], &[reordered]),
        vec![Some((0, 100))]
    );
}

#[test]
fn ties_keep_four_slots_in_git_order() {
    let old: Vec<_> = (0..5).map(|_| Signature::binary(b"\0same")).collect();
    let new: Vec<_> = (0..5).map(|_| Signature::binary(b"\0same")).collect();
    assert_eq!(
        binary_renames::matches(&old, &[0, 1, 2, 3, 4], &new),
        vec![
            Some((0, 100)),
            Some((1, 100)),
            Some((2, 100)),
            Some((3, 100)),
            None
        ]
    );
    assert_eq!(
        binary_renames::matches(&old, &[2, 5, 6, 7, 8], &new),
        vec![
            Some((1, 100)),
            Some((2, 100)),
            Some((0, 100)),
            Some((3, 100)),
            None
        ]
    );
}

struct TempRepo(PathBuf);

impl Drop for TempRepo {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn git(root: &Path, args: &[&str]) -> String {
    let output = StdCommand::new("git")
        .current_dir(root)
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env_remove("GIT_CONFIG_COUNT")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", root.join("no-global-config"))
        .env("GIT_ATTR_NOSYSTEM", "1")
        .args([
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.invalid",
        ])
        .args([
            "-c",
            "core.autocrlf=false",
            "-c",
            "core.hooksPath=nonexistent-hooks",
        ])
        .args(args)
        .output()
        .unwrap();
    assert!(output.status.success(), "git {args:?} failed");
    String::from_utf8(output.stdout).unwrap()
}

fn binary_data(mut seed: u32) -> Vec<u8> {
    let mut bytes = vec![0; 8192];
    for byte in &mut bytes[1..] {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        *byte = seed as u8;
    }
    bytes
}

#[tokio::test]
async fn load_reads_each_blob_in_a_batch() {
    let Ok(program) = resolve_program() else {
        return;
    };
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&root).unwrap();
    let _repo = TempRepo(root.clone());
    git(&root, &["init", "--template="]);
    let blobs = [
        b"\n".to_vec(),
        binary_data(7),
        b"\0ab".to_vec(),
        b"\0ab\n".to_vec(),
        Vec::new(),
        binary_data(9)[..513].to_vec(),
        b"\0x".to_vec(),
    ];
    let files: Vec<_> = blobs
        .iter()
        .enumerate()
        .map(|(position, data)| {
            std::fs::write(root.join("blob"), data).unwrap();
            let oid = git(&root, &["hash-object", "-w", "--no-filters", "blob"])
                .trim()
                .to_owned();
            File {
                oid,
                path: "blob".into(),
                size: data.len(),
                position,
            }
        })
        .collect();
    let loaded = load(&program, &root, &files).await.unwrap();
    assert_eq!(loaded.len(), blobs.len());
    for (signature, data) in loaded.iter().zip(&blobs) {
        let expected = Signature::binary(data);
        let matched = binary_renames::matches(
            std::slice::from_ref(signature),
            &[0],
            std::slice::from_ref(&expected),
        );
        assert_eq!(matched, vec![(!data.is_empty()).then_some((0, 100))]);
    }
}

#[tokio::test]
async fn partition_requires_binary_attributes_and_a_strict_size_gap() {
    let Ok(program) = resolve_program() else {
        return;
    };
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&root).unwrap();
    let _repo = TempRepo(root.clone());
    git(&root, &["init", "--template="]);
    let blob = |size| {
        std::fs::write(root.join("blob"), vec![b'x'; size]).unwrap();
        git(&root, &["hash-object", "-w", "--no-filters", "blob"])
            .trim()
            .to_owned()
    };
    let large = blob(MIN_SIZE);
    let half = blob(MIN_SIZE / 2);
    let smaller = blob(MIN_SIZE / 2 - 1);
    // Reuse one object for the batch size check, without building a large repository.
    let raw = raw_candidates().replace(&"a".repeat(40), &large);
    let mut group = candidates(raw.as_bytes()).unwrap();
    let attrs = root.join(".gitattributes");
    std::fs::write(&attrs, "* -diff\nnew-0 diff\n").unwrap();
    assert!(select_group(&program, &root, &mut group).await.is_none());
    std::fs::write(&attrs, "* -diff\n").unwrap();
    group.new.push(File {
        oid: half,
        path: "small".into(),
        size: 0,
        position: 0,
    });
    assert!(select_group(&program, &root, &mut group).await.is_none());
    group.new.last_mut().unwrap().oid = smaller;
    assert!(select_group(&program, &root, &mut group).await.is_some());
    assert_eq!(group.new.len(), MIN_GROUP);
    // The consumer must reject a mismatched object length, not score partial data.
    group.old[0].size -= 1;
    assert!(load(&program, &root, &group.old[..1]).await.is_none());
}

#[test]
fn binary_renames_agree_with_git() {
    match StdCommand::new("git").arg("--version").output() {
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return,
        result => assert!(result.unwrap().status.success()),
    }
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root =
        std::env::temp_dir().join(format!("gitlab-binary-test-{}-{nonce}", std::process::id()));
    std::fs::create_dir(&root).unwrap();
    let repo = TempRepo(root);
    let root = &repo.0;
    git(root, &["init", "--template="]);
    let mut old: Vec<_> = (1..=3).map(binary_data).collect();
    old.push(vec![b'B'; 128]);
    let mut new = Vec::new();
    for (i, data) in old.iter().enumerate() {
        std::fs::write(root.join(format!("old-{i}")), data).unwrap();
    }
    git(root, &["add", "--all"]);
    git(root, &["commit", "-m", "initial"]);
    for (i, data) in old.iter().enumerate() {
        std::fs::remove_file(root.join(format!("old-{i}"))).unwrap();
        let mut changed = data.clone();
        if i == 3 {
            changed.fill(b'C');
        } else {
            changed[6144..].copy_from_slice(&binary_data(100 + i as u32)[6144..]);
        }
        std::fs::write(root.join(format!("new-{i}")), &changed).unwrap();
        new.push(changed);
    }
    git(root, &["add", "--all"]);
    let raw = git(root, &["diff", "--cached", "--raw", "--no-abbrev", "-M"]);
    let old: Vec<_> = old.iter().map(|data| Signature::binary(data)).collect();
    let new: Vec<_> = new.iter().map(|data| Signature::binary(data)).collect();
    let matches = binary_renames::matches(&old, &[0, 1, 2, 3], &new);
    let mut actual = vec![None; new.len()];
    for line in raw.lines() {
        let fields: Vec<_> = line.split('\t').collect();
        let status = fields[0].split_whitespace().last().unwrap();
        if let Some(score) = status.strip_prefix('R') {
            let from: usize = fields[1].strip_prefix("old-").unwrap().parse().unwrap();
            let to: usize = fields[2].strip_prefix("new-").unwrap().parse().unwrap();
            actual[to] = Some((from, score.parse::<u64>().unwrap()));
        }
    }
    assert!(actual.iter().all(Option::is_some));
    assert_eq!(matches, actual);
}
