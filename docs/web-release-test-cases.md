# Web workspace release test cases

Run this checklist in a disposable workspace before each release. Record the release commit, browser/version, operating system, workspace path, configured AI endpoint/model, and the tester/date. Mark every case **Pass**, **Fail**, or **Blocked** and include a short note for failures. Do not use production credentials or data for destructive cases.

## Test setup

1. Create or copy a workspace containing:
   - At least one valid mapped JSON file under `data/`, plus one editable unmapped JSON file.
   - At least two nested folders under `data/`.
   - One API spec and one page spec under `specs/`.
   - One small image and one text file under `assets/`.
   - A Git repository with one clean file and one intentional modified file.
2. Configure a reachable Copilot-compatible endpoint if chat tests will be run. Keep the endpoint read-only or use disposable data for Execute tests. If no endpoint is configured, mark AI cases **Blocked**.
3. Start the web server with `oa serve`, open the printed URL, and sign in only if the workspace requires it.
4. Open browser developer tools. Keep the Console and Network panels available for cases that check errors and streaming.

## Release summary

| Case | Area | Result | Notes |
| --- | --- | --- | --- |
| WEB-01 | Startup and navigation |  |  |
| WEB-02 | Explorer visibility and persistence |  |  |
| WEB-03 | Data browsing and file editing |  |  |
| WEB-04 | Remote comparison and context panel |  |  |
| WEB-05 | Specs and test results |  |  |
| WEB-06 | Assets |  |  |
| WEB-07 | Copilot streaming and progress |  |  |
| WEB-08 | Copilot request cancellation and recovery |  |  |
| WEB-09 | Copilot chat history |  |  |
| WEB-10 | Copilot Plan and Execute behavior |  |  |
| WEB-11 | Copilot attachments and prompt navigation |  |  |
| WEB-12 | Terminal and pane layout |  |  |
| WEB-13 | Monitor and logs |  |  |
| WEB-14 | Git review actions |  |  |
| WEB-15 | Keyboard, responsive layout, and accessibility |  |  |
| WEB-16 | Error handling and browser health |  |  |

## WEB-01 — Startup and navigation

1. Load the server URL in a new browser tab and wait for the workspace to finish loading.
   - **Expected:** The application loads without a blank pane or stuck loading indicator. The configured workspace name and navigation rail are visible.
2. Open Home, Data, Specs, Assets, Copilot, Monitor, Logs, and Preferences from the navigation rail.
   - **Expected:** Each view opens in the main canvas; the selected rail item is visibly active; navigation does not reload the whole page or produce a console error.
3. Reload the browser while a non-sensitive file is selected.
   - **Expected:** The application restores a valid workspace view and selected path; it does not restore an invalid or out-of-workspace path.

## WEB-02 — Explorer visibility and persistence

1. Open Data Explorer and collapse its sidebar using the sidebar toggle.
   - **Expected:** The sidebar hides and the main canvas expands to use the released width.
2. Toggle Data Explorer from the navigation rail.
   - **Expected:** The Data Explorer sidebar opens/closes as designed; repeated clicks do not navigate away unexpectedly.
3. Repeat collapse/expand for Data, Specs, Assets, and Chat Explorer. Reload after setting a different visibility state for each.
   - **Expected:** Each explorer restores its own saved visibility state; one explorer's state does not overwrite another's.
4. Expand and collapse nested Data folders, then reload.
   - **Expected:** The saved tree expansion state is restored and the active path remains usable.

## WEB-03 — Data browsing and file editing

1. Expand nested folders and open a valid JSON file.
   - **Expected:** The selected file is highlighted, the tab identifies the file and containing folder, and the editor displays formatted JSON.
2. Edit a value, save with the Save button, then reload the file.
   - **Expected:** Save feedback appears and the new value remains. If external file refresh is supported, a clean editor reflects a disk change without losing local edits.
3. Make an invalid JSON edit and choose Validate.
   - **Expected:** Validation reports a parse/schema error with useful feedback; it does not silently save invalid content.
4. Open another file in the same explorer tab, pin a file tab, and open a third file.
   - **Expected:** Unpinned tabs are reused; pinned tabs remain open; the active file and tab title stay in sync.
5. Use the editor's copy path, open-in-editor, and supported toolbar actions.
   - **Expected:** The copied path is correct, external editor action targets the selected file, and unavailable actions are disabled or give clear feedback.

## WEB-04 — Remote comparison and context panel

1. Open a mapped JSON file with a reachable remote mapping.
   - **Expected:** Local, Remote, and Compare modes are available; Local is editable, Remote is read-only, and Compare displays local/remote differences.
2. Switch comparison between side-by-side and unified modes and navigate between differences.
   - **Expected:** Both layouts show the same changes; previous/next difference controls move to the right locations.
3. Apply a remote line or hunk to the local side, then save.
   - **Expected:** Only the local file changes before Save; save feedback confirms the update.
4. Resize and hide/show the right context panel, then reload.
   - **Expected:** The selected file remains usable, the panel width is restored, and the panel remains docked to the right.
