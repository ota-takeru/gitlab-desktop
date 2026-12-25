use crate::dto::{Action, AppError, Query, Session, User};
use crate::gitlab_api;
use crate::local_git;
use crate::storage::{
    add_timing, check_snapshot, encoded_text, fits_saving, mark_save_failed, now_ms,
    parse_snapshot, remove_set_aside, storage_error, storage_failed, too_large_to_save, CacheRule,
    EncodedSnapshot, KeyedLocalDraft, LocalDraft, ReadTiming, Snapshot, Store,
};
use crate::video::{self, VideoInput, VideoPart, VideoSource};
use reqwest::header::{HeaderMap, HeaderValue};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};
use tokio::sync::{Mutex as AsyncMutex, Semaphore};
use tokio_util::sync::CancellationToken;
use url::Url;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedConnection {
    instance_url: String,
    user: User,
    server_version: Option<String>,
    credential_key: String,
    #[serde(default)]
    bearer: bool,
}

pub struct LiveSession {
    pub public: Session,
    account: String,
    client: reqwest::Client,
    api_base: Url,
    cancelled: CancellationToken,
    requests: Mutex<HashMap<String, CancellationToken>>,
    diff_checks: gitlab_api::DiffChecks,
    query_locks: Mutex<HashMap<String, Weak<QueryLock>>>,
    slots: Arc<Semaphore>,
    /// Gravatar fetches use their own slots so an unreachable external host
    /// (common on internal networks) cannot delay GitLab queries and writes.
    external_avatar_slots: Arc<Semaphore>,
    /// Avatars and images in comments from the instance wait here, so a page of
    /// rows with pictures does not hold the slots its own data needs.
    image_slots: Arc<Semaphore>,
    /// The parts of videos wait here, so that one playing does not hold up the images.
    video_slots: Arc<Semaphore>,
    /// Reads the screen did not ask for (the workspace monitor) run in their own
    /// slots and queue, so they never delay or crowd out what is on screen.
    background_slots: Arc<Semaphore>,
    background_reads: ReadQueue,
    reads: ReadQueue,
    writes: Arc<Semaphore>,
    drafts: Arc<Semaphore>,
    local_reads: Arc<Semaphore>,
    /// Images of the linked clone wait here, a few files at a time.
    local_image_slots: Arc<Semaphore>,
    local_checks: Mutex<Vec<Weak<LocalCheck>>>,
    local_patch: Mutex<Arc<local_git::PatchCache>>,
    mutation_lock: AsyncMutex<()>,
    retry_at: AtomicU64,
    /// Avatar images already fetched for this session, as data URLs. `None`
    /// records an avatar URL that did not yield a small image.
    avatars: Mutex<ImageCache>,
    /// Session-local cache for bounded, authenticated Markdown uploads.
    images: Mutex<ImageCache>,
    /// Videos that could only be read whole, while they are played.
    videos: Arc<video::WholeVideos>,
    /// Slots kept out of use while memory is short; empty otherwise.
    reductions: Mutex<Vec<Reduction>>,
}

/// Slots of one semaphore kept out of use while memory is short. Free slots are taken at
/// once and busy ones as they are given back, so no read in progress loses its slot.
struct Reduction {
    slots: Arc<Semaphore>,
    /// How many slots are out of use; `None` once they were given back.
    taken: Arc<Mutex<Option<usize>>>,
    stop: CancellationToken,
}

impl Reduction {
    /// `ended` stops the wait for busy slots, so a session that ends does not leave it behind.
    fn start(slots: &Arc<Semaphore>, by: usize, ended: &CancellationToken) -> Self {
        let forgotten = slots.forget_permits(by);
        let reduction = Self {
            slots: slots.clone(),
            taken: Arc::new(Mutex::new(Some(forgotten))),
            stop: ended.child_token(),
        };
        if forgotten < by {
            let (slots, taken, stop) = (
                slots.clone(),
                reduction.taken.clone(),
                reduction.stop.clone(),
            );
            tauri::async_runtime::spawn(async move {
                for _ in forgotten..by {
                    let permit = tokio::select! {
                        permit = slots.clone().acquire_owned() => permit,
                        _ = stop.cancelled() => return,
                    };
                    let Ok(permit) = permit else { return };
                    let Ok(mut taken) = taken.lock() else { return };
                    // Given back meanwhile: the slot returns to use when `permit` drops.
                    let Some(count) = taken.as_mut() else { return };
                    permit.forget();
                    *count += 1;
                }
            });
        }
        reduction
    }

    fn end(self) {
        self.stop.cancel();
        if let Ok(mut taken) = self.taken.lock() {
            if let Some(count) = taken.take() {
                self.slots.add_permits(count);
            }
        }
    }
}

/// Only live reads need a revision. Waiters for the same key share it and
/// sample it after acquiring their slot, just before starting the request.
struct ReadQueue {
    pending: Semaphore,
    // Bound callers waiting for a duplicate or for admission, even if GitLab stalls.
    waiting: Semaphore,
}

impl ReadQueue {
    fn new(capacity: usize) -> Self {
        Self {
            pending: Semaphore::new(capacity),
            waiting: Semaphore::new(48),
        }
    }
}

fn queue_busy() -> AppError {
    AppError::new("QUEUE_BUSY", "処理待ちが多すぎます。").key("native.queue.busy")
}

#[derive(Default)]
struct QueryLock {
    gate: AsyncMutex<()>,
    revision: AtomicU64,
}

impl LiveSession {
    fn query_lock(&self, key: &str) -> Result<Arc<QueryLock>, AppError> {
        let mut locks = self.query_locks.lock().map_err(storage_failed)?;
        locks.retain(|_, lock| lock.strong_count() > 0);
        let lock = locks.get(key).and_then(Weak::upgrade).unwrap_or_default();
        locks.insert(key.to_owned(), Arc::downgrade(&lock));
        Ok(lock)
    }

    /// Match the same keys as Store::clear_account_queries. Full clears
    /// (including ambiguous writes) still invalidate every pending response.
    fn invalidate_reads(&self, rules: Option<&[CacheRule]>) -> Result<(), AppError> {
        let locks = self.query_locks.lock().map_err(storage_failed)?;
        for (key, weak) in locks.iter() {
            let Some(lock) = weak.upgrade() else { continue };
            if let Some(rules) = rules {
                let query: serde_json::Value =
                    serde_json::from_str(key).map_err(|_| storage_error())?;
                if !rules.iter().any(|rule| rule.matches(&query)) {
                    continue;
                }
            }
            lock.revision.fetch_add(1, Ordering::SeqCst);
        }
        Ok(())
    }

    /// While memory is short, at most 2 images and 1 background read start at once,
    /// instead of 4 and 2. Reads for the screen keep their 8 slots: opening an MR's changes
    /// waits on about seven of them at once, so fewer slots would add half a second per round.
    fn limit_for_memory(&self, constrained: bool) {
        let Ok(mut reductions) = self.reductions.lock() else {
            return;
        };
        if constrained && reductions.is_empty() {
            *reductions = vec![
                Reduction::start(&self.image_slots, 2, &self.cancelled),
                Reduction::start(&self.background_slots, 1, &self.cancelled),
            ];
        } else if !constrained {
            for reduction in reductions.drain(..) {
                reduction.end();
            }
        }
    }
}

const AVATAR_CACHE_LIMIT: usize = 512;
const AVATAR_MAX_BYTES: usize = 256 * 1024;
const MARKDOWN_IMAGE_MAX_BYTES: usize = 3 * 1024 * 1024;
const MARKDOWN_IMAGE_CACHE_LIMIT: usize = 12;

/// Fetched images by URL. When full, the oldest entry makes room for a new one,
/// so the pictures on screen are not all fetched again at once.
struct ImageCache {
    entries: HashMap<String, Option<String>>,
    order: VecDeque<String>,
    limit: usize,
}

impl ImageCache {
    fn new(limit: usize) -> Self {
        Self {
            entries: HashMap::new(),
            order: VecDeque::new(),
            limit,
        }
    }

    fn get(&self, key: &str) -> Option<&Option<String>> {
        self.entries.get(key)
    }

    fn insert(&mut self, key: String, value: Option<String>) {
        if let Some(entry) = self.entries.get_mut(&key) {
            *entry = value;
            return;
        }
        while self.entries.len() >= self.limit {
            let Some(oldest) = self.order.pop_front() else {
                break;
            };
            self.entries.remove(&oldest);
        }
        self.order.push_back(key.clone());
        self.entries.insert(key, value);
    }

    fn clear(&mut self) {
        self.entries.clear();
        self.order.clear();
    }
}

struct Inner {
    active: Option<Arc<LiveSession>>,
    store: Store,
    /// Whether memory was last reported short; a session made active follows it.
    memory_constrained: bool,
}

pub struct NativeState {
    inner: Arc<Mutex<Inner>>,
    lifecycle: AsyncMutex<()>,
    directory: PathBuf,
    /// The memory state last reported, applied under the store lock.
    memory_constrained: Arc<AtomicBool>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingOperation {
    pub id: String,
    pub action: Action,
    pub started_at: u64,
}

fn operation_resource(project: &str, iid: &str) -> Result<String, AppError> {
    if [project, iid].iter().any(|value| {
        value.is_empty()
            || value.len() > 20
            || !value.bytes().all(|byte| byte.is_ascii_digit())
            || value.bytes().all(|byte| byte == b'0')
    }) {
        return Err(AppError::new(
            "INVALID_INPUT",
            "有効なプロジェクトIDとMR番号を指定してください。",
        )
        .key("native.input.mergeRequest"));
    }
    Ok(format!(
        "{}:{}",
        project.trim_start_matches('0'),
        iid.trim_start_matches('0')
    ))
}

fn validate_receipt_id(receipt_id: &str) -> Result<(), AppError> {
    let parsed = uuid::Uuid::parse_str(receipt_id).map_err(|_| {
        AppError::new("INVALID_INPUT", "送信記録の識別子が正しくありません。")
            .key("native.input.receiptId")
    })?;
    if receipt_id.len() != 36 || parsed.hyphenated().to_string() != receipt_id {
        return Err(
            AppError::new("INVALID_INPUT", "送信記録の識別子が正しくありません。")
                .key("native.input.receiptId"),
        );
    }
    Ok(())
}

fn cancelled() -> AppError {
    AppError::new(
        "CANCELLED",
        "接続またはデータが変わりました。再読み込みしてください。",
    )
    .key("native.connection.changed")
}
fn not_attachment() -> AppError {
    AppError::new(
        "INVALID_INPUT",
        "接続先GitLabの添付ファイルだけを読めます。",
    )
    .key("native.link.notAttachment")
}
fn auth_required() -> AppError {
    AppError::new(
        "AUTH_REQUIRED",
        "GitLabに接続されていません。再接続してください。",
    )
    .key("native.connection.notConnected")
}
/// A token rejected while the user is entering one on the connection form.
fn invalid_token(from_glab: bool) -> AppError {
    if from_glab {
        AppError::new(
            "AUTH_REQUIRED",
            "glabのアクセストークンが無効か期限切れです。glab側で認証を更新するか、トークンを直接入力してください。",
        )
        .key("native.connection.glabTokenInvalid")
    } else {
        AppError::new(
            "AUTH_REQUIRED",
            "アクセストークンが無効か期限切れです。新しいトークンを入力してください。",
        )
        .key("native.connection.tokenInvalid")
    }
}

pub fn normalize_instance(input: &str) -> Result<Url, AppError> {
    let invalid = || {
        AppError::new(
            "INVALID_INPUT",
            "HTTPSのGitLab URLを指定してください。資格情報・クエリ・フラグメントは指定できません。",
        )
        .key("native.connection.httpsUrl")
    };
    if input.len() > 2048 {
        return Err(invalid());
    }
    let mut url = Url::parse(input.trim()).map_err(|_| invalid())?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid());
    }
    // Reject encoded separators/dot segments to keep the registered base path unambiguous.
    let lower = url.path().to_ascii_lowercase();
    if lower.contains("%2f")
        || lower.contains("%5c")
        || lower.contains("%2e")
        || lower.contains("//")
    {
        return Err(invalid());
    }
    let path = format!("{}/", url.path().trim_end_matches('/'));
    url.set_path(&path);
    Ok(url)
}

fn account_key(instance: &str, user: &str) -> String {
    // Lowercase hex, as before: the key names each account's saved cache and drafts.
    Sha256::digest(format!("{instance}\n{user}"))
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn credential_entry(key: &str) -> Result<keyring::Entry, AppError> {
    if !cfg!(target_os = "windows") {
        return Err(AppError::new(
            "UNSUPPORTED",
            "このビルドの資格情報保存はWindowsのみ対応しています。",
        )
        .key("native.connection.credentialsWindowsOnly"));
    }
    keyring::Entry::new("GitLabDesktop", key).map_err(storage_failed)
}

fn credential_password(key: &str) -> Result<Option<String>, AppError> {
    match credential_entry(key)?.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(storage_failed(error)),
    }
}

fn restore_credential(key: &str, password: Option<&str>) -> Result<(), AppError> {
    let entry = credential_entry(key)?;
    match password {
        Some(password) => entry.set_password(password).map_err(storage_failed),
        None => match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(storage_failed(error)),
        },
    }
}

