use super::*;
use std::io::{Read, Write};

#[test]
fn local_reads_share_only_the_same_pending_verification() {
    let checks = Mutex::default();
    let acquire = |path: &str, project: &str, branch: &str, head: &str| {
        LocalCheck::acquire(
            &checks,
            LocalRepository {
                path: path.into(),
                project_path: project.into(),
            },
            Some(branch.into()),
            head.into(),
        )
        .unwrap()
    };
    let first = acquire("clone", "group/project", "main", "a");
    let same = || acquire("clone", "group/project", "main", "a");
    assert!(Arc::ptr_eq(&first, &same()));
    for other in [
        acquire("other", "group/project", "main", "a"),
        acquire("clone", "group/other", "main", "a"),
        acquire("clone", "group/project", "feature", "a"),
        acquire("clone", "group/project", "main", "b"),
    ] {
        assert!(!Arc::ptr_eq(&first, &other));
    }
    first.root.set("verified".into()).unwrap();
    assert!(!Arc::ptr_eq(&first, &same()));
    drop(first);
    let fresh = same();
    assert_eq!(checks.lock().unwrap().len(), 1);
    assert!(!fresh.root.initialized());
}

#[test]
fn imported_bearer_headers_are_sensitive_and_old_connections_remain_compatible() {
    let headers = credential_headers("fake-token-only", true).unwrap();
    assert_eq!(headers["Authorization"], "Bearer fake-token-only");
    assert!(headers["Authorization"].is_sensitive());
    assert!(!headers.contains_key("PRIVATE-TOKEN"));
    let headers = credential_headers("fake-token-only", false).unwrap();
    assert_eq!(headers["PRIVATE-TOKEN"], "fake-token-only");
    assert!(headers["PRIVATE-TOKEN"].is_sensitive());
    assert!(!headers.contains_key("Authorization"));
    let saved: SavedConnection = serde_json::from_value(serde_json::json!({
        "instanceUrl": "https://gitlab.com/", "user": { "id": "1", "name": "One", "username": "one" },
        "serverVersion": null, "credentialKey": "fixture"
    })).unwrap();
    assert!(!saved.bearer);
    let mut imported = saved;
    imported.bearer = true;
    let restored: SavedConnection =
        serde_json::from_value(serde_json::to_value(imported).unwrap()).unwrap();
    assert!(restored.bearer);
}

#[tokio::test]
#[ignore = "Explicit read-only authentication check; set GLAB_TEST_URL to the intended saved instance"]
async fn imported_glab_token_authenticates_selected_instance() {
    let url = std::env::var("GLAB_TEST_URL")
        .expect("Set GLAB_TEST_URL for the intended saved glab instance");
    let instance = normalize_instance(&url).unwrap();
    let token = crate::glab::read_token(&instance, &std::env::temp_dir())
        .await
        .unwrap();
    let client = http_client(&token, true).unwrap();
    let user = identify(&client, &instance.join("api/v4/").unwrap())
        .await
        .unwrap();
    assert!(!user.id.is_empty());
}

#[test]
#[ignore = "Explicit Windows OS credential storage integration check"]
fn windows_credentials_roundtrip() {
    let entry = credential_entry(&format!("fixture-{}", uuid::Uuid::new_v4())).unwrap();
    entry.set_password("non-secret-fixture-value").unwrap();
    let value = entry.get_password();
    let deletion = entry.delete_credential();
    assert_eq!(value.unwrap(), "non-secret-fixture-value");
    deletion.unwrap();
    assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
}

fn test_state(api: Url) -> (Arc<NativeState>, Arc<LiveSession>) {
    let saved = SavedConnection {
        instance_url: "https://fixture.invalid/".into(),
        user: User {
            id: "1".into(),
            username: "fixture".into(),
            name: "Fixture".into(),
            avatar_url: None,
        },
        server_version: None,
        credential_key: uuid::Uuid::new_v4().to_string(),
        bearer: false,
    };
    let mut live = make_session(
        saved,
        reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap(),
    )
    .unwrap();
    Arc::get_mut(&mut live).unwrap().api_base = api;
    let state = Arc::new(NativeState {
        inner: Arc::new(Mutex::new(Inner {
            active: Some(live.clone()),
            store: Store::memory(),
            memory_constrained: false,
        })),
        lifecycle: AsyncMutex::new(()),
        directory: std::env::temp_dir(),
        memory_constrained: Arc::new(AtomicBool::new(false)),
    });
    (state, live)
}

fn same_account_session(account: &str, source: &LiveSession, api: Url) -> Arc<LiveSession> {
    let saved = SavedConnection {
        instance_url: source.public.instance_url.clone(),
        user: source.public.user.clone(),
        server_version: source.public.server_version.clone(),
        credential_key: account.to_owned(),
        bearer: false,
    };
    let mut live = make_session(
        saved,
        reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap(),
    )
    .unwrap();
    Arc::get_mut(&mut live).unwrap().api_base = api;
    live
}

/// The connection the read under test opens. A read that never connects fails the test
/// within seconds, rather than holding the run until the CI job's time limit.
fn accept_soon(listener: &std::net::TcpListener) -> std::net::TcpStream {
    listener.set_nonblocking(true).unwrap();
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    loop {
        match listener.accept() {
            Ok((socket, _)) => {
                socket.set_nonblocking(false).unwrap();
                return socket;
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                assert!(
                    std::time::Instant::now() < deadline,
                    "the read never reached the test server"
                );
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(error) => panic!("{error}"),
        }
    }
}

fn spawn_http_response(
    status: &str,
    body: &str,
) -> (
    Url,
    tokio::sync::oneshot::Receiver<()>,
    std::sync::mpsc::Sender<()>,
    std::thread::JoinHandle<()>,
) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let (started_tx, started_rx) = tokio::sync::oneshot::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel();
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let server = std::thread::spawn(move || {
        let mut socket = accept_soon(&listener);
        let mut buffer = [0u8; 16 * 1024];
        let _ = socket.read(&mut buffer);
        started_tx.send(()).unwrap();
        release_rx.recv_timeout(Duration::from_secs(5)).unwrap();
        let _ = socket.write_all(response.as_bytes());
    });
    (
        Url::parse(&format!("http://{address}/api/v4/")).unwrap(),
        started_rx,
        release_tx,
        server,
    )
}

fn spawn_transport_failure() -> (
    Url,
    tokio::sync::oneshot::Receiver<()>,
    std::thread::JoinHandle<()>,
) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let (started_tx, started_rx) = tokio::sync::oneshot::channel();
    let server = std::thread::spawn(move || {
        let mut socket = accept_soon(&listener);
        let mut buffer = [0u8; 16 * 1024];
        let _ = socket.read(&mut buffer);
        started_tx.send(()).unwrap();
        drop(socket);
    });
    (
        Url::parse(&format!("http://{address}/api/v4/")).unwrap(),
        started_rx,
        server,
    )
}

fn upload_input(session: &LiveSession) -> UploadInput {
    UploadInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        project_id: "7".into(),
        iid: "1".into(),
        file_name: "test.txt".into(),
        data: b"abc".to_vec(),
    }
}

#[tokio::test]
async fn upload_uses_durable_receipt_and_preserves_local_input() {
    let (api, started, release, server) = spawn_http_response(
        "201 Created",
        r#"{"url":"/uploads/abc/test.txt","full_path":"/-/project/7/uploads/abc/test.txt","markdown":"[test](/uploads/abc/test.txt)"}"#,
    );
    let (state, session) = test_state(api);
    state
        .save_local_draft(
            session.public.id.clone(),
            "composer".into(),
            "keep input".into(),
        )
        .await
        .unwrap();
    let worker = state.clone();
    let input = upload_input(&session);
    let pending = tokio::spawn(async move { worker.upload_attachment(input).await });
    started.await.unwrap();
    let receipt = state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .unwrap();
    assert!(matches!(receipt.action, Action::UploadAttachment { .. }));
    let wire = serde_json::to_value(receipt).unwrap();
    assert!(wire["action"].get("dataBase64").is_none());
    release.send(()).unwrap();
    let markdown = pending.await.unwrap().unwrap();
    assert!(markdown.contains("/-/project/7/uploads/abc/test.txt"));
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_none());
    assert_eq!(
        state
            .local_draft(session.public.id.clone(), "composer".into())
            .await
            .unwrap()
            .unwrap()
            .body,
        "keep input"
    );
    server.join().unwrap();
}

#[tokio::test]
async fn ambiguous_upload_keeps_receipt_and_blocks_resend() {
    let (api, started, release, server) = spawn_http_response("500 Internal Server Error", "{}");
    let (state, session) = test_state(api);
    let worker = state.clone();
    let input = upload_input(&session);
    let pending = tokio::spawn(async move { worker.upload_attachment(input).await });
    started.await.unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "UNKNOWN_OUTCOME");
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_some());
    assert_eq!(
        state
            .upload_attachment(upload_input(&session))
            .await
            .unwrap_err()
            .code,
        "UNKNOWN_OUTCOME"
    );
    server.join().unwrap();
}

