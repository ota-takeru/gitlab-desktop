# GitLab Desktop architecture

How the app is built, as of v0.42.0 (2026-12-23), and why. It describes the code as it is. What is not there is in [section 15](#15-not-there-yet), and the goals of [section 14](#14-performance-goals) are marked as goals. Which behaviour has been checked, and which has not, is in [Product readiness](product-readiness.md). No real Self-Managed instance has been available so far.

Other pages have the details:

| Topic | Page |
| --- | --- |
| What a screen shows and how it behaves | [UI design](ui-design.md) |
| The shared UI parts | [UI foundation](ui-foundation.md) |
| What the interface and Rust promise each other | [IPC contract](implementation-contract.md) |
| Comments and reviews, and the APIs behind them | [Comment and review operations](comment-review-parity.md) |
| Limits on rendering, and measurements | [Performance](performance.md) |
| Releases and updates | [Distribution](distribution.md) |

The app was designed on 2026-09-30, from the [feasibility study](feasibility.md).

## 1. Target experience and scope

The app makes merge request (MR) lists, diffs and reviews easy to use on GitLab.com and on Self-Managed GitLab. It also finds projects and past MRs. The main flow is: find a project → find a current or past MR → read its content, diff and discussions → review it.

These conditions are fixed:

- MR search covers titles and descriptions. An MR can also be found by its number.
- The app connects to the GitLab API directly from Rust, over the company network. It uses glab only when the user asks to import a saved credential ([section 8](#8-self-managed-connection-and-authentication)).
- Fetched data is kept on the device, within limits.
- Review writes are part of the app. A read-only client was only a step on the way.

| In the app | Out of scope |
| --- | --- |
| Projects: search, overview, branches, history and code | GitLab's admin screens, CI settings and member management |
| MRs in every state: search, overview, diffs, discussions, pipelines and job logs | Cloning, pushing, fetching and branch operations, or an IDE |
| Comments, drafts, reactions, attachments, suggestions, approval, change requests, merging, rebasing and changing the MR's fields | A copy of all of GitLab, or an index of all code |
| The difference between a linked local clone and the MR, read-only | Sending offline writes automatically |

What a user may do follows GitLab's permissions. An operation that GitLab refuses or does not have is shown as an error, never as a success.

There is one window and one connection at a time. All stored data is separated by instance and user from the start, so data of two accounts never mixes.

## 2. Architecture

One Tauri app holds everything. There is no separate server and no process that keeps running after the app quits. The Rust side is one crate, plus the small `binary-renames` crate for comparing large binary files.

```mermaid
flowchart TB
  subgraph UI[React / TypeScript / Base UI]
    View[Screens, shared components, router]
    Query[Query adapter: display state and refreshes]
    Bridge[Typed IPC wrappers]
    View --> Query --> Bridge
    View --> Bridge
  end
  subgraph Native[Rust / Tauri]
    Commands[Commands]
    App[Session: queues, receipts, credentials]
    Gateway[GitLab adapter: URLs, HTTP, conversion]
    Git[Local git, read-only]
    Cache[Store: cache, drafts, receipts, settings]
    Commands --> App
    App --> Gateway
    App --> Git
    App --> Cache
  end
  Bridge -->|invoke| Commands
  Gateway -->|HTTPS, REST v4 and GraphQL| GitLab[GitLab.com or Self-Managed]
  Git --> Clone[Linked clone]
  Cache --> DB[(SQLite)]
  App --> Vault[Windows credential store]
```

| Part | Where | Does | Does not |
| --- | --- | --- | --- |
| Screens and components | `src/features`, `src/components`, `src/ui` | Display, input, selection, focus | Read raw GitLab answers, build GitLab API addresses, handle tokens |
| Query adapter | `src/features/shared/useGitLabQuery.ts` | Loading, refreshing and failure states, data in memory, when to refresh | Retry a request at once, keep data on the device |
| IPC wrappers | `src/lib` | The only calls to Rust | Decide what to show |
| Commands | `src-tauri/src/lib.rs` | Take the call and hand it on | Hold rules of their own |
| Session | `src-tauri/src/native.rs` | Check the session, queue reads and writes, keep receipts, save answers, read and delete credentials | Know a screen or a component |
| GitLab adapter | `src-tauri/src/gitlab_api.rs` | Build addresses, send, convert answers, page, retry, limit sizes, check before a write | Touch the database |
| Store | `src-tauri/src/storage.rs` | SQLite: read, save, expire, delete | Send anything |
| Local git | `src-tauri/src/local_git.rs` | Run fixed read commands in a linked clone | Change the clone or fetch |

Rust converts GitLab's answers into small types of its own before anything is saved or shown. A GitLab type with every field copied never reaches the interface.

## 3. Technology

| Part | Choice | Notes |
| --- | --- | --- |
| Desktop base | Tauri 2 | The interface still renders in WebView2. Do not call the app natively rendered |
| Interface | React 19, TypeScript, Base UI, CSS Modules | React Compiler memoises components. Base UI is the only component library |
| Routes | An own router on the URL's hash, `src/app/router` | No router library |
| Data from GitLab in memory | TanStack Query 5 | Its own retries are off. The adapter decides when to refresh |
| Markdown | react-markdown with an allow list, TipTap for the rich editor, KaTeX, Mermaid | See [section 10](#10-mr-diffs-discussions-and-writes) |
| Code colours | lowlight (highlight.js), in a Web Worker for long files | See [Syntax highlighting](performance.md#syntax-highlighting) |
| Languages | intl-messageformat, one set of messages per language | Rust sends a message key with its errors |
| HTTP | reqwest on Tokio, with the TLS of Windows | Certificates come from the Windows trust store |
| Storage | SQLite through rusqlite, built into the app | See [section 9](#9-data-storage-and-compatibility) |
| Credentials | The Windows credential store, through keyring | |
| Text that is not UTF-8 | encoding_rs and chardetng | See [Text encodings](#text-encodings) |
| Updates | tauri-plugin-updater, with signed packages | See [Distribution](distribution.md) |

REST is the base. GraphQL is used only where REST has no answer or would need one request per item: the approvals of a list, the merge checks of an MR, reactions on comments, change requests, requests for a new review, comment templates, and the thread that a linked comment belongs to.

There is no generated type sharing between Rust and TypeScript. `src/types/gitlab.ts` and `src-tauri/src/dto.rs` are kept in step by hand. A test compares the names of the commands and their permissions (`src/lib/ipcCommands.test.ts`).

## 4. Screens and navigation

The sidebar has two fixed places at the top, merge requests and projects. Below them are the pinned MRs and the open MRs as tabs. The notifications and the account with the settings are at the bottom. Up to 20 MRs can be open besides the pinned ones. An open tab that was not shown for 3 days closes.

| Place | Content |
| --- | --- |
| Merge requests | One list. Chips narrow it to Review requests or My MRs |
| Projects | Search and conditions, pinned and recent projects |
| A project | Overview, its MRs, history, code and branches, as tabs |
| A user | Their MRs and projects |
| An MR | Discussion (with the description above it and the merge below), changes and pipelines, as tabs. It opens over the list it was chosen in |
| Settings | Connection, display, language, refresh and notifications, local repositories, updates, shortcuts, stored data, operation times and recent failures |

The URL names the place, the conditions of its list, the open MR and that MR's tab:

```text
#client/mrs?reviewer=self&state=opened&page=2
#client/code?projectId=7&projectName=App&ref=main&path=src
#client/mrs?mr=7-123&tab=changes
```

An open MR is `mr=<project ID>-<iid>` on top of the list below it, so going back shows the same list with the same conditions. The URL holds no credential. When nothing is connected, every address shows the settings. After a refused token the address stays, and the screen asks for a new sign-in. The page address of GitLab is the one to share. `gitlab-desktop://open?url=…` opens such an address in the app.

Values that are typed stay in the component until they are applied. [Who owns state](ui-foundation.md#who-owns-state) lists where each kind of state lives. Screens stay mounted after they are left, within the limits in [Retained screens and transitions](performance.md#retained-screens-and-transitions).

## 5. Project and past MR search

Search uses the normal Projects and Merge requests APIs. It assumes neither a paid feature nor the advanced search index of an administrator.

| Search or read | API | Notes |
| --- | --- | --- |
| Projects | `GET /projects`, with `membership=true` for the user's own | The search term also matches the names of groups (`search_namespaces`). Inside a group, `GET /groups/:id/projects` with its subgroups. Projects a user contributed to come from `GET /users/:id/contributed_projects`, which takes no condition |
| MRs of a project | `GET /projects/:id/merge_requests` | `!123` asks for that number only, with `iids[]=123` |
| MRs of a group | `GET /groups/:id/merge_requests` | Subgroups are included. A group and a project cannot be combined |
| MRs everywhere | `GET /merge_requests?scope=all` | `scope` is always sent. Without it GitLab lists only the user's own MRs |
| The user's own MRs | Two of the requests above at once: `assignee_id=<user>`, and `author_id=<user>&not[assignee_id]=<user>` | GitLab has no "author or assignee" condition. Rust joins the same page of both lists, which share no MR, into one page of up to 60 rows. While more pages follow, the screen holds back the rows that a later page could still precede (`involvedRows.ts`) |
| An MR number outside a project | `GET /search?scope=merge_requests&search=%23123`, or `/groups/:id/search` | See below |
| Branches | `GET /projects/:id/repository/branches?sort=updated_desc` | A GitLab version without this order lists them by name. The branch picker of the code and the history adds `search=`, so it finds a branch beyond the first page |
| Code | `GET /projects/:id/repository/tree`, 100 entries at a time. A file is read at the newest commit of the branch, up to 1 MiB of text. A refresh reads that commit again, so an open file moves on to it. When the commit cannot be read, the file is read by its blob ID | A 404 also means an empty repository or a deleted branch or folder. The screen then shows no saved content |

**MR numbers.** `!123` shows only the MR with that number. `123` shows it first, then the MRs whose title or description contains it. Only the list of a project accepts `iids[]`; the lists of a group and of the whole instance ignore it. There the app uses GitLab's search, which reads `#123` as an MR number. That search takes no condition but the state. So Rust reads 100 results and applies the assignee, reviewer, author, labels, branches and dates itself. With `!123`, loading more reads the next 100. With `123`, an MR with that number beyond the first 100 is not put first.

**Conditions.** MRs can be narrowed by state, author, assignee, reviewer, labels, source and target branch, project or group, and the date of the last update. Conditions show as tags that can be removed, and there is no query language. Up to 20 searches can be saved. Search covers all states, and the three personal lists show open MRs.

**Pages.** A page has 30 items. The app reads the next page when it is asked for, and it says how many items are loaded. It never guesses a total. It also never lists all projects to search each one for MRs.

Search finds past MRs on the server, so an MR does not have to be in the cache. Without a connection only earlier results can be shown, marked with the time they were read.

References: [Projects API](https://docs.gitlab.com/api/projects/), [Merge requests API](https://docs.gitlab.com/api/merge_requests/), [Search API](https://docs.gitlab.com/api/search/).

## 6. Responsibilities for loading, updating and caching

GitLab is the source of truth. SQLite keeps what was fetched. TanStack Query holds what the screens show. The timers for refreshing exist only in the query adapter. Rust removes duplicate requests, retries and saves, but it never polls.

A read goes like this:

1. The key of a read is the session and the whole query: its kind, its conditions and its page.
2. When memory holds nothing for that key, the adapter asks Rust for the saved answer. This sends nothing. Otherwise the adapter goes on with step 3.
3. The saved answer shows at once, marked as being refreshed. Then the adapter asks for an answer from the network.
4. Rust checks the session, reads from GitLab, converts the answer, saves it and returns it.
5. When the refresh fails, the saved answer stays on screen with the reason. A refused or missing resource is the exception: its saved copy is no longer shown ([section 9](#9-data-storage-and-compatibility) says when it is deleted).

A write that finishes during a read makes that read's answer out of date. Rust then drops the answer, waits for the write to end and reads again, so the screen gets the new answer and no error. An answer for a session that has ended is dropped too. When a screen no longer needs a read, the adapter cancels it, and Rust stops the request.

Data counts as fresh for 30 seconds. A screen that opens within that time shows it without a new read. It stays in memory for 15 minutes after the last screen stopped using it. For an MR with a tab in the sidebar this is 3 days, the time after which such a tab closes.

| Data on screen | Refreshed |
| --- | --- |
| MR lists, an MR, its comments, discussions, drafts, approvals and reactions, and notifications | Every 60 seconds |
| Older loaded pages of a discussion | Every 5 minutes, and after a write to one of their threads |
| Running pipelines, their jobs and an open job log | Every 15 seconds, until they finish |
| A rebase that was started | Every 5 seconds, at most 12 times |
| Everything else, such as projects, code, diffs and finished pipelines | Not on a timer |

- **Hidden window.** Nothing refreshes while the window is hidden. When it gets the focus back, data on screen that is older than its interval is read again. Data without an interval counts as old after 60 seconds. Discussions are read again every time.
- **After a failure.** The interval becomes 5 minutes, or longer when GitLab asks for it. When GitLab could not be reached, it stays 60 seconds. When Rust's queue stayed full, it is 3 seconds. A read that GitLab refused, or whose target does not exist, is not repeated.
- **After an outage.** The first read that reaches GitLab again starts the reads on screen that could not reach it. One that GitLab answered with a server error is among them only when that answer is at least a minute old, so a read that always fails is not sent after every success. When Windows reports a network again, all failed reads on screen start, except refused ones.
- **Unsent text and running writes** do not stop refreshes. Text being typed has its own buffer, and a refresh never replaces it.
- **The setting.** "Settings" → "Auto refresh and notifications" turns all of this off.

For notifications, the app also follows the user's own, assigned and review MRs in the background. It reads the three lists every 60 seconds, for MRs updated in the last 14 days. The comments of an MR are read again only when GitLab says that the MR changed, for the 20 most recently updated ones. GitLab's REST comments do not name their thread. On an MR the user only reviews, a comment in a thread of theirs is therefore found by its place in the diff, or else by asking for its thread. The app asks only when the user wrote on the MR or when older comments were not read, and for at most the 5 newest unread comments of an MR. An answer in a thread that could not be read is listed but not counted. Nothing runs after the app is closed.

The app also reads ahead, such as the MR under the pointer and the next pages of a diff. These reads, those for notifications and the approvals of the sidebar tabs give way to what the screen waits for ([section 7](#7-ipc-contract-and-communication-control)).

The MR monitor and the To-Dos are the only two sources of desktop notifications. For the MR on screen, the app notifies only while another app has the focus. Each MR gets one notification for all that came together ([Notifications](ui-design.md#notifications)). One mention gives one notification, also when it comes both as a comment and as a To-Do. A To-Do that is older than those already seen gives none.

Without a connection the app is read-only. Saved data is still read, also when Windows reports no network. An MR or diff that was never fetched cannot be opened. Writes are neither queued nor sent later.

### When memory is short

The app counts as under memory pressure when less than 1.5 GiB of physical memory is free, until at least 2.5 GiB is free again. The interface reads this every 15 seconds while the window is visible. Outside Windows it never applies.

While it lasts:

- **Fewer screens stay mounted.** The numbers are in [Retained screens and transitions](performance.md#retained-screens-and-transitions) and [Long discussion rendering](performance.md#long-discussion-rendering).
- **Unused data leaves memory.** Data that no active screen used at two readings in a row is removed. It comes back from SQLite when a screen needs it, and until then that screen shows its loading state.
- **Refreshes run a third as often.** 60 seconds become 180. The interval after a failure, and refreshes on focus, stay the same.
- **Fewer images and background reads run at once** ([section 7](#7-ipc-contract-and-communication-control)).

When it starts, the app empties some caches once: avatars, images and videos in Rust, and parsed Markdown, drawn Mermaid diagrams and the colours of diffs in the interface. What is on screen stays there.

Apart from this, the app asks the WebView to use less memory when the window has been minimized for 30 seconds, or out of focus for 30 seconds under memory pressure. The WebView returns to normal when the window is used again.

After the start, while idle, the app loads the code of the MR screen and of the code browser, so that the first one opened does not wait for it.

## 7. IPC contract and communication control

Reads of GitLab go through one command and writes through another. A new read or write is a new kind of query or action, not a new command. The interface never chooses the address or the headers of a request. Where it passes an address, as for an image or an attachment, Rust accepts only one on the instance. The shapes and the rules are in the [IPC contract](implementation-contract.md). This section says how Rust sends requests to GitLab.

One HTTP client serves a connection. Each purpose has its own slots, so that one kind of request cannot block another:

| Requests | At once | Under memory pressure |
| --- | --- | --- |
| Reads for the screen, and writes | 8 | 8 |
| Images of the instance: avatars, images in text and previews of attachments | 4 | 2 |
| Background reads: reading ahead, approvals of the sidebar tabs, notifications | 2 | 1 |
| Avatars from Gravatar | 2 | 2 |
| Parts of videos | 2 | 2 |
| Attachment downloads, for the whole app | 2 | 2 |

Opening the changes of an MR reads about seven things at once, and GitLab takes about half a second for each. With fewer than 8 slots, some would wait for another half second. That is why the screen keeps its slots when memory is short. When a limit is lowered, running requests finish first, and their slots then stay unused until the pressure ends.

- **Same read twice.** Reads with the same key run one at a time. A read that waited takes the answer that the first one saved.
- **Full queue.** For the screen, up to 16 reads hold a place, the running ones included, and up to 48 more wait. The background has its own queue. A read beyond that fails with `QUEUE_BUSY`. `src/lib/gitlab.ts` tries it again up to 4 times within 3 seconds. After that, data that refreshes on a timer is asked for again every 3 seconds.
- **Cancelling.** A read that no screen needs is cancelled in Rust as well, whether it waits or runs.
- **Time and size.** 5 seconds to connect and 20 seconds in total. A JSON answer may have 5 MiB after decompression, and a file 1 MiB. An upload has 20 seconds plus time for its size, and a download 30 minutes, as long as data keeps coming.
- **Dead connections.** While requests run, Rust sends a ping on an HTTP/2 connection after 4 quiet seconds, and gives the connection up when no answer comes within 4 more. A change of network, such as a VPN that connects, leaves such connections behind.
- **Repeating a read.** A read is sent up to 2 more times after a connection failure, a dead connection, an answer that broke off or a server error. The pauses are about 0.3 and 1.2 seconds, and vary. It is not repeated after a timeout, or after an error such as 401, 403 or 404. GraphQL reads are sent once. The interface repeats only a read that Rust refused with `QUEUE_BUSY`, which never reached GitLab.
- **429.** Rust keeps the time until which GitLab wants no requests, 60 seconds when GitLab names none. Until then every read and write of the session fails at once with `RATE_LIMITED`. Pressing refresh does not get around it.
- **Writes.** They run one at a time and are sent once. A write is never repeated, also when its result is unknown.

## 8. Self-Managed connection and authentication

**Address.** The app keeps the base path of an instance, as in `https://git.example.local/gitlab/`. It removes the default port and accepts only HTTPS, without user name, query or fragment. IP addresses and internal host names work. Rust sends the token only to addresses of that instance.

**Token.** The user enters a Personal Access Token. `read_api` is enough to read, and writes need `api`. `write_repository` does not replace it. The app does not read the scopes of a token. A missing one shows as GitLab's refusal ([access token scopes](https://docs.gitlab.com/security/tokens/access_token_scopes/)).

The token is in the interface only while it is typed. Rust asks GitLab for `/user` to learn whose token it is, and `/version` for the version shown in the settings. When `/version` fails, the connection still succeeds. Then the token goes to the Windows credential store. No command returns it. When the credential store fails, connecting fails: the token is never written to a file. A proxy or sign-in page in place of an answer is reported as such.

**Import from glab.** Only the button "Connect with glab credentials" starts it. Rust takes the credential from glab's configuration when the entry's key, its `api_host`, HTTPS and the sub-path all match the address. It accepts a PAT, or an OAuth access token whose expiry is an RFC 3339 time in the future. It does not import refresh tokens.

When the entry sets `use_keyring=true`, Rust runs `glab config get token --host` against a temporary configuration that holds only this host. The user's own glab configuration is never changed, and no sign-in or refresh is started. After `/user` succeeded, the token is copied to the Windows credential store, and glab is not used again.

**Session.** At the start the app opens the saved session without the network, so saved data shows at once, and checks the token beside the first reads. Every answer belongs to a session. Logging out, connecting to another account and an expired token end it. Rust then cancels its requests, and a late answer can no longer be saved. On a 401, private data leaves the screen and the user is asked to sign in again. That keeps unsent comments and receipts when the same user returns. On a 403 or 404, the app does not fall back to a saved copy.

**Network.** Certificates are always checked, against the trust store of Windows, so a company CA installed there works. Requests use the proxy of the environment variables or of Windows. The app has no proxy or certificate setting of its own. A real proxy, a company CA, PAC, NTLM and mTLS have not been tried. Turning off the certificate check is not a way to fix a connection.

**Redirects and images.** Rust follows no redirect with the token, so the token never goes to another host. One kind of redirect is followed, without the token: an image or a video that the repository keeps with Git LFS, when GitLab names another HTTPS address for its content. This has been tested only against a test server. The content security policy lets the interface load nothing from the network. Images therefore come through Rust as `data:` addresses:

- Only images of the instance are fetched: `uploads/` in comments and descriptions, images with a relative path in the repository's Markdown, and image files in the code and in diffs. A relative path counts from the file's folder, and one starting with `/` from the root of the repository. The old side of a diff is read at the commit before the change.
- PNG, JPEG, GIF, WebP, AVIF, BMP, ICO and SVG up to 3 MiB are shown. SVG is drawn in an `<img>`, where scripts and external references do not run. For a file that GitLab sends as plain text or as unnamed bytes, the content decides.
- Avatars may have 256 KiB. Those from Gravatar are fetched without the token. Images of any other host are not shown.
- A definite "not an image" is remembered. A failure that may pass is asked for again.

**Videos.** A video is too large for a `data:` address, so the player reads it in parts from `gitlab-video:`, a scheme that only Rust answers (`src-tauri/src/video.rs`). On Windows its addresses are `http://gitlab-video.localhost/`. They reach no network, and the content security policy allows them for media only.

- The same files are read as for images: uploads, and files of the repository or the linked clone. An address holds the ID of the session, and Rust answers for no other. The token stays in Rust.
- Rust passes the range the player asks for on to GitLab, at most 2 MiB at a time. A video in parts has no size limit. gitlab.com answered so for uploads and for repository files on 2026-12-24. No Self-Managed server has been tried.
- A server that ignores the range sends the file whole, and so does git for a file of a commit. Such a file may have 50 MiB. The last two stay in memory until 2 minutes after their last use, or until memory is short.
- MP4, M4V, MOV, WebM and OGV are played, by the file's name. A file whose content does not begin as one of these is refused. Which codecs play is up to WebView2: HEVC, for example, needs support in Windows.

**Attachments.** A text file attached to a comment or description is previewed in the app, up to 1 MiB. Rust reads it from `/projects/:id/uploads/:secret/:file`, which needs GitLab 17.4 or later. A file with NUL bytes counts as binary, except UTF-16 text with a byte order mark. The download button reads the same address. Rust opens the save dialog itself, so the interface never names a path. It writes beside the chosen place first, so a failed download leaves an existing file as it was, and it marks the file as coming from the internet.

**Links.** Pages of the instance open in the app when it has a screen for them, else in the browser. Other links open in the browser, and only `http` and `https` addresses without credentials are accepted.

## 9. Data storage and compatibility

All data is in the app's own folder in the user's profile.

| Storage | Content | Kept until |
| --- | --- | --- |
| Windows credential store | The access token | Logout, or replacement |
| `settings` table | The connection. Per account, linked local clones and the folders searched for clones | Logout |
| `cache` table | Fetched answers | Removed by age and size, see below |
| `local_drafts` table | Unsent comments, up to 100 of 64 KiB each | Sent or discarded, or logout |
| `pending_operations` table | Receipts of writes that were started, up to 100. One stays when the result is unknown | The result is known, or the user confirmed it, or logout |
| WebView `localStorage`, for the device | Theme, language, zoom, sidebar, choices of the diff view and the editor, recent reactions, the last instance address | Changed |
| WebView `localStorage`, per account | Pinned and recent projects and MRs, open tabs with their titles, saved searches, read and viewed marks, the last tab of an MR, the settings for refreshing and notifications | Logout, or connecting another account |
| `credential-name`, beside the database | The name of the saved token in the Windows credential store: a hash of the instance address and the user ID, not the token | Logout, or replacement |
| `.window-state.json`, in the app's settings folder | Size, place and maximized state of the window | Overwritten at each exit |
| WebView IndexedDB `gitlab-desktop-timings` | How long operations took, without content or account ([Performance](performance.md#the-record-in-the-installed-app)) | 30 days and 5,000 records, deletion in the settings, logout, or another account being connected |

The four tables are in one file, `workspace.sqlite3`. A row of the last three belongs to one account, named by the SHA-256 of the instance address and the user ID. A `cache` row holds the whole answer to one query as JSON. Its key is the query itself. The items of a list are not stored one by one.

The key of an MR's diff page holds the head SHA. After a push the diff therefore has a new key, and an old diff never passes for the new one. The keys of a commit's diff and of a comparison hold their SHAs as well.

**What is saved.** Lists, MRs, discussions, diffs and files that were opened or read ahead. Job logs stay in memory, because CI scripts can print secrets. Local changes are not saved either.

**Limits of the cache.** 128 MiB, 10,000 entries and 30 days since an entry was fetched, over all accounts together.

- The size counts the saved text, its keys and 256 bytes per entry, not the file.
- The entries fetched longest ago go first. Reading an entry does not change its turn. Each clean-up goes 1/32 below the limit.
- The app cleans up at the start, when a save could pass a limit, and every 64 saves. An entry older than 30 days is never shown, also before it is deleted.
- One answer may have 8 MiB. The whole file may have 256 MiB, and a save beyond that fails, also one of a draft.
- An answer that could not be saved is still shown, with a notice at most once a minute.

**Deleting.** What goes depends on what happened:

| Event | What is removed |
| --- | --- |
| "Clear cache", or a refused token (401) | All cached answers of the account |
| A write whose result is unknown | The same |
| A merge, a rebase, applied suggestions, or a comment with a quick action | The answers of that MR, and in all projects those that a branch name stands for: branches, commits, folders, files and pipelines. The source branch can be in a fork. Other MRs and answers for a fixed SHA stay |
| Any other successful write | The answers that it changed |
| A write refused with 403 or 404 | The answers that it would have changed |
| A read refused with 403 or 404 | The answer of that read. For a folder or a list of commits, a 404 can also mean a deleted branch. That copy stays, but the screen does not show it |
| Logout, or connecting another account. The app asks first | Everything of the account, unsent comments and receipts included. A damaged database that was set aside goes too |

Deleted rows are overwritten. The write-ahead log can still hold earlier copies. It is emptied after a logout, after all cached answers were removed and after a refused read, but not after the smaller removals. None of this makes the data unrecoverable from the disk itself.

**A damaged database.** When the file cannot be read, the connection screen offers to start with a new one. After a confirmation Rust deletes the account's token, renames the damaged file to `workspace.damaged.sqlite3` and makes an empty one. Which token that is stands in `credential-name`, since the damaged file cannot tell it. When the file was damaged before a version that writes `credential-name` had opened the connection, the token stays in the Windows credential store. The renamed file stays for a recovery by hand until a logout, or until another account replaces the connected one. A database that another program is using is not damaged: "Retry saved connection" opens it again.

**Safety.** There is one connection to the database, used by one task at a time away from the threads that serve requests. The file uses a write-ahead log. A power cut can lose the last saved answers, but unsent comments and receipts are on the disk before the app goes on.

The content is protected by the permissions of the Windows user, not encrypted by the app. The cache can hold private company data, and no setting turns it off.

**Versions of the file.** The schema number is 2. The app creates missing tables when it opens the file, and has no other migration and no backup. It does not open a file with a higher number, or one that fails the integrity check. It then starts, but everything that needs Rust's session fails with a storage error, connecting included. It never resets the file by itself.

## 10. MR diffs, discussions and writes

**Loading.** The MR, its diff and its discussions are separate reads, and a tab reads its data when it is opened. GitLab gives a diff in pages of 30 files, up to 3 pages are read at once, and there is no request for the diff of one file. Only the selected file is drawn.

**What GitLab leaves out.** Binary files, files GitLab calls collapsed or too large, and missing diffs are each shown as such. An answer that was cut says so. A missing diff is never shown as an empty one ([MR diff API](https://docs.gitlab.com/api/merge_requests/)).

**Versions and ranges.** `GET …/merge_requests/:iid/versions` lists the versions of an MR, one per push. The changes between two commits come from `GET …/repository/compare?from=…&to=…&straight=true`. As on the website, they include changes of the target branch when there was a rebase in between. This endpoint has no pages, so the answer must fit in 5 MiB, and at most 3,000 files are shown. `compare_timeout` is shown as a cut. These views and the diff of one commit are read-only: they take no line comment and no viewed mark.

**Whitespace.** GitLab's diff API cannot ignore whitespace. "Hide whitespace" therefore pairs removed and added lines in the interface. New line comments are off while it is on, because the lines no longer match GitLab's.

**Drawing.** Long diffs, whole files and discussions of more than 12 threads draw only what is near the visible part. The parts being edited, focused or selected stay. See [Diff rendering](performance.md#diff-rendering) and [Long discussion rendering](performance.md#long-discussion-rendering). Limiting what is fetched does not replace this: one discussion can have many comments.

**Markdown and HTML.** HTML in Markdown is parsed as a browser does it and then filtered by a list of allowed tags and attributes (`src/lib/markdownHtml.ts`). Scripts, styles, frames, forms, SVG, event handlers and foreign classes are dropped. IDs get the prefix `user-content-`. A whole HTML file is shown only in an `<iframe sandbox="">` under the app's content security policy.

**Viewed files.** The mark of a file belongs to the text of its diff, so a push that leaves the diff as it was keeps it. GitLab describes a changed binary file with the same sentence whatever its content is, so that mark also belongs to the head SHA. The marks stay on this PC and are not an approval.

### Writes

The [IPC contract](implementation-contract.md#writes) has the rules for every write: a receipt before sending, no repetition, and the checks against GitLab's current state. [Comment and review operations](comment-review-parity.md) maps the operations to APIs. These are the reasons that are not obvious there:

- **Line comments** hold the base, start and head SHA and both line positions. After a push, an unsent comment is not moved to the new version by itself.
- **Drafts** are published one by one. GitLab's `bulk_publish` would also publish drafts that were written on the website and not chosen.
- **Publishing and approving** are separate requests with separate results.
- **No protection from edits at the same moment.** GitLab has no conditional update. The app compares the value just before it sends, so a change in between can still be overwritten.
- **Merging** is offered only from what GitLab reports for the single MR, such as `detailed_merge_status` and `user.can_merge`. An unknown value shows as "cannot determine" and does not allow a merge. The request carries the head SHA that was shown. GitLab answers 401 to a user who may not merge, so there a 401 does not end the session.
- **Auto-merge** sends both `auto_merge` (GitLab 17.11 or later) and the older `merge_when_pipeline_succeeds`. Without the old name, an older version would merge at once. Cancelling uses `cancel_merge_when_pipeline_succeeds`, because `cancel_auto_merge` exists only from 19.5.
- **Rebasing** is accepted with 202 and goes on in GitLab, so the app follows it for up to a minute.
- **Labels** are sent as added and removed ones, so labels that others changed stay. The choices include labels of parent groups (`include_ancestor_groups`) and milestones of parents (`include_parent_milestones`, the name that older versions know).
- **Jobs and pipelines** are read again just before a write to them, because the state on screen may be old.

**Approvals and reactions of many items.** The lists of REST do not say who approved. One GraphQL query reads that for up to 30 MRs, for a page of the list and for the open tabs in the sidebar. Reactions on comments come the same way, 100 comments per request.

**Job logs.** The app asks for the last 512 KiB with a `Range` header. When GitLab sends the whole log instead, the app reads it and keeps the end. A log over 16 MiB is opened on GitLab instead. Colours and bold become the theme's, and other control characters are removed ([Jobs API](https://docs.gitlab.com/api/jobs/)). A runner that adds timestamps, as current ones do by default, puts a 32-byte header before each line. Rust removes it and joins the lines that the runner wrote in parts, as GitLab does.

### Diff with a local clone

"Local changes" in the Changes tab compares the working tree of a linked clone with the latest commit of the MR: unpushed commits, uncommitted changes and untracked files. It can also start from another commit of the MR, or show only the uncommitted work or one local commit. How the choice looks is in [Commit timeline placement](ui-design.md#commit-timeline-placement). The view is read-only, except that its files can be marked as viewed. Nothing of it is saved in the cache.

**Linking.** The user types or picks a folder, or names folders to search. Rust finds the top of the working tree. It links the folder only when the project on GitLab still has the given ID and path, and one of the clone's remotes names that path on the same host. For HTTPS, port and sub-path must match too. An alias in the SSH configuration cannot be matched. The remote is checked again each time the state or the diff is read.

**Searching.** In the settings, up to 10 folders can be named. When a project has no link, Rust looks below them for a clone of it. It reads folder names and `.git/config` files only, at most 50,000 folders, and skips hidden folders and the inside of clones. What it finds goes through the same checks. A clone that was unlinked is not linked again by itself. Up to 500 projects can be linked.

**Which working tree.** When a `git worktree` of the clone has the MR's source branch checked out, that one is read.

**Running git.** Rust starts the `git.exe` found on the PATH, without a shell. Of the arguments, only commit SHAs and the path of an image come from the interface, and Rust checks their form. A single commit is read only when it is one of the up to 100 local commits that the MR does not have. The commands are fixed and only read:

| Command | For |
| --- | --- |
| `rev-parse --show-toplevel`, `config --get-regexp`, `worktree list` | The working tree and its remotes |
| `log`, `symbolic-ref`, `rev-list --left-right --count`, `cat-file -e` | HEAD, the branch, the commits that only one side has, and whether the MR's commit is there |
| `status`, `ls-files --others --unmerged` | Changed, conflicted and untracked files |
| `diff`, with renames and without external diff programs | The changes |
| `update-index --index-info` and `diff` on a copy of the index, `diff --no-index` on copies of files | Files moved without `git mv`, one side of a conflict, and UTF-16 text (see below) |
| `cat-file`, `check-attr`, `diff --raw`, `config --get-regexp` for diff settings, `--version` | Images and files of a commit, and the faster comparison below |

- Inherited variables such as `GIT_DIR` are removed. git takes no optional locks, asks for no password and, from version 2.44 on, fetches no missing object. Filters and the file-system monitor of the user's own configuration run as usual. Settings that would change the form of the output, such as `log.showSignature`, are pinned.
- At most 2 git commands run at once in the app. Each has 30 seconds. A command and everything it starts share one Windows job object, so nothing of a stopped command keeps running.
- The diff may have 16 MiB. A file that does not fit is listed as too large, and the files after it are still shown when they fit. The search for them ends after 16 times the limit, or 10 seconds after the first such file, and the view then says that something is missing. Up to 300 untracked files are added as new files, within the same 16 MiB, and the rest are only counted.
- When the MR's commit is not in the clone, the app asks the user to fetch. When HEAD does not contain it, a warning says that changes of the MR appear as reverted. When both sides have commits of their own, as after an amend or a rebase, it gives both counts. A rebase under way and unsettled conflicts have warnings of their own.
- During a rebase HEAD is on no branch. Rust then reads the branch and the step from `rebase-merge` or `rebase-apply` in the git folder.
- Repositories and work trees inside the clone, such as those of coding agents, are neither counted nor shown.
- A file without lines says why: it is binary or empty, or only its mode, name or encoding changed.

**Large clones.** When the index has 2 MiB or more and `git status` shows no change to tracked files, Rust compares two commits instead of the working tree. With Git for Windows 2.56.1 it also pairs large groups of renamed binary files itself, which git does slowly. A comparison that took over 2 seconds stays in memory for 2 minutes. When a condition is not met, the plain `git diff` runs.

**Files moved without `git mv`.** For git, such a file is a deleted one and an untracked one until its index knows both. Rust copies the index to a temporary folder, adds the paths there and compares with the copy. The real index stays as it is, and nothing is written to the repository. Up to 1,000 untracked files of 64 MiB in all are tried for 10 seconds. Beyond that, a moved file shows as deleted and new.

**UTF-16.** git takes UTF-16 text for binary. When a file starts with a UTF-16 byte order mark, Rust writes both versions as UTF-8 to a temporary folder and compares those, for up to 200 files of 1 MiB. The temporary folders are removed as soon as the comparison ends.

**Viewed marks.** They are kept apart from those of the MR, by work tree, source branch and the changes shown. A mark belongs to the file's own diff, or to its content when the file has no lines, so a commit or a push of the same work keeps it.

**Reading files.** For the whole file and the lines between hunks of one local commit, Rust reads the file of that commit. Otherwise it reads only relative paths inside the working tree, up to 1 MiB. It refuses `..`, absolute paths and folders that lead outside. A symbolic link shows its target, as in git.

**When it is read.** The state on the "Local changes" cell, without a diff, is read when the Changes tab opens or shows again, when the MR's head, branch or link changes, and when the window gets the focus. The diff is read when it is opened or reloaded, when the window gets the focus while it is shown, and ahead of time when the user is about to open it. When a read is under way as the window gets the focus, one more follows it, because the first may have passed the file that was just edited.

### Text encodings

Repository files and local diffs are shown as UTF-8 when they are valid UTF-8. Otherwise the CJK encoding of the Windows ANSI code page is tried first: Shift_JIS on Japanese Windows, else GBK, Big5 or EUC-KR. When the code page names none, the interface language does, so a Japanese interface reads Shift_JIS first also on English Windows. When that does not fit, `chardetng` detects the encoding from the bytes, steered by the code page or language towards encodings such as Windows-1251.

Text that is UTF-8 in some lines and not in others, as in the diff of a file whose encoding was changed, is read line by line. A file that starts with a UTF-16 byte order mark is read as UTF-16. Any other local file with NUL bytes is binary. So is a repository file with NUL bytes, unless it is valid UTF-8. A file that is valid in the first encoding tried is read in it, even when it was written in another one. On Japanese Windows, a GBK file that happens to be valid Shift_JIS therefore shows as garbled text.

## 11. Version differences and error handling

The app sets no lowest GitLab version. It shows the version in the settings and decides nothing by it. Instead, each request is built so that an older version ignores what it does not know, or its refusal is reported. Missing fields and unknown values are accepted and shown as unknown.

| Feature | GitLab version |
| --- | --- |
| Reading attachments in the app | 17.4 or later |
| Change requests | 18.9 or later |
| Branches by last update | Older versions list them by name |
| Templates of projects and groups | Where an edition has none, only the user's own are read |

Only GitLab.com has a record of having been tried ([Product readiness](product-readiness.md)).

| State | Shown |
| --- | --- |
| First load, nothing saved | A placeholder, after a short delay. An empty list looks different |
| Saved data being refreshed | The data, its time, and that it is being refreshed |
| No connection, or a failure that may pass | The saved data with its time and the reason. Without saved data, the error and a retry |
| 401 | No private data, and a new sign-in |
| 403, 404 | The error, which names both a missing permission and a missing resource. No saved copy |
| 405, 501, or a GraphQL operation the server lacks | "Not supported" |
| 429 | When to try again |
| Cut by a limit | That something is missing |
| Result of a write unknown | That it must be checked on GitLab. Further writes to that MR wait for the user's confirmation |

Errors carry a code and a message. They hold no answer of GitLab and no credential. The only local path in one is that of a folder the user just named and that does not exist. An error can also carry its technical reason, such as the HTTP status, the certificate that was refused or what SQLite reported, without the address of the request. The settings list the latest 20 of them under "Recent failures". The list is in memory only and goes with a logout. The app writes no log. A development build prints the kind and the duration of each read, never its content.

## 12. Design for a consistent UI

Colours, type and spacing come from `src/tokens.ts`. `src/ui` holds the basic parts and is the only folder that uses Base UI. `src/components` combines them, and features use both. ESLint and `npm run design:guard` enforce this. The rules are in [UI foundation](ui-foundation.md), and the look and behaviour of screens in [UI design](ui-design.md).

## 13. Folders

```text
src/
  app/            Router, screen stack, shell, shortcuts, preferences. screens.tsx puts the features together
  features/
    connections/  Connection and settings of the account
    mergeRequests/ Lists, MR, diff, discussion, pipelines, local changes
    projects/     Search, overview, history, code, branches
    settings/     Settings page and operation times
    users/        A user's page
    shared/       Query adapter, writes, notifications, memory pressure, account data
  components/     Composed parts that several features use
  ui/             Basic parts on Base UI, with CSS Modules
  lib/            IPC wrappers, and logic without a screen (Markdown, links, highlighting)
  i18n/           Languages and messages
  types/          The types of the IPC contract
  mock/           Fixed answers for the browser preview and the screen checks
  pages/          The UI catalog, for development
  test/           Helpers for tests
src-tauri/src/
  lib.rs          Commands and start-up
  dto.rs          Types of queries, actions and errors
  native.rs       Session, queues, receipts, credentials
  gitlab_api.rs   GitLab adapter, with its parts in gitlab_api/
  storage.rs      SQLite
  glab.rs         Import of a glab credential
  local_git.rs    Local clones, with the faster comparison in local_git/
  attachments.rs  Uploads and downloads
  text_encoding.rs  Text that is not UTF-8
  memory.rs       Memory pressure
  updates.rs      Updates of the app
src-tauri/binary-renames/  Pairs renamed binary files
```

A new folder or layer is added when there is code for it, not before.

## 14. Performance goals

These are goals set when the app was designed, not results. [Performance](performance.md) says how the app is measured, and [Validation](validation.md) has the results. The records so far do not measure these goals at the 95th percentile.

| What | Goal at the 95th percentile | Condition |
| --- | --- | --- |
| Start until usable | 2 seconds | Release build. The network is not waited for |
| Back to a saved list or search | 100 ms | 30 rows |
| First display from the database | 200 ms | |
| List after GitLab's answer | 100 ms | Without the network time |
| Typing a comment, and switching files | 150 ms | With the large data below |

| Load | Size, and what must hold |
| --- | --- |
| Many MRs | 1,000 rows in a list. Position and selection are kept |
| A large diff | 100 files with 10,000 lines, and one huge file or very long lines. Only the selected file is drawn |
| A long discussion | 500 threads with 2,000 comments. Typing, replying and resolving do not draw everything again |
| Moving around a lot | Memory does not grow without end |

These rules follow from the goals:

- A row of a list never causes a request by itself. What a list needs beyond its page is read for all rows at once.
- A tab that is not shown requests nothing.
- The answer of an old condition never replaces that of a new one.
- Rust does not remove GitLab's own response time. The app hides it by showing saved data first.
- Network, cache and drawing are measured separately. A comparison with the website needs the same MR and the same network.

## 15. Not there yet

- Issues.
- Full-text search in the saved data.
- Several connections at once.
- The app's own OAuth sign-in and refresh of tokens. No client secret may be built into the app.
- Own settings for a proxy or an additional CA.
- A setting that turns the cache off or shows its size.
- Refreshing or notifying while the app is closed. When this comes, the timers move from the interface to Rust.

What exists but has not been checked on a real server or in the installed app is in [Product readiness](product-readiness.md#remaining-real-device-checks).