fn delete_credential(key: &str) -> Result<(), AppError> {
    match credential_entry(key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(storage_failed(error)),
    }
}

/// Saves a verified connection and makes it the active one. The replaced account's unsent
/// comments and write receipts go last, together with the saved connection, so a failure
/// leaves that account as it was.
fn install_connection(
    inner: &mut Inner,
    saved: SavedConnection,
    session: Arc<LiveSession>,
    token: &str,
) -> Result<(), AppError> {
    let previous: Option<SavedConnection> = inner.store.setting("connection")?;
    let replacing = previous
        .as_ref()
        .filter(|previous| previous.credential_key != saved.credential_key);
    let new_credential = credential_password(&saved.credential_key)?;
    let previous_credential = replacing
        .map(|previous| credential_password(&previous.credential_key))
        .transpose()?;
    // Puts both Windows credentials back and gives the error to report.
    let undo = |error: AppError, failed: AppError| {
        let new_rollback = restore_credential(&saved.credential_key, new_credential.as_deref());
        let previous_rollback =
            replacing
                .zip(previous_credential.as_ref())
                .map_or(Ok(()), |(previous, password)| {
                    restore_credential(&previous.credential_key, password.as_deref())
                });
        if new_rollback.is_err() || previous_rollback.is_err() {
            failed
        } else {
            error
        }
    };

    if credential_entry(&saved.credential_key)?
        .set_password(token)
        .is_err()
    {
        return Err(undo(
            AppError::new(
                "STORAGE",
                "Windows資格情報ストアへ保存できません。接続は保存されませんでした。",
            )
            .key("native.connection.credentialSaveFailed"),
            AppError::new(
                "STORAGE",
                "接続を保存できず、Windows資格情報の復元にも失敗しました。資格情報マネージャーを確認してください。",
            )
            .key("native.connection.saveRestoreFailed"),
        ));
    }
    if let Some(Err(error)) = replacing.map(|previous| delete_credential(&previous.credential_key))
    {
        return Err(undo(
            error,
            AppError::new(
                "STORAGE",
                "以前のWindows資格情報を削除できず、復元にも失敗しました。資格情報マネージャーを確認してください。",
            )
            .key("native.connection.oldCredentialRestoreFailed"),
        ));
    }
    // The previous account's linked clones and folders go as on disconnect.
    let settings = replacing.map(|previous| {
        [
            local_repositories_key(&previous.credential_key),
            local_scan_folders_key(&previous.credential_key),
            local_scan_declined_key(&previous.credential_key),
        ]
    });
    let replaced = replacing
        .zip(settings.as_ref())
        .map(|(previous, settings)| (previous.credential_key.as_str(), settings.as_slice()));
    if let Err(error) = inner.store.switch_connection(&saved, replaced) {
        return Err(undo(
            error,
            AppError::new(
                "STORAGE",
                "接続設定を保存できず、Windows資格情報の復元にも失敗しました。資格情報マネージャーを確認してください。",
            )
            .key("native.connection.settingsRestoreFailed"),
        ));
    }
    if let Some(old) = inner.active.take() {
        old.cancelled.cancel();
    }
    session.limit_for_memory(inner.memory_constrained);
    inner.active = Some(session);
    Ok(())
}

fn credential_headers(token: &str, bearer: bool) -> Result<HeaderMap, AppError> {
    if token.is_empty() || token.len() > 4096 {
        return Err(AppError::new(
            "INVALID_INPUT",
            "有効なアクセストークンを入力してください。",
        )
        .key("native.connection.tokenRequired"));
    }
    let mut headers = HeaderMap::new();
    let header = if bearer {
        format!("Bearer {token}")
    } else {
        token.into()
    };
    let mut value = HeaderValue::from_str(&header).map_err(|_| {
        AppError::new("INVALID_INPUT", "トークンの形式が正しくありません。")
            .key("native.connection.tokenFormat")
    })?;
    value.set_sensitive(true);
    headers.insert(
        if bearer {
            "Authorization"
        } else {
            "PRIVATE-TOKEN"
        },
        value,
    );
    Ok(headers)
}

fn http_client(token: &str, bearer: bool) -> Result<reqwest::Client, AppError> {
    let headers = credential_headers(token, bearer)?;
    reqwest::Client::builder()
        .default_headers(headers)
        .redirect(reqwest::redirect::Policy::none())
        .https_only(true)
        .connect_timeout(Duration::from_secs(5))
        .timeout(gitlab_api::REQUEST_TIMEOUT)
        // After a change of network, such as a VPN that connects, the open connection is dead
        // without either side saying so. A server that is only slow still answers the ping.
        .http2_keep_alive_interval(Duration::from_secs(4))
        .http2_keep_alive_timeout(Duration::from_secs(4))
        .user_agent(concat!("gitlab-desktop/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| {
            AppError::new("NETWORK", "HTTPSクライアントを初期化できませんでした。")
                .key("native.connection.clientFailed")
        })
}

async fn small_json(client: &reqwest::Client, url: Url) -> Result<serde_json::Value, AppError> {
    let mut response = client.get(url).send().await.map_err(|error| {
        let meaning = if error.is_timeout() { AppError::new("TIMEOUT", "接続がタイムアウトしました。").key("native.connection.timeout") }
        else { AppError::new("NETWORK", "GitLabに接続できません。ネットワーク・プロキシ・信頼済み証明書を確認してください。").key("native.connection.cannotConnect") };
        meaning.detail(gitlab_api::causes(&error))
    })?;
    match response.status().as_u16() {
        200 => (),
        401 | 429 => {
            return Err(gitlab_api::status_error(
                response.status(),
                response.headers(),
                false,
            ))
        }
        403 => {
            return Err(AppError::new(
                "FORBIDDEN",
                "このトークンではGitLab APIを利用できません。api スコープ（閲覧のみなら read_api）のトークンを使用してください。",
            ).key("native.connection.tokenScope"))
        }
        404 => {
            return Err(AppError::new(
                "NOT_FOUND",
                "GitLab APIが見つかりません。URLのベースパスを確認してください。",
            ).key("native.connection.apiNotFound"))
        }
        300..=399 => return Err(AppError::new(
            "UNSUPPORTED",
            "認証ページへの転送を検出しました。GitLab APIのURLとトークン方式を確認してください。",
        ).key("native.connection.authRedirect")),
        _ => return Err(AppError::new("NETWORK", "GitLabが接続確認に失敗しました。").key("native.connection.checkFailed")),
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| {
        AppError::new("NETWORK", "接続確認の応答を受信できませんでした。")
            .key("native.connection.checkUnreadable")
    })? {
        if body.len() + chunk.len() > 64 * 1024 {
            return Err(AppError::new("TOO_LARGE", "接続確認の応答が大きすぎます。")
                .key("native.connection.checkTooLarge"));
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| {
        AppError::new(
            "UNSUPPORTED",
            "GitLab APIのJSON応答ではありません。URLや組織の認証方式を確認してください。",
        )
        .key("native.connection.notJson")
    })
}

async fn identify(client: &reqwest::Client, api: &Url) -> Result<User, AppError> {
    let body = small_json(client, api.join("user").map_err(|_| cancelled())?).await?;
    let id = body["id"].as_u64().filter(|id| *id > 0).ok_or_else(|| {
        AppError::new("UNSUPPORTED", "本人情報の形式が対応していません。")
            .key("native.connection.unsupportedUser")
    })?;
    let username = body["username"].as_str().ok_or_else(|| {
        AppError::new("UNSUPPORTED", "本人情報の形式が対応していません。")
            .key("native.connection.unsupportedUser")
    })?;
    Ok(User {
        id: id.to_string(),
        username: username.into(),
        name: body["name"].as_str().unwrap_or(username).into(),
        avatar_url: body["avatar_url"]
            .as_str()
            .filter(|avatar| !avatar.is_empty() && avatar.len() <= 2048)
            .map(Into::into),
    })
}

fn make_session(
    saved: SavedConnection,
    client: reqwest::Client,
) -> Result<Arc<LiveSession>, AppError> {
    let instance = normalize_instance(&saved.instance_url)?;
    Ok(Arc::new(LiveSession {
        public: Session {
            id: uuid::Uuid::new_v4().to_string(),
            instance_url: instance.to_string(),
            user: saved.user,
            server_version: saved.server_version,
        },
        account: saved.credential_key,
        client,
        api_base: instance.join("api/v4/").map_err(|_| cancelled())?,
        cancelled: CancellationToken::new(),
        requests: Mutex::new(HashMap::new()),
        diff_checks: gitlab_api::DiffChecks::default(),
        query_locks: Mutex::new(HashMap::new()),
        // Opening an MR's changes reads about seven resources at once (the MR, its
        // diff, discussions, drafts, approvals, versions and commits). Each waits
        // on GitLab for about half a second, so fewer slots add that much again.
        slots: Arc::new(Semaphore::new(8)),
        external_avatar_slots: Arc::new(Semaphore::new(2)),
        image_slots: Arc::new(Semaphore::new(4)),
        video_slots: Arc::new(Semaphore::new(2)),
        background_slots: Arc::new(Semaphore::new(2)),
        background_reads: ReadQueue::new(32),
        reads: ReadQueue::new(16),
        writes: Arc::new(Semaphore::new(16)),
        drafts: Arc::new(Semaphore::new(16)),
        local_reads: Arc::new(Semaphore::new(16)),
        local_image_slots: Arc::new(Semaphore::new(4)),
        local_checks: Mutex::default(),
        local_patch: Mutex::default(),
        mutation_lock: AsyncMutex::new(()),
        retry_at: AtomicU64::new(0),
        avatars: Mutex::new(ImageCache::new(AVATAR_CACHE_LIMIT)),
        images: Mutex::new(ImageCache::new(MARKDOWN_IMAGE_CACHE_LIMIT)),
        videos: Arc::default(),
        reductions: Mutex::new(Vec::new()),
    }))
}

async fn run_blocking<T: Send + 'static>(
    inner: Arc<Mutex<Inner>>,
    job: impl FnOnce(&mut Inner) -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut inner = inner.lock().map_err(storage_failed)?;
        job(&mut inner)
    })
    .await
    .map_err(storage_failed)?
}

fn query_key(query: &Query) -> Result<String, AppError> {
    let key = serde_json::to_string(query).map_err(|_| cancelled())?;
    if key.len() > 8192 {
        return Err(AppError::new("INVALID_INPUT", "検索条件が長すぎます。")
            .key("native.query.searchTooLong"));
    }
    Ok(key)
}

/// A read's answer, or its JSON when it was already written out for saving, so the
/// same answer is not written out twice for the screen.
enum Reply {
    Snapshot(Snapshot),
    Text(String),
}

fn millis(duration: Duration) -> u64 {
    u64::try_from(duration.as_millis()).unwrap_or(u64::MAX)
}

/// In development builds, how long each GitLab read waited for a slot and took,
/// by kind only: the query itself can name private projects and searches.
fn log_query_timing(query: &Query, queued_at: u64, started_at: u64, ok: bool) {
    if cfg!(debug_assertions) {
        let kind = serde_json::to_value(query)
            .ok()
            .and_then(|value| value["kind"].as_str().map(str::to_owned))
            .unwrap_or_default();
        eprintln!(
            "[gitlab] {kind} waited {}ms, read {}ms{}",
            started_at.saturating_sub(queued_at),
            now_ms().saturating_sub(started_at),
            if ok { "" } else { " (failed)" }
        );
    }
}

pub fn database_path(directory: &Path) -> PathBuf {
    directory.join("workspace.sqlite3")
}

/// The name of the saved token in the Windows credential store, beside the database: a damaged
/// database cannot tell it any more. It is a hash of the address and the user, not a secret.
fn credential_name_path(directory: &Path) -> PathBuf {
    directory.join("credential-name")
}

/// Without this note only a damaged database leaves its token behind, so a failure is let pass.
fn note_credential(directory: &Path, key: &str) {
    let _ = std::fs::write(credential_name_path(directory), key);
}

/// Deletes the token of the account whose database is being set aside. A database damaged
/// before the note was first written leaves no name to delete by.
pub fn delete_noted_credential(directory: &Path) -> Result<(), AppError> {
    let path = credential_name_path(directory);
    match std::fs::read_to_string(&path) {
        Ok(key) if !key.is_empty() => delete_credential(&key)?,
        Ok(_) => (),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(storage_failed(error)),
    }
    std::fs::remove_file(&path).map_err(storage_failed)
}

impl NativeState {
    pub fn open(directory: &Path) -> Result<Self, AppError> {
        std::fs::create_dir_all(directory).map_err(storage_failed)?;
        Ok(Self {
            inner: Arc::new(Mutex::new(Inner {
                active: None,
                store: Store::open(&database_path(directory))?,
                memory_constrained: false,
            })),
            lifecycle: AsyncMutex::new(()),
            directory: directory.to_path_buf(),
            memory_constrained: Arc::new(AtomicBool::new(false)),
        })
    }