fn comment_action() -> Action {
    Action::Comment {
        project_id: "7".into(),
        iid: "1".into(),
        body: "テストコメント".into(),
        thread: false,
        position: None,
    }
}

#[tokio::test]
async fn mutation_persists_receipt_before_write_and_clears_after_known_success() {
    let (api, started, release, server) = spawn_http_response("200 OK", r#"{"id":1}"#);
    let (state, session) = test_state(api);
    let request_id = uuid::Uuid::new_v4().to_string();
    let input = MutationInput {
        session_id: session.public.id.clone(),
        request_id,
        action: comment_action(),
        local_draft_key: None,
    };
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.mutate(input).await });
    tokio::time::timeout(Duration::from_secs(5), started)
        .await
        .unwrap()
        .unwrap();
    let receipt = state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .expect("receipt must be committed before the HTTP request");
    assert!(!receipt.id.is_empty());
    release.send(()).unwrap();
    assert!(tokio::time::timeout(Duration::from_secs(5), pending)
        .await
        .unwrap()
        .unwrap()
        .is_ok());
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_none());
    server.join().unwrap();
}

#[tokio::test]
async fn successful_mutation_atomically_removes_matching_local_draft() {
    let (api, started, release, server) = spawn_http_response("200 OK", r#"{"id":1}"#);
    let (state, session) = test_state(api);
    // Reading a burst of tabs must not block saving the text or submitting it.
    let _reads = session.reads.pending.acquire_many(16).await.unwrap();
    let _waiting = session.reads.waiting.acquire_many(48).await.unwrap();
    state
        .save_local_draft(
            session.public.id.clone(),
            "composer".into(),
            "  テストコメント\n".into(),
        )
        .await
        .unwrap();
    let worker = state.clone();
    let session_id = session.public.id.clone();
    let pending = tokio::spawn(async move {
        worker
            .mutate(MutationInput {
                session_id,
                request_id: uuid::Uuid::new_v4().to_string(),
                action: comment_action(),
                local_draft_key: Some("composer".into()),
            })
            .await
    });
    tokio::time::timeout(Duration::from_secs(5), started)
        .await
        .unwrap()
        .unwrap();
    release.send(()).unwrap();
    assert!(pending.await.unwrap().is_ok());
    assert!(state
        .local_draft(session.public.id.clone(), "composer".into())
        .await
        .unwrap()
        .is_none());
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_none());
    server.join().unwrap();
}

#[tokio::test]
async fn mutation_rejects_changed_local_draft_before_network_or_receipt() {
    let (state, session) = test_state(Url::parse("http://127.0.0.1:1/api/v4/").unwrap());
    state
        .save_local_draft(
            session.public.id.clone(),
            "composer".into(),
            "different text".into(),
        )
        .await
        .unwrap();
    let error = state
        .mutate(MutationInput {
            session_id: session.public.id.clone(),
            request_id: uuid::Uuid::new_v4().to_string(),
            action: comment_action(),
            local_draft_key: Some("composer".into()),
        })
        .await
        .unwrap_err();
    assert_eq!(error.code, "INVALID_INPUT");
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_none());
    assert_eq!(
        state
            .local_draft(session.public.id.clone(), "composer".into())
            .await
            .unwrap()
            .unwrap()
            .body,
        "different text"
    );
}

#[tokio::test]
async fn cancellation_after_network_start_keeps_receipt_and_blocks_connection_changes() {
    let (api, started, release, server) = spawn_http_response("200 OK", r#"{"id":1}"#);
    let (state, session) = test_state(api);
    state
        .save_local_draft(
            session.public.id.clone(),
            "composer".into(),
            "テストコメント".into(),
        )
        .await
        .unwrap();
    let request_id = uuid::Uuid::new_v4().to_string();
    let worker = state.clone();
    let worker_request_id = request_id.clone();
    let session_id = session.public.id.clone();
    let pending = tokio::spawn(async move {
        worker
            .mutate(MutationInput {
                session_id,
                request_id: worker_request_id,
                action: comment_action(),
                local_draft_key: Some("composer".into()),
            })
            .await
    });
    tokio::time::timeout(Duration::from_secs(5), started)
        .await
        .unwrap()
        .unwrap();
    let receipt = state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .unwrap();

    assert_eq!(
        state
            .disconnect(session.public.id.clone())
            .await
            .unwrap_err()
            .code,
        "BUSY"
    );
    assert_eq!(
        state
            .connect(ConnectInput {
                url: "not-a-url".into(),
                token: String::new(),
            })
            .await
            .unwrap_err()
            .code,
        "BUSY"
    );

    state
        .cancel_request(&session.public.id, &request_id)
        .unwrap();
    let error = tokio::time::timeout(Duration::from_secs(5), pending)
        .await
        .unwrap()
        .unwrap()
        .unwrap_err();
    assert_eq!(error.code, "UNKNOWN_OUTCOME");
    let retained = state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(retained.id, receipt.id);
    assert_eq!(
        state
            .local_draft(session.public.id.clone(), "composer".into())
            .await
            .unwrap()
            .unwrap()
            .body,
        "テストコメント"
    );
    release.send(()).unwrap();
    server.join().unwrap();
}

#[tokio::test]
async fn server_error_keeps_receipt_and_refuses_same_mr_before_second_network_send() {
    let (api, started, release, server) = spawn_http_response("500 Internal Server Error", "{}");
    let (state, session) = test_state(api);
    let first = MutationInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        action: comment_action(),
        local_draft_key: None,
    };
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.mutate(first).await });
    tokio::time::timeout(Duration::from_secs(5), started)
        .await
        .unwrap()
        .unwrap();
    release.send(()).unwrap();
    let result = tokio::time::timeout(Duration::from_secs(5), pending)
        .await
        .unwrap()
        .unwrap()
        .unwrap_err();
    assert_eq!(result.code, "UNKNOWN_OUTCOME");
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_some());

    let second = state
        .mutate(MutationInput {
            session_id: session.public.id.clone(),
            request_id: uuid::Uuid::new_v4().to_string(),
            action: comment_action(),
            local_draft_key: None,
        })
        .await
        .unwrap_err();
    assert_eq!(second.code, "UNKNOWN_OUTCOME");
    server.join().unwrap();
}

#[tokio::test]
async fn transport_failure_keeps_receipt_for_restart_recovery() {
    let (api, started, server) = spawn_transport_failure();
    let (state, session) = test_state(api);
    let session_id = session.public.id.clone();
    let worker_session_id = session_id.clone();
    let worker = state.clone();
    let pending = tokio::spawn(async move {
        worker
            .mutate(MutationInput {
                session_id: worker_session_id,
                request_id: uuid::Uuid::new_v4().to_string(),
                action: comment_action(),
                local_draft_key: None,
            })
            .await
    });
    tokio::time::timeout(Duration::from_secs(5), started)
        .await
        .unwrap()
        .unwrap();
    let result = tokio::time::timeout(Duration::from_secs(5), pending)
        .await
        .unwrap()
        .unwrap()
        .unwrap_err();
    assert_eq!(result.code, "UNKNOWN_OUTCOME");
    assert!(state
        .pending_operation(session_id, "7".into(), "1".into())
        .await
        .unwrap()
        .is_some());
    server.join().unwrap();
}

