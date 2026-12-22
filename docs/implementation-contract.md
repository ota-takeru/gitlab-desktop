# v0.1 implementation contract

Working contract for the implementation. Credentials never return over IPC. The main agent owns the Rust session, HTTPS client, credential storage, cache and command integration.

## IPC

- `connect_gitlab({input:{url,token}})` -> Session
- `restore_session()` -> Session|null (reads the saved credential without network so stored data shows at once; errors are explicit)
- `verify_session(sessionId)` -> void (validates the restored credential with /user; only a refused token (401) or a token of another user ends the session and clears the account cache, and any other failure keeps the session)
- `disconnect_gitlab({sessionId})` -> void; invalidates session and deletes account data and credential
- `query_gitlab({input:{sessionId,requestId,mode,query}})` -> Snapshot|null, null only for cache miss
- `mutate_gitlab({input:{sessionId,requestId,action}})` -> void
- `clear_gitlab_cache({sessionId})` -> void
- `open_gitlab_url({sessionId,url})` -> void (Rust validates registered instance)
- `open_external_url({url})` -> void; opens a link clicked in a comment or description in the default browser, http(s) without credentials only
- `reauthenticate_gitlab({token})` -> Session; uses the saved instance, refuses a token of another user (INVALID_INPUT) and keeps cache, drafts and receipts
- `open_token_creation_page({instanceUrl})` -> void; validates the instance like connect and opens only its personal access token page
- `get_local_draft({sessionId,key})` -> {body,updatedAt}|null; `list_local_drafts({sessionId,projectId,iid})` -> [{key,body,updatedAt}], every unsent comment of one MR on any version of it; `set_local_draft({sessionId,key,body})` -> void; `clear_local_drafts({sessionId})` -> void
- `get_pending_operation({sessionId,projectId,iid})` -> {id,action,startedAt}|null; `acknowledge_pending_operation({sessionId,projectId,iid,receiptId})` -> void
- `upload_gitlab_attachment(<Uint8Array of the file>, {headers: {'x-upload-fields': <form-encoded sessionId,requestId,projectId,iid,fileName>}})` -> the Markdown link to insert into the comment or description being written. The file is the raw request body, so it is not grown by base64 in JSON; the fields are form-encoded so a non-ASCII name stays ASCII in the header, as src/lib/attachments.ts sends them. Rust refuses a file over 10 MiB with TOO_LARGE, and a body that is not raw, a missing field or an invalid file name with INVALID_INPUT
- `save_gitlab_attachment({sessionId,url,fileName,title})` -> boolean; opens the save dialog, titled `title` and offering `fileName`, and downloads the project upload to the chosen place; false when the user cancels. The URL must name an upload of the registered instance (INVALID_INPUT)
- Closing the window has no app command: src/lib/windowSafety.ts handles it with Tauri's `onCloseRequested` and then destroys the window. With nothing unsent it does not ask; with unsent input it asks first. Save and quit, and closing with nothing unsent, write the input not yet written to the local drafts with `flushComposerBuffers()` and then close, and a failed write closes only after a second confirmation. Quit without saving discards the drafts, then closes; back keeps the window. An update restarts through Rust's `app.restart()`, which raises no close request, so UpdatePanel calls `flushComposerBuffers()` before it; any other way to quit must call it first too

All objects camelCase. IDs are decimal strings. Discussion IDs are opaque hex strings.

Fetched-cache removal preserves local drafts and pending operations. Explicit logout removes all private account data. Mutations persist a UUID receipt before writing, retain it on ambiguous outcomes, and refuse another write on that MR until exact-ID acknowledgement. Cancellation only preempts waiting/HTTP, never receipt finalization. BUSY refuses connection changes during mutation processing. Optional mutation `localDraftKey` links a flushed composer draft to atomic successful-write finalization; it is never used to delete a different account's draft.
Session={id,instanceUrl,user:{id,username,name},serverVersion:string|null}
Error={code,message,retryAfterMs?:number}; code includes AUTH_REQUIRED, FORBIDDEN, NOT_FOUND, NETWORK, TIMEOUT, RATE_LIMITED, INVALID_INPUT, STORAGE, UNSUPPORTED, TOO_LARGE, UNKNOWN_OUTCOME, CANCELLED.
Snapshot={data:QueryData,fetchedAt:number UNIX milliseconds,source:'cache'|'network',nextPage:number|null,completeness:'page'|'complete'|'truncated'}

## Query enum (`kind` discriminator)