    async fn blocking<T: Send + 'static>(
        &self,
        job: impl FnOnce(&mut Inner) -> Result<T, AppError> + Send + 'static,
    ) -> Result<T, AppError> {
        run_blocking(self.inner.clone(), job).await
    }

    fn active(&self, id: &str) -> Result<Arc<LiveSession>, AppError> {
        self.inner
            .lock()
            .map_err(storage_failed)?
            .active
            .as_ref()
            .filter(|session| session.public.id == id && !session.cancelled.is_cancelled())
            .cloned()
            .ok_or_else(auth_required)
    }

    /// Starts or ends the lower number of reads at once while memory is short. Runs off
    /// the calling thread like `release_images`; the latest report wins if two overlap.
    pub fn set_memory_constrained(&self, constrained: bool) {
        self.memory_constrained.store(constrained, Ordering::SeqCst);
        let (inner, latest) = (self.inner.clone(), self.memory_constrained.clone());
        tauri::async_runtime::spawn_blocking(move || {
            if let Ok(mut inner) = inner.lock() {
                inner.memory_constrained = latest.load(Ordering::SeqCst);
                if let Some(session) = &inner.active {
                    session.limit_for_memory(inner.memory_constrained);
                }
            }
        });
    }

    /// Lets go of the avatars, Markdown images and videos fetched for the signed-in session; each is
    /// fetched again when shown. Runs off the calling thread, as a storage job may hold the lock.
    pub fn release_images(&self) {
        let inner = self.inner.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let session = inner.lock().ok().and_then(|inner| inner.active.clone());
            if let Some(session) = session {
                if let Ok(mut avatars) = session.avatars.lock() {
                    avatars.clear();
                }
                if let Ok(mut images) = session.images.lock() {
                    images.clear();
                }
                session.videos.clear();
            }
        });
    }

    pub async fn connect(&self, input: ConnectInput) -> Result<Session, AppError> {
        let _lifecycle = self.lifecycle.lock().await;
        self.connect_locked(input, false, None).await
    }

    /// Replaces the stored token of the saved connection without clearing its
    /// cache, local drafts or write receipts. The token must authenticate the
    /// same user on the same instance, so a token for another account cannot
    /// replace (and thereby erase) this account's private data.
    pub async fn reauthenticate(&self, token: String) -> Result<Session, AppError> {
        let _lifecycle = self.lifecycle.lock().await;
        let saved: Option<SavedConnection> = self
            .blocking(|inner| inner.store.setting("connection"))
            .await?;
        let saved = saved.ok_or_else(auth_required)?;
        let input = ConnectInput {
            url: saved.instance_url,
            token,
        };
        self.connect_locked(input, false, Some(saved.user)).await
    }

    pub async fn connect_from_glab(&self, url: String) -> Result<Session, AppError> {
        let _lifecycle = self.lifecycle.lock().await;
        let instance = normalize_instance(&url)?;
        let token = crate::glab::read_token(&instance, &self.directory).await?;
        // Bearer accepts both PAT and OAuth access tokens. No token enters IPC.
        self.connect_locked(ConnectInput { url, token }, true, None)
            .await
    }

    async fn connect_locked(
        &self,
        input: ConnectInput,
        bearer: bool,
        expected_user: Option<User>,
    ) -> Result<Session, AppError> {
        let previous = self.inner.lock().map_err(storage_failed)?.active.clone();
        let _write = previous
            .as_ref()
            .map(|session| session.mutation_lock.try_lock().map_err(|_| write_busy()))
            .transpose()?;
        let instance = normalize_instance(&input.url)?;
        let client = http_client(&input.token, bearer)?;
        let api = instance.join("api/v4/").map_err(|_| cancelled())?;
        let user = identify(&client, &api).await.map_err(|error| {
            if error.code == "AUTH_REQUIRED" {
                invalid_token(bearer)
            } else {
                error
            }
        })?;
        if let Some(expected) = expected_user.filter(|expected| expected.id != user.id) {
            return Err(AppError::new(
                "INVALID_INPUT",
                &format!(
                    "このトークンは接続中のアカウント（@{}）のものではありません。同じアカウントのトークンを入力してください。",
                    expected.username
                ),
            )
            .key("native.connection.otherAccount")
            .value("username", &expected.username));
        }
        let version = small_json(&client, api.join("version").map_err(|_| cancelled())?)
            .await
            .ok()
            .and_then(|v| v["version"].as_str().map(str::to_owned));
        let saved = SavedConnection {
            credential_key: account_key(instance.as_str(), &user.id),
            instance_url: instance.to_string(),
            user,
            server_version: version,
            bearer,
        };
        let session = make_session(saved.clone(), client)?;
        let public = session.public.clone();
        let key = saved.credential_key.clone();
        self.blocking(move |inner| install_connection(inner, saved, session, &input.token))
            .await?;
        note_credential(&self.directory, &key);
        Ok(public)
    }

    pub async fn restore(&self) -> Result<Option<Session>, AppError> {
        let _lifecycle = self.lifecycle.lock().await;
        if let Some(public) = self
            .blocking(|inner| Ok(inner.active.as_ref().map(|s| s.public.clone())))
            .await?
        {
            return Ok(Some(public));
        }
        let saved: Option<SavedConnection> = self
            .blocking(|inner| inner.store.setting("connection"))
            .await?;
        let Some(saved) = saved else {
            return Ok(None);
        };
        let key = saved.credential_key.clone();
        let token = tauri::async_runtime::spawn_blocking(move || {
            credential_entry(&key)?
                .get_password()
                .map_err(|_| auth_required())
        })
        .await
        .map_err(storage_failed)??;
        let client = http_client(&token, saved.bearer)?;
        // The saved answers show at once; the screen confirms the account with
        // `verify_session` beside its first reads instead of waiting for it here.
        let key = saved.credential_key.clone();
        let session = make_session(saved, client)?;
        let public = session.public.clone();
        self.blocking(move |inner| {
            session.limit_for_memory(inner.memory_constrained);
            inner.active = Some(session);
            Ok(())
        })
        .await?;
        // Also for a connection made before the note existed.
        note_credential(&self.directory, &key);
        Ok(Some(public))
    }

    /// Confirms that the restored session's token still belongs to its user. Only a
    /// refused token (`AUTH_REQUIRED`) or a token of another user ends the session and
    /// removes the account's saved answers. Any other failure, such as the network, a
    /// rate limit, a proxy page or a redirect, says nothing about the token and keeps
    /// the session for cache-only navigation.
    pub async fn verify_session(&self, id: String) -> Result<(), AppError> {
        let session = self.active(&id)?;
        let error = match identify(&session.client, &session.api_base).await {
            Ok(user) if user.id == session.public.user.id => return Ok(()),
            Ok(_) => auth_required(),
            Err(error) if error.code == "AUTH_REQUIRED" => error,
            Err(_) => return Ok(()),
        };
        let _lifecycle = self.lifecycle.lock().await;
        self.blocking(move |inner| {
            // A session the user already left or replaced is not touched.
            ensure_active(inner, &session)?;
            session.cancelled.cancel();
            inner.active = None;
            inner.store.clear_account(&session.account)
        })
        .await?;
        Err(error)
    }

    pub async fn disconnect(&self, id: String) -> Result<(), AppError> {
        let _lifecycle = self.lifecycle.lock().await;
        let session = self.active(&id)?;
        let _write = session.mutation_lock.try_lock().map_err(|_| write_busy())?;
        // Cancellation happens before credential/DB work; late responses cannot persist.
        session.cancelled.cancel();
        let clear_session = session.clone();
        let database = database_path(&self.directory);
        let credential_name = credential_name_path(&self.directory);
        self.blocking(move |inner| {
            inner.active = None;
            // A damaged database set aside may hold this account's data too. A failure is told,
            // but does not keep the rest from going.
            let set_aside = remove_set_aside(&database);
            inner.store.clear_private_account(&clear_session.account)?;
            inner.store.delete_setting(&local_repositories_key(&clear_session.account))?;
            inner.store.delete_setting(&local_scan_folders_key(&clear_session.account))?;
            inner.store.delete_setting(&local_scan_declined_key(&clear_session.account))?;
            inner.store.delete_setting("connection")?;
            match credential_entry(&clear_session.account)?.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => {
                    let _ = std::fs::remove_file(credential_name);
                    set_aside
                }
                Err(_) => Err(AppError::new("STORAGE", "データを削除しましたが、Windows資格情報の削除に失敗しました。資格情報マネージャーでGitLabDesktopを削除してください。").key("native.connection.credentialDeleteFailed")),
            }
        }).await
    }

    pub async fn clear_cache(&self, id: String) -> Result<(), AppError> {
        let session = self.active(&id)?;
        *session.local_patch.lock().map_err(storage_failed)? = Arc::default();
        session.invalidate_reads(None)?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner.store.clear_account(&session.account)
        })
        .await
    }

    pub async fn local_draft(
        &self,
        id: String,
        key: String,
    ) -> Result<Option<LocalDraft>, AppError> {
        let session = self.active(&id)?;
        let _pending = session
            .drafts
            .clone()
            .try_acquire_owned()
            .map_err(|_| queue_busy())?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner.store.draft(&session.account, &key)
        })
        .await
    }

    pub async fn local_drafts(
        &self,
        id: String,
        project_id: String,
        iid: String,
    ) -> Result<Vec<KeyedLocalDraft>, AppError> {
        let session = self.active(&id)?;
        let _pending = session
            .drafts
            .clone()
            .try_acquire_owned()
            .map_err(|_| queue_busy())?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner.store.drafts_of(&session.account, &project_id, &iid)
        })
        .await
    }

    pub async fn save_local_draft(
        &self,
        id: String,
        key: String,
        body: String,
    ) -> Result<(), AppError> {
        let session = self.active(&id)?;
        let _pending = session
            .drafts
            .clone()
            .try_acquire_owned()
            .map_err(|_| queue_busy())?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner.store.save_draft(&session.account, &key, &body)
        })
        .await
    }

    pub async fn clear_local_drafts(&self, id: String) -> Result<(), AppError> {
        let session = self.active(&id)?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner.store.clear_drafts(&session.account)
        })
        .await
    }

    pub async fn pending_operation(
        &self,
        id: String,
        project: String,
        iid: String,
    ) -> Result<Option<PendingOperation>, AppError> {
        let session = self.active(&id)?;
        let resource = operation_resource(&project, &iid)?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner
                .store
                .pending_operation(&session.account, &resource)?
                .map(|value| serde_json::from_value(value).map_err(|_| storage_error()))
                .transpose()
        })
        .await
    }

    pub async fn acknowledge_pending_operation(
        &self,
        id: String,
        project: String,
        iid: String,
        receipt_id: String,
    ) -> Result<(), AppError> {
        validate_receipt_id(&receipt_id)?;
        let session = self.active(&id)?;
        let resource = operation_resource(&project, &iid)?;
        let _write = session.mutation_lock.lock().await;
        let target = session.clone();
        self.blocking(move |inner| {
            ensure_active(inner, &target)?;
            let receipt = inner
                .store
                .pending_operation(&target.account, &resource)?
                .ok_or_else(cancelled)?;
            if receipt["id"].as_str() != Some(receipt_id.as_str()) {
                return Err(cancelled());
            }
            inner.store.finish_operation(&target.account, &resource)
        })
        .await
    }

    pub fn cancel_request(&self, session_id: &str, request_id: &str) -> Result<(), AppError> {
        let session = self.active(session_id)?;
        if let Some(token) = session
            .requests
            .lock()
            .map_err(storage_failed)?
            .get(request_id)
        {
            token.cancel();
        }
        Ok(())
    }

    /// Notes a refused request. Only an expired or revoked token (`AUTH_REQUIRED`)
    /// removes all of the account's saved answers and ends the session. A refused
    /// or missing resource (`FORBIDDEN`, `NOT_FOUND`) removes only the answers that
    /// `stale` names, so that resource never falls back to a previous private
    /// snapshot while the rest stays readable.
    async fn record_error(
        &self,
        session: &Arc<LiveSession>,
        error: &AppError,
        stale: Stale,
    ) -> Result<(), AppError> {
        if error.code == "RATE_LIMITED" {
            session.retry_at.fetch_max(
                now_ms().saturating_add(error.retry_after_ms.unwrap_or(60_000)),
                Ordering::SeqCst,
            );
        }
        if matches!(
            error.code.as_str(),
            "AUTH_REQUIRED" | "FORBIDDEN" | "NOT_FOUND"
        ) {
            let session = session.clone();
            let revoke = error.code == "AUTH_REQUIRED";
            let _ = self
                .blocking(move |inner| {
                    ensure_active(inner, &session)?;
                    let deletion = match (revoke, &stale) {
                        (true, _) => inner.store.clear_account(&session.account),
                        (false, Stale::Key(key)) => inner.store.remove(&session.account, key),
                        (false, Stale::Queries(rules)) => {
                            inner.store.clear_account_queries(&session.account, rules)
                        }
                        (false, Stale::Nothing) => Ok(()),
                    };
                    // A saved answer that could not be removed must not be shown again.
                    if revoke || deletion.is_err() {
                        session.cancelled.cancel();
                        inner.active = None;
                    }
                    deletion
                })
                .await;
        }
        Ok(())
    }

    /// The JSON of a read's answer for the screen. A saved answer is already that
    /// JSON, so it is sent as it is instead of being parsed and written out again.
    pub async fn answer(&self, input: QueryInput) -> Result<String, AppError> {
        if input.mode == ReadMode::CacheOnly {
            let saved = self.saved_answer(input).await?;
            return Ok(saved.unwrap_or_else(|| "null".into()));
        }
        match self.reply(input).await? {
            Some((Reply::Text(text), timing)) => Ok(add_timing(text, timing)),
            Some((Reply::Snapshot(snapshot), timing)) => serde_json::to_string(&snapshot)
                .map(|text| add_timing(text, timing))
                .map_err(|_| storage_error()),
            None => Ok("null".into()),
        }
    }

    async fn saved_answer(&self, input: QueryInput) -> Result<Option<String>, AppError> {
        let session = self.active(&input.session_id)?;
        let key = query_key(&input.query)?;
        let inner = self.inner.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let text = {
                let inner = inner.lock().map_err(storage_failed)?;
                ensure_active(&inner, &session)?;
                inner.store.saved_text(&session.account, &key)?
            };
            if let Some(text) = &text {
                check_snapshot(text)?;
            }
            Ok(text)
        })
        .await
        .map_err(storage_failed)?
    }

    /// A read's answer as a snapshot; the screen gets `answer`'s JSON instead.
    #[cfg(test)]
    pub async fn query(&self, input: QueryInput) -> Result<Option<Snapshot>, AppError> {
        match self.reply(input).await? {
            Some((Reply::Text(text), _)) => parse_snapshot(&text).map(Some),
            Some((Reply::Snapshot(snapshot), _)) => Ok(Some(snapshot)),
            None => Ok(None),
        }
    }

    async fn reply(&self, input: QueryInput) -> Result<Option<(Reply, ReadTiming)>, AppError> {
        let session = self.active(&input.session_id)?;
        let key = query_key(&input.query)?;
        let (queue, slots) = if input.background {
            (&session.background_reads, &session.background_slots)
        } else {
            (&session.reads, &session.slots)
        };
        let waiting = queue.waiting.try_acquire().map_err(|_| {
            AppError::new(
                "QUEUE_BUSY",
                "処理待ちが多すぎます。少し待って再試行してください。",
            )
            .key("native.queue.busyRetry")
        })?;
        let queued_at = now_ms();
        // The clock of the durations; the times above and below are compared with saved answers.
        let queued = Instant::now();
        let registration = RequestRegistration::new(session.clone(), input.request_id)?;
        let query_lock = session.query_lock(&key)?;
        let work = async {
            let _deduplicate = query_lock.gate.lock().await;
            let dedup_session = session.clone();
            let dedup_key = key.clone();
            // Only the save time is read unless an identical read saved meanwhile,
            // so a large saved answer is not parsed before every network read.
            if let Some(text) = self
                .blocking(move |inner| {
                    ensure_active(inner, &dedup_session)?;
                    if inner
                        .store
                        .fetched_at(&dedup_session.account, &dedup_key)?
                        .is_none_or(|fetched| fetched < queued_at)
                    {
                        return Ok(None);
                    }
                    inner.store.saved_text(&dedup_session.account, &dedup_key)
                })
                .await?
            {
                let mut snapshot =
                    tauri::async_runtime::spawn_blocking(move || parse_snapshot(&text))
                        .await
                        .map_err(storage_failed)??;
                snapshot.source = "network".into();
                let timing = ReadTiming {
                    wait_ms: millis(queued.elapsed()),
                    ..ReadTiming::default()
                };
                return Ok(Some((Reply::Snapshot(snapshot), timing)));
            }
            // Only a distinct read that still needs GitLab uses admission capacity.
            let _pending = queue.pending.acquire().await.map_err(|_| cancelled())?;
            drop(waiting);
            // A write that changes this answer during the read makes it out of date. It is
            // dropped and read again, so each repeat follows a write or a cleared cache.
            loop {
                let slot = slots.acquire().await.map_err(|_| cancelled())?;
                check_cooldown(&session)?;
                let revision = query_lock.revision.load(Ordering::SeqCst);
                let started_at = now_ms();
                let wait_ms = millis(queued.elapsed());
                let started = Instant::now();
                let result = gitlab_api::fetch_with_checks(
                    &session.client,
                    &session.api_base,
                    &input.query,
                    &session.diff_checks,
                )
                .await;
                log_query_timing(&input.query, queued_at, started_at, result.is_ok());
                let http_ms = millis(started.elapsed());
                let answered = Instant::now();
                let timing = || ReadTiming {
                    wait_ms,
                    http_ms,
                    save_ms: millis(answered.elapsed()),
                };
                let mut result = match result {
                    Ok(value) => value,
                    Err(error) => {
                        // GitLab answers 404 for a job that has no log yet; that is
                        // not a lost permission, and job logs are never cached.
                        // An empty repository or a deleted branch or folder is 404
                        // too. The screen still hides a 404 answer's saved copy.
                        let expected_missing = error.code == "NOT_FOUND"
                            && matches!(
                                input.query,
                                Query::JobTrace { .. }
                                    | Query::Tree { .. }
                                    | Query::RepositoryCommits { .. }
                            );
                        if !expected_missing {
                            self.record_error(&session, &error, Stale::Key(key.clone()))
                                .await?;
                        }
                        return Err(error);
                    }
                };
                // The HTTP slot is free once GitLab has answered; saving the answer
                // must not hold back another screen's request. A failure keeps it
                // until its cooldown is recorded, so no waiting request slips past.
                drop(slot);
                if let Query::Approvals { .. } = input.query {
                    let approved = result.data["approvedBy"].as_array().is_some_and(|users| {
                        users
                            .iter()
                            .any(|user| user["id"].as_str() == Some(&session.public.user.id))
                    });
                    result.data["approved"] = approved.into();
                }
                let snapshot = Snapshot {
                    data: result.data,
                    fetched_at: now_ms(),
                    source: "network".into(),
                    next_page: result.next_page,
                    total_pages: result.total_pages,
                    completeness: if result.truncated {
                        "truncated"
                    } else if result.next_page.is_some() {
                        "page"
                    } else {
                        "complete"
                    }
                    .into(),
                };
                // Job logs can hold secrets printed by CI scripts, so they stay in memory only.
                let persist = !matches!(input.query, Query::JobTrace { .. });
                let guard = query_lock.clone();
                let save_session = session.clone();
                let save_key = key.clone();
                // False when the answer is out of date, and so was not saved.
                let save = move |inner: &mut Inner, encoded: Option<&EncodedSnapshot>| {
                    ensure_active(inner, &save_session)?;
                    if guard.revision.load(Ordering::SeqCst) != revision {
                        return Ok(false);
                    }
                    if let Some(encoded) = encoded {
                        inner
                            .store
                            .put_encoded(&save_session.account, &save_key, encoded)?;
                    }
                    Ok(true)
                };
                if !persist {
                    if self.blocking(move |inner| save(inner, None)).await? {
                        return Ok(Some((Reply::Snapshot(snapshot), timing())));
                    }
                    wait_for_write(&session).await;
                    continue;
                }
                // Written out before the store is locked, so a large answer does not
                // hold back the saved answers other screens are waiting for.
                let fetched_at = snapshot.fetched_at;
                let text = tauri::async_runtime::spawn_blocking(move || {
                    serde_json::to_string(&snapshot).map_err(|_| storage_error())
                })
                .await
                .map_err(storage_failed)??;
                let (saved, text) = if fits_saving(&text) {
                    let encoded = encoded_text(text, fetched_at)?;
                    self.blocking(move |inner| {
                        let saved = save(inner, Some(&encoded));
                        Ok((saved, encoded.into_text()))
                    })
                    .await?
                } else {
                    (Err(too_large_to_save()), text)
                };
                return match saved {
                    Ok(true) => Ok(Some((Reply::Text(text), timing()))),
                    Ok(false) => {
                        wait_for_write(&session).await;
                        continue;
                    }
                    // A full disk or the store's size limit does not hide what GitLab
                    // answered; the screen shows it and says that it was not saved.
                    Err(error) if matches!(error.code.as_str(), "STORAGE" | "TOO_LARGE") => {
                        Ok(Some((Reply::Text(mark_save_failed(text)), timing())))
                    }
                    // A session that ended meanwhile drops the answer.
                    Err(error) => Err(error),
                };
            }
        };
        tokio::select! { result = work => result, _ = session.cancelled.cancelled()=>Err(cancelled()), _ = registration.token.cancelled()=>Err(cancelled()) }
    }

    pub async fn mutate(&self, input: MutationInput) -> Result<(), AppError> {
        self.execute_mutation(input, None).await.map(|_| ())
    }

    pub async fn upload_attachment(&self, input: UploadInput) -> Result<String, AppError> {
        self.active(&input.session_id)?;
        gitlab_api::validate_id(&input.project_id, "projectId")?;
        gitlab_api::validate_id(&input.iid, "iid")?;
        crate::attachments::check_upload(&input.file_name, &input.data)?;
        self.execute_mutation(
            MutationInput {
                session_id: input.session_id,
                request_id: input.request_id,
                local_draft_key: None,
                action: Action::UploadAttachment {
                    project_id: input.project_id,
                    iid: input.iid,
                    file_name: input.file_name,
                },
            },
            Some(input.data),
        )
        .await?
        .ok_or_else(unknown_write)
    }

    async fn execute_mutation(
        &self,
        input: MutationInput,
        upload: Option<Vec<u8>>,
    ) -> Result<Option<String>, AppError> {
        let session = self.active(&input.session_id)?;
        if matches!(input.action, Action::UploadAttachment { .. }) != upload.is_some() {
            return Err(AppError::new("INVALID_INPUT", "添付データが必要です。")
                .key("native.attachment.required"));
        }
        // An upload adds no MR, discussion or diff data, so it keeps the cache
        // and in-flight queries; the receipt still guards against a resend.
        let changes_cached_data = upload.is_none();
        let submitted_draft = match (&input.local_draft_key, &input.action) {
            (
                Some(key),
                Action::Comment { body, .. }
                | Action::Reply { body, .. }
                | Action::SaveDraft { body, .. },
            ) => Some((key.clone(), body.clone())),
            (Some(_), _) => {
                return Err(AppError::new(
                    "INVALID_INPUT",
                    "この操作に未送信コメントを関連付けることはできません。",
                )
                .key("native.draft.notAllowed"))
            }
            (None, _) => None,
        };
        let action_value = serde_json::to_value(&input.action).map_err(|_| storage_error())?;
        let changed_queries = queries_changed_by(
            &input.action,
            action_value["projectId"].as_str().unwrap_or_default(),
            action_value["iid"].as_str().unwrap_or_default(),
        );
        let resource = operation_resource(
            action_value["projectId"].as_str().unwrap_or_default(),
            action_value["iid"].as_str().unwrap_or_default(),
        )?;
        let _pending = session
            .writes
            .clone()
            .try_acquire_owned()
            .map_err(|_| queue_busy())?;
        let registration = RequestRegistration::new(session.clone(), input.request_id)?;
        let work = async {
            // Before a receipt exists, cancelling a queued operation is known
            // not to have sent anything. Once committed, only the HTTP phase
            // is cancellable; finalization must not race receipt deletion.
            let _write = tokio::select! {
                guard = session.mutation_lock.lock() => guard,
                _ = session.cancelled.cancelled() => return Err(cancelled()),
                _ = registration.token.cancelled() => return Err(cancelled()),
            };
            let _slot = tokio::select! {
                slot = session.slots.clone().acquire_owned() => slot.map_err(|_| cancelled())?,
                _ = session.cancelled.cancelled() => return Err(cancelled()),
                _ = registration.token.cancelled() => return Err(cancelled()),
            };
            check_cooldown(&session)?;
            let receipt_id = uuid::Uuid::new_v4().to_string();
            let record = serde_json::json!({"id": receipt_id, "action": action_value, "startedAt": now_ms()});
            let marker_session = session.clone();
            let marker_resource = resource.clone();
            let marker_draft = submitted_draft.clone();
            // Commit before any possible write. A crash or cancellation leaves
            // a receipt, so a restarted application cannot silently re-submit.
            self.blocking(move |inner| {
                ensure_active(inner, &marker_session)?;
                if let Some((key, submitted_body)) = marker_draft.as_ref() {
                    let draft = inner
                        .store
                        .draft(&marker_session.account, key)?
                        .ok_or_else(|| {
                            AppError::new(
                                "INVALID_INPUT",
                                "送信前の未送信コメントを確認できませんでした。",
                            )
                            .key("native.draft.checkFailed")
                        })?;
                    if draft.body.trim() != submitted_body {
                        return Err(AppError::new(
                            "INVALID_INPUT",
                            "未送信コメントが変更されています。保存後に再試行してください。",
                        )
                        .key("native.draft.changed"));
                    }
                }
                inner
                    .store
                    .begin_operation(&marker_session.account, &marker_resource, &record)
            })
            .await?;
            if changes_cached_data {
                session.invalidate_reads(changed_queries.as_deref())?;
            }
            let send = async {
                if let (
                    Action::UploadAttachment {
                        project_id,
                        file_name,
                        ..
                    },
                    Some(data),
                ) = (&input.action, upload)
                {
                    crate::attachments::upload(
                        &session.client,
                        &session.api_base,
                        project_id,
                        file_name,
                        data,
                    )
                    .await
                    .map(Some)
                } else {
                    gitlab_api::mutate(
                        &session.client,
                        &session.api_base,
                        &input.action,
                        &session.public.user.id,
                    )
                    .await
                    .map(|_| None)
                }
            };
            let result = tokio::select! {
                result = send => result,
                _ = session.cancelled.cancelled() => Err(unknown_write()),
                _ = registration.token.cancelled() => Err(unknown_write()),
            };
            if changes_cached_data {
                session.invalidate_reads(changed_queries.as_deref())?;
            }
            if let Err(error) = &result {
                // A refused write says nothing about reading; only the answers the
                // write would have changed may be out of date.
                let stale = changed_queries
                    .clone()
                    .map_or(Stale::Nothing, Stale::Queries);
                self.record_error(&session, error, stale).await?;
            }
            if changes_cached_data
                && (result.is_ok()
                    || result
                        .as_ref()
                        .is_err_and(|error| error.code == "UNKNOWN_OUTCOME"))
            {
                let cache_session = session.clone();
                // A write known to change only some answers keeps the rest of the
                // saved data; anything else, or an unknown outcome, clears it all.
                let changed_queries = changed_queries.filter(|_| result.is_ok());
                if self
                    .blocking(move |inner| {
                        ensure_active(inner, &cache_session)?;
                        match &changed_queries {
                            Some(rules) => inner
                                .store
                                .clear_account_queries(&cache_session.account, rules),
                            None => inner.store.clear_account(&cache_session.account),
                        }
                    })
                    .await
                    .is_err()
                {
                    session.cancelled.cancel();
                    return Err(AppError::new("UNKNOWN_OUTCOME", "送信後の保存データを更新できませんでした。再送せずGitLabで結果を確認してください。").key("native.receipt.saveAfterSendFailed"));
                }
            }
            if !result
                .as_ref()
                .is_err_and(|error| error.code == "UNKNOWN_OUTCOME")
            {
                let marker_session = session.clone();
                let marker_resource = resource.clone();
                let completed_draft = if result.is_ok() {
                    submitted_draft
                } else {
                    None
                };
                if self
                    .blocking(move |inner| {
                        inner.store.complete_operation(
                            &marker_session.account,
                            &marker_resource,
                            &receipt_id,
                            completed_draft
                                .as_ref()
                                .map(|(key, body)| (key.as_str(), body.as_str())),
                        )
                    })
                    .await
                    .is_err()
                {
                    return Err(AppError::new("UNKNOWN_OUTCOME", "操作の確認記録を更新できませんでした。再送せずGitLabで結果を確認してください。").key("native.receipt.updateFailed"));
                }
            }
            result
        };
        let outcome = work.await;
        if changes_cached_data
            && outcome
                .as_ref()
                .is_err_and(|error| error.code == "UNKNOWN_OUTCOME")
        {
            session.invalidate_reads(None)?;
            let cache_session = session.clone();
            if self
                .blocking(move |inner| {
                    if ensure_active(inner, &cache_session).is_ok() {
                        inner.store.clear_account(&cache_session.account)?;
                    }
                    Ok(())
                })
                .await
                .is_err()
            {
                session.cancelled.cancel();
            }
        }
        outcome
    }

    /// Returns an avatar as a `data:` URL so the webview keeps its strict
    /// `img-src`. Images uploaded to the connected instance are fetched with
    /// the session's credentials and Gravatar images, which GitLab shows for
    /// users without an upload, without any; other hosts and failures yield
    /// `None` and the UI falls back to initials.
    pub async fn avatar(&self, id: String, input: String) -> Result<Option<String>, AppError> {
        let session = self.active(&id)?;
        let (url, client, slots) =
            if let Some(url) = instance_avatar_url(&session.public.instance_url, &input) {
                (url, session.client.clone(), session.image_slots.clone())
            } else if let Some(url) = gravatar_url(&input) {
                (
                    url,
                    anonymous_client()?,
                    session.external_avatar_slots.clone(),
                )
            } else {
                return Ok(None);
            };
        let key = url.to_string();
        if let Some(hit) = session.avatars.lock().map_err(storage_failed)?.get(&key) {
            return Ok(hit.clone());
        }
        if check_cooldown(&session).is_err() {
            return Ok(None);
        }
        let fetched = tokio::select! {
            fetched = async {
                let _slot = slots.acquire_owned().await.ok()?;
                fetch_avatar(&client, url).await
            } => fetched,
            _ = session.cancelled.cancelled() => return Err(cancelled()),
        };
        // Network failures are not cached so a later view can retry.
        if let Some(result) = &fetched {
            let mut avatars = session.avatars.lock().map_err(storage_failed)?;
            avatars.insert(key, result.clone());
        }
        Ok(fetched.flatten())
    }

    /// Only uploads and repository files served by the connected GitLab origin may be embedded.
    /// `None`: the address does not name such an image, or the server's answer is not one that can
    /// be shown. A failure that may pass is an error, so the image is asked for again later.
    pub async fn markdown_image(
        &self,
        id: String,
        input: String,
    ) -> Result<Option<String>, AppError> {
        let session = self.active(&id)?;
        let Some(url) = instance_markdown_image_url(&session.public.instance_url, &input) else {
            return Ok(None);
        };
        let key = url.to_string();
        if let Some(hit) = session.images.lock().map_err(storage_failed)?.get(&key) {
            return Ok(hit.clone());
        }
        check_cooldown(&session)?;
        let api_url = project_upload_api_url(&session.public.instance_url, &url);
        let url = with_lfs_content(url);
        let fetched = tokio::select! {
            fetched = async {
                let _slot = session.image_slots.clone().acquire_owned().await.ok()?;
                fetch_markdown_image(&session.client, api_url, url).await
            } => fetched,
            _ = session.cancelled.cancelled() => return Err(cancelled()),
        };
        let image = fetched.ok_or_else(|| {
            AppError::new("UNKNOWN", "画像を取得できませんでした。")
                .key("native.link.imageFetchFailed")
        })?;
        let mut images = session.images.lock().map_err(storage_failed)?;
        images.insert(key, image.clone());
        Ok(image)
    }

    /// A part of a video, for the window's player. The same places as `markdown_image` and
    /// `local_image` read, so nothing else on the instance or this computer can be asked for.
    pub async fn video(
        &self,
        input: VideoInput,
        range: video::Range,
    ) -> Result<VideoPart, StatusCode> {
        let session = self
            .active(&input.session_id)
            .map_err(|_| StatusCode::UNAUTHORIZED)?;
        let read = async {
            match input.source {
                VideoSource::GitLab(url) => gitlab_video(&session, &url, range).await,
                VideoSource::Clone {
                    project,
                    path,
                    source_branch,
                    revision,
                } => {
                    let linked = self
                        .local_repository(input.session_id, project)
                        .await
                        .ok()
                        .flatten()
                        .ok_or(StatusCode::NOT_FOUND)?;
                    let root = PathBuf::from(linked.path);
                    local_video(&session, root, &path, source_branch, revision, range).await
                }
            }
        };
        tokio::select! {
            part = read => part,
            _ = session.cancelled.cancelled() => Err(StatusCode::UNAUTHORIZED),
        }
    }

    /// A text file attached to a comment or description, for showing in the app.
    /// Only a project upload of the connected GitLab is read, and only through the
    /// uploads API (GitLab 17.4+): its web route signs in through the browser and
    /// ignores the token.
    pub async fn attachment_text(&self, id: String, input: String) -> Result<String, AppError> {
        let session = self.active(&id)?;
        let api_url = instance_upload_api_url(&session.public.instance_url, &input)
            .ok_or_else(not_attachment)?;
        check_cooldown(&session)?;
        tokio::select! {
            text = async {
                let _slot = session
                    .image_slots
                    .clone()
                    .acquire_owned()
                    .await
                    .map_err(|_| cancelled())?;
                gitlab_api::fetch_upload_text(&session.client, &api_url).await
            } => text,
            _ = session.cancelled.cancelled() => Err(cancelled()),
        }
    }

    /// The download of an attached file, checked before the user is asked where to
    /// save it. The same files as `attachment_text` reads, of any kind.
    pub fn attachment_download(
        &self,
        id: &str,
        input: &str,
    ) -> Result<AttachmentDownload, AppError> {
        let session = self.active(id)?;
        let api_url = instance_upload_api_url(&session.public.instance_url, input)
            .ok_or_else(not_attachment)?;
        Ok(AttachmentDownload { session, api_url })
    }

    pub fn open_url(&self, id: &str, input: &str) -> Result<(), AppError> {
        let session = self.active(id)?;
        let base = normalize_instance(&session.public.instance_url)?;
        let url = Url::parse(input).map_err(|_| {
            AppError::new("INVALID_INPUT", "URLが正しくありません。").key("native.link.invalidUrl")
        })?;
        if url.origin() != base.origin()
            || url.scheme() != "https"
            || !url.username().is_empty()
            || url.password().is_some()
            || !url.path().starts_with(base.path())
        {
            return Err(
                AppError::new("INVALID_INPUT", "接続先GitLabのURLだけを開けます。")
                    .key("native.link.otherInstance"),
            );
        }
        open::that_detached(url.as_str()).map_err(|_| {
            AppError::new("NETWORK", "既定のブラウザーで開けませんでした。")
                .key("native.link.browserFailed")
        })
    }

    pub async fn local_repository(
        &self,
        id: String,
        project: String,
    ) -> Result<Option<LocalRepository>, AppError> {
        validate_project_id(&project)?;
        let session = self.active(&id)?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            Ok(local_repositories(&inner.store, &session.account)?.remove(&project))
        })
        .await
    }

    /// Links a folder to a project after checking that it is a clone of that
    /// project on the connected instance. The folder is read, never changed.
    pub async fn link_local_repository(
        &self,
        id: String,
        project: String,
        project_path: String,
        path: String,
    ) -> Result<LocalRepository, AppError> {
        validate_project_id(&project)?;
        let session = self.active(&id)?;
        *session.local_patch.lock().map_err(storage_failed)? = Arc::default();
        let root = local_git::repository_root(&path).await?;
        let remotes = local_git::remote_urls(&root).await?;
        // The project's path comes from GitLab, so a stale or wrong path from
        // the screen cannot link a clone of another project.
        let fetched = gitlab_api::fetch(
            &session.client,
            &session.api_base,
            &Query::Project { path: project_path },
        )
        .await?;
        let project_path = fetched.data["pathWithNamespace"]
            .as_str()
            .filter(|_| fetched.data["id"].as_str() == Some(project.as_str()))
            .ok_or_else(|| {
                AppError::new("NOT_FOUND", "プロジェクトをGitLabで確認できませんでした。")
                    .key("native.localGit.projectUnavailable")
            })?
            .to_owned();
        let instance = normalize_instance(&session.public.instance_url)?;
        if !remotes
            .iter()
            .any(|remote| local_git::remote_matches(remote, &instance, &project_path))
        {
            return Err(AppError::new("INVALID_INPUT", &format!("このフォルダのgitリモートは {project_path} を指していません。このプロジェクトをcloneしたフォルダを指定してください（SSHの別名ホストは照合できないため、HTTPSかホスト名どおりのリモートが必要です）。")).key("native.localGit.remoteMismatch").value("projectPath", &project_path));
        }
        let linked = LocalRepository {
            path: root.to_string_lossy().into_owned(),
            project_path,
        };
        let saved = linked.clone();
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            let mut repositories = local_repositories(&inner.store, &session.account)?;
            if !repositories.contains_key(&project) && repositories.len() >= MAX_LOCAL_REPOSITORIES
            {
                return Err(AppError::new(
                    "TOO_LARGE",
                    "紐付けたローカルリポジトリが多すぎます。使わない紐付けを解除してください。",
                )
                .key("native.localGit.tooManyLinks"));
            }
            let mut declined = local_scan_declined(&inner.store, &session.account)?;
            declined.retain(|known| known != &project);
            repositories.insert(project, saved);
            inner
                .store
                .set_setting(&local_repositories_key(&session.account), &repositories)?;
            inner
                .store
                .set_setting(&local_scan_declined_key(&session.account), &declined)
        })
        .await?;
        Ok(linked)
    }

    pub async fn unlink_local_repository(
        &self,
        id: String,
        project: String,
    ) -> Result<(), AppError> {
        validate_project_id(&project)?;
        let session = self.active(&id)?;
        *session.local_patch.lock().map_err(storage_failed)? = Arc::default();
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            let mut repositories = local_repositories(&inner.store, &session.account)?;
            // A clone the user unlinked is not linked again by the folder search.
            let mut declined = local_scan_declined(&inner.store, &session.account)?;
            if repositories.remove(&project).is_some() && !declined.contains(&project) {
                if declined.len() >= MAX_LOCAL_REPOSITORIES {
                    declined.remove(0);
                }
                declined.push(project);
            }
            inner
                .store
                .set_setting(&local_repositories_key(&session.account), &repositories)?;
            inner
                .store
                .set_setting(&local_scan_declined_key(&session.account), &declined)
        })
        .await
    }

    /// The linked clone's working tree against the MR head, or against the
    /// commit a range starts after (`from_sha`). Working files are always read fresh.
    #[allow(clippy::too_many_arguments)]
    pub async fn local_changes(
        &self,
        id: String,
        project: String,
        head_sha: String,
        source_branch: Option<String>,
        from_sha: Option<String>,
        scope: Option<String>,
        force_refresh: bool,
        on_preview: Option<tauri::ipc::Channel<Vec<String>>>,
    ) -> Result<serde_json::Value, AppError> {
        self.read_linked(
            id,
            project,
            head_sha,
            source_branch,
            LocalRead::Changes(from_sha, scope, force_refresh, on_preview),
        )
        .await
    }

    /// A summary of the linked clone against the MR head (branch, unpushed
    /// commits, changed and untracked paths), read fresh like the changes.
    pub async fn local_status(
        &self,
        id: String,
        project: String,
        head_sha: String,
        source_branch: Option<String>,
    ) -> Result<serde_json::Value, AppError> {
        self.read_linked(id, project, head_sha, source_branch, LocalRead::Status)
            .await
    }

    async fn read_linked(
        &self,
        id: String,
        project: String,
        head_sha: String,
        source_branch: Option<String>,
        read: LocalRead,
    ) -> Result<serde_json::Value, AppError> {
        let linked = self
            .local_repository(id.clone(), project)
            .await?
            .ok_or_else(|| {
                AppError::new(
                    "NOT_FOUND",
                    "このプロジェクトにはローカルリポジトリが紐付けられていません。",
                )
                .key("native.localGit.notLinked")
            })?;
        let session = self.active(&id)?;
        let _pending = session
            .local_reads
            .clone()
            .try_acquire_owned()
            .map_err(|_| queue_busy())?;
        let check = LocalCheck::acquire(&session.local_checks, linked, source_branch, head_sha)?;
        let head_sha = &check.head_sha;
        let result = async {
            let root = check.root.get_or_try_init(|| async {
                let root = PathBuf::from(&check.linked.path);
                let instance = normalize_instance(&session.public.instance_url)?;
                // The work tree is looked up while the remotes are read; a mismatch
                // is still reported before anything about the work tree.
                let (remotes, worktree) = tokio::join!(
                    local_git::remote_urls(&root),
                    worktree_on(root.clone(), check.source_branch.as_deref())
                );
                if !remotes?
                    .iter()
                    .any(|remote| local_git::remote_matches(remote, &instance, &check.linked.project_path))
                {
                    return Err(AppError::new("INVALID_INPUT", &format!("紐付けたフォルダのgitリモートが {} を指していません。紐付けをやり直してください。", check.linked.project_path)).key("native.localGit.linkedRemoteMismatch").value("projectPath", &check.linked.project_path));
                }
                worktree
            }).await?;
            match read {
                LocalRead::Changes(from_sha, scope, force_refresh, on_preview) => {
                    let scope = local_git::LocalScope::parse(scope.as_deref())?;
                    let cache = {
                        let mut slot = session.local_patch.lock().map_err(storage_failed)?;
                        if force_refresh {
                            *slot = Arc::default();
                        }
                        slot.clone()
                    };
                    local_git::local_changes(
                        &cache,
                        &check.head,
                        root,
                        head_sha,
                        from_sha.as_deref(),
                        scope,
                        Some(&|paths| {
                            if let Some(channel) = &on_preview {
                                let _ = channel.send(paths);
                            }
                        }),
                    )
                    .await
                }
                LocalRead::Status => {
                    // Let the diff claim a Git slot before the badge starts its status scan.
                    if Arc::strong_count(&check) > 1 {
                        tokio::task::yield_now().await;
                    }
                    local_git::local_status(&check.head, root, head_sha).await
                }
            }
        };
        tokio::select! {
            result = result => result,
            _ = session.cancelled.cancelled() => Err(cancelled()),
        }
    }

    /// The folders searched for clones of projects that are not linked yet.
    pub async fn local_scan_folders(&self, id: String) -> Result<Vec<String>, AppError> {
        let session = self.active(&id)?;
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            local_scan_folders(&inner.store, &session.account)
        })
        .await
    }

    /// Replaces the folders searched for clones. Each must be an existing
    /// folder given by its absolute path.
    pub async fn set_local_scan_folders(
        &self,
        id: String,
        folders: Vec<String>,
    ) -> Result<Vec<String>, AppError> {
        let session = self.active(&id)?;
        let mut saved: Vec<String> = Vec::new();
        for folder in &folders {
            // Explorer's "Copy as path" wraps the path in quotes.
            let trimmed = folder.trim().trim_matches('"').trim();
            let path = Path::new(trimmed);
            if trimmed.is_empty() || trimmed.chars().any(char::is_control) || !path.is_absolute() {
                return Err(AppError::new(
                    "INVALID_INPUT",
                    "探すフォルダを絶対パスで指定してください。",
                )
                .key("native.localGit.scanAbsolutePath"));
            }
            if !path.is_dir() {
                return Err(AppError::new(
                    "NOT_FOUND",
                    &format!("フォルダが見つかりません: {trimmed}"),
                )
                .key("native.localGit.scanFolderMissing")
                .value("path", trimmed));
            }
            if !saved
                .iter()
                .any(|known| known.eq_ignore_ascii_case(trimmed))
            {
                saved.push(trimmed.to_owned());
            }
        }
        if saved.len() > MAX_LOCAL_SCAN_FOLDERS {
            return Err(AppError::new(
                "TOO_LARGE",
                &format!("探すフォルダは{MAX_LOCAL_SCAN_FOLDERS}件までです。"),
            )
            .key("native.localGit.tooManyScanFolders")
            .value("count", MAX_LOCAL_SCAN_FOLDERS));
        }
        let stored = saved.clone();
        self.blocking(move |inner| {
            ensure_active(inner, &session)?;
            inner
                .store
                .set_setting(&local_scan_folders_key(&session.account), &stored)
        })
        .await?;
        Ok(saved)
    }

    /// The project's clone: the linked one, or else the first clone of the
    /// project found below the scan folders, which is then linked after the
    /// same checks as a folder the user chose. A project the user unlinked is
    /// searched for only when `explicit`, as when the user asks for the search.
    pub async fn find_local_repository(
        &self,
        id: String,
        project: String,
        project_path: String,
        explicit: bool,
    ) -> Result<LocalRepositorySearch, AppError> {
        if let Some(linked) = self.local_repository(id.clone(), project.clone()).await? {
            return Ok(LocalRepositorySearch {
                repository: Some(linked),
                declined: false,
            });
        }
        validate_project_id(&project)?;
        let session = self.active(&id)?;
        let wanted_project = project.clone();
        let scanned = session.clone();
        let (folders, declined) = self
            .blocking(move |inner| {
                ensure_active(inner, &scanned)?;
                let declined =
                    local_scan_declined(&inner.store, &scanned.account)?.contains(&wanted_project);
                Ok((
                    local_scan_folders(&inner.store, &scanned.account)?,
                    declined,
                ))
            })
            .await?;
        if folders.is_empty() || (declined && !explicit) {
            return Ok(LocalRepositorySearch {
                repository: None,
                declined,
            });
        }
        let instance = normalize_instance(&session.public.instance_url)?;
        let wanted = project_path.clone();
        let found = tauri::async_runtime::spawn_blocking(move || {
            let roots: Vec<PathBuf> = folders.iter().map(PathBuf::from).collect();
            local_git::find_clone(&roots, &instance, &wanted)
        })
        .await
        .map_err(storage_failed)?;
        let repository = match found {
            Some(folder) => Some(
                self.link_local_repository(
                    id,
                    project,
                    project_path,
                    folder.to_string_lossy().into_owned(),
                )
                .await?,
            ),
            None => None,
        };
        Ok(LocalRepositorySearch {
            declined: declined && repository.is_none(),
            repository,
        })
    }
}