#[tokio::test]
async fn pending_acknowledgement_requires_current_receipt_id() {
    let (state, session) = test_state(Url::parse("http://127.0.0.1:1/api/v4/").unwrap());
    let action = serde_json::to_value(comment_action()).unwrap();
    let receipt_id = uuid::Uuid::new_v4().to_string();
    let receipt_for_store = receipt_id.clone();
    let account = session.account.clone();
    state
        .blocking(move |inner| {
            inner.store.begin_operation(
                &account,
                "7:1",
                &serde_json::json!({"id":receipt_for_store,"action":action,"startedAt":now_ms()}),
            )
        })
        .await
        .unwrap();
    let stale = state
        .acknowledge_pending_operation(
            session.public.id.clone(),
            "7".into(),
            "1".into(),
            uuid::Uuid::new_v4().to_string(),
        )
        .await
        .unwrap_err();
    assert_eq!(stale.code, "CANCELLED");
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_some());
    let malformed = state
        .acknowledge_pending_operation(
            session.public.id.clone(),
            "7".into(),
            "1".into(),
            "stale-receipt".into(),
        )
        .await
        .unwrap_err();
    assert_eq!(malformed.code, "INVALID_INPUT");
    state
        .acknowledge_pending_operation(
            session.public.id.clone(),
            "7".into(),
            "1".into(),
            receipt_id,
        )
        .await
        .unwrap();
    assert!(state
        .pending_operation(session.public.id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn local_drafts_deny_invalid_sessions_survive_auth_deactivation_and_clear_privately() {
    let (state, session) = test_state(Url::parse("http://127.0.0.1:1/api/v4/").unwrap());
    let invalid = state
        .save_local_draft("invalid-session".into(), "composer".into(), "本文".into())
        .await
        .unwrap_err();
    assert_eq!(invalid.code, "AUTH_REQUIRED");
    let unlisted = state
        .local_drafts("invalid-session".into(), "7".into(), "1".into())
        .await
        .unwrap_err();
    assert_eq!(unlisted.code, "AUTH_REQUIRED");

    state
        .save_local_draft(session.public.id.clone(), "composer".into(), "本文".into())
        .await
        .unwrap();
    let account = session.account.clone();
    state
        .record_error(&session, &auth_required(), Stale::Nothing)
        .await
        .unwrap();
    let restored = same_account_session(
        &account,
        &session,
        Url::parse("http://127.0.0.1:1/api/v4/").unwrap(),
    );
    let restored_id = restored.public.id.clone();
    state
        .blocking(move |inner| {
            inner.active = Some(restored);
            Ok(())
        })
        .await
        .unwrap();
    assert_eq!(
        state
            .local_draft(restored_id.clone(), "composer".into())
            .await
            .unwrap()
            .unwrap()
            .body,
        "本文"
    );

    let account = account.clone();
    state
        .blocking(move |inner| inner.store.clear_private_account(&account))
        .await
        .unwrap();
    assert!(state
        .local_draft(restored_id, "composer".into())
        .await
        .unwrap()
        .is_none());
}

fn projects_input(session: &LiveSession, mode: ReadMode) -> QueryInput {
    QueryInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        mode,
        query: Query::Projects {
            search: String::new(),
            membership: false,
            include_archived: true,
            filters: crate::dto::ProjectFilters::default(),
            page: 1,
        },
        background: false,
    }
}

#[tokio::test]
async fn a_saved_answer_goes_to_the_screen_as_it_was_saved() {
    let (state, session) = test_state(Url::parse("http://127.0.0.1:9/api/v4/").unwrap());
    let cached = || projects_input(&session, ReadMode::CacheOnly);
    assert_eq!(state.answer(cached()).await.unwrap(), "null");

    let snapshot = Snapshot {
        data: serde_json::json!([{ "id": "1", "name": "プロジェクト" }]),
        fetched_at: now_ms(),
        source: "network".into(),
        next_page: Some(2),
        total_pages: Some(3),
        completeness: "page".into(),
    };
    let saved = serde_json::to_string(&snapshot).unwrap();
    let account = session.account.clone();
    let key = serde_json::to_string(&cached().query).unwrap();
    state
        .blocking(move |inner| inner.store.put(&account, &key, &snapshot))
        .await
        .unwrap();
    assert_eq!(state.answer(cached()).await.unwrap(), saved);

    let input = cached();
    session.cancelled.cancel();
    state
        .blocking(|inner| {
            inner.active = None;
            Ok(())
        })
        .await
        .unwrap();
    assert_eq!(state.answer(input).await.unwrap_err().code, "AUTH_REQUIRED");
}

#[tokio::test]
async fn an_answer_from_gitlab_carries_its_timing_but_the_saved_copy_does_not() {
    let (api, started, release, server) = spawn_http_response("200 OK", "[]");
    let (state, session) = test_state(api);
    let input = projects_input(&session, ReadMode::NetworkOnly);
    let key = serde_json::to_string(&input.query).unwrap();
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.answer(input).await });
    started.await.unwrap();
    tokio::time::sleep(Duration::from_millis(60)).await;
    release.send(()).unwrap();
    let answer: serde_json::Value = serde_json::from_str(&pending.await.unwrap().unwrap()).unwrap();
    server.join().unwrap();
    assert_eq!(answer["data"], serde_json::json!([]));
    let timing = answer["timing"].as_object().unwrap();
    assert_eq!(timing.len(), 3);
    assert!(timing["httpMs"].as_u64().unwrap() >= 50);
    assert!(timing["waitMs"].is_u64() && timing["saveMs"].is_u64());
    let account = session.account.clone();
    let saved = state
        .blocking(move |inner| inner.store.saved_text(&account, &key))
        .await
        .unwrap()
        .unwrap();
    assert!(!saved.contains("timing"));
}

#[tokio::test]
async fn late_network_response_cannot_recreate_logged_out_cache() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let (started_tx, started_rx) = tokio::sync::oneshot::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel();
    let server = std::thread::spawn(move || {
        let mut socket = accept_soon(&listener);
        let mut buffer = [0u8; 4096];
        let _ = socket.read(&mut buffer);
        started_tx.send(()).unwrap();
        release_rx.recv_timeout(Duration::from_secs(5)).unwrap();
        let _=socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n[]");
    });
    let (state, session) = test_state(Url::parse(&format!("http://{address}/api/v4/")).unwrap());
    let input = projects_input(&session, ReadMode::NetworkOnly);
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.query(input).await });
    started_rx.await.unwrap();
    session.cancelled.cancel();
    let account = session.account.clone();
    state
        .blocking(move |inner| {
            inner.active = None;
            inner.store.clear_account(&account)
        })
        .await
        .unwrap();
    release_tx.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "CANCELLED");
    let account = session.account.clone();
    let key = serde_json::to_string(&projects_input(&session, ReadMode::CacheOnly).query).unwrap();
    assert!(state
        .blocking(move |inner| inner.store.get(&account, &key))
        .await
        .unwrap()
        .is_none());
    server.join().unwrap();
}

#[tokio::test]
async fn an_answer_made_out_of_date_by_a_write_is_read_again_after_the_write() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let requests = Arc::new(AtomicU64::new(0));
    let (started_tx, started_rx) = tokio::sync::oneshot::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel();
    let received = requests.clone();
    let server = std::thread::spawn(move || {
        let mut started = Some(started_tx);
        for body in ["before", "after"] {
            let mut socket = accept_soon(&listener);
            let _ = socket.read(&mut [0u8; 16 * 1024]);
            received.fetch_add(1, Ordering::SeqCst);
            if let Some(started) = started.take() {
                started.send(()).unwrap();
                release_rx.recv_timeout(Duration::from_secs(5)).unwrap();
            }
            let body = format!(r#"[{{"id":9,"name":"{body}"}}]"#);
            let _ = socket.write_all(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .as_bytes(),
            );
        }
    });
    let (state, session) = test_state(Url::parse(&format!("http://{address}/api/v4/")).unwrap());
    let input = QueryInput {
        query: Query::Labels {
            project_id: "7".into(),
            search: String::new(),
            page: 1,
        },
        ..projects_input(&session, ReadMode::NetworkOnly)
    };
    let key = query_key(&input.query).unwrap();
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.query(input).await });
    started_rx.await.unwrap();
    let write = session.mutation_lock.lock().await;
    session.invalidate_reads(None).unwrap();
    release_tx.send(()).unwrap();
    // The slot is free for the write, and nothing is asked again before it ends.
    available_becomes(&session.slots, 8).await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(requests.load(Ordering::SeqCst), 1);
    assert!(!pending.is_finished());
    drop(write);
    let snapshot = pending.await.unwrap().unwrap().unwrap();
    server.join().unwrap();
    assert!(snapshot.data.to_string().contains("after"));
    let account = session.account.clone();
    let saved = state
        .blocking(move |inner| inner.store.saved_text(&account, &key))
        .await
        .unwrap()
        .unwrap();
    assert!(saved.contains("after") && !saved.contains("before"));
}

