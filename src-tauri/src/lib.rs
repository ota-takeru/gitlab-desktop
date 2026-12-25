use serde::Serialize;
use std::sync::{Mutex, OnceLock};
use tauri::{Emitter, Manager};
use tauri_plugin_window_state::StateFlags;

mod attachments;
mod dto;
mod gitlab_api;
mod glab;
mod local_git;
mod memory;
mod native;
mod storage;
mod text_encoding;
mod updates;
mod video;

use dto::{AppError, Session};
use native::{
    ConnectInput, LocalRepository, LocalRepositorySearch, MutationInput, NativeState,
    PendingOperation, QueryInput,
};
use storage::{KeyedLocalDraft, LocalDraft};

// A damaged/newer database must leave a usable error screen instead of
// aborting the process or silently replacing private data with an empty DB.
struct ApplicationState {
    native: OnceLock<NativeState>,
    /// Why the database could not be opened, until it could.
    failure: Mutex<AppError>,
    open: Box<dyn Fn() -> Result<NativeState, AppError> + Send + Sync>,
}
impl ApplicationState {
    fn new(open: impl Fn() -> Result<NativeState, AppError> + Send + Sync + 'static) -> Self {
        let state = Self {
            native: OnceLock::new(),
            failure: Mutex::new(storage::storage_error()),
            open: Box::new(open),
        };
        let _ = state.open();
        state
    }

    /// Opens the database unless it is open. A file that another program held for a moment,
    /// such as a virus scanner or a backup, opens on a later try.
    fn open(&self) -> Result<&NativeState, AppError> {
        let mut failure = self.failure.lock().map_err(storage::storage_failed)?;
        if self.native.get().is_none() {
            match (self.open)() {
                Ok(native) => {
                    let _ = self.native.set(native);
                }
                Err(error) => *failure = error,
            }
        }
        self.native.get().ok_or_else(|| failure.clone())
    }

    fn set_aside_damaged(&self, directory: &std::path::Path) -> Result<(), AppError> {
        match self.open() {
            Err(error) if error.code == storage::DAMAGED => {
                // The account has to connect again, and the new database does not know its token.
                native::delete_noted_credential(directory)?;
                storage::set_aside(&native::database_path(directory))?;
            }
            opened => return opened.map(|_| ()),
        }
        self.open().map(|_| ())
    }

    fn native(&self) -> Result<&NativeState, AppError> {
        self.native.get().ok_or_else(|| {
            self.failure
                .lock()
                .map_or_else(|_| storage::storage_error(), |failure| failure.clone())
        })
    }
}

#[tauri::command]
async fn connect_gitlab(
    state: tauri::State<'_, ApplicationState>,
    input: ConnectInput,
) -> Result<Session, AppError> {
    state.native()?.connect(input).await
}
/// Stores a new token for the saved connection's own user, keeping its drafts
/// and write receipts.
#[tauri::command]
async fn reauthenticate_gitlab(
    state: tauri::State<'_, ApplicationState>,
    token: String,
) -> Result<Session, AppError> {
    state.native()?.reauthenticate(token).await
}
#[tauri::command]
async fn list_glab_connections() -> Result<Vec<String>, AppError> {
    tauri::async_runtime::spawn_blocking(glab::list_connections)
        .await
        .map_err(|_| {
            AppError::new("AUTH_REQUIRED", "glabの接続先を読み取れませんでした。")
                .key("native.glab.readHosts")
        })?
}

#[tauri::command]
async fn connect_gitlab_from_glab(
    state: tauri::State<'_, ApplicationState>,
    url: String,
) -> Result<Session, AppError> {
    state.native()?.connect_from_glab(url).await
}
/// Starts with a new database when the saved one is damaged, on the user's word. The damaged
/// one stays beside it until a logout. Does nothing to a database that opens, and fails for
/// one that cannot be opened for another reason, such as another program using it.
#[tauri::command]
async fn set_aside_damaged_storage(app: tauri::AppHandle) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let directory = app.path().app_data_dir().map_err(storage::storage_failed)?;
        app.state::<ApplicationState>()
            .set_aside_damaged(&directory)
    })
    .await
    .map_err(storage::storage_failed)?
}

