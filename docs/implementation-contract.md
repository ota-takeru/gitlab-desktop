# IPC contract

What the interface and Rust promise each other. The shapes are in the code; this page has the rules that the types do not show.

| What | Where |
| --- | --- |
| Queries, answers, actions and error codes | `src/types/gitlab.ts`, and `src-tauri/src/dto.rs` on the Rust side |
| Calls from the interface | Typed wrappers in `src/lib`. Reads and writes are in `src/lib/gitlab.ts` |
| Commands | `src-tauri/src/lib.rs` |
| Requests to GitLab | `src-tauri/src/gitlab_api.rs` |
| Answers for the browser preview | `src/mock/fixtureIpc.ts` |

Credentials never cross this boundary towards the interface. Why the boundary is where it is, and its limits on concurrency and retries, are in [the architecture](architecture.md#7-ipc-contract-and-communication-control).

## Adding a command

Write the command in `src-tauri/src/lib.rs` and add its name to `generate_handler!`, to the manifest in `src-tauri/build.rs` and, as `allow-<name-with-hyphens>`, to `src-tauri/capabilities/main.json`. Add a wrapper in `src/lib` and an answer in the fixture. `src/lib/ipcCommands.test.ts` fails when the three lists on the Rust side differ, or when the interface calls a command that is not there.

A new read or write of GitLab is usually not a command. It is a new `kind` of `GitLabQuery` or `GitLabAction`.

## Common rules

- Fields are camelCase. A `kind` field tells queries and actions apart.
- IDs are decimal strings, so that JavaScript does not round them. Discussion IDs are opaque strings.
- An error is `{ code, message, retryAfterMs?, messageKey?, messageValues? }`. It has no response body and no credential. The only local path in one is that of a folder to search that the user just named and that does not exist. `src/lib/gitlab.ts` turns it into a `GitLabCommandError`.
- Every call for an account names its `sessionId`. A late answer of an old session is refused.

## Session

- `restore_session` reads the saved credential without the network, so that stored data shows at once.
- `verify_session` checks the restored token with `/user`. Only a refused token or a token of another user ends the session and clears the account's cache. Any other failure keeps it.
- `reauthenticate_gitlab` replaces the token of the saved instance. It refuses a token of another user, and it keeps the cache, the unsent comments and the receipts.
- `disconnect_gitlab` deletes the credential and all data of the account.
- `connect_gitlab_from_glab` reads one credential of glab, only when the user asks ([architecture](architecture.md#8-self-managed-connection-and-authentication)).
- While a write is being sent, connecting and disconnecting fail with `BUSY`.
- `open_gitlab_url` opens only pages of the connected instance. `open_external_url` opens only `http` and `https` addresses without credentials.

## Reads

`query_gitlab` takes `mode: 'cache'` or `'network'`. The answer is a snapshot with `data`, `fetchedAt`, `source`, `nextPage` and `completeness`. A cache that has nothing answers `null`, which is not an error.

- `completeness: 'truncated'` means that a limit cut the data. The interface must say so.
- `saveFailed` means that GitLab answered but the answer could not be saved. It is shown all the same.
- `diffs` belongs to a head SHA. Rust compares the head beside the read and again after it, before it saves the page. The page is returned before the second check.
- `mrParticipants` asks `GET /projects/:id/merge_requests/:iid/participants` for up to 100 people. GitLab works them out from the description and the comments, of which it reads at most 10,000. It leaves out people who cannot read the project.
- `mrApprovals` takes 1 to 30 MRs and sends one GraphQL request. `noteAwards` walks back from the newest comment, at most 5 pages of 100. `mrMergeChecks` reads the name and result of GitLab's merge checks of one MR (`mergeabilityChecks`, an experiment in GitLab) in one request, and fails with `UNSUPPORTED` where the field is missing. Paths and IDs go only into the variables.
- `file` returns text up to 1 MiB.

## Writes

`mutate_gitlab` sends one action, once. Nothing is retried.

1. Rust saves a receipt with a UUID before it sends.
2. A clear success or a clear refusal removes the receipt. If an unsent comment belongs to the write (`localDraftKey`), a success deletes it in the same transaction.
3. When the result is not known, the call fails with `UNKNOWN_OUTCOME` and the receipt stays, also across a restart. Every further write to that MR is refused until the user confirms the outcome and `acknowledge_pending_operation` names the same receipt.

Cancelling stops a write that still waits or is being sent. It does not stop the receipt from being settled. A success clears the cached reads it makes stale. An API that the server does not have answers `UNSUPPORTED` or `NOT_FOUND`, never a made-up success.

Rust checks these on GitLab before it sends:

| Action | Refused when |
| --- | --- |
| A comment or draft on a line or file, `approve`, `merge`, `rebase`, `applySuggestions` | The head of the MR is no longer the one that was shown |
| `editNote`, `deleteNote` | The comment is not the user's own |
| `setAssignees`, `setReviewers`, `setTitle`, `setDescription`, `setMilestone` | The value is no longer the one the user started from (`expected…`) |
| `setState` | The MR has left the state it was shown in |
| `addAward`, `removeAward` | The user already gave that reaction, or has none to remove |
| `markTodoDone` | The To-Do is not pending for that MR |
| `requestChanges`, `rerequestReview` | The project path no longer names this project. For a re-review, also when the user is no longer a reviewer |
| Actions on jobs and pipelines | The job or pipeline no longer allows it |

`setAssignees` and `setReviewers` report `UNSUPPORTED` when GitLab saved other people than asked. `setLabels` sends only the labels added and removed, so that labels others changed stay. Each selected draft is published by itself with `publishDraft`, so that drafts written on the website and not selected stay unpublished.

## Unsent comments and attachments

- `get_local_draft`, `list_local_drafts`, `set_local_draft` and `clear_local_drafts` keep unsent comments on the device, per account. Clearing the cache does not touch them or the receipts.
- `upload_gitlab_attachment` takes the file as the raw request body, because base64 in JSON would grow it by a third. The other fields go form-encoded in the header `x-upload-fields`, so that a name in any script stays ASCII. A file over 10 MiB fails with `TOO_LARGE`. The answer is the Markdown link to insert.
- `save_gitlab_attachment` asks for the place in the system's dialog and downloads there. It answers `false` when the user cancels. The interface never names a path.

## Videos

A video is no command: `src/lib/videos.ts` writes an address of the scheme `gitlab-video`, and the player asks for it by itself. The address holds a form with `sessionId` and either `url` or `projectId`, `path`, `sourceBranch?` and `revision?`. Rust answers only a request with `Range: bytes=<start>-[<last>]`, with a `206` of at most 2 MiB. A refusal is a status without a body. The player does not tell its reason, so the interface says only that the video cannot be played ([architecture](architecture.md#8-self-managed-connection-and-authentication)).

## Closing and updating

- Closing the window is not a command. `src/lib/windowSafety.ts` handles Tauri's close request. It writes unsent input to the device first, and asks when something could be lost.
- `check_app_update` and `download_app_update` never install. `install_app_update` runs only when the user presses the button. The address and the public key are fixed at build time.
- The restart of an update raises no close request. So the update panel calls `flushComposerBuffers()` before it installs. Any other way to quit must do the same.