#[test]
fn a_write_invalidates_only_matching_in_flight_reads_until_a_full_clear() {
    let (_, session) = test_state(Url::parse("https://fixture.invalid/api/v4/").unwrap());
    let read = |key: &str| session.query_lock(key).unwrap();
    let projects = read(r#"{"kind":"projects","page":1}"#);
    let awards = read(r#"{"kind":"mrAwards","projectId":"7","iid":"120","page":1}"#);
    let other = read(r#"{"kind":"mrAwards","projectId":"7","iid":"121","page":1}"#);
    let rules = queries_changed_by(
        &Action::AddAward {
            project_id: "7".into(),
            iid: "120".into(),
            note_id: None,
            name: "tada".into(),
        },
        "7",
        "120",
    )
    .unwrap();
    session.invalidate_reads(Some(&rules)).unwrap();
    assert_eq!(projects.revision.load(Ordering::SeqCst), 0);
    assert_eq!(awards.revision.load(Ordering::SeqCst), 1);
    assert_eq!(other.revision.load(Ordering::SeqCst), 0);
    session.invalidate_reads(None).unwrap();
    assert_eq!(projects.revision.load(Ordering::SeqCst), 1);
    assert_eq!(awards.revision.load(Ordering::SeqCst), 2);
    assert_eq!(other.revision.load(Ordering::SeqCst), 1);
}

#[test]
fn a_write_clears_only_what_it_can_change() {
    let kinds = |action: Action| {
        queries_changed_by(&action, "7", "120").map(|rules| {
            rules
                .into_iter()
                .map(|rule| {
                    format!(
                        "{}:{}:{}:{}",
                        rule.kind,
                        rule.project_id.unwrap_or_default(),
                        rule.iid.unwrap_or_default(),
                        rule.pipeline_id.unwrap_or_default()
                    )
                })
                .collect::<Vec<_>>()
        })
    };
    let comment = kinds(Action::Comment {
        project_id: "7".into(),
        iid: "120".into(),
        body: "LGTM".into(),
        thread: false,
        position: None,
    })
    .unwrap();
    for expected in [
        "discussions:7:120:",
        "mr:7:120:",
        "mrParticipants:7:120:",
        "mrMergeChecks::120:",
        "noteAwards::120:",
        "mrs:::",
        "todos:::",
    ] {
        assert!(comment.contains(&expected.to_owned()), "{expected}");
    }
    // The MR's diffs and other kinds of saved data stay.
    assert!(!comment
        .iter()
        .any(|rule| rule.starts_with("diffs:") || rule.starts_with("projects:")));

    assert_eq!(
        kinds(Action::AddAward {
            project_id: "7".into(),
            iid: "120".into(),
            note_id: Some("9".into()),
            name: "tada".into(),
        }),
        Some(vec![
            "mrAwards:7:120:".to_owned(),
            "noteAwards::120:".to_owned()
        ])
    );
    let retry = kinds(Action::RetryPipeline {
        project_id: "7".into(),
        iid: "120".into(),
        pipeline_project_id: "8".into(),
        pipeline_id: "55".into(),
    })
    .unwrap();
    assert!(retry.contains(&"pipeline:8::55".to_owned()));
    assert!(retry.contains(&"mrPipelines:7:120:".to_owned()));
    // A change of branches also clears the MR's code and what a branch name stands for,
    // but neither other merge requests' diffs nor lists it cannot change. A comment with a
    // quick action can do the same.
    let rebase = kinds(Action::Rebase {
        project_id: "7".into(),
        iid: "120".into(),
        sha: "a".repeat(40),
    })
    .unwrap();
    for expected in ["diffs:7:120:", "commits:7:120:", "tree:::", "file:::"] {
        assert!(rebase.contains(&expected.to_owned()), "{expected}");
    }
    assert!(!rebase.iter().any(|rule| ["projects:", "users:", "labels:"]
        .iter()
        .any(|kind| rule.starts_with(kind))));
    let quick_action = |body: &str| {
        kinds(Action::Comment {
            project_id: "7".into(),
            iid: "120".into(),
            body: body.into(),
            thread: false,
            position: None,
        })
        .unwrap()
    };
    assert_eq!(quick_action("Done\n/rebase"), rebase);
    assert_eq!(quick_action("See a/b and // this"), comment);
}

#[tokio::test]
async fn job_logs_are_returned_but_never_saved_to_the_cache() {
    let (api, started, release, server) = spawn_http_response("200 OK", "secret=1\n");
    let (state, session) = test_state(api);
    let input = QueryInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        mode: ReadMode::NetworkOnly,
        query: Query::JobTrace {
            project_id: "7".into(),
            job_id: "900".into(),
        },
        background: false,
    };
    let key = serde_json::to_string(&input.query).unwrap();
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.query(input).await });
    started.await.unwrap();
    release.send(()).unwrap();
    let snapshot = pending.await.unwrap().unwrap().unwrap();
    assert_eq!(
        snapshot.data["lines"],
        serde_json::json!([[{"text": "secret=1"}]])
    );
    let account = session.account.clone();
    assert!(state
        .blocking(move |inner| inner.store.get(&account, &key))
        .await
        .unwrap()
        .is_none());
    server.join().unwrap();
}

#[tokio::test]
async fn a_job_without_a_log_keeps_the_account_cache() {
    let (api, started, release, server) = spawn_http_response("404 Not Found", "{}");
    let (state, session) = test_state(api);
    let account = session.account.clone();
    state
        .blocking(move |inner| {
            inner.store.put(
                &account,
                "cached",
                &Snapshot {
                    data: serde_json::json!([]),
                    fetched_at: now_ms(),
                    source: "network".into(),
                    next_page: None,
                    total_pages: None,
                    completeness: "complete".into(),
                },
            )
        })
        .await
        .unwrap();
    let input = QueryInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        mode: ReadMode::NetworkOnly,
        query: Query::JobTrace {
            project_id: "7".into(),
            job_id: "900".into(),
        },
        background: false,
    };
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.query(input).await });
    started.await.unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "NOT_FOUND");
    let account = session.account.clone();
    assert!(state
        .blocking(move |inner| inner.store.get(&account, "cached"))
        .await
        .unwrap()
        .is_some());
    server.join().unwrap();
}

#[tokio::test]
async fn cancelled_requests_release_queue_and_deny_invalid_session() {
    let (state, session) = test_state(Url::parse("http://127.0.0.1:1/api/v4/").unwrap());
    let mut input = projects_input(&session, ReadMode::CacheOnly);
    input.session_id = "another-session".into();
    assert_eq!(state.query(input).await.unwrap_err().code, "AUTH_REQUIRED");
    let registration = RequestRegistration::new(session.clone(), "request".into()).unwrap();
    state.cancel_request(&session.public.id, "request").unwrap();
    assert!(registration.token.is_cancelled());
    assert!(RequestRegistration::new(session.clone(), "request".into()).is_err());
    drop(registration);
    assert!(session.requests.lock().unwrap().is_empty());
    let _permits = session.reads.pending.acquire_many(16).await.unwrap();
    let input = projects_input(&session, ReadMode::NetworkOnly);
    let id = input.request_id.clone();
    let worker = state.clone();
    let queued = tokio::spawn(async move { worker.query(input).await });
    available_becomes(&session.reads.waiting, 47).await;
    state
        .save_local_draft(session.public.id.clone(), "composer".into(), "text".into())
        .await
        .unwrap();
    let overflow = session.reads.waiting.try_acquire_many(47).unwrap();
    assert_eq!(
        state
            .query(projects_input(&session, ReadMode::NetworkOnly))
            .await
            .unwrap_err()
            .code,
        "QUEUE_BUSY"
    );
    drop(overflow);
    state.cancel_request(&session.public.id, &id).unwrap();
    assert_eq!(queued.await.unwrap().unwrap_err().code, "CANCELLED");
    assert_eq!(session.reads.waiting.available_permits(), 48);
    assert!(session.requests.lock().unwrap().is_empty());
}

#[tokio::test]
async fn switching_away_releases_both_waiting_and_admitted_reads_for_the_last_tab() {
    let (api, started, release, server) = spawn_http_response("200 OK", "[]");
    let (state, session) = test_state(api);
    let held = session.slots.acquire_many(8).await.unwrap();
    let mut tasks = Vec::new();
    for number in 1..=32 {
        let mut input = projects_input(&session, ReadMode::NetworkOnly);
        let Query::Projects { page, .. } = &mut input.query else {
            unreachable!()
        };
        *page = number;
        let id = input.request_id.clone();
        let worker = state.clone();
        tasks.push((id, tokio::spawn(async move { worker.query(input).await })));
    }
    available_becomes(&session.reads.pending, 0).await;
    available_becomes(&session.reads.waiting, 32).await;
    let (_, last) = tasks.pop().unwrap();
    for (id, task) in tasks {
        state.cancel_request(&session.public.id, &id).unwrap();
        assert_eq!(task.await.unwrap().unwrap_err().code, "CANCELLED");
    }
    drop(held);
    started.await.unwrap();
    release.send(()).unwrap();
    assert!(last.await.unwrap().unwrap().is_some());
    server.join().unwrap();
    assert_eq!(session.slots.available_permits(), 8);
    assert_eq!(session.reads.pending.available_permits(), 16);
    assert_eq!(session.reads.waiting.available_permits(), 48);
}

#[tokio::test]
async fn duplicate_reads_share_one_admission_after_a_burst() {
    let (api, started, release, server) = spawn_http_response("200 OK", "[]");
    let (state, session) = test_state(api);
    let held = session.reads.pending.acquire_many(16).await.unwrap();
    let mut tasks = Vec::new();
    for _ in 0..24 {
        let input = projects_input(&session, ReadMode::NetworkOnly);
        let worker = state.clone();
        tasks.push(tokio::spawn(async move { worker.query(input).await }));
    }
    available_becomes(&session.reads.waiting, 24).await;
    drop(held);
    started.await.unwrap();
    assert_eq!(session.reads.pending.available_permits(), 15);
    release.send(()).unwrap();
    for task in tasks {
        assert!(task.await.unwrap().unwrap().is_some());
    }
    server.join().unwrap();
    assert_eq!(session.reads.pending.available_permits(), 16);
    assert_eq!(session.reads.waiting.available_permits(), 48);
}