5. Repeat with a missing/unavailable remote service.
   - **Expected:** The UI distinguishes unavailable remote state from “not found” and keeps local browsing/editing available.

## WEB-05 — Specs and test results

1. Open a valid API spec and a valid page spec.
   - **Expected:** JSON is readable/editable and the detail view exposes the applicable Test, Validate, Save, Last Run, and cURL actions.
2. Run Validate on a valid spec, then introduce malformed JSON and validate again.
   - **Expected:** The valid spec passes; malformed content produces a clear error and does not corrupt the file.
3. Run a safe API spec and inspect Last Run.
   - **Expected:** A result state (Passed/Failed) is shown with formatted validations and useful command/error details.
4. Run a safe page spec, then run the containing folder.
   - **Expected:** Page test results render; folder totals and per-spec states refresh after completion.
5. Open cURL and generate a command for the API spec.
   - **Expected:** Required values are resolved or requested; the generated command can be copied and includes the intended method/URL without exposing secrets in the page.

## WEB-06 — Assets

1. Open an SVG/PNG/JPEG/WebP image asset.
   - **Expected:** A preview appears, and opening its source uses the correct asset path.
2. Open and edit a text asset, save it, and reload.
   - **Expected:** The saved content persists and success/error feedback is visible.
3. Open the asset's Uncommitted Changes context when modified.
   - **Expected:** The diff corresponds to that asset; unrelated files are not included in its file-specific action.

## WEB-07 — Copilot streaming and progress

1. Configure a responsive Copilot endpoint and select a new chat. Submit `What does the workspace contain` in Plan mode.
   - **Expected:** The user message appears immediately. A visible status indicator appears while the request runs. Response text arrives incrementally (text or code chunks) instead of appearing only after a long blank wait. The final response and action summary appear once.
2. Submit `How many files are there` in a separate turn.
   - **Expected:** The assistant uses workspace file-listing capability and gives a count with a clear scope (which folders/file types were counted); tool status changes from in progress to completed or failed.
3. Send a request that requires an image search only if that capability is configured.
   - **Expected:** The status label/icon identifies the current step and changes as work progresses; final output remains readable.
4. While a response is streaming, scroll up, then return near the bottom.
   - **Expected:** New output follows the bottom if the user was already at the end; deliberate scrolling up is not forcibly pulled back down.

## WEB-08 — Copilot request cancellation and recovery

1. Start a request that takes long enough to expose the Stop response control. Click it.
   - **Expected:** The request stops, the pending state clears, the composer becomes usable, and the user sees a canceled result instead of a stale “previous request was interrupted” placeholder.
2. Send a new short Plan-mode request immediately.
   - **Expected:** The next request completes normally; the canceled request does not block sending, switching chats, or starting a new chat.
3. Reload during a deliberately pending request, then reopen Copilot.
   - **Expected:** No forever-pending assistant bubble remains. Any partial text is preserved or clearly marked as canceled/failed; the composer remains usable.
4. Trigger an endpoint error (for example, stop the test endpoint or use a temporary invalid URL), then restore it and retry.
   - **Expected:** The failure is displayed as a recoverable error; after restoration, a new request succeeds without page reload.

## WEB-09 — Copilot chat history

1. Create a new chat, send one message, and wait for its response. Create a second chat and send a different message.
   - **Expected:** Both chats appear in Chat Explorer with useful titles and dates; the selected conversation's messages are shown.
2. Switch between the chats, rename a title if supported, then reload the page.
   - **Expected:** The correct messages and titles are restored for each chat and the active chat is selected.
3. Inspect the workspace's `.ai/chats` records in the disposable workspace.
   - **Expected:** Stored chat records contain the title, date/timestamps, ordered messages, and reported token usage/cost metadata where supplied by the endpoint. Missing usage is handled without breaking history.
4. Clear one chat and verify the other.
   - **Expected:** Only the selected chat is cleared; the other chat remains intact. Clear/new/switch controls are disabled or rejected while a request is active.

## WEB-10 — Copilot Plan and Execute behavior

1. In Plan mode, ask for a read-only summary of a known file.
   - **Expected:** The assistant responds without changing files or performing remote/test/script actions; plan steps and tool statuses are understandable.
2. In Plan mode, request a change to an existing JSON file.
   - **Expected:** The assistant returns a plan and does not modify the file. If offered, Run this plan changes to Execute and starts only the stated first sub-task.
3. In Execute mode, use a disposable existing JSON file and request a small valid change. Observe the request without relying on a browser confirmation dialog.
   - **Expected:** The request runs in Execute mode; supported changes are schema-validated and appear in the review tray with Keep/Undo. The action list reports its actual result.
4. Undo the change, then repeat and choose Keep.
   - **Expected:** Undo restores the original only if the file still matches Copilot's resulting contents; Keep dismisses Undo and retains the edit.
5. Ask for an unsupported path or invalid schema change.
   - **Expected:** The operation is rejected with an actionable error; no file outside allowed workspace paths or invalid JSON is written.
6. Request more work than the configured action/round limit.
   - **Expected:** Execution stops at its limit and explains any remaining steps instead of continuing unbounded.