#[tauri::command]
async fn restore_session(
    app: tauri::AppHandle,
    state: tauri::State<'_, ApplicationState>,
) -> Result<Option<Session>, AppError> {
    // "Try again" on the error screen comes here too. Opening can wait some seconds for a
    // locked file, so it does not hold a thread that serves other requests.
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<ApplicationState>().open().map(|_| ())
    })
    .await
    .map_err(storage::storage_failed)??;
    state.native()?.restore().await
}
#[tauri::command]
async fn verify_session(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
) -> Result<(), AppError> {
    state.native()?.verify_session(session_id).await
}
#[tauri::command]
async fn disconnect_gitlab(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
) -> Result<(), AppError> {
    state.native()?.disconnect(session_id).await
}
#[tauri::command]
async fn query_gitlab(
    state: tauri::State<'_, ApplicationState>,
    input: QueryInput,
) -> Result<tauri::ipc::Response, AppError> {
    let answer = state.native()?.answer(input).await?;
    Ok(tauri::ipc::Response::new(answer))
}
#[tauri::command]
async fn mutate_gitlab(
    state: tauri::State<'_, ApplicationState>,
    input: MutationInput,
) -> Result<(), AppError> {
    state.native()?.mutate(input).await
}
#[tauri::command]
async fn clear_gitlab_cache(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
) -> Result<(), AppError> {
    state.native()?.clear_cache(session_id).await
}
#[tauri::command]
async fn upload_gitlab_attachment(
    state: tauri::State<'_, ApplicationState>,
    request: tauri::ipc::Request<'_>,
) -> Result<String, AppError> {
    // Raw bytes, not JSON: a 10 MiB file would otherwise be sent as a third more base64.
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err(attachments::invalid_data());
    };
    let fields = request
        .headers()
        .get("x-upload-fields")
        .map(|value| value.as_bytes());
    let input = attachments::upload_input(fields, data.clone())?;
    state.native()?.upload_attachment(input).await
}
// Async, so it runs off the main thread: the session lock may be held by a storage job.
#[tauri::command(async)]
fn cancel_gitlab_request(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    request_id: String,
) -> Result<(), AppError> {
    state.native()?.cancel_request(&session_id, &request_id)
}
#[tauri::command]
async fn get_gitlab_avatar(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    url: String,
) -> Result<Option<String>, AppError> {
    state.native()?.avatar(session_id, url).await
}
#[tauri::command]
async fn get_gitlab_image(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    url: String,
) -> Result<Option<String>, AppError> {
    state.native()?.markdown_image(session_id, url).await
}
#[tauri::command]
async fn get_gitlab_attachment_text(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    url: String,
) -> Result<String, AppError> {
    state.native()?.attachment_text(session_id, url).await
}
/// Asks where to save an attached file, then downloads it there; false when the
/// user cancels. Only the place chosen in the system's own dialog is written to,
/// so the window never names a path. The frontend passes the title in the
/// interface language.
#[tauri::command]
async fn save_gitlab_attachment(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    url: String,
    file_name: String,
    title: String,
) -> Result<bool, AppError> {
    use tauri_plugin_dialog::DialogExt;
    let download = state.native()?.attachment_download(&session_id, &url)?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title(title)
        .set_file_name(attachments::suggested_file_name(&file_name))
        .save_file(move |place| {
            let _ = sender.send(place);
        });
    let place = receiver.await.map_err(|_| {
        AppError::new("UNSUPPORTED", "保存先の選択を開けませんでした。")
            .key("native.app.savePickerFailed")
    })?;
    let Some(place) = place.and_then(|place| place.into_path().ok()) else {
        return Ok(false);
    };
    download.save(&place).await?;
    Ok(true)
}
#[tauri::command(async)]
fn open_gitlab_url(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    url: String,
) -> Result<(), AppError> {
    state.native()?.open_url(&session_id, &url)
}
/// Opens a http(s) link from a comment or description in the default browser.
#[tauri::command]
fn open_external_url(url: String) -> Result<(), AppError> {
    native::open_external_url(&url)
}
/// Opens GitLab's token page before any connection exists; only the fixed
/// token path on a validated HTTPS instance can be opened.
#[tauri::command]
fn open_token_creation_page(instance_url: String) -> Result<(), AppError> {
    native::open_token_creation_page(&instance_url)
}