/// The work tree to read for an MR: the one of the linked clone's work trees
/// (the clone or a `git worktree` of it) that has the MR's source branch
/// checked out, else the linked folder.
async fn worktree_on(root: PathBuf, source_branch: Option<&str>) -> Result<PathBuf, AppError> {
    match source_branch.filter(|branch| !branch.is_empty()) {
        Some(branch) => Ok(local_git::worktree_for_branch(&root, branch)
            .await?
            .unwrap_or(root)),
        None => Ok(root),
    }
}

/// A badge and diff may join the same verification while it is in flight.
/// Once the folder has been verified, a new read must verify it again.
struct LocalCheck {
    linked: LocalRepository,
    source_branch: Option<String>,
    head_sha: String,
    root: tokio::sync::OnceCell<PathBuf>,
    head: local_git::HeadRead,
}

impl LocalCheck {
    fn acquire(
        checks: &Mutex<Vec<Weak<Self>>>,
        linked: LocalRepository,
        source_branch: Option<String>,
        head_sha: String,
    ) -> Result<Arc<Self>, AppError> {
        let mut checks = checks.lock().map_err(storage_failed)?;
        checks.retain(|check| check.strong_count() > 0);
        if let Some(check) = checks.iter().filter_map(Weak::upgrade).find(|check| {
            !check.root.initialized()
                && check.linked.path == linked.path
                && check.linked.project_path == linked.project_path
                && check.source_branch == source_branch
                && check.head_sha == head_sha
        }) {
            return Ok(check);
        }
        let check = Arc::new(Self {
            linked,
            source_branch,
            head_sha,
            root: Default::default(),
            head: Default::default(),
        });
        checks.push(Arc::downgrade(&check));
        Ok(check)
    }
}

