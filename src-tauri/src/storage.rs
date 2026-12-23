use crate::dto::AppError;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::IgnoredAny, Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_CACHE_BYTES: i64 = 128 * 1024 * 1024;
const MAX_CACHE_ENTRIES: i64 = 10_000;
/// A save that cannot pass a cache limit prunes anyway after this many saves, so expired
/// answers are still removed.
const PRUNE_EVERY: u32 = 64;
/// The write-ahead log is cut back to this size after a checkpoint instead of keeping the
/// largest size it reached.
const JOURNAL_SIZE_LIMIT: i64 = 4 * 1024 * 1024;
const RETENTION_MS: i64 = 30 * 24 * 60 * 60 * 1000;
const STORAGE_SCHEMA_VERSION: u32 = 2;
const MAX_LOCAL_DRAFTS: i64 = 100;
const MAX_LOCAL_DRAFT_KEY_BYTES: usize = 4096;
const MAX_LOCAL_DRAFT_BODY_BYTES: usize = 64 * 1024;
const MAX_PENDING_OPERATIONS: i64 = 100;
const MAX_PENDING_RESOURCE_BYTES: usize = 256;
const MAX_PENDING_ACTION_BYTES: usize = 256 * 1024;

/// Cached snapshots fetched before this time are expired.
fn retention_cutoff() -> i64 {
    (now_ms() as i64).saturating_sub(RETENTION_MS)
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn storage_error() -> AppError {
    AppError::new(
        "STORAGE",
        "ローカル保存に失敗しました。ディスクの空き容量とアクセス権を確認してください。",
    )
    .key("native.storage.failed")
}

/// `storage_error` with what the database, the file system or the credential store said.
pub fn storage_failed(error: impl std::fmt::Display) -> AppError {
    storage_error().detail(error)
}

/// The database file is damaged, so trying again does not help; `set_aside` does.
pub const DAMAGED: &str = "STORAGE_DAMAGED";

fn damaged(detail: impl std::fmt::Display) -> AppError {
    AppError::new(
        DAMAGED,
        "保存データのファイルが壊れているため、開けません。",
    )
    .key("native.storage.damaged")
    .detail(detail)
}

/// What opening the database failed with, telling a damaged file from one that is in use
/// or may not be read.
fn opening_failed(error: rusqlite::Error) -> AppError {
    use rusqlite::ErrorCode::{DatabaseCorrupt, NotADatabase};
    match error.sqlite_error_code() {
        Some(DatabaseCorrupt | NotADatabase) => damaged(error),
        _ => storage_failed(error),
    }
}

/// The database and SQLite's own files beside it. The database comes first: while it cannot
/// be moved, nothing changes, and SQLite drops a log that is left without its database.
const DATABASE_FILES: [&str; 3] = ["", "-wal", "-shm"];

fn database_file(path: &Path, name: &str) -> std::path::PathBuf {
    let mut file = path.as_os_str().to_owned();
    file.push(name);
    file.into()
}

fn set_aside_path(path: &Path) -> std::path::PathBuf {
    path.with_extension("damaged.sqlite3")
}

/// Renames a damaged database, so that a new one takes its place. The damaged one is kept, as
/// what was not sent yet may still be read from it, until `remove_set_aside`. Only the last
/// one is kept.
pub fn set_aside(path: &Path) -> Result<(), AppError> {
    let aside = set_aside_path(path);
    let mut moved: Vec<&str> = Vec::new();
    for name in DATABASE_FILES {
        let from = database_file(path, name);
        if !from.exists() {
            // One of an earlier damaged database does not belong to this one.
            let _ = std::fs::remove_file(database_file(&aside, name));
            continue;
        }
        // Takes the place of the earlier one.
        if let Err(error) = std::fs::rename(&from, database_file(&aside, name)) {
            // Half a database would be read as another one.
            for name in moved {
                let _ = std::fs::rename(database_file(&aside, name), database_file(path, name));
            }
            return Err(storage_failed(error));
        }
        moved.push(name);
    }
    Ok(())
}

/// Deletes the damaged database that was set aside, if there is one.
pub fn remove_set_aside(path: &Path) -> Result<(), AppError> {
    let aside = set_aside_path(path);
    for name in DATABASE_FILES {
        match std::fs::remove_file(database_file(&aside, name)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                return Err(storage_failed(error));
            }
            _ => {}
        }
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub data: Value,
    pub fetched_at: u64,
    pub source: String,
    pub next_page: Option<u32>,
    /// Total pages reported by GitLab; absent in snapshots cached before it was recorded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total_pages: Option<u32>,
    pub completeness: String,
}

/// Marks the JSON of an answer that could not be saved, so the screen shows it and
/// says that it was not saved. A snapshot's JSON is an object, so the mark is its
/// last field. Only an answer sent to the screen is marked; nothing marked is saved.
pub fn mark_save_failed(text: String) -> String {
    with_last_field(text, r#""saveFailed":true"#)
}

/// How long a read from GitLab spent in each part, for the interaction record the screen
/// keeps. Durations only: nothing about what was read.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ReadTiming {
    /// Waiting for an identical read or a request slot.
    pub wait_ms: u64,
    /// Until GitLab's answer was received and converted.
    pub http_ms: u64,
    /// Writing the answer out and saving it.
    pub save_ms: u64,
}

/// Adds the timing to an answer's JSON on its way to the screen. The saved text never has it.
pub fn add_timing(text: String, timing: ReadTiming) -> String {
    let ReadTiming {
        wait_ms,
        http_ms,
        save_ms,
    } = timing;
    with_last_field(
        text,
        &format!(r#""timing":{{"waitMs":{wait_ms},"httpMs":{http_ms},"saveMs":{save_ms}}}"#),
    )
}

/// A snapshot's JSON is an object with fields, so one more goes before its last brace.
fn with_last_field(mut text: String, field: &str) -> String {
    if text.ends_with('}') {
        text.pop();
        text.push(',');
        text.push_str(field);
        text.push('}');
    }
    text
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalDraft {
    pub body: String,
    pub updated_at: u64,
}

/// An unsent comment with the key that names where it was written.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyedLocalDraft {
    pub key: String,
    pub body: String,
    pub updated_at: u64,
}

/// Saved query answers of one kind to remove, optionally only those of one
/// project, merge request or pipeline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CacheRule {
    pub kind: &'static str,
    pub project_id: Option<String>,
    pub iid: Option<String>,
    pub pipeline_id: Option<String>,
}

impl CacheRule {
    pub fn matches(&self, query: &serde_json::Value) -> bool {
        query["kind"] == self.kind
            && self
                .project_id
                .as_deref()
                .is_none_or(|id| query["projectId"] == id)
            && self.iid.as_deref().is_none_or(|id| query["iid"] == id)
            && self
                .pipeline_id
                .as_deref()
                .is_none_or(|id| query["pipelineId"] == id)
    }
}

/// A snapshot written out for saving, so the work is done before the store is locked.
pub struct EncodedSnapshot {
    text: String,
    fetched_at: u64,
}

impl EncodedSnapshot {
    /// The saved JSON, which is also the answer's JSON for the screen.
    pub fn into_text(self) -> String {
        self.text
    }
}

#[cfg(test)]
pub fn encode_snapshot(snapshot: &Snapshot) -> Result<EncodedSnapshot, AppError> {
    let text = serde_json::to_string(snapshot).map_err(|_| storage_error())?;
    encoded_text(text, snapshot.fetched_at)
}

/// Readies a snapshot already written out as `text` for saving, without writing it out again.
pub fn encoded_text(text: String, fetched_at: u64) -> Result<EncodedSnapshot, AppError> {
    if !fits_saving(&text) {
        return Err(too_large_to_save());
    }
    Ok(EncodedSnapshot { text, fetched_at })
}

/// Whether an answer written out as `text` is small enough to be saved.
pub fn fits_saving(text: &str) -> bool {
    text.len() <= 8 * 1024 * 1024
}

pub fn too_large_to_save() -> AppError {
    AppError::new("TOO_LARGE", "保存するデータが上限を超えました。").key("native.storage.tooLarge")
}

pub fn parse_snapshot(text: &str) -> Result<Snapshot, AppError> {
    serde_json::from_str(text).map_err(|_| storage_error())
}

/// Confirms saved text is a whole snapshot without building it. The text goes to the
/// screen as it is, and a damaged row must still fail here as a storage error.
pub fn check_snapshot(text: &str) -> Result<(), AppError> {
    // `Snapshot`'s fields and types. Inside `data` only the syntax is read, and no value is built.
    #[derive(Deserialize)]
    struct Shape {
        #[serde(rename = "data")]
        _data: IgnoredAny,
        #[serde(rename = "fetchedAt")]
        _fetched_at: u64,
        #[serde(rename = "source")]
        _source: String,
        #[serde(rename = "nextPage")]
        _next_page: Option<u32>,
        #[serde(rename = "totalPages")]
        _total_pages: Option<u32>,
        #[serde(rename = "completeness")]
        _completeness: String,
    }
    serde_json::from_str::<Shape>(text)
        .map(|_| ())
        .map_err(|_| storage_error())
}

pub struct Store(Connection, CacheBudget);

/// The cache's limits and an upper bound of what it holds, kept from the last prune by
/// adding each save, so a save prunes only when it could pass a limit. Removals only
/// lower what the cache holds, so the bound stays above it.
struct CacheBudget {
    max_bytes: i64,
    max_entries: i64,
    bytes: i64,
    entries: i64,
    saves: u32,
}

impl CacheBudget {
    fn new() -> Self {
        Self {
            max_bytes: MAX_CACHE_BYTES,
            max_entries: MAX_CACHE_ENTRIES,
            bytes: MAX_CACHE_BYTES,
            entries: MAX_CACHE_ENTRIES,
            saves: 0,
        }
    }
}

impl Store {
    #[cfg(test)]
    pub fn memory() -> Self {
        Self::init(Connection::open_in_memory().unwrap()).unwrap()
    }
    pub fn open(path: &Path) -> Result<Self, AppError> {
        let connection = Connection::open(path).map_err(opening_failed)?;
        Self::init(connection)
    }

    fn init(mut connection: Connection) -> Result<Self, AppError> {
        connection
            .busy_timeout(std::time::Duration::from_secs(3))
            .map_err(opening_failed)?;
        let version: u32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(opening_failed)?;
        if version > STORAGE_SCHEMA_VERSION {
            return Err(AppError::new("STORAGE", "この保存データは新しいアプリで作成されています。新しいバージョンを使用してください。").key("native.storage.newerVersion"));
        }
        let quick_check: String = connection
            .query_row("PRAGMA quick_check(1)", [], |row| row.get(0))
            .map_err(opening_failed)?;
        if quick_check != "ok" {
            return Err(damaged(quick_check));
        }
        connection
            .execute_batch("PRAGMA secure_delete = ON; PRAGMA auto_vacuum = FULL; PRAGMA max_page_count = 65536;")
            .map_err(opening_failed)?;
        // Every fetched answer is saved before the screen gets it. With a write-ahead log a
        // save is an append that is synced at checkpoints, not several syncs of the database
        // and its journal; NORMAL can lose only the last saves on a power cut, never corrupt.
        // What may not be lost is written through `synced`.
        connection
            .pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(()))
            .map_err(opening_failed)?;
        connection
            .pragma_update(None, "synchronous", "NORMAL")
            .map_err(opening_failed)?;
        connection
            .pragma_update(None, "journal_size_limit", JOURNAL_SIZE_LIMIT)
            .map_err(opening_failed)?;
        {
            let migration = connection.transaction().map_err(opening_failed)?;
            migration
                .execute_batch("CREATE TABLE IF NOT EXISTS cache (account TEXT NOT NULL, key TEXT NOT NULL, snapshot TEXT NOT NULL, fetched INTEGER NOT NULL, size INTEGER NOT NULL, PRIMARY KEY(account,key)); CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS local_drafts (account TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(account,key)); CREATE TABLE IF NOT EXISTS pending_operations (account TEXT NOT NULL, resource TEXT NOT NULL, action TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(account,resource)); CREATE INDEX IF NOT EXISTS cache_fetched_size ON cache(fetched, size); PRAGMA user_version = 2;")
                .map_err(opening_failed)?;
            migration.commit().map_err(opening_failed)?;
        }
        let mut store = Self(connection, CacheBudget::new());
        store.prune()?;
        Ok(store)
    }

    pub fn setting<T: for<'de> Deserialize<'de>>(&self, key: &str) -> Result<Option<T>, AppError> {
        let text: Option<String> = self
            .0
            .query_row("SELECT value FROM settings WHERE key=?", [key], |row| {
                row.get(0)
            })
            .optional()
            .map_err(storage_failed)?;
        text.map(|text| serde_json::from_str(&text).map_err(|_| storage_error()))
            .transpose()
    }

    pub fn set_setting<T: Serialize>(&mut self, key: &str, value: &T) -> Result<(), AppError> {
        let text = serde_json::to_string(value).map_err(|_| storage_error())?;
        self.0
            .execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)",
                params![key, text],
            )
            .map_err(storage_failed)?;
        Ok(())
    }

    /// Saves the connection and, when it replaces another account, removes that account's
    /// private data and settings with it: either all of it happens or none.
    pub fn switch_connection<T: Serialize>(
        &mut self,
        connection: &T,
        replaced: Option<(&str, &[String])>,
    ) -> Result<(), AppError> {
        let text = serde_json::to_string(connection).map_err(|_| storage_error())?;
        let transaction = self.0.transaction().map_err(storage_failed)?;
        transaction
            .execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES('connection',?)",
                [text],
            )
            .map_err(storage_failed)?;
        if let Some((account, settings)) = replaced {
            delete_private_account(&transaction, account)?;
            for key in settings {
                transaction
                    .execute("DELETE FROM settings WHERE key=?", [key])
                    .map_err(storage_failed)?;
            }
        }
        transaction.commit().map_err(storage_failed)?;
        if replaced.is_some() {
            // The switch is done: a failure here leaves only the log to be emptied later, and a
            // damaged database that was set aside for the next logout.
            let _ = self.discard_log();
            if let Some(path) = self.0.path() {
                let _ = remove_set_aside(Path::new(path));
            }
        }
        Ok(())
    }

    pub fn delete_setting(&mut self, key: &str) -> Result<(), AppError> {
        self.0
            .execute("DELETE FROM settings WHERE key=?", [key])
            .map_err(storage_failed)?;
        Ok(())
    }

    #[cfg(test)]
    pub fn get(&mut self, account: &str, key: &str) -> Result<Option<Snapshot>, AppError> {
        self.saved_text(account, key)?
            .map(|text| {
                let mut snapshot = parse_snapshot(&text)?;
                snapshot.source = "cache".into();
                Ok(snapshot)
            })
            .transpose()
    }

    /// The unexpired answer for `key` as it was saved. Checking and parsing it are
    /// left to the caller, so they do not hold back other reads of the store.
    pub fn saved_text(&self, account: &str, key: &str) -> Result<Option<String>, AppError> {
        // Expired rows are skipped here and deleted by the next write, so a read
        // does not have to scan the whole cache.
        self.0
            .query_row(
                "SELECT snapshot FROM cache WHERE account=? AND key=? AND fetched >= ?",
                params![account, key, retention_cutoff()],
                |row| row.get(0),
            )
            .optional()
            .map_err(storage_failed)
    }

    /// When the unexpired answer for `key` was saved, without reading the answer itself.
    pub fn fetched_at(&self, account: &str, key: &str) -> Result<Option<u64>, AppError> {
        let fetched: Option<i64> = self
            .0
            .query_row(
                "SELECT fetched FROM cache WHERE account=? AND key=? AND fetched >= ?",
                params![account, key, retention_cutoff()],
                |row| row.get(0),
            )
            .optional()
            .map_err(storage_failed)?;
        Ok(fetched.map(|fetched| u64::try_from(fetched).unwrap_or(0)))
    }

    #[cfg(test)]
    pub fn put(&mut self, account: &str, key: &str, snapshot: &Snapshot) -> Result<(), AppError> {
        self.put_encoded(account, key, &encode_snapshot(snapshot)?)
    }

    pub fn put_encoded(
        &mut self,
        account: &str,
        key: &str,
        encoded: &EncodedSnapshot,
    ) -> Result<(), AppError> {
        let text = &encoded.text;
        let size = (text.len() + key.len() + account.len() + 256) as i64;
        self.0
            .execute(
                "INSERT OR REPLACE INTO cache(account,key,snapshot,fetched,size) VALUES(?,?,?,?,?)",
                params![account, key, text, encoded.fetched_at as i64, size],
            )
            .map_err(storage_failed)?;
        let budget = &mut self.1;
        budget.bytes = budget.bytes.saturating_add(size);
        budget.entries = budget.entries.saturating_add(1);
        budget.saves += 1;
        if budget.bytes > budget.max_bytes
            || budget.entries > budget.max_entries
            || budget.saves >= PRUNE_EVERY
        {
            self.prune()
        } else {
            Ok(())
        }
    }

    fn prune(&mut self) -> Result<(), AppError> {
        // Every query here is answered from the (fetched, size) index; reading
        // the table itself would walk every cached payload.
        self.0
            .execute("DELETE FROM cache WHERE fetched < ?", [retention_cutoff()])
            .map_err(storage_failed)?;
        let (size, count): (i64, i64) = self
            .0
            .query_row(
                "SELECT COALESCE(SUM(size),0), COUNT(*) FROM cache",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(storage_failed)?;
        let (max_bytes, max_entries) = (self.1.max_bytes, self.1.max_entries);
        let mut excess_size = size - max_bytes;
        let mut excess_count = count - max_entries;
        if excess_size <= 0 && excess_count <= 0 {
            self.1 = CacheBudget {
                bytes: size,
                entries: count,
                saves: 0,
                ..self.1
            };
            return Ok(());
        }
        // A limit that was passed is pruned a thirty-second below it, so the saves that
        // follow do not each prune again.
        if excess_size > 0 {
            excess_size += max_bytes / 32;
        }
        if excess_count > 0 {
            excess_count += max_entries / 32;
        }
        let (mut kept_size, mut kept_count) = (size, count);
        let mut oldest = Vec::new();
        {
            let mut statement = self
                .0
                .prepare("SELECT rowid, size FROM cache ORDER BY fetched")
                .map_err(storage_failed)?;
            let mut rows = statement.query([]).map_err(storage_failed)?;
            while excess_size > 0 || excess_count > 0 {
                let Some(row) = rows.next().map_err(storage_failed)? else {
                    break;
                };
                oldest.push(row.get::<_, i64>(0).map_err(storage_failed)?);
                let removed = row.get::<_, i64>(1).map_err(storage_failed)?;
                excess_size -= removed;
                excess_count -= 1;
                kept_size -= removed;
                kept_count -= 1;
            }
        }
        let eviction = self.0.transaction().map_err(storage_failed)?;
        for rowid in oldest {
            eviction
                .execute("DELETE FROM cache WHERE rowid=?", [rowid])
                .map_err(storage_failed)?;
        }
        eviction.commit().map_err(storage_failed)?;
        self.1 = CacheBudget {
            bytes: kept_size,
            entries: kept_count,
            saves: 0,
            ..self.1
        };
        Ok(())
    }

    pub fn clear_account(&mut self, account: &str) -> Result<(), AppError> {
        self.0
            .execute("DELETE FROM cache WHERE account=?", [account])
            .map_err(storage_failed)?;
        // secure_delete overwrites removed payloads; auto_vacuum reclaims pages
        // at commit without rebuilding the database on every review operation.
        self.discard_log()
    }

    /// Removes one saved answer of the account, leaving no removed payload on disk.
    pub fn remove(&mut self, account: &str, key: &str) -> Result<(), AppError> {
        self.0
            .execute(
                "DELETE FROM cache WHERE account=? AND key=?",
                params![account, key],
            )
            .map_err(storage_failed)?;
        self.discard_log()
    }

    /// The write-ahead log still holds earlier copies of the pages a removal
    /// overwrote; writing them back and emptying it leaves no removed payload on disk.
    fn discard_log(&self) -> Result<(), AppError> {
        self.0
            .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))
            .map_err(storage_failed)
    }

    /// Removes the account's saved answers that `rules` select. Keys are the
    /// query JSON, so a rule matches its kind and, when given, its project,
    /// merge request or pipeline.
    pub fn clear_account_queries(
        &mut self,
        account: &str,
        rules: &[CacheRule],
    ) -> Result<(), AppError> {
        if rules.is_empty() {
            return Ok(());
        }
        // Scan the account once. Reject unrelated kinds before checking individual
        // scopes, and keep the fields of each rule together when kinds repeat.
        let rules = serde_json::to_string(rules).map_err(|_| storage_error())?;
        self.0
            .execute(
                "WITH rules AS MATERIALIZED (
                    SELECT json_extract(value, '$.kind') AS kind,
                           json_extract(value, '$.project_id') AS project_id,
                           json_extract(value, '$.iid') AS iid,
                           json_extract(value, '$.pipeline_id') AS pipeline_id
                    FROM json_each(?2)
                )
                DELETE FROM cache WHERE account = ?1 AND json_valid(key)
                  AND json_extract(key, '$.kind') IN (SELECT kind FROM rules)
                  AND EXISTS (
                      SELECT 1 FROM rules
                      WHERE kind = json_extract(cache.key, '$.kind')
                        AND (project_id IS NULL OR project_id = json_extract(cache.key, '$.projectId'))
                        AND (iid IS NULL OR iid = json_extract(cache.key, '$.iid'))
                        AND (pipeline_id IS NULL OR pipeline_id = json_extract(cache.key, '$.pipelineId'))
                  )",
                params![account, rules],
            )
            .map_err(storage_failed)?;
        Ok(())
    }

    pub fn draft(&self, account: &str, key: &str) -> Result<Option<LocalDraft>, AppError> {
        validate_draft_key(key)?;
        self.0
            .query_row(
                "SELECT body, updated FROM local_drafts WHERE account=? AND key=?",
                params![account, key],
                |row| {
                    Ok(LocalDraft {
                        body: row.get(0)?,
                        updated_at: row.get::<_, i64>(1)? as u64,
                    })
                },
            )
            .optional()
            .map_err(storage_failed)
    }

    /// Runs a write that must be on disk when it returns: after a power cut, a lost
    /// receipt would let a comment that GitLab may have received be posted again.
    fn synced(
        &mut self,
        write: impl FnOnce(&mut Self) -> Result<(), AppError>,
    ) -> Result<(), AppError> {
        self.0
            .pragma_update(None, "synchronous", "FULL")
            .map_err(storage_failed)?;
        let result = write(self);
        // Left at FULL, later saves are only slower.
        let _ = self.0.pragma_update(None, "synchronous", "NORMAL");
        result
    }

    /// Every unsent comment kept for one MR, newest first. The keys are written by the
    /// screen; one that is not JSON names no MR and is left out.
    pub fn drafts_of(
        &self,
        account: &str,
        project_id: &str,
        iid: &str,
    ) -> Result<Vec<KeyedLocalDraft>, AppError> {
        let mut statement = self
            .0
            .prepare(
                "SELECT key, body, updated FROM local_drafts
                 WHERE account=?
                   AND CASE WHEN json_valid(key) THEN
                         json_extract(key, '$.projectId') = ? AND json_extract(key, '$.iid') = ?
                       ELSE 0 END
                 ORDER BY updated DESC, key",
            )
            .map_err(storage_failed)?;
        let rows = statement
            .query_map(params![account, project_id, iid], |row| {
                Ok(KeyedLocalDraft {
                    key: row.get(0)?,
                    body: row.get(1)?,
                    updated_at: row.get::<_, i64>(2)? as u64,
                })
            })
            .map_err(storage_failed)?;
        rows.collect::<Result<_, _>>().map_err(storage_failed)
    }

    pub fn save_draft(&mut self, account: &str, key: &str, body: &str) -> Result<(), AppError> {
        self.synced(|store| store.write_draft(account, key, body))
    }

    fn write_draft(&mut self, account: &str, key: &str, body: &str) -> Result<(), AppError> {
        validate_draft_key(key)?;
        if body.len() > MAX_LOCAL_DRAFT_BODY_BYTES {
            return Err(
                AppError::new("TOO_LARGE", "未送信コメントが上限を超えました。")
                    .key("native.draft.tooLarge"),
            );
        }
        if body.is_empty() {
            self.0
                .execute(
                    "DELETE FROM local_drafts WHERE account=? AND key=?",
                    params![account, key],
                )
                .map_err(storage_failed)?;
            return Ok(());
        }

        let exists: bool = self
            .0
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM local_drafts WHERE account=? AND key=?)",
                params![account, key],
                |row| row.get(0),
            )
            .map_err(storage_failed)?;
        if !exists {
            let count: i64 = self
                .0
                .query_row(
                    "SELECT COUNT(*) FROM local_drafts WHERE account=? AND length(body)>0",
                    [account],
                    |row| row.get(0),
                )
                .map_err(storage_failed)?;
            if count >= MAX_LOCAL_DRAFTS {
                return Err(AppError::new(
                    "TOO_LARGE",
                    "未送信コメントの保存件数が上限に達しました。不要な下書きを削除してください。",
                )
                .key("native.draft.tooMany"));
            }
        }
        self.0
            .execute(
                "INSERT INTO local_drafts(account,key,body,updated) VALUES(?,?,?,?) ON CONFLICT(account,key) DO UPDATE SET body=excluded.body, updated=excluded.updated",
                params![account, key, body, now_ms() as i64],
            )
            .map_err(storage_failed)?;
        Ok(())
    }

    pub fn clear_drafts(&mut self, account: &str) -> Result<(), AppError> {
        self.0
            .execute("DELETE FROM local_drafts WHERE account=?", [account])
            .map_err(storage_failed)?;
        self.discard_log()
    }

    pub fn pending_operation(
        &self,
        account: &str,
        resource: &str,
    ) -> Result<Option<Value>, AppError> {
        validate_pending_resource(resource)?;
        let action: Option<String> = self
            .0
            .query_row(
                "SELECT action FROM pending_operations WHERE account=? AND resource=?",
                params![account, resource],
                |row| row.get(0),
            )
            .optional()
            .map_err(storage_failed)?;
        action
            .map(|text| serde_json::from_str(&text).map_err(|_| storage_error()))
            .transpose()
    }

    /// Records a write before it is sent. The record is on disk when this returns.
    pub fn begin_operation(
        &mut self,
        account: &str,
        resource: &str,
        action: &Value,
    ) -> Result<(), AppError> {
        self.synced(|store| store.write_operation(account, resource, action))
    }

    fn write_operation(
        &mut self,
        account: &str,
        resource: &str,
        action: &Value,
    ) -> Result<(), AppError> {
        validate_pending_resource(resource)?;
        let text = serde_json::to_string(action).map_err(|_| storage_error())?;
        if text.len() > MAX_PENDING_ACTION_BYTES {
            return Err(AppError::new("TOO_LARGE", "送信記録が上限を超えました。")
                .key("native.receipt.tooLarge"));
        }
        let transaction = self.0.transaction().map_err(storage_failed)?;
        let exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM pending_operations WHERE account=? AND resource=?)",
                params![account, resource],
                |row| row.get(0),
            )
            .map_err(storage_failed)?;
        if exists {
            return Err(AppError::new(
                "UNKNOWN_OUTCOME",
                "同じ操作の結果を確認できるまで再送できません。",
            )
            .key("native.receipt.pending"));
        }
        let count: i64 = transaction
            .query_row(
                "SELECT COUNT(*) FROM pending_operations WHERE account=?",
                [account],
                |row| row.get(0),
            )
            .map_err(storage_failed)?;
        if count >= MAX_PENDING_OPERATIONS {
            return Err(AppError::new(
                "TOO_LARGE",
                "送信記録の保存件数が上限に達しました。結果を確認してから整理してください。",
            )
            .key("native.receipt.tooMany"));
        }
        transaction
            .execute(
                "INSERT INTO pending_operations(account,resource,action,updated) VALUES(?,?,?,?)",
                params![account, resource, text, now_ms() as i64],
            )
            .map_err(storage_failed)?;
        transaction.commit().map_err(storage_failed)?;
        Ok(())
    }

    pub fn finish_operation(&mut self, account: &str, resource: &str) -> Result<(), AppError> {
        validate_pending_resource(resource)?;
        self.0
            .execute(
                "DELETE FROM pending_operations WHERE account=? AND resource=?",
                params![account, resource],
            )
            .map_err(storage_failed)?;
        Ok(())
    }

    pub fn complete_operation(
        &mut self,
        account: &str,
        resource: &str,
        receipt_id: &str,
        submitted_draft: Option<(&str, &str)>,
    ) -> Result<(), AppError> {
        validate_pending_resource(resource)?;
        if let Some((key, _)) = submitted_draft {
            validate_draft_key(key)?;
        }

        let transaction = self.0.transaction().map_err(storage_failed)?;
        let receipt: Option<String> = transaction
            .query_row(
                "SELECT action FROM pending_operations WHERE account=? AND resource=?",
                params![account, resource],
                |row| row.get(0),
            )
            .optional()
            .map_err(storage_failed)?;
        let receipt: Value = receipt
            .as_deref()
            .ok_or_else(storage_error)
            .and_then(|text| serde_json::from_str(text).map_err(|_| storage_error()))?;
        if receipt["id"].as_str() != Some(receipt_id) {
            return Err(storage_error());
        }

        if let Some((key, submitted_body)) = submitted_draft {
            let current_body: Option<String> = transaction
                .query_row(
                    "SELECT body FROM local_drafts WHERE account=? AND key=?",
                    params![account, key],
                    |row| row.get(0),
                )
                .optional()
                .map_err(storage_failed)?;
            if current_body
                .as_deref()
                .is_some_and(|body| body.trim() == submitted_body)
            {
                transaction
                    .execute(
                        "DELETE FROM local_drafts WHERE account=? AND key=?",
                        params![account, key],
                    )
                    .map_err(storage_failed)?;
            }
        }

        let removed = transaction
            .execute(
                "DELETE FROM pending_operations WHERE account=? AND resource=?",
                params![account, resource],
            )
            .map_err(storage_failed)?;
        if removed != 1 {
            return Err(storage_error());
        }
        transaction.commit().map_err(storage_failed)?;
        Ok(())
    }

    pub fn clear_private_account(&mut self, account: &str) -> Result<(), AppError> {
        let transaction = self.0.transaction().map_err(storage_failed)?;
        delete_private_account(&transaction, account)?;
        transaction.commit().map_err(storage_failed)?;
        self.discard_log()
    }
}

fn delete_private_account(connection: &Connection, account: &str) -> Result<(), AppError> {
    for statement in [
        "DELETE FROM cache WHERE account=?",
        "DELETE FROM local_drafts WHERE account=?",
        "DELETE FROM pending_operations WHERE account=?",
    ] {
        connection
            .execute(statement, [account])
            .map_err(storage_failed)?;
    }
    Ok(())
}

fn validate_draft_key(key: &str) -> Result<(), AppError> {
    if key.is_empty() || key.len() > MAX_LOCAL_DRAFT_KEY_BYTES || key.contains('\0') {
        return Err(AppError::new(
            "INVALID_INPUT",
            "下書きの識別子が空、長すぎる、または不正です。",
        )
        .key("native.draft.invalidKey"));
    }
    Ok(())
}

fn validate_pending_resource(resource: &str) -> Result<(), AppError> {
    if resource.is_empty() || resource.len() > MAX_PENDING_RESOURCE_BYTES || resource.contains('\0')
    {
        return Err(AppError::new(
            "INVALID_INPUT",
            "送信記録の識別子が空、長すぎる、または不正です。",
        )
        .key("native.receipt.invalidKey"));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
