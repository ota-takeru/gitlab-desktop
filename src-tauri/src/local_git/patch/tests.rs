use super::*;

#[test]
fn patch_files_take_the_merge_request_diff_shape() {
    let patch = "diff --git a/src/main.rs b/src/main.rs\nindex 1111111..2222222 100644\n--- a/src/main.rs\n+++ b/src/main.rs\n@@ -1,2 +1,2 @@\n fn main() {\n-    old();\n+    new();\ndiff --git a/new file.txt b/new file.txt\nnew file mode 100644\nindex 0000000..3333333\n--- /dev/null\n+++ b/new file.txt\t\n@@ -0,0 +1 @@\n+hello\ndiff --git a/gone.txt b/gone.txt\ndeleted file mode 100644\nindex 4444444..0000000\n--- a/gone.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\ndiff --git a/old.rs b/renamed.rs\nsimilarity index 100%\nrename from old.rs\nrename to renamed.rs\ndiff --git a/logo.png b/logo.png\nindex 5555555..6666666 100644\nBinary files a/logo.png and b/logo.png differ\ndiff --git \"a/\\346\\227\\245\\346\\234\\254.txt\" \"b/\\346\\227\\245\\346\\234\\254.txt\"\nindex 7777777..8888888 100644\n--- \"a/\\346\\227\\245\\346\\234\\254.txt\"\n+++ \"b/\\346\\227\\245\\346\\234\\254.txt\"\n@@ -1 +1 @@\n-a\n+b\n";
    let diffs = parse_patch(patch.as_bytes());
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
    assert_eq!(diffs[3]["note"], "moved");
    assert_eq!(diffs[4]["newPath"], "logo.png");
    assert_eq!(diffs[4]["note"], "binary");
    assert_eq!(diffs[4]["contentId"], "5555555..6666666");
    assert_eq!(diffs[5]["newPath"], "日本.txt");
}

/// One file whose patch is `size` bytes long.
fn file(name: &str, size: usize) -> String {
    let header = format!(
        "diff --git a/{name} b/{name}\nindex 1..2 100644\n--- a/{name}\n+++ b/{name}\n@@ -0,0 +1 @@\n+"
    );
    let line = "x".repeat(size - header.len() - 1);
    format!("{header}{line}\n")
}

async fn read(patch: &str, limit: usize) -> (bool, Patch) {
    let (given_up, mut patch) = read_patch(patch.as_bytes(), Path::new("nowhere"), limit)
        .await
        .unwrap();
    patch
        .diffs
        .sort_by_key(|diff| diff["newPath"].as_str().unwrap().to_owned());
    (given_up, patch)
}

#[tokio::test]
async fn a_streamed_patch_matches_one_read_across_boundaries() {
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("a"), "tracked").unwrap();
    // The header of the third file crosses a chunk boundary, followed by a very long line.
    let first = file("a", 100);
    let second = file("b", PATCH_CHUNK - first.len() - 6);
    let patch = [first, second, file("c", PATCH_CHUNK * 2), file("d", 100)].concat();
    let (given_up, read) = read_patch(patch.as_bytes(), &root, patch.len())
        .await
        .unwrap();
    assert!(!given_up);
    assert!(!read.oversized);
    assert_eq!(read.bytes, patch.len());
    assert_eq!(read.diffs, parse_patch(patch.as_bytes()));
    assert!(read.modified.is_some());
    assert_eq!(read.modified, last_modified(&root, &read.diffs));
    std::fs::remove_dir_all(root).unwrap();
}

#[tokio::test]
async fn files_without_room_are_listed_and_later_ones_are_still_read() {
    let limit = PATCH_CHUNK;
    // Every split of the next header between two reads.
    for shift in 0..14 {
        let patch = [
            file("a", 100),
            file("b", PATCH_CHUNK * 3 - 100 - shift),
            file("c", 200),
            // Too large only for what the others left.
            file("d", limit - 250),
            file("e", 300),
        ]
        .concat();
        let (given_up, read) = read(&patch, limit).await;
        assert!(!given_up);
        assert!(read.oversized);
        assert_eq!(read.bytes, 600);
        let shown: Vec<_> = read
            .diffs
            .iter()
            .map(|diff| (diff["newPath"].as_str().unwrap(), diff["tooLarge"] == true))
            .collect();
        assert_eq!(
            shown,
            [
                ("a", false),
                ("b", true),
                ("c", false),
                ("d", true),
                ("e", false)
            ]
        );
        assert_eq!(read.diffs[1]["diff"], "");
        assert_eq!(read.diffs[1]["contentId"], "1..2");
        assert!(read.diffs[1].get("note").is_none());
        assert_eq!(read.diffs[2]["diff"].as_str().unwrap().len(), 200 - 53);
    }
}