/// What is read from a linked clone.
enum LocalRead {
    /// From the commit a range starts after, and the part of the local work read.
    Changes(
        Option<String>,
        Option<String>,
        bool,
        Option<tauri::ipc::Channel<Vec<String>>>,
    ),
    Status,
}

impl NativeState {
    /// One file of the linked clone, for the whole-file view and for opening
    /// unchanged lines between hunks: from its working tree, or as the commit
    /// `revision` has it. Read fresh, never saved.
    pub async fn local_file(
        &self,
        id: String,
        project: String,
        path: String,
        source_branch: Option<String>,
        revision: Option<String>,
    ) -> Result<serde_json::Value, AppError> {
        let linked = self
            .local_repository(id.clone(), project)
            .await?
            .ok_or_else(|| {
                AppError::new(
                    "NOT_FOUND",
                    "このプロジェクトにはローカルリポジトリが紐付けられていません。",
                )
                .key("native.localGit.notLinked")
            })?;
        let session = self.active(&id)?;
        let _pending = session
            .local_reads
            .clone()
            .try_acquire_owned()
            .map_err(|_| queue_busy())?;
        let root = worktree_on(PathBuf::from(&linked.path), source_branch.as_deref()).await?;
        match local_git::read_file(&root, &path, revision.as_deref()).await? {
            local_git::WorktreeFile::Text(content) => Ok(serde_json::json!({ "content": content })),
            local_git::WorktreeFile::Binary => Err(AppError::new(
                "UNSUPPORTED",
                "このファイルはテキストではないため表示できません。",
            )
            .key("native.localGit.notText")),
            local_git::WorktreeFile::TooLarge => Err(AppError::new(
                "TOO_LARGE",
                "1MiBを超えるファイルは表示できません。",
            )
            .key("native.localGit.fileTooLarge")),
        }
    }