projects: {kind:'projects',search:string,membership:boolean,includeArchived:boolean,page:number}
mrs: {kind:'mrs',search:string,state:'all'|'opened'|'closed'|'merged',projectId?:string,reviewerId?:string,authorId?:string,updatedAfter?:string,updatedBefore?:string,page:number}
mr: {kind:'mr',projectId,iid}
diffs: {kind:'diffs',projectId,iid,headSha:string,page:number}; revision-scoped cache, validate head beside the network retrieval and again after it before saving (the page is returned before the second check)
discussions/commits/drafts: {kind,projectId,iid,page:number}
commitDiff: {kind:'commitDiff',projectId,iid,sha:string,page:number}
file: {kind:'file',projectId,path:string,sha:string} -> {content:string} (bounded UTF8 text only)
approvals: {kind:'approvals',projectId,iid} -> {approved:boolean,approvedBy:User[]}
mrApprovals: {kind:'mrApprovals',items:{projectPath,iid}[] (1-30)} -> {projectPath,iid,approvedBy:string[]|null}[]; one read-only GraphQL POST per list page or per 30 sidebar tabs, paths/iids sent as variables only
mrAwards: {kind:'mrAwards',projectId,iid} -> {name,user:User}[]; REST award_emoji, first 100
noteAwards: {kind:'noteAwards',projectPath,iid,sinceNoteId} -> {noteId,awards:{name,user:User}[]}[]; read-only GraphQL `notes(filter: ONLY_COMMENTS, last: 100)` pages walked back from the newest comment to sinceNoteId (at most 5 pages, else completeness 'truncated'); values as variables only

QueryData is Project[] | MergeRequest[] | MergeRequest | Diff[] | Discussion[] | Commit[] | Draft[] | {content:string} | Approvals
Project={id,name,pathWithNamespace,description:string,webUrl,archived:boolean}
MergeRequest={id,iid,projectId,title,description,state,webUrl,author:User,sourceBranch,targetBranch,updatedAt,headSha:string|null,diffRefs:{baseSha,startSha,headSha}|null}
Diff={oldPath,newPath,diff,newFile:boolean,deletedFile:boolean,renamedFile:boolean,tooLarge:boolean,collapsed:boolean}
Discussion={id,individualNote:boolean,notes:Note[]}
Note={id,body,author:User,createdAt,system:boolean,resolvable:boolean,resolved:boolean,position:Position|null}
Position={baseSha,startSha,headSha,oldPath,newPath,oldLine?:number,newLine?:number,positionType:'text'|'file'}
Commit={id,title,createdAt}
Draft={id,body,discussionId:string|null,position:Position|null}
User={id,username,name}

## Action enum (`kind` discriminator)

All actions contain projectId,iid. No automatic retries for writes. Check headSha against latest MR before line posts and approve.
- comment: {kind,body,thread:boolean,position?:Position}
- reply: {kind,discussionId,body}
- editNote: {kind,noteId,body}; Rust checks current author is active user
- deleteNote: {kind,noteId}; Rust checks current author is active user
- resolve: {kind,discussionId,resolved:boolean}
- saveDraft: {kind,body,discussionId?:string,position?:Position}
- editDraft: {kind,draftId,body}
- deleteDraft/publishDraft: {kind,draftId}; publish each selected draft separately, never bulk publish unseen web drafts
- approve: {kind,sha:string}; unapprove: {kind}
- setAssignees/setReviewers: {kind,userIds:string[],expectedUserIds:string[]}; Rust refuses when the MR no longer has expectedUserIds and reports UNSUPPORTED when GitLab saved a different set than userIds
- addAward/removeAward: {kind,noteId?:string,name:string}; Rust reads the MR's or note's award list first: add is refused when the user already gave that emoji, remove deletes the user's own award ID found there (refused when none)
- markTodoDone: {kind,todoId:string}; projectId/iid are the To-Do's MR. Rust lists the user's pending MergeRequest To-Dos of that project first and refuses unless the To-Do is there for that iid

Unsupported server API => UNSUPPORTED/NOT_FOUND, no synthetic success. Mutations clear account read cache after successful HTTP response; UI refreshes visible resource. UNKNOWN_OUTCOME locks repeat submission until explicit verification.

## Ownership

- frontend worker: src/types/gitlab.ts, src/lib/gitlab.ts, src/features/**, App routing and behavior tests. Uses typed wrappers and current components/theme; no frontend HTTP. Keep #mock accessible and sample data isolated. Default opens working client, #foundation retains original foundation.
- API worker: src-tauri/src/gitlab_api.rs and dto.rs only. Exposes public `fetch(client:&reqwest::Client, api_base:&url::Url, query:&Query) -> Result<ApiResult,AppError>` and `mutate(client,api_base,action,user_id:&str) -> Result<(),AppError>`. Client already has private-token sensitive header, timeout, redirect policy; no tokens exposed here. `ApiResult={data:serde_json::Value,next_page:Option<u32>,truncated:bool}`. `dto.rs` owns Session/User/AppError/Query/Action/Position; derive Serde with camelCase fields and internally tagged enums kind (camelCase variant names).
- distribution worker: .github/**, scripts/release*.mjs, docs/distribution.md, src/lib/updater.ts, src/components/UpdatePanel.tsx. Dependencies and Rust plugin integration owned by main. Updater Rust custom commands `check_app_update` -> {configured:boolean,version:string|null,notes:string|null,downloaded:boolean}; `download_app_update` -> void (downloads and verifies one pending update, never installs); `install_app_update` -> void (applies the downloaded update and restarts; user action only). Endpoint/public key supplied at build through generated Tauri config; no arbitrary frontend endpoint input.

## Acceptance

Fixture-driven tests for real IPC calls, cache-first state, safe failures, pagination, review write outcomes; Rust adapter HTTP fixtures. Real server compatibility remains unverified until user supplies instance and authenticates. GitHub distribution requires known owner/repository and approved visibility, authenticated CLI, signing key in external secure file/CI secret.
