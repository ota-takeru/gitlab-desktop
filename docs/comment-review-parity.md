# GitLab comment and review operations

How the app's comments and reviews correspond to GitLab's, and what is left out. The behaviour of the screens is in [UI design](ui-design.md#review-screen-and-large-data), and the rules for sending are in the [IPC contract](implementation-contract.md#writes). Everything here is implemented. None of the writes has a record of having been tried on a real GitLab ([Product readiness](product-readiness.md#remaining-real-device-checks)).

## Operations

| Operation | In the app |
| --- | --- |
| Comment, or start a thread | Chosen while writing. A plain comment has no resolve action |
| Reply | Added to the thread. A reply to a plain comment makes it a thread |
| Comment on a line, several lines or a file | Rust builds the position from the SHAs, both paths and the lines. A range must lie in one hunk and end on the commented line |
| Suggest a change, and apply a suggestion | "Insert suggestion" writes the block. Applying sends once, and only while the head SHA is the one shown. A suggestion whose ID cannot be read is applied on GitLab |
| Edit or delete a comment | Only the user's own. Rust checks the author on GitLab first |
| Resolve or reopen | Per thread |
| Add to the review | Saves a server draft. It does not change the published counts |
| Publish the review | "Publish selected" sends only the drafts chosen. "Publish all" reads the drafts of every page first, those written on the website included. Both publish one draft at a time and stop at the first failure. Approving is a separate action |
| Delete a draft | One at a time, after a confirmation |
| Approve, revoke, request changes, ask for a new review | See [Request changes and re-review](#request-changes-and-re-review) |
| React with an emoji | On the MR and on each comment. Skin tones, custom emoji and flags are not offered |
| Attach a file or paste an image | Uploaded at once, up to 10 MiB, and linked in the text. It stays on GitLab if the text is discarded |
| Mention someone with `@` | Suggestions while typing |

Text that is still being typed is separate from the drafts already added to the review. It belongs to its MR, reply, file, SHA, side and line, and is not mixed with another. Publishing does not send it. `Ctrl+Enter` adds to the review and `Ctrl+Shift+Enter` posts at once.

## Which API is used

- **Line codes.** A range needs GitLab's line code, `<SHA-1 of the file path>_<old line>_<new line>`. Rust computes it.
- **Suggestions.** `PUT /suggestions/:id/apply`, or `PUT /suggestions/batch_apply` for several. The ID comes from `suggestions` in the REST notes. The API documentation does not say so. It is in GitLab's [Note entity](https://gitlab.com/gitlab-org/gitlab/-/blob/master/lib/api/entities/note.rb), for comments on a diff only.
- **Reactions.** The REST discussions do not include them. Those of comments come from GraphQL, `MergeRequest.notes(filter: ONLY_COMMENTS)` with `awardEmoji`, one request per 100 comments. Those of the MR come from REST. GraphQL gives no ID, so removing one first reads the user's own reaction from REST.

### Request changes and re-review

REST has no operation for either, so they use GraphQL: `mergeRequestRequestChanges` (GitLab 18.9 or later) and `mergeRequestReviewerRereview`. Only a reviewer can request changes. When the server lacks the mutation or returns `errors`, the app reports `UNSUPPORTED` and nothing was applied. An answer that shows neither a result nor an error counts as an unknown result.

## Left out

- Discarding a whole review at once.
- Locking a discussion.
- Editing or deleting other people's comments with maintainer rights.
- Quick actions such as `/assign`. The app has no special handling for them, and the preview never looks as if one ran.

## Markdown

The app draws GitLab's Markdown itself. Of the HTML in a text it keeps only tags that display something, and drops what could run or restyle the page. Addresses that could run code do not become links.

## References

- [Comments and threads](https://docs.gitlab.com/user/discussions/)
- [Merge request reviews](https://docs.gitlab.com/user/project/merge_requests/reviews/)
- [Discussions API](https://docs.gitlab.com/api/discussions/), with `line_range` and the line code
- [Suggest changes](https://docs.gitlab.com/user/project/merge_requests/reviews/suggestions/) and the [Suggestions API](https://docs.gitlab.com/api/suggestions/)
- [Draft Notes API](https://docs.gitlab.com/api/draft_notes/)
- [Emoji reactions API](https://docs.gitlab.com/api/emoji_reactions/)
- [GraphQL API reference](https://docs.gitlab.com/api/graphql/reference/)