    /// An image of the linked clone as a `data:` URL: from its working tree, or with `revision`
    /// (the changes' `comparedSha`) as it was before them. `None` when it is not an image that
    /// can be shown. Read fresh, never saved.
    pub async fn local_image(
        &self,
        id: String,
        project: String,
        path: String,
        source_branch: Option<String>,
        revision: Option<String>,
    ) -> Result<Option<String>, AppError> {
        let linked = self
            .local_repository(id.clone(), project)
            .await?
            .ok_or_else(|| {
                AppError::new(
                    "NOT_FOUND",
                    "このプロジェクトにはローカルリポジトリが紐付けられていません。",
                )
                .key("native.localGit.notLinked")
            })?;
        let session = self.active(&id)?;
        // A document can show many images at once, so they wait for a slot rather than being refused.
        let _slot = session
            .local_image_slots
            .clone()
            .acquire_owned()
            .await
            .map_err(|_| cancelled())?;
        let root = worktree_on(PathBuf::from(&linked.path), source_branch.as_deref()).await?;
        let bytes = local_git::read_image_bytes(
            &root,
            &path,
            revision.as_deref(),
            MARKDOWN_IMAGE_MAX_BYTES,
        )
        .await?;
        Ok(bytes.and_then(|bytes| {
            sniff_image_type(&bytes).map(|content_type| image_data_url(content_type, &bytes))
        }))
    }
}

const MAX_LOCAL_REPOSITORIES: usize = 500;

/// A project's clone on this computer, as linked by the user.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalRepository {
    pub path: String,
    pub project_path: String,
}

/// The outcome of looking for a project's clone below the scan folders.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalRepositorySearch {
    pub repository: Option<LocalRepository>,
    /// The user unlinked the project, so it is not linked automatically.
    pub declined: bool,
}