#[tauri::command]
async fn get_local_draft(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    key: String,
) -> Result<Option<LocalDraft>, AppError> {
    state.native()?.local_draft(session_id, key).await
}
#[tauri::command]
async fn list_local_drafts(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    iid: String,
) -> Result<Vec<KeyedLocalDraft>, AppError> {
    state
        .native()?
        .local_drafts(session_id, project_id, iid)
        .await
}
#[tauri::command]
async fn set_local_draft(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    key: String,
    body: String,
) -> Result<(), AppError> {
    state
        .native()?
        .save_local_draft(session_id, key, body)
        .await
}
#[tauri::command]
async fn clear_local_drafts(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
) -> Result<(), AppError> {
    state.native()?.clear_local_drafts(session_id).await
}
#[tauri::command]
async fn get_pending_operation(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    iid: String,
) -> Result<Option<PendingOperation>, AppError> {
    state
        .native()?
        .pending_operation(session_id, project_id, iid)
        .await
}
#[tauri::command]
async fn acknowledge_pending_operation(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    iid: String,
    receipt_id: String,
) -> Result<(), AppError> {
    state
        .native()?
        .acknowledge_pending_operation(session_id, project_id, iid, receipt_id)
        .await
}
#[tauri::command]
async fn get_local_repository(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
) -> Result<Option<LocalRepository>, AppError> {
    state
        .native()?
        .local_repository(session_id, project_id)
        .await
}
#[tauri::command]
async fn link_local_repository(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    project_path: String,
    path: String,
) -> Result<LocalRepository, AppError> {
    state
        .native()?
        .link_local_repository(session_id, project_id, project_path, path)
        .await
}
#[tauri::command]
async fn unlink_local_repository(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
) -> Result<(), AppError> {
    state
        .native()?
        .unlink_local_repository(session_id, project_id)
        .await
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn get_local_changes(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    head_sha: String,
    source_branch: Option<String>,
    from_sha: Option<String>,
    scope: Option<String>,
    force_refresh: Option<bool>,
    webview: tauri::Webview,
    on_preview: Option<tauri::ipc::JavaScriptChannelId>,
) -> Result<serde_json::Value, AppError> {
    state
        .native()?
        .local_changes(
            session_id,
            project_id,
            head_sha,
            source_branch,
            from_sha,
            scope,
            force_refresh.unwrap_or(false),
            on_preview.map(|id| id.channel_on(webview)),
        )
        .await
}
#[tauri::command]
async fn get_local_status(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    head_sha: String,
    source_branch: Option<String>,
) -> Result<serde_json::Value, AppError> {
    state
        .native()?
        .local_status(session_id, project_id, head_sha, source_branch)
        .await
}
#[tauri::command]
async fn get_local_scan_folders(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
) -> Result<Vec<String>, AppError> {
    state.native()?.local_scan_folders(session_id).await
}
#[tauri::command]
async fn set_local_scan_folders(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    folders: Vec<String>,
) -> Result<Vec<String>, AppError> {
    state
        .native()?
        .set_local_scan_folders(session_id, folders)
        .await
}
#[tauri::command]
async fn find_local_repository(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    project_path: String,
    explicit: bool,
) -> Result<LocalRepositorySearch, AppError> {
    state
        .native()?
        .find_local_repository(session_id, project_id, project_path, explicit)
        .await
}
#[tauri::command]
async fn get_local_file(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    path: String,
    source_branch: Option<String>,
    revision: Option<String>,
) -> Result<serde_json::Value, AppError> {
    state
        .native()?
        .local_file(session_id, project_id, path, source_branch, revision)
        .await
}
#[tauri::command]
async fn get_local_image(
    state: tauri::State<'_, ApplicationState>,
    session_id: String,
    project_id: String,
    path: String,
    source_branch: Option<String>,
    revision: Option<String>,
) -> Result<Option<String>, AppError> {
    state
        .native()?
        .local_image(session_id, project_id, path, source_branch, revision)
        .await
}
/// Shows the system folder picker. The dialog plugin's own commands are not
/// granted to the window; only this fixed folder choice is. The frontend
/// passes the title in the interface language.
#[tauri::command]
async fn pick_local_repository_folder(
    app: tauri::AppHandle,
    title: String,
) -> Result<Option<String>, AppError> {
    use tauri_plugin_dialog::DialogExt;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title(title)
        .pick_folder(move |folder| {
            let _ = sender.send(folder);
        });
    let folder = receiver.await.map_err(|_| {
        AppError::new("UNSUPPORTED", "フォルダ選択を開けませんでした。")
            .key("native.app.folderPickerFailed")
    })?;
    Ok(folder
        .and_then(|folder| folder.into_path().ok())
        .map(|path| path.to_string_lossy().into_owned()))
}
/// The interface language, which decides the encoding tried first for files
/// that are not UTF-8.
#[tauri::command]
fn set_text_language(language: String) {
    text_encoding::set_language(&language);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeInfo {
    app_version: &'static str,
    os: &'static str,
    arch: &'static str,
}

// Intentionally exposes no filesystem paths, environment variables or credentials.
#[tauri::command]
fn runtime_info() -> RuntimeInfo {
    RuntimeInfo {
        app_version: env!("CARGO_PKG_VERSION"),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

/// Whether the system is short of physical memory, so the interface keeps fewer hidden screens.
/// Each reading also updates how much memory the WebView keeps while out of focus. The first
/// reading of a shortage lets go of the images fetched so far, and while it lasts fewer GitLab
/// reads run at once.
#[tauri::command]
fn memory_pressure(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ApplicationState>,
) -> bool {
    memory::update_webview_memory_target(&window);
    let constrained = memory::memory_constrained();
    if let Some(began) = memory::pressure_changed(constrained) {
        if let Ok(native) = state.native() {
            if began {
                native.release_images();
            }
            native.set_memory_constrained(began);
        }
    }
    constrained
}

/// What of the window is kept for the next start.
pub(crate) const WINDOW_STATE: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // First, so a second launch (such as one opened by a gitlab-desktop:// link)
        // hands its link to the running window and brings that window forward.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        // The window opens where it was closed, in that size.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(WINDOW_STATE)
                .build(),
        )
        .manage(updates::UpdateState::default())
        .on_window_event(|window, event| {
            if matches!(
                event,
                tauri::WindowEvent::Focused(_) | tauri::WindowEvent::Resized(_)
            ) {
                if let Some(webview) = window.app_handle().get_webview_window(window.label()) {
                    memory::update_webview_memory_target(&webview);
                }
            }
        })
        .setup(|app| {
            if app.config().plugins.0.contains_key("updater") {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            // The installer registers the scheme; a development build registers it for itself.
            #[cfg(debug_assertions)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = app.deep_link().register_all();
            }
            // A click on a notification brings the window forward and opens the GitLab page the
            // notification names; the page checks that it is on the connected instance.
            {
                use tauri_plugin_notification::NotificationExt;
                let handle = app.handle().clone();
                app.notification().on_action(move |performed| {
                    if performed.action_id() != "tap" {
                        return;
                    }
                    let Some(window) = handle.get_webview_window("main") else {
                        return;
                    };
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                    if let Some(url) = performed
                        .notification()
                        .and_then(|notification| notification.extra().get("url"))
                        .and_then(|url| url.as_str())
                    {
                        let _ = window.emit("notification-clicked", url);
                    }
                })?;
            }
            let directory = app.path().app_data_dir().map_err(storage::storage_failed);
            app.manage(ApplicationState::new(move || {
                NativeState::open(directory.as_ref().map_err(Clone::clone)?)
            }));
            Ok(())
        })
        // Only the main window has the app's CSP and a session to name, so only it is answered.
        .register_asynchronous_uri_scheme_protocol(video::SCHEME, |context, request, responder| {
            let app = context.app_handle().clone();
            let known = context.webview_label() == "main";
            tauri::async_runtime::spawn(async move {
                let read = |input, range| async move {
                    let state = app.try_state::<ApplicationState>().filter(|_| known);
                    match state.as_ref().and_then(|state| state.native().ok()) {
                        Some(native) => native.video(input, range).await,
                        None => Err(tauri::http::StatusCode::UNAUTHORIZED),
                    }
                };
                responder.respond(video::respond(request, read).await);
            });
        })
        .invoke_handler(tauri::generate_handler![
            runtime_info,
            memory_pressure,
            connect_gitlab,
            reauthenticate_gitlab,
            list_glab_connections,
            connect_gitlab_from_glab,
            restore_session,
            set_aside_damaged_storage,
            verify_session,
            disconnect_gitlab,
            query_gitlab,
            mutate_gitlab,
            upload_gitlab_attachment,
            clear_gitlab_cache,
            cancel_gitlab_request,
            open_gitlab_url,
            open_external_url,
            open_token_creation_page,
            get_gitlab_avatar,
            get_gitlab_image,
            get_gitlab_attachment_text,
            save_gitlab_attachment,
            get_local_draft,
            list_local_drafts,
            set_local_draft,
            clear_local_drafts,
            get_pending_operation,
            acknowledge_pending_operation,
            get_local_repository,
            link_local_repository,
            unlink_local_repository,
            get_local_changes,
            get_local_status,
            get_local_scan_folders,
            set_local_scan_folders,
            find_local_repository,
            get_local_file,
            get_local_image,
            pick_local_repository_folder,
            set_text_language,
            updates::check_app_update,
            updates::download_app_update,
            updates::install_app_update
        ])
        .run(tauri::generate_context!())
        .expect("failed to run GitLab Desktop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_startup_failure_remains_a_command_error() {
        let state = ApplicationState::new(|| Err(storage::storage_error()));
        let error = match state.native() {
            Ok(_) => panic!("failed database must not become usable"),
            Err(error) => error,
        };
        assert_eq!(error.code, "STORAGE");
        assert_eq!(state.open().err().unwrap().code, "STORAGE");
        assert_eq!(state.native().err().unwrap().code, "STORAGE");
    }

    #[test]
    fn a_damaged_database_is_set_aside_only_on_request_and_goes_with_the_logout() {
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-damaged-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let database = native::database_path(&directory);
        let content =
            b"not a database at all, but long enough for its header to be read as one: ".repeat(20);
        std::fs::write(&database, &content).unwrap();
        let path = directory.clone();
        let state = ApplicationState::new(move || NativeState::open(&path));
        let error = state.open().err().unwrap();
        assert_eq!(error.code, storage::DAMAGED);
        assert!(error.detail.is_some());
        assert_eq!(std::fs::read(&database).unwrap(), content);

        // No token has this name, as after a deletion by hand; the note of it goes all the same.
        let note = directory.join("credential-name");
        std::fs::write(&note, format!("test-{}", uuid::Uuid::new_v4())).unwrap();

        state.set_aside_damaged(&directory).unwrap();
        assert!(!note.exists());
        assert!(state.native().is_ok());
        let aside = directory.join("workspace.damaged.sqlite3");
        assert_eq!(std::fs::read(&aside).unwrap(), content);
        // The new one is in use, so it is not taken for a damaged one.
        state.set_aside_damaged(&directory).unwrap();
        assert_eq!(std::fs::read(&aside).unwrap(), content);

        storage::remove_set_aside(&database).unwrap();
        assert!(!aside.exists());
        assert!(database.exists());
        drop(state);
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    fn a_database_that_was_locked_at_the_start_opens_on_a_later_try() {
        let directory =
            std::env::temp_dir().join(format!("gitlab-desktop-start-{}", uuid::Uuid::new_v4()));
        let locked = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(true));
        let (path, lock) = (directory.clone(), locked.clone());
        let state = ApplicationState::new(move || {
            if lock.load(std::sync::atomic::Ordering::SeqCst) {
                return Err(storage::storage_error());
            }
            NativeState::open(&path)
        });
        assert_eq!(state.native().err().unwrap().code, "STORAGE");
        locked.store(false, std::sync::atomic::Ordering::SeqCst);
        assert!(state.native().is_err());
        assert!(state.open().is_ok());
        assert!(state.native().is_ok());
        drop(state);
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    fn runtime_info_matches_the_frontend_contract() {
        let value = serde_json::to_value(runtime_info()).unwrap();
        assert_eq!(
            value,
            serde_json::json!({
                "appVersion": env!("CARGO_PKG_VERSION"),
                "os": std::env::consts::OS,
                "arch": std::env::consts::ARCH,
            })
        );
    }
}