#[tokio::test]
#[ignore = "Explicit live GitLab.com public API check; no token required"]
async fn gitlab_com_public_projects() {
    let client = reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(20))
        .build()
        .unwrap();
    let response = gitlab_api::fetch(
        &client,
        &Url::parse("https://gitlab.com/api/v4/").unwrap(),
        &Query::Projects {
            search: "gitlab".into(),
            membership: false,
            include_archived: true,
            filters: crate::dto::ProjectFilters::default(),
            page: 1,
        },
    )
    .await
    .unwrap();
    let projects = response.data.as_array().unwrap();
    assert!(!projects.is_empty());
    assert!(projects
        .iter()
        .all(|project| project["id"].as_str().is_some()
            && project["pathWithNamespace"].as_str().is_some()));
}
#[test]
fn normalizes_cloud_and_self_managed_subpath_and_rejects_secrets() {
    assert_eq!(
        normalize_instance("https://gitlab.com").unwrap().as_str(),
        "https://gitlab.com/"
    );
    assert_eq!(
        normalize_instance("https://git.local:443/gitlab")
            .unwrap()
            .as_str(),
        "https://git.local/gitlab/"
    );
    for invalid in [
        "http://git.local",
        "https://user:secret@git.local",
        "https://git.local/?token=secret",
        "https://git.local/#secret",
        "https://git.local/git%2flab",
    ] {
        assert!(normalize_instance(invalid).is_err());
    }
    assert_ne!(
        account_key("https://a/", "1"),
        account_key("https://b/", "1")
    );
    assert_ne!(
        account_key("https://a/", "1"),
        account_key("https://a/", "2")
    );
    // Saved caches and drafts are filed under this key, so its form must not change.
    assert_eq!(
        account_key("https://gitlab.example/", "42"),
        "89a5a67281df6baef3e205921436358caa12c763ec447fa4b0e18a05ae03a763"
    );
}

#[test]
fn external_links_are_web_urls_without_credentials() {
    assert_eq!(
        external_url(" https://docs.gitlab.com/ee/api/ ")
            .unwrap()
            .as_str(),
        "https://docs.gitlab.com/ee/api/"
    );
    assert!(external_url("http://intranet.example/page?q=1#top").is_ok());
    for invalid in [
        "",
        "docs.gitlab.com",
        "javascript:alert(1)",
        "file:///C:/Windows/System32/calc.exe",
        "mailto:someone@example.com",
        "ms-settings:privacy",
        "https://user:secret@example.com/",
    ] {
        assert_eq!(
            external_url(invalid).unwrap_err().code,
            "INVALID_INPUT",
            "{invalid}"
        );
    }
}

#[test]
fn token_creation_page_is_a_fixed_path_on_a_validated_instance() {
    assert_eq!(
        token_creation_url("https://gitlab.com").unwrap().as_str(),
        "https://gitlab.com/-/user_settings/personal_access_tokens?name=GitLab%20Desktop&scopes=api"
    );
    assert_eq!(
        token_creation_url(" https://Git.Local:443/gitlab/ ")
            .unwrap()
            .as_str(),
        "https://git.local/gitlab/-/user_settings/personal_access_tokens?name=GitLab%20Desktop&scopes=api"
    );
    for invalid in [
        "",
        "gitlab.com",
        "http://git.local",
        "javascript:alert(1)",
        "file:///C:/Windows",
        "https://user:secret@git.local",
        "https://git.local/?token=secret",
        "https://git.local/#secret",
        "https://git.local/git%2flab",
    ] {
        assert_eq!(
            token_creation_url(invalid).unwrap_err().code,
            "INVALID_INPUT",
            "{invalid}"
        );
    }
}

#[test]
fn avatar_urls_are_limited_to_instance_uploads() {
    let instance = "https://gitlab.example/GitLab/";
    let accepted = instance_avatar_url(
        instance,
        "https://gitlab.example/GitLab/uploads/-/system/user/avatar/7/avatar.png?width=64",
    )
    .unwrap();
    assert_eq!(
        accepted.path(),
        "/GitLab/uploads/-/system/user/avatar/7/avatar.png"
    );
    assert!(
        instance_avatar_url(instance, "/GitLab/uploads/-/system/user/avatar/7/a.png").is_some()
    );
    for rejected in [
        "http://gitlab.example/GitLab/uploads/-/system/user/avatar/7/a.png",
        "https://gitlab.example/GitLab/api/v4/user",
        "https://gitlab.example/other/uploads/a.png",
        "https://user:pass@gitlab.example/GitLab/uploads/a.png",
        "https://gitlab.example.evil/GitLab/uploads/a.png",
    ] {
        assert!(
            instance_avatar_url(instance, rejected).is_none(),
            "{rejected}"
        );
    }
    assert!(instance_avatar_url(instance, "https://secure.gravatar.com/avatar/abc?s=80").is_none());
}

#[tokio::test]
async fn reauthentication_needs_a_saved_connection_and_keeps_local_drafts_on_failure() {
    let (state, session) = test_state(Url::parse("http://127.0.0.1:1/api/v4/").unwrap());
    let missing = state.reauthenticate("token".into()).await.unwrap_err();
    assert_eq!(missing.code, "AUTH_REQUIRED");

    let saved = SavedConnection {
        instance_url: "https://127.0.0.1:1/".into(),
        user: session.public.user.clone(),
        server_version: None,
        credential_key: session.account.clone(),
        bearer: false,
    };
    state
        .blocking(move |inner| inner.store.set_setting("connection", &saved))
        .await
        .unwrap();
    state
        .save_local_draft(session.public.id.clone(), "composer".into(), "本文".into())
        .await
        .unwrap();
    let unreachable = state.reauthenticate("token".into()).await.unwrap_err();
    assert!(matches!(unreachable.code.as_str(), "NETWORK" | "TIMEOUT"));
    let draft = state
        .local_draft(session.public.id.clone(), "composer".into())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(draft.body, "本文");
}