fn validate_project_id(project: &str) -> Result<(), AppError> {
    if project.is_empty()
        || project.len() > 20
        || !project.bytes().all(|byte| byte.is_ascii_digit())
        || project.bytes().all(|byte| byte == b'0')
    {
        return Err(
            AppError::new("INVALID_INPUT", "有効なプロジェクトIDを指定してください。")
                .key("native.input.projectId"),
        );
    }
    Ok(())
}

const MAX_LOCAL_SCAN_FOLDERS: usize = 10;

fn local_scan_folders_key(account: &str) -> String {
    format!("local_scan_folders:{account}")
}

fn local_scan_folders(store: &Store, account: &str) -> Result<Vec<String>, AppError> {
    Ok(store
        .setting(&local_scan_folders_key(account))?
        .unwrap_or_default())
}

/// Projects whose clone the user unlinked, which the folder search leaves alone.
fn local_scan_declined_key(account: &str) -> String {
    format!("local_scan_declined:{account}")
}

fn local_scan_declined(store: &Store, account: &str) -> Result<Vec<String>, AppError> {
    Ok(store
        .setting(&local_scan_declined_key(account))?
        .unwrap_or_default())
}

fn local_repositories_key(account: &str) -> String {
    format!("local_repositories:{account}")
}

fn local_repositories(
    store: &Store,
    account: &str,
) -> Result<HashMap<String, LocalRepository>, AppError> {
    Ok(store
        .setting(&local_repositories_key(account))?
        .unwrap_or_default())
}

/// GitLab's page for a new token on the instance being connected, with this
/// app's name and the api scope filled in. The instance is validated like a
/// connection URL, so only a fixed path on an HTTPS GitLab is ever opened.
pub fn token_creation_url(instance_url: &str) -> Result<Url, AppError> {
    let base = normalize_instance(instance_url)?;
    base.join("-/user_settings/personal_access_tokens?name=GitLab%20Desktop&scopes=api")
        .map_err(|_| {
            AppError::new("INVALID_INPUT", "GitLab URLが正しくありません。")
                .key("native.link.invalidInstanceUrl")
        })
}

pub fn open_token_creation_page(instance_url: &str) -> Result<(), AppError> {
    let url = token_creation_url(instance_url)?;
    open::that_detached(url.as_str()).map_err(|_| {
        AppError::new("NETWORK", "既定のブラウザーで開けませんでした。")
            .key("native.link.browserFailed")
    })
}

/// A web link from a comment or description, checked before the default
/// browser opens it: only http(s) without embedded credentials.
pub fn external_url(input: &str) -> Result<Url, AppError> {
    let url = Url::parse(input.trim()).map_err(|_| {
        AppError::new("INVALID_INPUT", "URLが正しくありません。").key("native.link.invalidUrl")
    })?;
    if !matches!(url.scheme(), "https" | "http")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(
            AppError::new("INVALID_INPUT", "http/httpsのリンクだけを開けます。")
                .key("native.link.httpOnly"),
        );
    }
    Ok(url)
}

pub fn open_external_url(input: &str) -> Result<(), AppError> {
    let url = external_url(input)?;
    open::that_detached(url.as_str()).map_err(|_| {
        AppError::new("NETWORK", "既定のブラウザーで開けませんでした。")
            .key("native.link.browserFailed")
    })
}

/// Accepts only uploads served by the connected instance (relative URLs are
/// resolved against it). Credentials are sent to that origin only.
fn instance_avatar_url(instance_url: &str, input: &str) -> Option<Url> {
    let base = normalize_instance(instance_url).ok()?;
    let url = base.join(input.trim()).ok()?;
    let uploads = format!("{}uploads/", base.path());
    (url.origin() == base.origin()
        && url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && url.path().starts_with(&uploads)
        && !url.path().contains("/../"))
    .then_some(url)
}

/// Markdown previews may only read upload paths under the current instance,
/// or a repository file's raw content, which a Markdown file's relative image names.
fn instance_markdown_image_url(instance_url: &str, input: &str) -> Option<Url> {
    let base = normalize_instance(instance_url).ok()?;
    let url = Url::parse(input.trim()).ok()?;
    let path = url.path().to_ascii_lowercase();
    let base_path = base.path().to_ascii_lowercase();
    (url.origin() == base.origin()
        && url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && path.starts_with(&base_path)
        && !path.contains("%5c")
        && !path.contains("%2e")
        && ((path.contains("/uploads/") && !path.contains("%2f"))
            || is_repository_raw_file(&path[base_path.len()..], url.query())))
    .then_some(url)
}

/// `<project path>/uploads/<secret>/<file>` or `-/project/<id>/uploads/<secret>/<file>`
/// as `api/v4/projects/<id or encoded path>/uploads/<secret>/<file>`.
fn project_upload_api_url(instance_url: &str, url: &Url) -> Option<Url> {
    let base = normalize_instance(instance_url).ok()?;
    let rest = url.path().get(base.path().len()..)?;
    let segments: Vec<&str> = rest.split('/').collect();
    let [project @ .., "uploads", secret, file] = segments.as_slice() else {
        return None;
    };
    let project = match project {
        ["-", "project", id] if id.bytes().all(|byte| byte.is_ascii_digit()) => (*id).to_owned(),
        [first, _, ..]
            if *first != "-"
                && project
                    .iter()
                    .all(|segment| !segment.is_empty() && *segment != "-") =>
        {
            project.join("%2F")
        }
        _ => return None,
    };
    if secret.is_empty()
        || !secret.bytes().all(|byte| byte.is_ascii_alphanumeric())
        || file.is_empty()
        || url.query().is_some()
    {
        return None;
    }
    base.join(&format!(
        "api/v4/projects/{project}/uploads/{secret}/{file}"
    ))
    .ok()
}

/// The uploads API address of a project upload on the connected instance, as a
/// link names it; `None` for any other address, so an attachment is read from
/// nowhere else.
fn instance_upload_api_url(instance_url: &str, input: &str) -> Option<Url> {
    let url = instance_markdown_image_url(instance_url, input)?;
    project_upload_api_url(instance_url, &url)
}

/// `api/v4/projects/<id>/repository/files/<encoded path>/raw?ref=<ref>`: the
/// file path is one encoded segment, so no other API route can be reached.
fn is_repository_raw_file(path: &str, query: Option<&str>) -> bool {
    let Some(rest) = path.strip_prefix("api/v4/projects/") else {
        return false;
    };
    let segments: Vec<&str> = rest.split('/').collect();
    matches!(
        segments.as_slice(),
        [project, "repository", "files", file, "raw"]
            if !project.is_empty() && project.bytes().all(|byte| byte.is_ascii_digit()) && !file.is_empty()
    ) && query
        .is_some_and(|query| query.starts_with("ref=") && query.len() > 4 && !query.contains('&'))
}

const LFS_CONTENT: &str = "lfs=true";

/// Asks for the content of a repository file kept with Git LFS, whose blob is only a
/// pointer to it. GitLab ignores the request for any other file.
fn with_lfs_content(mut url: Url) -> Url {
    if let Some(query) = url
        .query()
        .filter(|query| query.starts_with("ref="))
        .map(|query| format!("{query}&{LFS_CONTENT}"))
    {
        url.set_query(Some(&query));
    }
    url
}

/// Where GitLab says a Git LFS file is: a signed address in its object storage, which needs
/// no token. `None` for the answer to any other request, for an address on the instance
/// itself, such as its sign-in page, and for one without HTTPS.
fn lfs_storage_url(requested: &Url, location: Option<&str>) -> Option<Url> {
    if !requested.query()?.ends_with(LFS_CONTENT) {
        return None;
    }
    let url = requested.join(location?).ok()?;
    (url.scheme() == "https"
        && url.origin() != requested.origin()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

/// Accepts Gravatar images, which GitLab returns as `avatar_url` for users
/// without an uploaded avatar.
fn gravatar_url(input: &str) -> Option<Url> {
    let url = Url::parse(input.trim()).ok()?;
    (url.scheme() == "https"
        && matches!(
            url.host_str(),
            Some("secure.gravatar.com" | "www.gravatar.com" | "gravatar.com")
        )
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && url.path().starts_with("/avatar/"))
    .then_some(url)
}

/// A client without credentials for avatars hosted outside the instance.
fn anonymous_client() -> Result<reqwest::Client, AppError> {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    if let Some(client) = CLIENT.get() {
        return Ok(client.clone());
    }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .https_only(true)
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(20))
        .user_agent(concat!("gitlab-desktop/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| {
            AppError::new("NETWORK", "HTTPSクライアントを初期化できませんでした。")
                .key("native.connection.clientFailed")
        })?;
    Ok(CLIENT.get_or_init(|| client).clone())
}

/// `Some(None)`: the server answered with something that is not a small
/// image. `None`: the request failed and may be retried later.
async fn fetch_avatar(client: &reqwest::Client, url: Url) -> Option<Option<String>> {
    fetch_image_data(client, url, AVATAR_MAX_BYTES).await
}

/// The web route of a project upload signs in through the browser and ignores the token;
/// GitLab 17.4+ serves the same file through the API, which is asked first.
async fn fetch_markdown_image(
    client: &reqwest::Client,
    api_url: Option<Url>,
    url: Url,
) -> Option<Option<String>> {
    let mut api_failed = false;
    if let Some(api_url) = api_url {
        match fetch_image_data(client, api_url, MARKDOWN_IMAGE_MAX_BYTES).await {
            Some(Some(image)) => return Some(Some(image)),
            Some(None) => {}
            None => api_failed = true,
        }
    }
    let fetched = fetch_image_data(client, url, MARKDOWN_IMAGE_MAX_BYTES).await;
    // The web route's sign-in page says nothing about an image the API could not serve just now.
    if api_failed && fetched == Some(None) {
        None
    } else {
        fetched
    }
}

async fn gitlab_video(
    session: &LiveSession,
    input: &str,
    range: video::Range,
) -> Result<VideoPart, StatusCode> {
    let instance = &session.public.instance_url;
    let url = instance_markdown_image_url(instance, input).ok_or(StatusCode::NOT_FOUND)?;
    let _slot = session
        .video_slots
        .acquire()
        .await
        .map_err(|_| StatusCode::UNAUTHORIZED)?;
    let key = url.to_string();
    if let Some(whole) = session.videos.get(&key) {
        return video::part_of(&whole, range);
    }
    check_cooldown(session).map_err(|_| StatusCode::TOO_MANY_REQUESTS)?;
    let web = with_lfs_content(url.clone());
    let fetched = match project_upload_api_url(instance, &url) {
        // As for an image: GitLab before 17.4 has no such address, and its web route is asked.
        Some(api) => match fetch_video(&session.client, api, range).await {
            Err(StatusCode::NOT_FOUND) => fetch_video(&session.client, web, range).await,
            fetched => fetched,
        },
        None => fetch_video(&session.client, web, range).await,
    }?;
    match fetched {
        video::Fetched::Part(part) => Ok(part),
        video::Fetched::Whole(bytes) => {
            let whole = session.videos.keep(key, bytes);
            video::part_of(&whole, range)
        }
    }
}

/// A file that does not begin as a video, such as a sign-in page, is not found.
async fn fetch_video(
    client: &reqwest::Client,
    url: Url,
    range: video::Range,
) -> Result<video::Fetched, StatusCode> {
    let storage = |requested: &Url, location: Option<&str>| {
        // Never with the token, which belongs to the instance only.
        Some((
            anonymous_client().ok()?,
            lfs_storage_url(requested, location)?,
        ))
    };
    let fetched = video::fetch(client, url, range, storage).await?;
    let beginning = match &fetched {
        video::Fetched::Part(part) if part.start > 0 => return Ok(fetched),
        video::Fetched::Part(part) => &part.bytes,
        video::Fetched::Whole(bytes) => bytes,
    };
    if video::begins_like_video(beginning) {
        Ok(fetched)
    } else {
        Err(StatusCode::NOT_FOUND)
    }
}

async fn local_video(
    session: &LiveSession,
    linked: PathBuf,
    path: &str,
    source_branch: Option<String>,
    revision: Option<String>,
    range: video::Range,
) -> Result<VideoPart, StatusCode> {
    let _slot = session
        .local_image_slots
        .acquire()
        .await
        .map_err(|_| StatusCode::UNAUTHORIZED)?;
    // The commit names the content for good, so it is the same in every work tree of the clone.
    let key = revision
        .as_ref()
        .map(|revision| format!("{}\0{revision}\0{path}", linked.display()));
    if let Some(whole) = key.as_ref().and_then(|key| session.videos.get(key)) {
        return video::part_of(&whole, range);
    }
    let root = worktree_on(linked, source_branch.as_deref())
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;
    let Some(key) = key else {
        let (bytes, total) =
            local_git::read_worktree_part(&root, path, range.start, range.length())
                .await
                .ok()
                .flatten()
                .ok_or(StatusCode::NOT_FOUND)?;
        if range.start == 0 && !video::begins_like_video(&bytes) {
            return Err(StatusCode::NOT_FOUND);
        }
        return Ok(VideoPart {
            bytes,
            start: range.start,
            total,
        });
    };
    let bytes =
        local_git::read_image_bytes(&root, path, revision.as_deref(), video::WHOLE_MAX_BYTES)
            .await
            .ok()
            .flatten()
            .filter(|bytes| video::begins_like_video(bytes))
            .ok_or(StatusCode::NOT_FOUND)?;
    video::part_of(&session.videos.keep(key, bytes), range)
}

/// Whether the same request may be answered differently a moment later: an overloaded or
/// restarting server, a rate limit, a timeout or a sign-in that is being renewed.
fn may_pass(status: reqwest::StatusCode) -> bool {
    status.is_server_error()
        || matches!(
            status,
            reqwest::StatusCode::UNAUTHORIZED
                | reqwest::StatusCode::REQUEST_TIMEOUT
                | reqwest::StatusCode::TOO_MANY_REQUESTS
        )
}

async fn fetch_image_data(
    client: &reqwest::Client,
    url: Url,
    max_bytes: usize,
) -> Option<Option<String>> {
    let mut response = client.get(url.clone()).send().await.ok()?;
    if response.status().is_redirection() {
        let location = response
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|value| value.to_str().ok());
        let Some(storage) = lfs_storage_url(&url, location) else {
            return Some(None);
        };
        // Never with the token, which belongs to the instance only.
        response = anonymous_client().ok()?.get(storage).send().await.ok()?;
    }
    if may_pass(response.status()) {
        return None;
    }
    if !response.status().is_success() {
        return Some(None);
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| {
            value
                .split(';')
                .next()
                .unwrap_or("")
                .trim()
                .to_ascii_lowercase()
        })
        .unwrap_or_default();
    // Repository files are served as raw bytes, so their type is read from the content.
    let sniff = matches!(
        content_type.as_str(),
        "application/octet-stream" | "text/plain"
    );
    if !sniff
        && !matches!(
            content_type.as_str(),
            "image/png"
                | "image/jpeg"
                | "image/gif"
                | "image/webp"
                | "image/svg+xml"
                | "image/avif"
                | "image/bmp"
                | "image/x-icon"
                | "image/vnd.microsoft.icon"
        )
    {
        return Some(None);
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if body.len() + chunk.len() > max_bytes {
            return Some(None);
        }
        body.extend_from_slice(&chunk);
    }
    let content_type = if sniff {
        match sniff_image_type(&body) {
            Some(sniffed) => sniffed.to_owned(),
            None => return Some(None),
        }
    } else {
        content_type
    };
    Some(Some(image_data_url(&content_type, &body)))
}

