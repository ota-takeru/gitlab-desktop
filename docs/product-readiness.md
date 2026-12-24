# Product readiness

As of v0.42.0 (2026-12-23), Windows x64. This page says what is verified, by which record, and what is not. "Verified" means that a run or a record exists. When a check has only run against fixed data or a local HTTP server, the table says so.

In short: the automated checks and the signed release pass, and reading MRs works in the installed app. Two things have no record at all: posting to a real GitLab, and updating the installed app from inside the app. No real Self-Managed instance was available.

## What was checked

| Check | Result | Record |
| --- | --- | --- |
| Frontend tests | 168 files, 1,439 tests passed. Coverage: 89.9% of statements, 84.2% of branches, 89.2% of functions, 94.9% of lines | [Release run](https://github.com/ota-takeru/gitlab-desktop/actions/runs/51025347367) of v0.42.0, 2026-12-22 |
| Rust tests, fmt and clippy | 229 passed. The 7 that need the network, saved credentials or a signed installer do not run on CI | The same run |
| Lint, design guard, type check and build | Passed | The same run |
| Signed installer | Built and published, with its signature and `latest.json` | The same run |
| Screens with fixed data, in Edge | Accessibility, the 4px grid, scrolling and focus passed, and the screenshots matched, in both themes. The sizes are 960×640 and 1280×840 | [UI Preview run](https://github.com/ota-takeru/gitlab-desktop/actions/runs/51024292069), 2026-12-22 |
| Reading in the installed app | The app's own record on one PC holds 322 operations of v0.40.0 to v0.42.0, among them MRs opened, and Changes tabs whose data came from GitLab | Summed up on 2026-12-23. The record ("Settings" → "Operation times") holds times and counts only, so it does not show that the content was right |

These passed once, in an earlier version, and were not repeated:

| Check | Result | Record |
| --- | --- | --- |
| Public project search on GitLab.com, through the app's own Rust client | Passed | [2026-10-04](validation-archive.md#validation-of-real-connection-and-distribution-2026-10-04) |
| Saving, reading and deleting a made-up value in the Windows credential store | Passed | [2026-10-04](validation-archive.md#validation-of-real-connection-and-distribution-2026-10-04) |
| The published installer, downloaded without signing in | The signature matched, and a changed byte was rejected | [v0.2.0](validation-archive.md#hardening-of-input-protection-and-product-quality-v020--2026-10-04) |
| Credentials saved by glab | An expired OAuth token was rejected without showing it. No valid one was available | [v0.1.2](validation-archive.md#importing-glab-saved-credentials-v012--2026-10-04) |

Local HTTP fixtures and component tests cover what the real checks do not: separate accounts, restoring after a restart, expired sign-in, late responses after logout, unknown results of a write, saving before a quit, and attachments. They do not replace a post to a real server.

## Remaining real-device checks

Nothing below has a record of having been done.

**On a real GitLab**

- Posting, replying, editing, deleting, resolving, publishing drafts and approving, on a test MR that the user names. The same goes for merging, rebasing, reactions, attachments and running jobs.
- A Self-Managed instance: a sub-path, a company CA or proxy, and older versions of GitLab.
- Images, videos and links with relative paths in a repository's Markdown, image and video files in a diff, videos attached to comments, and outdated comments on renamed files.
- Requests for changes and re-reviews, which use GraphQL and depend on the GitLab version.

**In the installed app**

- Updating from an installed older version with the update button, and the restart after it. The record of operation times spans three versions, but not how each was installed.
- Registering `gitlab-desktop://open?url=…` at installation, and handing the URL to a window that is already open.
- Quitting with unsent input, and a forced shutdown while a write is being sent.
- Logging out, with the removal of the saved data.
- Dragging the window, the mouse's back and forward buttons, and the candidate window of the Windows IME.

**Performance**

- The same MRs in the app and on the GitLab website, on the same PC. Until then, do not say that the app is faster. [Performance](performance.md) measures the app against itself, with fixed data.
- The record of operation times against a stopwatch or a screen recording.

When one of these is done, add the result to [Validation results](validation.md) with its date and version, and move the line to the table above.

## Protections implemented

What the app does so that input and private data are not lost or mixed up. Automated tests cover it unless the list above says otherwise.

When posting a comment, posting a reply or saving a server draft succeeds, the matching unsent comment and the post record are deleted in the same transaction. The app confirms the device save before posting, so an abnormal exit right after success does not bring the posted text back as unsent. If the saved content changed while posting, the new content is kept. In the input, only the posted text is removed.

- Unsent comments are saved in SQLite on the Rust side. They are separated by server/account and comment target, and are restored in the target's input field after a restart. Text typed before the saved text has been read is kept, with the saved text after it. Clearing the fetch cache does not delete unsent input. The limits are 100 items per account, 64 KiB per body and 4096 bytes per key, and nothing is sent or deleted automatically.
- After a push, unsent line comments of older versions are listed in the Discussion tab, where they can be copied, moved to the current line or a new comment, or discarded ([UI design](ui-design.md#review-screen-and-large-data)).
- The operation record is saved durably right before posting (synced to disk, as unsent comments are, so a power cut does not lose it), and a communication failure, interruption, server error or invalid success response keeps an "unknown result". After a restart, writes to the same MR stay blocked, and the record is cleared only for the displayed record ID after the server is refetched and the user confirms.
- Logout and connection changes during a post are refused. An explicit logout deletes credentials, the cache, unsent comments and post records with unconfirmed results, so the app asks to confirm what will be deleted. After the login expired or could not be restored, connecting in a way that can replace the saved account asks too. The replaced account's data is deleted only together with the saving of the new connection, so a failed connection keeps it.
- Pending saves are completed on a normal exit and before an update. Input that could not be saved is kept, and the app never quits or updates without confirmation. A quit with unsent content shows the affected screens (the MR name and the content, such as editing a new comment, reply, line comment or description) and asks you to choose from "Save and quit", "Quit without saving" and "Back". Quitting without saving does not delete records of operations with unconfirmed results. A screen exception switches to a recovery screen that can be shown again, and it does not show the exception text or secrets.
- The number of diff hunks and line positions are validated, and line comments on an invalid diff are disabled. `+++` and `---` inside a hunk are treated as real added and removed lines.
- A file's diff is not split into pages. A whole file's source and a long discussion's comments are split into pages, and moving back and forth shows the other parts; the sizes are in [UI design](ui-design.md).
- Discussions are shown as one list, not split into pages on screen. How they load, and the limit, are in "Loading discussions and display position" in [UI design](ui-design.md).
- DB migration runs in a transaction, and a newer schema or a corrupt DB is reported on an error screen and never replaced automatically. Credentials are in the Windows credential store, and comments and fetched data are in SQLite in the app's storage area. SQLite contents are not encrypted.