#[tokio::test]
async fn a_patch_is_given_up_after_many_times_its_limit() {
    let limit = PATCH_CHUNK / 4;
    let endless = file("a", 100) + &file("b", limit * (SCANNED + 8)) + &file("c", 100);
    let (given_up, patch) = read(&endless, limit).await;
    assert!(given_up);
    assert_eq!(patch.diffs.len(), 2);
    assert_eq!(patch.diffs[1]["tooLarge"], true);
    // Files past the limit are named only up to a bound of their own.
    let many: String = (0..2000).map(|at| file(&format!("f{at}"), 2000)).collect();
    let (given_up, patch) = read(&many, limit).await;
    assert!(given_up);
    assert!(patch.diffs.len() > limit / 2000);
    assert!(patch.diffs.len() < 400);
}

#[test]
fn changed_line_endings_are_told_from_changed_lines() {
    for (body, expected) in [
        ("@@ -1,2 +1,2 @@\n-a\n-b\n+a\r\n+b\r\n", true),
        ("@@ -1,3 +1,3 @@\n-a\r\n+a\n b\n-c\r\n+c\n", true),
        (
            "@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\r\n\\ No newline at end of file\n",
            true,
        ),
        (
            "@@ -1 +1 @@\n-a\n+a\r\n\\ No newline at end of file\n",
            false,
        ),
        ("@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n", false),
        ("@@ -1,2 +1,2 @@\n-a\n+a\r\n b\n+c\n", false),
        ("@@ -1,2 +1 @@\n-a\n-b\n+a\r\n", false),
        ("@@ -1 +0,0 @@\n-a\n", false),
        ("@@ -1 +1 @@\n-a\n+b\n", false),
        ("@@ -0,0 +1 @@\n+a\n", false),
    ] {
        assert_eq!(only_line_endings(body), expected, "{body:?}");
    }
}

#[test]
fn a_conflict_named_after_a_file_is_not_one_of_its_lines() {
    let patch = b"* Unmerged path a.txt\ndiff --git a/b.txt b/b.txt\nindex 1..2 100644\n--- a/b.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-a\n+b\n* Unmerged path c.txt\n* Unmerged path d.txt\n";
    let diffs = parse_patch(patch);
    assert_eq!(diffs.len(), 1);
    assert_eq!(diffs[0]["diff"], "@@ -1 +1 @@\n-a\n+b\n");
}

#[test]
fn shift_jis_files_are_decoded() {
    // A Japanese interface reads Shift_JIS first whatever the system code page.
    crate::text_encoding::set_language("ja");
    let (bytes, _, _) = encoding_rs::SHIFT_JIS.encode("+日本語\n");
    let mut patch =
        b"diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -0,0 +1 @@\n".to_vec();
    patch.extend_from_slice(&bytes);
    let diffs = parse_patch(&patch);
    assert_eq!(diffs[0]["diff"], "@@ -0,0 +1 @@\n+日本語\n");
}

#[test]
fn a_japanese_path_and_utf8_lines_survive_beside_shift_jis_lines() {
    crate::text_encoding::set_language("ja");
    let mut patch = "diff --git a/顧客一覧.txt b/顧客一覧.txt\nindex 1..2 100644\n--- a/顧客一覧.txt\n+++ b/顧客一覧.txt\n@@ -1,2 +1,3 @@\n".as_bytes().to_vec();
    for line in [" 請求書の一覧を表示する\n", "-旧い行\n", "+新しい行\n"] {
        patch.extend_from_slice(&encoding_rs::SHIFT_JIS.encode(line).0);
    }
    patch.extend_from_slice("+見積書\n".as_bytes());
    let diffs = parse_patch(&patch);
    assert_eq!(diffs[0]["oldPath"], "顧客一覧.txt");
    assert_eq!(diffs[0]["newPath"], "顧客一覧.txt");
    assert_eq!(
        diffs[0]["diff"],
        "@@ -1,2 +1,3 @@\n 請求書の一覧を表示する\n-旧い行\n+新しい行\n+見積書\n"
    );
}