#[test]
fn svg_images_are_recognised_from_their_text() {
    assert_eq!(
        sniff_image_type(br#"<svg xmlns="http://www.w3.org/2000/svg"></svg>"#),
        Some("image/svg+xml")
    );
    assert_eq!(
        sniff_image_type("\u{feff}<?xml version=\"1.0\"?>\n<!-- logo -->\n<svg></svg>".as_bytes()),
        Some("image/svg+xml")
    );
    assert_eq!(
        sniff_image_type(b"<html><body><svg></svg></body></html>"),
        None
    );
    assert_eq!(
        sniff_image_type(b"\0\0\0\x1cftypavif\0\0\0\0"),
        Some("image/avif")
    );
    let mut bitmap = b"BM".to_vec();
    bitmap.resize(26, 0);
    assert_eq!(sniff_image_type(&bitmap), Some("image/bmp"));
    let mut icon = vec![0, 0, 1, 0];
    icon.resize(22, 0);
    assert_eq!(sniff_image_type(&icon), Some("image/x-icon"));
    assert_eq!(sniff_image_type(b"BMW is a car maker, not a bitmap"), None);
    assert_eq!(sniff_image_type(b"plain text"), None);
}

#[test]
fn markdown_images_only_allow_same_instance_uploads() {
    let base = "https://gitlab.example/GitLab/";
    assert!(instance_markdown_image_url(
        base,
        "https://gitlab.example/GitLab/group/repo/uploads/ab/photo.png"
    )
    .is_some());
    assert!(
        instance_markdown_image_url(base, "https://gitlab.example/GitLab/uploads/a.png").is_some()
    );
    assert!(instance_markdown_image_url(base, "https://gitlab.example/GitLab/api/v4/projects/42/repository/files/docs%2Fimg%20a.png/raw?ref=main").is_some());
    for bad in [
        "https://gitlab.example/GitLab/api/v4/projects/42/repository/files/docs%2Fimg.png/raw",
        "https://gitlab.example/GitLab/api/v4/projects/42/repository/files/docs/img.png/raw?ref=main",
        "https://gitlab.example/GitLab/api/v4/projects/42/repository/files/%2e%2e/raw?ref=main",
        "https://gitlab.example/GitLab/api/v4/projects/42/repository/files/a.png/raw?ref=main&x=1",
        "https://gitlab.example/GitLab/api/v4/projects/group%2Frepo/repository/files/a.png/raw?ref=main",
        "https://other.example/GitLab/group/repo/uploads/a.png",
        "http://gitlab.example/GitLab/uploads/a.png",
        "https://gitlab.example/GitLab/api/v4/user",
        "https://gitlab.example/GitLab/group/repo/-/raw/main/secrets.txt",
        "https://gitlab.example/GitLab/uploads/%2e%2e/api/v4/user",
    ] {
        assert!(instance_markdown_image_url(base, bad).is_none(), "{bad}");
    }
}

#[test]
fn a_git_lfs_image_is_read_from_the_storage_gitlab_names() {
    let raw = |query: &str| {
        Url::parse(&format!(
            "https://gitlab.example/api/v4/projects/42/repository/files/a.png/raw?{query}"
        ))
        .unwrap()
    };
    assert_eq!(with_lfs_content(raw("ref=main")), raw("ref=main&lfs=true"));
    let upload = Url::parse("https://gitlab.example/group/repo/uploads/ab/photo.png").unwrap();
    assert_eq!(with_lfs_content(upload.clone()), upload);

    let asked = raw("ref=main&lfs=true");
    let storage = "https://storage.example/lfs/ab/cd?signature=1";
    assert_eq!(
        lfs_storage_url(&asked, Some(storage)).unwrap().as_str(),
        storage
    );
    assert!(lfs_storage_url(&upload, Some(storage)).is_none());
    for refused in [
        None,
        Some("/users/sign_in"),
        Some("https://gitlab.example/users/sign_in"),
        Some("http://storage.example/lfs/ab/cd"),
        Some("https://user:secret@storage.example/lfs/ab/cd"),
    ] {
        assert!(lfs_storage_url(&asked, refused).is_none(), "{refused:?}");
    }
}

#[test]
fn project_uploads_are_read_through_the_api() {
    let base = "https://gitlab.example/GitLab/";
    let api = |input: &str| {
        project_upload_api_url(base, &Url::parse(input).unwrap()).map(|url| url.to_string())
    };
    assert_eq!(
        api("https://gitlab.example/GitLab/group/sub/repo/uploads/0123abcd/photo%20a.png").as_deref(),
        Some("https://gitlab.example/GitLab/api/v4/projects/group%2Fsub%2Frepo/uploads/0123abcd/photo%20a.png")
    );
    assert_eq!(
        api("https://gitlab.example/GitLab/-/project/42/uploads/0123abcd/photo.png").as_deref(),
        Some("https://gitlab.example/GitLab/api/v4/projects/42/uploads/0123abcd/photo.png")
    );
    for kept in [
        "https://gitlab.example/GitLab/uploads/-/system/user/avatar/1/a.png",
        "https://gitlab.example/GitLab/repo/uploads/0123abcd/photo.png",
        "https://gitlab.example/GitLab/group/repo/uploads/0123abcd/photo.png?x=1",
        "https://gitlab.example/GitLab/-/project/x/uploads/0123abcd/photo.png",
    ] {
        assert_eq!(api(kept), None, "{kept}");
    }
}

#[test]
fn attachments_are_read_only_from_project_uploads_of_the_instance() {
    let base = "https://gitlab.example/GitLab/";
    let api = |input: &str| instance_upload_api_url(base, input).map(|url| url.to_string());
    assert_eq!(
        api("https://gitlab.example/GitLab/group/repo/uploads/0123abcd/build%20log.txt").as_deref(),
        Some("https://gitlab.example/GitLab/api/v4/projects/group%2Frepo/uploads/0123abcd/build%20log.txt")
    );
    assert_eq!(
        api("https://gitlab.example/GitLab/-/project/42/uploads/0123abcd/log.txt").as_deref(),
        Some("https://gitlab.example/GitLab/api/v4/projects/42/uploads/0123abcd/log.txt")
    );
    for refused in [
        "https://other.example/GitLab/group/repo/uploads/0123abcd/log.txt",
        "http://gitlab.example/GitLab/group/repo/uploads/0123abcd/log.txt",
        "https://user:pass@gitlab.example/GitLab/group/repo/uploads/0123abcd/log.txt",
        "https://gitlab.example/GitLab/uploads/-/system/user/avatar/1/a.png",
        "https://gitlab.example/GitLab/api/v4/projects/42/repository/files/secret.txt/raw?ref=main",
        "https://gitlab.example/GitLab/group/repo/uploads/0123abcd/%2e%2e/log.txt",
        "/group/repo/uploads/0123abcd/log.txt",
    ] {
        assert_eq!(api(refused), None, "{refused}");
    }
}

#[test]
fn gravatar_urls_are_accepted_only_over_https_from_gravatar() {
    assert!(gravatar_url("https://secure.gravatar.com/avatar/abc?s=80&d=identicon").is_some());
    assert!(gravatar_url("https://www.gravatar.com/avatar/abc?s=80&d=identicon").is_some());
    for rejected in [
        "http://www.gravatar.com/avatar/abc?s=80",
        "https://secure.gravatar.com/profile/abc",
        "https://secure.gravatar.com:8443/avatar/abc",
        "https://user@secure.gravatar.com/avatar/abc",
        "https://secure.gravatar.com.evil/avatar/abc",
        "/avatar/abc",
    ] {
        assert!(gravatar_url(rejected).is_none(), "{rejected}");
    }
}

#[tokio::test]
async fn a_restored_session_stays_when_gitlab_confirms_its_user() {
    let (api, started, release, server) =
        spawn_http_response("200 OK", r#"{"id":1,"username":"fixture"}"#);
    let (state, session) = test_state(api);
    let worker = state.clone();
    let id = session.public.id.clone();
    let pending = tokio::spawn(async move { worker.verify_session(id).await });
    started.await.unwrap();
    release.send(()).unwrap();
    pending.await.unwrap().unwrap();
    assert!(state.active(&session.public.id).is_ok());
    server.join().unwrap();
}

async fn put_saved_answer(state: &Arc<NativeState>, session: &LiveSession, key: &str) {
    let (account, key) = (session.account.clone(), key.to_owned());
    state
        .blocking(move |inner| {
            inner.store.put(
                &account,
                &key,
                &Snapshot {
                    data: serde_json::json!([]),
                    // Saved before any read the test starts: an answer saved in the same
                    // millisecond as a read is queued is taken as that read's answer.
                    fetched_at: now_ms() - 1_000,
                    source: "network".into(),
                    next_page: None,
                    total_pages: None,
                    completeness: "complete".into(),
                },
            )
        })
        .await
        .unwrap();
}

async fn has_saved_answer(state: &Arc<NativeState>, session: &LiveSession, key: &str) -> bool {
    let (account, key) = (session.account.clone(), key.to_owned());
    state
        .blocking(move |inner| inner.store.get(&account, &key))
        .await
        .unwrap()
        .is_some()
}

#[tokio::test]
async fn a_check_that_says_nothing_about_the_token_keeps_the_restored_session_and_its_cache() {
    for (status, body) in [
        ("429 Too Many Requests", "{}"),
        ("403 Forbidden", "{}"),
        ("404 Not Found", "{}"),
        ("302 Found", "{}"),
        ("200 OK", "<html>proxy</html>"),
        ("502 Bad Gateway", "{}"),
    ] {
        let (api, started, release, server) = spawn_http_response(status, body);
        let (state, session) = test_state(api);
        put_saved_answer(&state, &session, "cached").await;
        let worker = state.clone();
        let id = session.public.id.clone();
        let pending = tokio::spawn(async move { worker.verify_session(id).await });
        started.await.unwrap();
        release.send(()).unwrap();
        pending.await.unwrap().unwrap();
        assert!(state.active(&session.public.id).is_ok(), "{status}");
        assert!(
            has_saved_answer(&state, &session, "cached").await,
            "{status}"
        );
        server.join().unwrap();
    }
}

#[tokio::test]
async fn a_refused_token_ends_the_restored_session_and_removes_its_cache() {
    let (api, started, release, server) = spawn_http_response("401 Unauthorized", "{}");
    let (state, session) = test_state(api);
    put_saved_answer(&state, &session, "cached").await;
    let worker = state.clone();
    let id = session.public.id.clone();
    let pending = tokio::spawn(async move { worker.verify_session(id).await });
    started.await.unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "AUTH_REQUIRED");
    assert!(state.active(&session.public.id).is_err());
    assert!(!has_saved_answer(&state, &session, "cached").await);
    server.join().unwrap();
}

#[tokio::test]
async fn a_refused_read_removes_only_its_own_saved_answer() {
    for status in ["403 Forbidden", "404 Not Found"] {
        let (api, started, release, server) = spawn_http_response(status, "{}");
        let (state, session) = test_state(api);
        let input = projects_input(&session, ReadMode::NetworkOnly);
        let key = query_key(&input.query).unwrap();
        put_saved_answer(&state, &session, &key).await;
        put_saved_answer(&state, &session, "cached").await;
        let worker = state.clone();
        let pending = tokio::spawn(async move { worker.query(input).await });
        started.await.unwrap();
        release.send(()).unwrap();
        assert!(pending.await.unwrap().is_err(), "{status}");
        assert!(!has_saved_answer(&state, &session, &key).await, "{status}");
        assert!(
            has_saved_answer(&state, &session, "cached").await,
            "{status}"
        );
        assert!(state.active(&session.public.id).is_ok(), "{status}");
        server.join().unwrap();
    }
}

#[tokio::test]
async fn a_refused_read_with_an_expired_token_removes_the_account_cache_and_ends_the_session() {
    let (api, started, release, server) = spawn_http_response("401 Unauthorized", "{}");
    let (state, session) = test_state(api);
    put_saved_answer(&state, &session, "cached").await;
    let input = projects_input(&session, ReadMode::NetworkOnly);
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.query(input).await });
    started.await.unwrap();
    release.send(()).unwrap();
    // Ending the session cancels the read itself, so it answers as cancelled.
    assert!(pending.await.unwrap().is_err());
    assert!(!has_saved_answer(&state, &session, "cached").await);
    assert!(state.active(&session.public.id).is_err());
    server.join().unwrap();
}