## WEB-11 — Copilot attachments and prompt navigation

1. Attach a small text file from an allowed workspace folder and send a question about its contents.
   - **Expected:** The attachment chip and sent attachment are visible; the response can use its text.
2. Attach a small screenshot when the endpoint supports image input.
   - **Expected:** A thumbnail is shown and the request includes the image; an unsupported model produces a clear error.
3. Try an unsupported file type, a file over the per-item limit, and more than the attachment-count limit.
   - **Expected:** Unsupported/oversized/excess files are rejected with clear feedback and are not silently sent.
4. Send several messages and click each prompt dot.
   - **Expected:** Each dot identifies its prompt; selecting one scrolls to that user message and the active dot tracks the visible prompt.
5. Open Copilot Chat from a file/folder context panel and send a question.
   - **Expected:** The selected item appears as context/attachment, and the conversation is shared with the full Copilot view.

## WEB-12 — Terminal and pane layout

1. Open Terminal and run a harmless command, such as `oa --help`.
   - **Expected:** Output and exit code are visible; the UI remains responsive while it runs.
2. Try a known invalid command.
   - **Expected:** Error output and nonzero status are shown without freezing the pane.
3. Move Copilot and Terminal through Left, Middle, Right, and Bottom positions; share a pane between both tools.
   - **Expected:** Each tool appears in the selected location, pane tabs switch correctly, the main view behaves as documented, and resizing does not hide controls.
4. Reload after choosing pane positions and widths.
   - **Expected:** Saved pane positions and widths are restored.

## WEB-13 — Monitor and logs

1. Open Monitor with no active monitor.
   - **Expected:** Empty/not-running state is clear and does not show stale tasks as active.
2. If the disposable workspace has a safe mapped folder, start or observe a scan and refresh the dashboard.
   - **Expected:** Running state, last/next scan, queue counts, and conflicts update; failed/unavailable service state is explicit.
3. Open a conflict or queued item and follow its file link. Search Logs using an operation/date filter.
   - **Expected:** The file/path and event details correspond to the selected item and filters; navigation remains within the workspace.
4. Exercise Approve/Flush only with disposable mappings and after reviewing each target.
   - **Expected:** Feedback lists success or failure and the queue refreshes to reflect the outcome.

## WEB-14 — Git review actions

1. Open the modified test file's Uncommitted Changes context.
   - **Expected:** The diff shows the intended file and change; branch and changed/staged counts are current.
2. Stage and unstage the test file, then inspect the diff/status again.
   - **Expected:** Counts and staged/unstaged state update correctly.
3. Commit only the disposable test file with a descriptive message.
   - **Expected:** The commit result is shown; the file disappears from the changed list; unrelated changes are not committed.
4. If testing revert, modify a disposable file first and verify the confirmation names the scope before proceeding.
   - **Expected:** Only the intended working-tree changes are reverted; staged/unrelated files are not silently altered.

## WEB-15 — Keyboard, responsive layout, and accessibility

1. Navigate the rail, explorers, tabs, controls, and dialogs using Tab/Shift+Tab, Enter, Space, and Escape.
   - **Expected:** Focus is visible; actions work without a mouse; focus is not trapped after a dialog closes.
2. Use Ctrl/Cmd+S, Ctrl/Cmd+Enter, Ctrl/Cmd+L, Alt+Up/Down, and Ctrl/Cmd+P in the relevant editor/composer/terminal.
   - **Expected:** Each shortcut acts only in its intended focused view and does not submit a different form accidentally.
3. Resize the browser to a narrow/mobile width and use Data, file context, and Copilot Chat.
   - **Expected:** Panes stack or adapt as designed; composer, send/stop controls, and navigation remain reachable without horizontal page overflow.
4. Inspect screen reader labels for icon-only navigation, close, send, stop, and prompt-dot controls.
   - **Expected:** Controls expose names/roles and current state; decorative icons are not announced as duplicate text.

## WEB-16 — Error handling and browser health

1. With the app loaded, review Console and Network for failed app assets or unhandled errors.
   - **Expected:** No uncaught exceptions, failed required requests, repeated reconnect loops, or invalid-icon errors occur during the other cases.
2. Cause a recoverable API failure (invalid file path, unavailable remote service, or endpoint failure).
   - **Expected:** The affected view reports a useful error, the app remains navigable, and retry after restoring service works.
3. Try a path traversal URL or a path outside the workspace using a disposable browser session.
   - **Expected:** The server rejects the request; no outside file contents are returned.
4. Leave the app idle, then use navigation, open a file, and send a new message.
   - **Expected:** Controls remain responsive; no stale progress state blocks further work.

## Release exit criteria

- All non-blocked cases pass in the supported browser(s).
- Any failure affecting data safety, workspace boundary enforcement, chat request recovery, or saved state blocks release until fixed or explicitly accepted by the release owner.
- Record blocked cases with the missing dependency or environment and rerun them before release when available.
- Attach screenshots/log excerpts for failures, with credentials and sensitive workspace data removed.
