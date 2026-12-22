use super::*;
use std::fs;
use std::path::PathBuf;

fn temporary_path(label: &str) -> PathBuf {
    std::env::temp_dir().join(format!(
        "gitlab-desktop-storage-{label}-{}-{}.sqlite3",
        std::process::id(),
        now_ms()
    ))
}
#[test]
fn cache_is_account_scoped_expires_and_clears() {
    let mut store = Store::init(Connection::open_in_memory().unwrap()).unwrap();
    let snapshot = Snapshot {
        data: serde_json::json!([{"id":"1"}]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: Some(2),
        total_pages: None,
        completeness: "page".into(),
    };
    store.put("a", "query", &snapshot).unwrap();
    assert!(store.get("b", "query").unwrap().is_none());
    assert_eq!(store.get("a", "query").unwrap().unwrap().source, "cache");
    let mut expired = snapshot.clone();
    expired.fetched_at = 1;
    store.put("a", "old", &expired).unwrap();
    assert!(store.get("a", "old").unwrap().is_none());
    store.clear_account("a").unwrap();
    assert!(store.get("a", "query").unwrap().is_none());
}
#[test]
fn saved_text_must_be_a_whole_snapshot() {
    let snapshot = Snapshot {
        data: serde_json::json!([{"id":"1"}]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    let text = serde_json::to_string(&snapshot).unwrap();
    assert!(check_snapshot(&text).is_ok());
    for damaged in [&text[..text.len() / 2], "", "null", "[]", r#"{"data":[]}"#] {
        assert_eq!(
            check_snapshot(damaged).unwrap_err().code,
            "STORAGE",
            "{damaged}"
        );
    }
    let wrong_time =
        r#"{"data":[],"fetchedAt":"soon","source":"network","completeness":"complete"}"#;
    assert_eq!(check_snapshot(wrong_time).unwrap_err().code, "STORAGE");
    // It agrees with parsing a whole snapshot on every field's type.
    for wrong_type in [
        r#"{"data":[],"fetchedAt":1,"source":1,"completeness":"complete"}"#,
        r#"{"data":[],"fetchedAt":1,"source":"network","completeness":1}"#,
        r#"{"data":[],"fetchedAt":1,"source":"network","completeness":"page","nextPage":"2"}"#,
        r#"{"data":[],"fetchedAt":1,"source":"network","completeness":"page","totalPages":-1}"#,
    ] {
        assert!(parse_snapshot(wrong_type).is_err(), "{wrong_type}");
        assert_eq!(
            check_snapshot(wrong_type).unwrap_err().code,
            "STORAGE",
            "{wrong_type}"
        );
    }
    assert!(check_snapshot(
        r#"{"data":null,"fetchedAt":1,"source":"network","completeness":"page","nextPage":null}"#
    )
    .is_ok());
}
#[test]
fn clearing_queries_keeps_the_answers_no_rule_selects() {
    let mut store = Store::init(Connection::open_in_memory().unwrap()).unwrap();
    let snapshot = Snapshot {
        data: serde_json::json!([]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    let discussions = r#"{"kind":"discussions","projectId":"1","iid":"2","page":1}"#;
    let second_match = r#"{"kind":"discussions","projectId":"9","iid":"3","page":1}"#;
    let other_mr = r#"{"kind":"discussions","projectId":"1","iid":"3","page":1}"#;
    let other_project = r#"{"kind":"discussions","projectId":"9","iid":"2","page":1}"#;
    let similar_kind = r#"{"kind":"discussionsOther","projectId":"1","iid":"2"}"#;
    let list = r#"{"kind":"mrs","search":"","state":"opened","page":1}"#;
    let pipeline = r#"{"kind":"pipeline","projectId":"5","pipelineId":"8"}"#;
    let other_pipeline = r#"{"kind":"pipeline","projectId":"5","pipelineId":"9"}"#;
    let not_json = "not json";
    for key in [
        discussions,
        second_match,
        other_mr,
        other_project,
        similar_kind,
        list,
        pipeline,
        other_pipeline,
        not_json,
    ] {
        store.put("a", key, &snapshot).unwrap();
    }
    store.put("b", discussions, &snapshot).unwrap();
    store.clear_account_queries("a", &[]).unwrap();
    assert!(store.get("a", discussions).unwrap().is_some());
    let rule =
        |kind, project_id: Option<&str>, iid: Option<&str>, pipeline_id: Option<&str>| CacheRule {
            kind,
            project_id: project_id.map(str::to_owned),
            iid: iid.map(str::to_owned),
            pipeline_id: pipeline_id.map(str::to_owned),
        };
    store
        .clear_account_queries(
            "a",
            &[
                rule("discussions", Some("1"), Some("2"), None),
                rule("discussions", Some("9"), Some("3"), None),
                rule("mrs", None, None, None),
                rule("pipeline", Some("5"), None, Some("8")),
            ],
        )
        .unwrap();
    for removed in [discussions, second_match, list, pipeline] {
        assert!(store.get("a", removed).unwrap().is_none(), "{removed}");
    }
    for kept in [
        other_mr,
        other_project,
        similar_kind,
        other_pipeline,
        not_json,
    ] {
        assert!(store.get("a", kept).unwrap().is_some(), "{kept}");
    }
    assert!(store.get("b", discussions).unwrap().is_some());
}

#[test]
fn refuses_future_schema_without_overwriting_it() {
    let connection = Connection::open_in_memory().unwrap();
    connection.pragma_update(None, "user_version", 99).unwrap();
    assert!(Store::init(connection).is_err());
}

#[test]
fn cache_budget_evicts_oldest_entry() {
    let mut store = Store::memory();
    let snapshot = Snapshot {
        data: serde_json::json!([]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    store.put("a", "old", &snapshot).unwrap();
    store
        .0
        .execute(
            "UPDATE cache SET size=?, fetched=fetched-1 WHERE key='old'",
            [MAX_CACHE_BYTES],
        )
        .unwrap();
    // The size was changed behind the store's back, so its bound no longer covers it.
    store.1 = CacheBudget::new();
    store.put("a", "new", &snapshot).unwrap();
    assert!(store.get("a", "old").unwrap().is_none());
    assert!(store.get("a", "new").unwrap().is_some());
}

#[test]
fn local_draft_survives_reopen_and_stays_account_scoped() {
    let path = temporary_path("reopen");
    {
        let mut store = Store::open(&path).unwrap();
        store
            .save_draft("account-a", "mr:1:comment", "本文")
            .unwrap();
        store
            .save_draft("account-b", "mr:1:comment", "別アカウント")
            .unwrap();
        let draft = store.draft("account-a", "mr:1:comment").unwrap().unwrap();
        assert_eq!(draft.body, "本文");
        assert!(serde_json::to_value(&draft)
            .unwrap()
            .get("updatedAt")
            .is_some());
    }
    {
        let store = Store::open(&path).unwrap();
        assert_eq!(
            store
                .draft("account-a", "mr:1:comment")
                .unwrap()
                .unwrap()
                .body,
            "本文"
        );
        assert_eq!(
            store
                .draft("account-b", "mr:1:comment")
                .unwrap()
                .unwrap()
                .body,
            "別アカウント"
        );
        assert!(store.draft("account-a", "mr:1:other").unwrap().is_none());
    }
    let _ = fs::remove_file(path);
}

#[test]
fn cache_clear_and_prune_do_not_delete_local_drafts() {
    let mut store = Store::memory();
    let snapshot = Snapshot {
        data: serde_json::json!({"id":"cached"}),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    store.put("account-a", "query", &snapshot).unwrap();
    store
        .save_draft("account-a", "composer", "保持する")
        .unwrap();
    store
        .begin_operation(
            "account-a",
            "resource-1",
            &serde_json::json!({"body":"保持する"}),
        )
        .unwrap();
    store.clear_account("account-a").unwrap();
    assert!(store.get("account-a", "query").unwrap().is_none());
    assert_eq!(
        store.draft("account-a", "composer").unwrap().unwrap().body,
        "保持する"
    );
    assert!(store
        .pending_operation("account-a", "resource-1")
        .unwrap()
        .is_some());

    store.put("account-a", "query", &snapshot).unwrap();
    store.clear_private_account("account-a").unwrap();
    assert!(store.get("account-a", "query").unwrap().is_none());
    assert!(store.draft("account-a", "composer").unwrap().is_none());
    assert!(store
        .pending_operation("account-a", "resource-1")
        .unwrap()
        .is_none());
}

#[test]
fn migration_from_schema_one_preserves_existing_rows_and_sets_schema_two() {
    let connection = Connection::open_in_memory().unwrap();
    connection
        .execute_batch("CREATE TABLE cache (account TEXT NOT NULL, key TEXT NOT NULL, snapshot TEXT NOT NULL, fetched INTEGER NOT NULL, size INTEGER NOT NULL, PRIMARY KEY(account,key)); CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO settings(key,value) VALUES('theme','\"dark\"'); PRAGMA user_version=1;")
        .unwrap();
    let existing_snapshot = Snapshot {
        data: serde_json::json!({"id":"legacy"}),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    let existing_json = serde_json::to_string(&existing_snapshot).unwrap();
    connection
        .execute(
            "INSERT INTO cache(account,key,snapshot,fetched,size) VALUES(?,?,?,?,?)",
            params![
                "account-a",
                "legacy",
                existing_json,
                existing_snapshot.fetched_at as i64,
                256_i64
            ],
        )
        .unwrap();
    let mut store = Store::init(connection).unwrap();
    assert_eq!(
        store.setting::<String>("theme").unwrap().as_deref(),
        Some("dark")
    );
    assert_eq!(
        store.get("account-a", "legacy").unwrap().unwrap().data["id"],
        "legacy"
    );
    assert_eq!(
        store
            .0
            .query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))
            .unwrap(),
        STORAGE_SCHEMA_VERSION
    );
    store
        .save_draft("account-a", "composer", "migration")
        .unwrap();
    assert_eq!(
        store.draft("account-a", "composer").unwrap().unwrap().body,
        "migration"
    );
}

#[test]
fn future_schema_is_rejected_without_changing_disk_bytes() {
    let path = temporary_path("future");
    {
        let connection = Connection::open(&path).unwrap();
        connection.pragma_update(None, "user_version", 99).unwrap();
    }
    let before = fs::read(&path).unwrap();
    assert!(Store::open(&path).is_err());
    assert_eq!(fs::read(&path).unwrap(), before);
    let _ = fs::remove_file(path);
}

#[test]
fn local_draft_validates_bytes_and_empty_body_deletes_only_exact_empty() {
    let mut store = Store::memory();
    let body_64k = "あ".repeat(21_845); // 65,535 UTF-8 bytes
    store.save_draft("a", "k", &body_64k).unwrap();
    assert_eq!(store.draft("a", "k").unwrap().unwrap().body.len(), 65_535);
    let too_large = format!("{body_64k}xx");
    assert_eq!(
        store
            .save_draft("a", "too-large", &too_large)
            .unwrap_err()
            .code,
        "TOO_LARGE"
    );
    assert_eq!(
        store.save_draft("a", "", "body").unwrap_err().code,
        "INVALID_INPUT"
    );
    assert_eq!(
        store
            .save_draft("a", &"k".repeat(MAX_LOCAL_DRAFT_KEY_BYTES + 1), "body")
            .unwrap_err()
            .code,
        "INVALID_INPUT"
    );
    assert_eq!(
        store.save_draft("a", "bad\0key", "body").unwrap_err().code,
        "INVALID_INPUT"
    );
    store.save_draft("a", "spaces", "   ").unwrap();
    store.save_draft("a", "spaces", "").unwrap();
    assert!(store.draft("a", "spaces").unwrap().is_none());
}

#[test]
fn drafts_of_lists_every_version_of_one_merge_request_only() {
    let mut store = Store::memory();
    let key = |project: &str, iid: &str, head: &str| {
        serde_json::json!({
            "iid": iid,
            "position": {"headSha": head, "newLine": 12, "newPath": "src/a.ts"},
            "projectId": project,
            "replyId": "new",
        })
        .to_string()
    };
    for (account, key, body) in [
        ("a", key("7", "1", "old"), "古い版"),
        ("a", key("7", "1", "new"), "今の版"),
        ("a", key("7", "2", "old"), "別のMR"),
        ("a", key("8", "1", "old"), "別のプロジェクト"),
        ("b", key("7", "1", "old"), "別アカウント"),
        ("a", "composer".into(), "JSONでないキー"),
    ] {
        store.save_draft(account, &key, body).unwrap();
    }
    let mut listed = store
        .drafts_of("a", "7", "1")
        .unwrap()
        .into_iter()
        .map(|draft| (draft.key, draft.body))
        .collect::<Vec<_>>();
    listed.sort();
    let mut expected = vec![
        (key("7", "1", "new"), "今の版".to_owned()),
        (key("7", "1", "old"), "古い版".to_owned()),
    ];
    expected.sort();
    assert_eq!(listed, expected);
    assert!(store.drafts_of("a", "7", "9").unwrap().is_empty());
}

#[test]
fn local_draft_cap_allows_updates_and_reuse_after_empty_delete() {
    let mut store = Store::memory();
    for index in 0..MAX_LOCAL_DRAFTS {
        store
            .save_draft("a", &format!("key-{index}"), "body")
            .unwrap();
    }
    assert_eq!(
        store.save_draft("a", "key-100", "body").unwrap_err().code,
        "TOO_LARGE"
    );
    store.save_draft("a", "key-0", "updated").unwrap();
    assert_eq!(store.draft("a", "key-0").unwrap().unwrap().body, "updated");
    store.save_draft("a", "key-0", "").unwrap();
    store.save_draft("a", "key-100", "body").unwrap();
    assert_eq!(store.draft("a", "key-100").unwrap().unwrap().body, "body");
}

#[test]
fn pending_receipt_survives_reopen_is_account_scoped_and_rejects_duplicate_begin() {
    let path = temporary_path("pending");
    let action = serde_json::json!({"kind":"comment","body":"未送信"});
    {
        let mut store = Store::open(&path).unwrap();
        store
            .save_draft("account-a", "mr:1:comment", "未送信")
            .unwrap();
        store
            .begin_operation("account-a", "mr:1:comment", &action)
            .unwrap();
        assert_eq!(
            store
                .pending_operation("account-a", "mr:1:comment")
                .unwrap(),
            Some(action.clone())
        );
        assert!(store
            .pending_operation("account-b", "mr:1:comment")
            .unwrap()
            .is_none());
        assert_eq!(
            store
                .begin_operation("account-a", "mr:1:comment", &action)
                .unwrap_err()
                .code,
            "UNKNOWN_OUTCOME"
        );
    }
    {
        let mut store = Store::open(&path).unwrap();
        store.clear_drafts("account-a").unwrap();
        assert!(store.draft("account-a", "mr:1:comment").unwrap().is_none());
        assert_eq!(
            store
                .begin_operation("account-a", "mr:1:comment", &action)
                .unwrap_err()
                .code,
            "UNKNOWN_OUTCOME"
        );
        assert_eq!(
            store
                .pending_operation("account-a", "mr:1:comment")
                .unwrap(),
            Some(action)
        );
        store.finish_operation("account-a", "mr:1:comment").unwrap();
        assert!(store
            .pending_operation("account-a", "mr:1:comment")
            .unwrap()
            .is_none());
    }
    let _ = fs::remove_file(path);
}

#[test]
fn completing_exact_receipt_atomically_removes_only_unchanged_submitted_draft() {
    let mut store = Store::memory();
    let first = serde_json::json!({
        "id": "11111111-1111-4111-8111-111111111111",
        "action": {"kind":"comment","body":"submitted"},
        "startedAt": 1
    });
    store
        .save_draft("account", "composer", "  submitted\n")
        .unwrap();
    store.begin_operation("account", "7:1", &first).unwrap();

    assert!(store
        .complete_operation(
            "account",
            "7:1",
            "22222222-2222-4222-8222-222222222222",
            Some(("composer", "submitted")),
        )
        .is_err());
    assert!(store.pending_operation("account", "7:1").unwrap().is_some());
    assert!(store.draft("account", "composer").unwrap().is_some());

    store
        .save_draft("account", "composer", "later edit")
        .unwrap();
    store
        .complete_operation(
            "account",
            "7:1",
            "11111111-1111-4111-8111-111111111111",
            Some(("composer", "submitted")),
        )
        .unwrap();
    assert!(store.pending_operation("account", "7:1").unwrap().is_none());
    assert_eq!(
        store.draft("account", "composer").unwrap().unwrap().body,
        "later edit"
    );

    let second = serde_json::json!({
        "id": "33333333-3333-4333-8333-333333333333",
        "action": {"kind":"comment","body":"later edit"},
        "startedAt": 2
    });
    store.begin_operation("account", "7:1", &second).unwrap();
    store
        .complete_operation(
            "account",
            "7:1",
            "33333333-3333-4333-8333-333333333333",
            Some(("composer", "later edit")),
        )
        .unwrap();
    assert!(store.pending_operation("account", "7:1").unwrap().is_none());
    assert!(store.draft("account", "composer").unwrap().is_none());

    store
        .save_draft("account", "composer", "retry after known failure")
        .unwrap();
    let third = serde_json::json!({
        "id": "44444444-4444-4444-8444-444444444444",
        "action": {"kind":"comment","body":"retry after known failure"},
        "startedAt": 3
    });
    store.begin_operation("account", "7:1", &third).unwrap();
    store
        .complete_operation(
            "account",
            "7:1",
            "44444444-4444-4444-8444-444444444444",
            None,
        )
        .unwrap();
    assert!(store.pending_operation("account", "7:1").unwrap().is_none());
    assert_eq!(
        store.draft("account", "composer").unwrap().unwrap().body,
        "retry after known failure"
    );
}

#[test]
fn pending_receipt_validates_resource_and_action_bytes_and_caps_without_eviction() {
    let mut store = Store::memory();
    let action = serde_json::json!({"kind":"comment"});
    assert_eq!(
        store.begin_operation("a", "", &action).unwrap_err().code,
        "INVALID_INPUT"
    );
    assert_eq!(
        store
            .begin_operation("a", &"r".repeat(MAX_PENDING_RESOURCE_BYTES + 1), &action)
            .unwrap_err()
            .code,
        "INVALID_INPUT"
    );
    let oversized_action = serde_json::json!({"body": "x".repeat(MAX_PENDING_ACTION_BYTES)});
    assert_eq!(
        store
            .begin_operation("a", "large", &oversized_action)
            .unwrap_err()
            .code,
        "TOO_LARGE"
    );
    for index in 0..MAX_PENDING_OPERATIONS {
        store
            .begin_operation("a", &format!("resource-{index}"), &action)
            .unwrap();
    }
    assert_eq!(
        store
            .begin_operation("a", "resource-100", &action)
            .unwrap_err()
            .code,
        "TOO_LARGE"
    );
    assert!(store
        .pending_operation("a", "resource-0")
        .unwrap()
        .is_some());
    store.finish_operation("a", "resource-0").unwrap();
    store.begin_operation("a", "resource-100", &action).unwrap();
    assert!(store
        .pending_operation("a", "resource-100")
        .unwrap()
        .is_some());
}

#[test]
fn saves_through_a_write_ahead_log_that_keeps_no_removed_payload() {
    let path = temporary_path("wal");
    let log = PathBuf::from(format!("{}-wal", path.display()));
    let secret = "removed-payload-7f3a";
    let mut store = Store::open(&path).unwrap();
    let mode: String = store
        .0
        .query_row("PRAGMA journal_mode", [], |row| row.get(0))
        .unwrap();
    assert_eq!(mode, "wal");
    let snapshot = Snapshot {
        data: serde_json::json!([{ "body": secret }]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    store.put("account-a", "query", &snapshot).unwrap();
    store
        .save_draft("account-a", "mr:1:comment", secret)
        .unwrap();
    store.clear_private_account("account-a").unwrap();
    let contains = |file: &PathBuf| {
        fs::read(file)
            .map(|bytes| {
                bytes
                    .windows(secret.len())
                    .any(|window| window == secret.as_bytes())
            })
            .unwrap_or(false)
    };
    assert!(!contains(&path));
    assert!(!contains(&log));
    drop(store);
    let _ = fs::remove_file(&path);
    let _ = fs::remove_file(&log);
    let _ = fs::remove_file(format!("{}-shm", path.display()));
}

#[test]
fn saves_prune_only_when_needed_and_never_leave_the_cache_over_its_limits() {
    let mut store = Store::memory();
    store.1.max_bytes = 40_000;
    store.1.max_entries = 50;
    let held = |store: &Store| -> (i64, i64) {
        store
            .0
            .query_row(
                "SELECT COALESCE(SUM(size),0), COUNT(*) FROM cache",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap()
    };
    let mut skipped = false;
    for index in 0..400usize {
        let snapshot = Snapshot {
            // Mostly small answers, with now and then one near the byte limit.
            data: serde_json::json!("x".repeat(if index % 97 == 0 { 30_000 } else { index % 700 })),
            fetched_at: now_ms(),
            source: "network".into(),
            next_page: None,
            total_pages: None,
            completeness: "complete".into(),
        };
        // Some keys repeat, which replaces a saved answer instead of adding one.
        store
            .put("a", &format!("key-{}", index % 120), &snapshot)
            .unwrap();
        let (bytes, entries) = held(&store);
        assert!(
            bytes <= 40_000 && entries <= 50,
            "{index}: {bytes} {entries}"
        );
        assert!(bytes <= store.1.bytes && entries <= store.1.entries);
        skipped |= store.1.saves > 0;
    }
    assert!(skipped);
}

#[test]
fn the_write_ahead_log_is_cut_back_after_checkpoints() {
    let path = temporary_path("journal-limit");
    let store = Store::open(&path).unwrap();
    let limit: i64 = store
        .0
        .query_row("PRAGMA journal_size_limit", [], |row| row.get(0))
        .unwrap();
    assert_eq!(limit, JOURNAL_SIZE_LIMIT);
    drop(store);
    let _ = fs::remove_file(&path);
}

#[test]
fn an_answer_that_could_not_be_saved_is_marked_for_the_screen() {
    let snapshot = Snapshot {
        data: serde_json::json!([{ "id": 1 }]),
        fetched_at: 5,
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    let marked = mark_save_failed(serde_json::to_string(&snapshot).unwrap());
    let value: serde_json::Value = serde_json::from_str(&marked).unwrap();
    assert_eq!(value["saveFailed"], true);
    assert_eq!(value["data"][0]["id"], 1);
    assert!(fits_saving(&marked));
    assert!(!fits_saving(&"x".repeat(8 * 1024 * 1024 + 1)));
}
#[test]
fn records_that_guard_a_post_are_synced_and_cache_saves_are_not() {
    let path = temporary_path("synced-records");
    let mut store = Store::open(&path).unwrap();
    // The sync level each insert is written under: 1 is NORMAL, 2 is FULL.
    store
        .0
        .execute_batch(
            "CREATE TEMP TABLE levels(name TEXT, level INTEGER);
             CREATE TEMP TRIGGER receipt AFTER INSERT ON main.pending_operations BEGIN INSERT INTO levels SELECT 'receipt', synchronous FROM pragma_synchronous; END;
             CREATE TEMP TRIGGER draft AFTER INSERT ON main.local_drafts BEGIN INSERT INTO levels SELECT 'draft', synchronous FROM pragma_synchronous; END;
             CREATE TEMP TRIGGER cached AFTER INSERT ON main.cache BEGIN INSERT INTO levels SELECT 'cache', synchronous FROM pragma_synchronous; END;",
        )
        .unwrap();
    let snapshot = Snapshot {
        data: serde_json::json!([]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: None,
        total_pages: None,
        completeness: "complete".into(),
    };
    store.save_draft("a", "draft", "unsent").unwrap();
    store
        .begin_operation("a", "1:2", &serde_json::json!({"id": "one"}))
        .unwrap();
    // A refused write must not leave the connection syncing every cache save.
    assert!(store
        .begin_operation("a", "1:2", &serde_json::json!({"id": "two"}))
        .is_err());
    store.put("a", "query", &snapshot).unwrap();
    let levels: Vec<(String, i64)> = store
        .0
        .prepare("SELECT name, level FROM levels ORDER BY rowid")
        .unwrap()
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert_eq!(
        levels,
        [
            ("draft".to_owned(), 2),
            ("receipt".to_owned(), 2),
            ("cache".to_owned(), 1)
        ]
    );
    drop(store);
    fs::remove_file(path).unwrap();
}
#[test]
fn a_replaced_account_is_removed_only_together_with_the_new_connection() {
    let mut store = Store::memory();
    let fill = |store: &mut Store| {
        store.set_setting("connection", &"old").unwrap();
        store.set_setting("folders:old", &"kept").unwrap();
        for account in ["old", "other"] {
            store.save_draft(account, "draft", "unsent").unwrap();
            store
                .begin_operation(account, "1:2", &serde_json::json!({"id": "one"}))
                .unwrap();
        }
    };
    fill(&mut store);
    let settings = ["folders:old".to_owned()];
    // The last removal fails, so the ones before it are undone too.
    store
        .0
        .execute_batch("CREATE TEMP TRIGGER refuse BEFORE DELETE ON main.settings BEGIN SELECT RAISE(ABORT, 'refused'); END;")
        .unwrap();
    assert!(store
        .switch_connection(&"new", Some(("old", &settings)))
        .is_err());
    assert_eq!(
        store.setting::<String>("connection").unwrap().unwrap(),
        "old"
    );
    assert!(store.draft("old", "draft").unwrap().is_some());
    assert!(store.pending_operation("old", "1:2").unwrap().is_some());

    store.0.execute_batch("DROP TRIGGER refuse").unwrap();
    store
        .switch_connection(&"new", Some(("old", &settings)))
        .unwrap();
    assert_eq!(
        store.setting::<String>("connection").unwrap().unwrap(),
        "new"
    );
    assert!(store.setting::<String>("folders:old").unwrap().is_none());
    assert!(store.draft("old", "draft").unwrap().is_none());
    assert!(store.pending_operation("old", "1:2").unwrap().is_none());
    assert!(store.draft("other", "draft").unwrap().is_some());
    assert!(store.pending_operation("other", "1:2").unwrap().is_some());
}