#[tokio::test]
async fn a_refused_write_keeps_the_saved_answers_it_does_not_change() {
    let (api, started, release, server) = spawn_http_response("403 Forbidden", "{}");
    let (state, session) = test_state(api);
    put_saved_answer(&state, &session, "cached").await;
    let input = MutationInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        action: comment_action(),
        local_draft_key: None,
    };
    let worker = state.clone();
    let pending = tokio::spawn(async move { worker.mutate(input).await });
    tokio::time::timeout(Duration::from_secs(5), started)
        .await
        .unwrap()
        .unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "FORBIDDEN");
    assert!(has_saved_answer(&state, &session, "cached").await);
    assert!(state.active(&session.public.id).is_ok());
    server.join().unwrap();
}

#[tokio::test]
async fn a_restored_session_whose_token_names_another_user_is_ended_and_its_cache_removed() {
    let (api, started, release, server) =
        spawn_http_response("200 OK", r#"{"id":2,"username":"someone"}"#);
    let (state, session) = test_state(api);
    let account = session.account.clone();
    state
        .blocking(move |inner| {
            inner.store.put(
                &account,
                "cached",
                &Snapshot {
                    data: serde_json::json!([]),
                    fetched_at: now_ms(),
                    source: "network".into(),
                    next_page: None,
                    total_pages: None,
                    completeness: "complete".into(),
                },
            )
        })
        .await
        .unwrap();
    let worker = state.clone();
    let id = session.public.id.clone();
    let pending = tokio::spawn(async move { worker.verify_session(id).await });
    started.await.unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "AUTH_REQUIRED");
    assert!(state.active(&session.public.id).is_err());
    let account = session.account.clone();
    assert!(state
        .blocking(move |inner| inner.store.get(&account, "cached"))
        .await
        .unwrap()
        .is_none());
    server.join().unwrap();
}

#[test]
fn a_full_image_cache_lets_go_of_its_oldest_entry_only() {
    let mut cache = ImageCache::new(3);
    for key in ["a", "b", "c"] {
        cache.insert(key.into(), Some(key.into()));
    }
    // Replacing an entry keeps its place and does not evict another.
    cache.insert("a".into(), None);
    assert_eq!(cache.get("a"), Some(&None));
    assert!(cache.get("b").is_some() && cache.get("c").is_some());
    cache.insert("d".into(), Some("d".into()));
    assert!(cache.get("a").is_none());
    assert!(cache.get("b").is_some() && cache.get("c").is_some() && cache.get("d").is_some());
    cache.insert("e".into(), None);
    assert!(cache.get("b").is_none());
    assert_eq!(cache.entries.len(), 3);
    assert_eq!(cache.order, ["c", "d", "e"]);
    cache.clear();
    assert!(cache.entries.is_empty() && cache.order.is_empty());
    cache.insert("f".into(), None);
    assert_eq!(cache.order, ["f"]);
}