fn image_data_url(content_type: &str, body: &[u8]) -> String {
    use base64::Engine as _;
    format!(
        "data:{content_type};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(body)
    )
}

/// SVG is text: an `<svg` root, optionally after a BOM, an XML declaration, comments
/// or a doctype. Shown through `<img>`, its scripts and external references never run.
fn looks_like_svg(body: &[u8]) -> bool {
    let head = String::from_utf8_lossy(&body[..body.len().min(1024)]).to_ascii_lowercase();
    let head = head.trim_start_matches('\u{feff}').trim_start();
    head.starts_with("<svg")
        || ((head.starts_with("<?xml")
            || head.starts_with("<!--")
            || head.starts_with("<!doctype svg"))
            && head.contains("<svg"))
}

fn sniff_image_type(body: &[u8]) -> Option<&'static str> {
    if body.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
        Some("image/png")
    } else if body.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if body.starts_with(b"GIF87a") || body.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if body.len() >= 12 && &body[..4] == b"RIFF" && &body[8..12] == b"WEBP" {
        Some("image/webp")
    } else if body.len() >= 12
        && &body[4..8] == b"ftyp"
        && matches!(&body[8..12], b"avif" | b"avis")
    {
        Some("image/avif")
    } else if body.len() >= 26 && body.starts_with(b"BM") && body[6..10] == [0; 4] {
        Some("image/bmp")
    } else if body.len() >= 22 && body.starts_with(&[0, 0, 1, 0]) {
        Some("image/x-icon")
    } else if looks_like_svg(body) {
        Some("image/svg+xml")
    } else {
        None
    }
}

fn write_busy() -> AppError {
    AppError::new(
        "BUSY",
        "投稿処理中は接続を変更できません。処理結果を確認してから操作してください。",
    )
    .key("native.connection.writeBusy")
}

fn unknown_write() -> AppError {
    AppError::new(
        "UNKNOWN_OUTCOME",
        "送信の確認を中断しました。GitLabで結果を確認してください。",
    )
    .key("native.receipt.cancelled")
}

/// The saved answers a refused request may have made out of date.
enum Stale {
    /// The answer to the read that was refused.
    Key(String),
    /// The answers a refused write would have changed.
    Queries(Vec<CacheRule>),
    Nothing,
}

/// The saved query answers a successful write to the merge request
/// `project_id`!`iid` can change; `None` for a write that changes nothing saved.
///
/// A saved answer is only shown until the network refresh that always follows
/// it, so these rules keep the written change from flashing back to its old
/// state; other merge requests mentioned in a comment refresh as usual.
fn queries_changed_by(action: &Action, project_id: &str, iid: &str) -> Option<Vec<CacheRule>> {
    let rule = |kind: &'static str, project_id: Option<&str>, iid: Option<&str>| CacheRule {
        kind,
        project_id: project_id.map(str::to_owned),
        iid: iid.map(str::to_owned),
        pipeline_id: None,
    };
    // The merge request itself and every list that summarizes it: its title,
    // state, people, labels, update time, approvals or To-Dos.
    let merge_request = || {
        let mut rules: Vec<CacheRule> = [
            "mr",
            "notes",
            "discussions",
            "noteDiscussion",
            "drafts",
            "approvals",
            "mrParticipants",
        ]
        .into_iter()
        .map(|kind| rule(kind, Some(project_id), Some(iid)))
        .collect();
        // Comment reactions and merge checks are addressed by the project's path, which the write does not carry.
        rules.extend(["noteAwards", "mrMergeChecks"].map(|kind| rule(kind, None, Some(iid))));
        rules.extend(["mrs", "mrApprovals", "todos"].map(|kind| rule(kind, None, None)));
        rules
    };
    // Merging, rebasing and applied suggestions also change branches, commits, diffs and
    // pipelines. The source branch can be in a fork, which the write does not name, so what a
    // branch name can stand for goes in every project. Answers for a commit's SHA stay true.
    let branches = || {
        let mut rules = merge_request();
        rules.extend(
            [
                "diffs",
                "commits",
                "mrVersions",
                "versionCompare",
                "mrPipelines",
            ]
            .map(|kind| rule(kind, Some(project_id), Some(iid))),
        );
        rules.extend(
            [
                "branches",
                "repositoryCommits",
                "tree",
                "file",
                "blame",
                "commitMergeRequests",
                "pipeline",
                "pipelineJobs",
            ]
            .map(|kind| rule(kind, None, None)),
        );
        rules
    };
    match action {
        // Quick actions, such as `/rebase` or `/merge`, can do any of that.
        Action::Comment { body, .. } | Action::Reply { body, .. } if has_quick_action(body) => {
            Some(branches())
        }
        Action::AddAward { .. } | Action::RemoveAward { .. } => Some(vec![
            rule("mrAwards", Some(project_id), Some(iid)),
            rule("noteAwards", None, Some(iid)),
        ]),
        Action::MarkTodoDone { .. } => Some(vec![rule("todos", None, None)]),
        Action::Comment { .. }
        | Action::Reply { .. }
        | Action::EditNote { .. }
        | Action::DeleteNote { .. }
        | Action::Resolve { .. }
        | Action::SaveDraft { .. }
        | Action::EditDraft { .. }
        | Action::DeleteDraft { .. }
        | Action::PublishDraft { .. }
        | Action::Approve { .. }
        | Action::Unapprove { .. }
        | Action::SetAssignees { .. }
        | Action::SetReviewers { .. }
        | Action::SetDescription { .. }
        | Action::CancelAutoMerge { .. }
        | Action::SetState { .. }
        | Action::SetTitle { .. }
        | Action::SetMilestone { .. }
        | Action::RequestChanges { .. }
        | Action::RerequestReview { .. } => Some(merge_request()),
        // A label given by name that the project lacks is created with it.
        Action::SetLabels { .. } => {
            let mut rules = merge_request();
            rules.push(rule("labels", Some(project_id), None));
            Some(rules)
        }
        Action::RetryJob {
            pipeline_project_id,
            ..
        }
        | Action::CancelJob {
            pipeline_project_id,
            ..
        }
        | Action::PlayJob {
            pipeline_project_id,
            ..
        }
        | Action::RetryPipeline {
            pipeline_project_id,
            ..
        }
        | Action::CancelPipeline {
            pipeline_project_id,
            ..
        } => {
            let pipeline_id = match action {
                Action::RetryPipeline { pipeline_id, .. }
                | Action::CancelPipeline { pipeline_id, .. } => Some(pipeline_id.clone()),
                // A job's pipeline is not part of the write, so all of the project's pipelines go.
                _ => None,
            };
            let mut rules = merge_request();
            rules.push(rule("mrPipelines", Some(project_id), Some(iid)));
            rules.extend(["pipeline", "pipelineJobs"].map(|kind| CacheRule {
                pipeline_id: pipeline_id.clone(),
                ..rule(kind, Some(pipeline_project_id), None)
            }));
            Some(rules)
        }
        Action::Merge { .. } | Action::Rebase { .. } | Action::ApplySuggestions { .. } => {
            Some(branches())
        }
        // An upload changes nothing saved and is not cleared at all.
        Action::UploadAttachment { .. } => None,
    }
}

/// Whether a comment has a line that GitLab may run as a quick action.
fn has_quick_action(body: &str) -> bool {
    body.lines().any(|line| {
        line.trim_start()
            .strip_prefix('/')
            .is_some_and(|command| command.starts_with(|first: char| first.is_ascii_alphabetic()))
    })
}

/// Waits until the write in progress, if any, has cleared the saved answers it changed,
/// so a read repeated because of it is not out of date again. The caller holds no HTTP
/// slot: the write may be waiting for one.
async fn wait_for_write(session: &LiveSession) {
    drop(session.mutation_lock.lock().await);
}

fn ensure_active(inner: &Inner, session: &LiveSession) -> Result<(), AppError> {
    if session.cancelled.is_cancelled()
        || !inner
            .active
            .as_ref()
            .is_some_and(|active| active.public.id == session.public.id)
    {
        Err(cancelled())
    } else {
        Ok(())
    }
}

fn check_cooldown(session: &LiveSession) -> Result<(), AppError> {
    let retry_at = session.retry_at.load(Ordering::SeqCst);
    let now = now_ms();
    if retry_at > now {
        let wait = retry_at - now;
        Err(gitlab_api::rate_limited(Some(wait)))
    } else {
        Ok(())
    }
}

struct RequestRegistration {
    session: Arc<LiveSession>,
    id: String,
    token: CancellationToken,
}
impl RequestRegistration {
    fn new(session: Arc<LiveSession>, id: String) -> Result<Self, AppError> {
        if id.is_empty() || id.len() > 128 {
            return Err(AppError::new("INVALID_INPUT", "要求IDが正しくありません。")
                .key("native.input.requestId"));
        }
        let token = session.cancelled.child_token();
        {
            let mut requests = session.requests.lock().map_err(storage_failed)?;
            if requests.contains_key(&id) {
                return Err(AppError::new("INVALID_INPUT", "要求IDが重複しています。")
                    .key("native.input.duplicateRequestId"));
            }
            requests.insert(id.clone(), token.clone());
        }
        Ok(Self { session, id, token })
    }
}
impl Drop for RequestRegistration {
    fn drop(&mut self) {
        if let Ok(mut requests) = self.session.requests.lock() {
            requests.remove(&self.id);
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectInput {
    pub url: String,
    pub token: String,
}
#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum ReadMode {
    #[serde(rename = "cache", alias = "cacheOnly")]
    CacheOnly,
    #[serde(rename = "network", alias = "networkOnly")]
    NetworkOnly,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryInput {
    pub session_id: String,
    pub request_id: String,
    pub mode: ReadMode,
    pub query: Query,
    /// A read no screen is waiting for, run after the screen's own reads.
    #[serde(default)]
    pub background: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MutationInput {
    pub session_id: String,
    pub request_id: String,
    pub action: Action,
    #[serde(default)]
    pub local_draft_key: Option<String>,
}

/// An attached file about to be saved, for the session it was asked from.
pub struct AttachmentDownload {
    session: Arc<LiveSession>,
    api_url: Url,
}

impl AttachmentDownload {
    /// Downloads the file to `place`. It ends with the session, and at most two
    /// run at once, apart from the slots for what is on screen.
    pub async fn save(self, place: &std::path::Path) -> Result<(), AppError> {
        static SLOTS: Semaphore = Semaphore::const_new(2);
        let session = &self.session;
        check_cooldown(session)?;
        tokio::select! {
            saved = async {
                let _slot = SLOTS.acquire().await.map_err(|_| cancelled())?;
                crate::attachments::download(&session.client, &self.api_url, place).await
            } => saved,
            _ = session.cancelled.cancelled() => Err(cancelled()),
        }
    }
}

/// Read from a raw IPC request by `attachments::upload_input`.
pub struct UploadInput {
    pub session_id: String,
    pub request_id: String,
    pub project_id: String,
    pub iid: String,
    pub file_name: String,
    pub data: Vec<u8>,
}

#[cfg(test)]
mod tests;