async fn available_becomes(slots: &Semaphore, wanted: usize) {
    for _ in 0..200 {
        if slots.available_permits() == wanted {
            return;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(slots.available_permits(), wanted);
}

#[tokio::test]
async fn short_memory_takes_slots_only_as_reads_give_them_back() {
    let slots = Arc::new(Semaphore::new(8));
    let busy = slots.clone().acquire_many_owned(6).await.unwrap();
    let reduction = Reduction::start(&slots, 5, &CancellationToken::new());
    // Only the two free slots go at once; the reads in progress keep theirs.
    assert_eq!(slots.available_permits(), 0);
    drop(busy);
    available_becomes(&slots, 3).await;
    reduction.end();
    assert_eq!(slots.available_permits(), 8);
}

#[tokio::test]
async fn slots_come_back_when_memory_recovers_before_reads_finish() {
    let slots = Arc::new(Semaphore::new(8));
    let busy = slots.clone().acquire_many_owned(8).await.unwrap();
    let reduction = Reduction::start(&slots, 5, &CancellationToken::new());
    reduction.end();
    drop(busy);
    available_becomes(&slots, 8).await;
    tokio::time::sleep(Duration::from_millis(20)).await;
    assert_eq!(slots.available_permits(), 8);

    let ended = CancellationToken::new();
    let busy = slots.clone().acquire_many_owned(8).await.unwrap();
    let _reduction = Reduction::start(&slots, 5, &ended);
    ended.cancel();
    tokio::time::sleep(Duration::from_millis(20)).await;
    drop(busy);
    assert_eq!(slots.available_permits(), 8);
}

/// Only reads the Windows credential store: it refuses a token this long before writing it.
#[cfg(windows)]
#[test]
fn a_connection_that_cannot_be_saved_keeps_the_previous_accounts_text_and_receipts() {
    let (state, live) = test_state(Url::parse("http://127.0.0.1:9/").unwrap());
    let saved = |credential_key: String| SavedConnection {
        instance_url: "https://fixture.invalid/".into(),
        user: live.public.user.clone(),
        server_version: None,
        credential_key,
        bearer: false,
    };
    let previous = saved(live.account.clone());
    let next = saved(uuid::Uuid::new_v4().to_string());
    let session = make_session(next.clone(), reqwest::Client::new()).unwrap();
    let mut inner = state.inner.lock().unwrap();
    inner.store.set_setting("connection", &previous).unwrap();
    inner
        .store
        .save_draft(&live.account, "draft", "unsent")
        .unwrap();
    inner
        .store
        .begin_operation(&live.account, "1:2", &serde_json::json!({"id": "unknown"}))
        .unwrap();

    let error = install_connection(&mut inner, next, session, &"x".repeat(3000)).unwrap_err();

    assert_eq!(error.code, "STORAGE");
    let kept: SavedConnection = inner.store.setting("connection").unwrap().unwrap();
    assert_eq!(kept.credential_key, live.account);
    assert_eq!(
        inner
            .store
            .draft(&live.account, "draft")
            .unwrap()
            .unwrap()
            .body,
        "unsent"
    );
    assert!(inner
        .store
        .pending_operation(&live.account, "1:2")
        .unwrap()
        .is_some());
}

/// Saves the comment's text as its composer does, then posts it.
async fn post_saved_comment(
    state: &Arc<NativeState>,
    session: &LiveSession,
) -> tokio::task::JoinHandle<Result<(), AppError>> {
    let id = session.public.id.clone();
    state
        .save_local_draft(id.clone(), "composer".into(), "テストコメント".into())
        .await
        .unwrap();
    let worker = state.clone();
    tokio::spawn(async move {
        worker
            .mutate(MutationInput {
                session_id: id,
                request_id: uuid::Uuid::new_v4().to_string(),
                action: comment_action(),
                local_draft_key: Some("composer".into()),
            })
            .await
    })
}

/// Whether the comment's text and its receipt are on disk.
fn kept(state: &NativeState, session: &LiveSession) -> (bool, bool) {
    let inner = state.inner.lock().unwrap();
    (
        inner
            .store
            .draft(&session.account, "composer")
            .unwrap()
            .is_some(),
        inner
            .store
            .pending_operation(&session.account, &operation_resource("7", "1").unwrap())
            .unwrap()
            .is_some(),
    )
}

#[tokio::test]
async fn a_refused_comment_keeps_its_text_and_can_be_posted_again() {
    let (api, started, release, server) =
        spawn_http_response("422 Unprocessable Entity", r#"{"message":"refused"}"#);
    let (state, session) = test_state(api);
    let pending = post_saved_comment(&state, &session).await;
    started.await.unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "INVALID_INPUT");
    assert_eq!(kept(&state, &session), (true, false));
    server.join().unwrap();
}

#[tokio::test]
async fn a_session_that_ends_while_posting_leaves_the_result_unknown() {
    let (api, started, release, server) = spawn_http_response("200 OK", r#"{"id":1}"#);
    let (state, session) = test_state(api);
    let pending = post_saved_comment(&state, &session).await;
    started.await.unwrap();
    session.cancelled.cancel();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "UNKNOWN_OUTCOME");
    assert_eq!(kept(&state, &session), (true, true));
    release.send(()).unwrap();
    server.join().unwrap();
}

#[tokio::test]
async fn a_post_whose_record_cannot_be_updated_is_not_reported_as_done() {
    let (api, started, release, server) = spawn_http_response("200 OK", r#"{"id":1}"#);
    let (state, session) = test_state(api);
    let pending = post_saved_comment(&state, &session).await;
    started.await.unwrap();
    state
        .inner
        .lock()
        .unwrap()
        .store
        .finish_operation(&session.account, &operation_resource("7", "1").unwrap())
        .unwrap();
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "UNKNOWN_OUTCOME");
    assert!(kept(&state, &session).0);
    server.join().unwrap();
}

#[tokio::test]
async fn nothing_is_sent_without_a_receipt_or_the_saved_text() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let address = listener.local_addr().unwrap();
    let (state, session) = test_state(Url::parse(&format!("http://{address}/api/v4/")).unwrap());
    let input = |local_draft_key: Option<String>| MutationInput {
        session_id: session.public.id.clone(),
        request_id: uuid::Uuid::new_v4().to_string(),
        action: comment_action(),
        local_draft_key,
    };
    let missing = state.mutate(input(Some("composer".into()))).await;
    assert_eq!(missing.unwrap_err().code, "INVALID_INPUT");
    // An earlier write of this MR is still unknown.
    state
        .inner
        .lock()
        .unwrap()
        .store
        .begin_operation(
            &session.account,
            &operation_resource("7", "1").unwrap(),
            &serde_json::json!({"id": "earlier"}),
        )
        .unwrap();
    let refused = state.mutate(input(None)).await;
    assert_eq!(refused.unwrap_err().code, "UNKNOWN_OUTCOME");
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
}

#[tokio::test]
async fn a_receipt_cannot_be_acknowledged_while_its_write_is_being_sent() {
    let (api, started, release, server) = spawn_http_response("500 Internal Server Error", "{}");
    let (state, session) = test_state(api);
    let pending = post_saved_comment(&state, &session).await;
    started.await.unwrap();
    let id = session.public.id.clone();
    let receipt = state
        .pending_operation(id.clone(), "7".into(), "1".into())
        .await
        .unwrap()
        .unwrap();
    let acknowledged = tokio::time::timeout(
        Duration::from_millis(200),
        state.acknowledge_pending_operation(id, "7".into(), "1".into(), receipt.id),
    )
    .await;
    assert!(acknowledged.is_err(), "it waits for the write to end");
    release.send(()).unwrap();
    assert_eq!(pending.await.unwrap().unwrap_err().code, "UNKNOWN_OUTCOME");
    assert_eq!(kept(&state, &session), (true, true));
    server.join().unwrap();
}

#[tokio::test]
async fn an_upload_without_a_readable_answer_keeps_its_receipt() {
    let (api, started, release, server) = spawn_http_response("201 Created", "<html>login</html>");
    let (state, session) = test_state(api);
    release.send(()).unwrap();
    let error = state.upload_attachment(upload_input(&session)).await;
    assert_eq!(error.unwrap_err().code, "UNKNOWN_OUTCOME");
    assert!(kept(&state, &session).1);
    started.await.unwrap();
    server.join().unwrap();

    let (api, started, server) = spawn_transport_failure();
    let (state, session) = test_state(api);
    let error = state.upload_attachment(upload_input(&session)).await;
    assert_eq!(error.unwrap_err().code, "UNKNOWN_OUTCOME");
    assert!(kept(&state, &session).1);
    started.await.unwrap();
    server.join().unwrap();
}

/// Answers each connection with the next of `answers` (a status line and a body), then stops.
fn image_server(answers: Vec<(&'static str, &'static [u8])>) -> Url {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = Url::parse(&format!("http://{}/", listener.local_addr().unwrap())).unwrap();
    std::thread::spawn(move || {
        for (status, body) in answers {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0u8; 4096];
            let _ = stream.read(&mut request);
            write!(stream, "HTTP/1.1 {status}\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).unwrap();
            stream.write_all(body).unwrap();
        }
    });
    base
}

#[tokio::test]
async fn images_that_fail_for_a_moment_are_not_taken_for_missing_ones() {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap();
    let gif: &[u8] = b"GIF89a";
    for status in [
        "500 Internal Server Error",
        "502 Bad Gateway",
        "429 Too Many Requests",
        "401 Unauthorized",
    ] {
        let url = image_server(vec![(status, b"")]);
        assert_eq!(fetch_image_data(&client, url, 100).await, None, "{status}");
    }
    let url = image_server(vec![("404 Not Found", b"")]);
    assert_eq!(fetch_image_data(&client, url, 100).await, Some(None));
    let url = image_server(vec![("200 OK", gif)]);
    assert!(matches!(
        fetch_image_data(&client, url, 100).await,
        Some(Some(image)) if image.starts_with("data:image/gif;base64,")
    ));

    // The upload's API fails for a moment and its web route answers with the sign-in page.
    let url = image_server(vec![("503 Service Unavailable", b""), ("302 Found", b"")]);
    let api = Some(url.join("api").unwrap());
    assert_eq!(fetch_markdown_image(&client, api, url).await, None);
    // The API answers that there is no such file (GitLab before 17.4), and so does the web route.
    let url = image_server(vec![("404 Not Found", b""), ("302 Found", b"")]);
    let api = Some(url.join("api").unwrap());
    assert_eq!(fetch_markdown_image(&client, api, url).await, Some(None));
}

/// Answers each connection with the next of `answers` (a status line, headers and a body), and
/// returns the requests it got.
fn video_server(
    answers: Vec<(&'static str, &'static str, &'static [u8])>,
) -> (Url, std::thread::JoinHandle<Vec<String>>) {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = Url::parse(&format!("http://{}/", listener.local_addr().unwrap())).unwrap();
    let server = std::thread::spawn(move || {
        let mut requests = Vec::new();
        for (status, headers, body) in answers {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0u8; 4096];
            let read = stream.read(&mut request).unwrap();
            requests.push(String::from_utf8_lossy(&request[..read]).to_ascii_lowercase());
            write!(
                stream,
                "HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            )
            .unwrap();
            stream.write_all(body).unwrap();
        }
        requests
    });
    (base, server)
}

#[tokio::test]
async fn videos_are_read_in_parts_where_the_server_can_and_whole_elsewhere() {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap();
    let file: &[u8] = b"\0\0\0\x10ftypisom0123";
    let range = |start, last| video::Range { start, last };

    let (url, server) = video_server(vec![
        (
            "206 Partial Content",
            "Content-Range: bytes 0-15/16\r\n",
            file,
        ),
        (
            "206 Partial Content",
            "Content-Range: bytes 12-15/16\r\n",
            &file[12..],
        ),
    ]);
    for (start, bytes) in [(0, file), (12, &file[12..])] {
        let fetched = fetch_video(&client, url.clone(), range(start, 99)).await;
        assert!(
            matches!(fetched, Ok(video::Fetched::Part(part)) if part.bytes == bytes && part.start == start && part.total == 16)
        );
    }
    let requests = server.join().unwrap();
    assert!(
        requests[0].contains("range: bytes=0-99") && requests[1].contains("range: bytes=12-99")
    );

    // Another part than the one asked for, a page in place of the file, and a refusal.
    let (url, _server) = video_server(vec![
        (
            "206 Partial Content",
            "Content-Range: bytes 0-15/16\r\n",
            file,
        ),
        ("200 OK", "", b"<!DOCTYPE html>"),
        ("302 Found", "Location: https://evil.invalid/\r\n", b""),
        ("404 Not Found", "", b""),
        ("200 OK", "", file),
    ]);
    for (start, status) in [
        (12, StatusCode::BAD_GATEWAY),
        (0, StatusCode::NOT_FOUND),
        (0, StatusCode::NOT_FOUND),
        (0, StatusCode::NOT_FOUND),
    ] {
        let fetched = fetch_video(&client, url.clone(), range(start, 99)).await;
        assert_eq!(fetched.err(), Some(status));
    }
    let whole = fetch_video(&client, url, range(12, 99)).await;
    assert!(matches!(whole, Ok(video::Fetched::Whole(bytes)) if bytes == file));
}

#[tokio::test]
async fn a_video_is_read_only_from_the_connected_gitlab_and_for_its_session() {
    let (state, session) = test_state(Url::parse("https://fixture.invalid/api/v4/").unwrap());
    let read = |session_id: &str, url: &str| {
        let input = VideoInput {
            session_id: session_id.to_owned(),
            source: VideoSource::GitLab(url.to_owned()),
        };
        let state = state.clone();
        async move { state.video(input, video::Range { start: 0, last: 3 }).await }
    };
    let id = session.public.id.clone();
    let upload = "https://fixture.invalid/g/p/uploads/ab/a.mp4";
    for other in [
        "https://evil.invalid/g/p/uploads/ab/a.mp4",
        "http://fixture.invalid/g/p/uploads/ab/a.mp4",
        "https://fixture.invalid/g/p/-/blob/main/a.mp4",
        "https://fixture.invalid/api/v4/user",
    ] {
        assert_eq!(
            read(&id, other).await,
            Err(StatusCode::NOT_FOUND),
            "{other}"
        );
    }
    assert_eq!(read("another", upload).await, Err(StatusCode::UNAUTHORIZED));
    // A file already read whole is not asked for again.
    session.videos.keep(upload.into(), b"0123456789".to_vec());
    assert_eq!(read(&id, upload).await.unwrap().bytes, b"0123");
    session.cancelled.cancel();
    assert_eq!(read(&id, upload).await, Err(StatusCode::UNAUTHORIZED));
}
