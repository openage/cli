# OA CLI and Web Use-Case Manual

This manual is organized around common tasks in the terminal and the OA web workspace. Replace example paths with files from your workspace. Output varies by command and configuration; the examples below describe the expected result, not a byte-for-byte transcript.

## Before using the web workspace

From the workspace root, start the local server:

```bash
oa serve
```

**Expected in the terminal:** `Server running at http://localhost:<port>`. Leave this process running and open that URL in a browser. The port comes from the workspace settings.

The workflows below use the browser's Data Explorer, Specs Explorer, Context and Config views, Monitor view, Copilot, and Terminal. Copilot and Terminal can be docked in different panes.

## Use case 1: Confirm the active account and workspace

Use this before running a command against a remote service or editing a file.

### Terminal

1. **Initialize authentication if needed.**

   ```bash
   oa login
   ```

   **Expected:** The CLI reuses or establishes the session and prompts for any required sign-in or activation steps. Continue after initialization completes.

2. **Inspect the active context.**

   ```bash
   oa context
   ```

   **Expected:** A context summary shows session, environment, tenant, organization, application, user, and role information where available. Treat this output as sensitive; it can include a session token.

### Web

1. **Open the local workspace and select Context.**

   **Expected:** The Context view shows session expiry and remaining time, workspace environment, tenant, organization, application, user name, and role.

2. **Check the application and environment before proceeding.**

   **Expected:** The displayed values match the workspace and account you intend to use. Do not copy or share the session token.

## Use case 2: Change a workspace setting

Use this to adjust a persistent setting such as log verbosity. Sensitive values are only encrypted when you explicitly choose encryption.

### Terminal

1. **Read the current setting.**

   ```bash
   oa config logger.level
   ```

   **Expected:** The terminal displays the setting name and its current value.

2. **Set the value.**

   ```bash
   oa config logger.level debug
   ```

   **Expected:** The terminal displays the updated key/value. Debug logging applies to later commands.

3. **Verify the saved value.**

   ```bash
   oa config logger.level
   ```

   **Expected:** The value is `debug`. Use `oa config --help` for other options.

### Web

1. **Open Config and locate `logger.level`.**

   **Expected:** Settings appear grouped by category. The current value is shown beside its key.

2. **Select the value, enter `debug`, and choose Save.**

   **Expected:** The settings view refreshes and shows the new value. For a sensitive setting, select **Encrypt** before saving if it should be encrypted.

3. **To add a setting instead, choose Add Setting.**

   Enter the key and value in the prompts.

   **Expected:** The new setting appears in its group after the view refreshes. Add Setting does not encrypt the value; to encrypt a new sensitive setting, add it, edit its value, select **Encrypt**, and save. Removing a setting requires confirmation.

## Use case 3: Pull, edit, validate, and push one JSON resource

This workflow updates one mapped resource. Pulling replaces the local file; pushing sends the complete local JSON resource, not just changed lines.

### Terminal

1. **Check the file's remote mapping.**

   ```bash
   oa remote ./data/system/navs/docs/home.json
   ```

   **Expected:** The terminal displays the mapped service, collection, query, and resource ID. If no correct mapping exists, create one before syncing:

   ```bash
   oa remote ./data/system/navs/docs/home.json https://system/navs/home?application-code=docs
   ```

   **Expected after mapping:** The remote details show the configured service, collection, query, and resource ID.

2. **Pull the remote version.**

   ```bash
   oa pull system/navs/docs/home.json
   ```

   **Expected:** The local JSON file is updated and its remote metadata records the mapping and pull baseline. A successful pull may not print a success table; check the file and command errors.

3. **Edit and save the local JSON file** in your editor.

   **Expected:** Your change is present in the local file. Keep the JSON valid and confirm that this is the intended resource before publishing.

4. **Validate the file against its mapped schema.**

   ```bash
   oa validate --file data/system/navs/docs/home.json
   ```

   **Expected on success:** The terminal reports `Passed: 1`, `Failed: 0`, and a result stating that the file matches the schema. If validation fails, review the property errors and correct the file before pushing.

5. **Push the complete local file.**

   ```bash
   oa push system/navs/docs/home.json
   ```

   **Expected:** The remote resource is updated and local metadata records the push. The command may be quiet on success. A schema failure or remote error is logged; check `.logs/` and confirm the mapping if the update did not complete.

### Web

1. **Open Data Explorer and browse to the mapped JSON file.**

   **Expected:** The file tab shows the filename on its first row and the containing folder on its second; hover to see the full path. The file context panel appears to the right of the editor on wider screens. Remote mapping and synchronization details are available in its tabs. If the remote service is unavailable, its state may show as unavailable rather than absent.

2. **Choose Local, Remote, or Compare.**

   **Expected:** Local is selected by default and shows the editable local file; Remote shows the read-only remote version and disables Save; Compare shows both versions. Your selection is saved in `ux.file.viewMode`. In Compare, switch between side-by-side and unified layout when useful.

3. **Resize the file context panel if needed.**

   Drag the vertical divider between the editor and panel. For keyboard access, focus the divider and press Left or Right; hold Shift for a larger adjustment. On narrow screens the panel moves below the editor and the divider is hidden.

   **Expected:** The panel resizes without changing the file contents, and its width is saved in `ux.file.sidebarWidth`.

4. **Review the differences before editing.**

   In Compare mode, use the difference controls to move between changes. You can edit the local pane directly, or apply a remote line or hunk to the local version.

   **Expected:** The comparison updates to reflect your local edits. Applying a remote line or hunk reports that the change is local and still needs saving.

5. **Choose Save.**

   **Expected:** The status reads `Local file saved.` The local file is now updated; the remote version is not yet changed.

6. **Choose Push full local file and confirm.**

   **Expected:** The status reads `Full local file pushed.` The Logs tab records the result. Push validates the file before sending; if validation or the request fails, review the error in the Logs tab.

7. **If you instead choose Pull full remote file, read the confirmation carefully.**

   **Expected:** After confirmation, the local file is replaced by the complete remote file and the status reads `Remote file pulled; merge base saved.` Use the comparison and line/hunk actions when you need to preserve local edits.

## Use case 4: Run an API or page test and inspect the result

### Terminal

1. **Choose a test specification.** API specs describe a request and validations; page specs point to a navigation JSON file. For page tests, install Chromium once if it is not already available:

   ```bash
   npx playwright install chromium
   ```

   **Expected:** Playwright reports that Chromium is installed.

2. **Run one specification or a folder.**

   ```bash
   oa test specs/directory/sessions/create.json
   oa test specs/pages/identity/auth.login.json
   ```

   For a folder, pass its path instead, such as `oa test specs/pages`.

   **Expected:** The terminal prints a summary for each specification with passed, failed, and unknown counts, followed by a validation result table. A passing example looks like:

   ```text
   Specification: Get Session
   Passed: 2
   Failed: 0
   Unknown: 0
   Result | Field  | Actual | Expected
   PASS   | status | 200    | 200
   ```

   The names and rows depend on the spec. A failed validation is shown as `FAIL`; review its actual and expected values. Add `--show-response` to inspect API response details.

3. **For a local page test that should not initialize remote application/authentication context, use `--local`.**

   ```bash
   oa test --local ./specs/pages/identity/auth.login.json
   ```

   **Expected:** The page metadata, route, rendered content, browser errors, and configured assertions are reported in the validation results.

### Web

1. **Open Specs Explorer and select a spec file.**

   **Expected:** The JSON appears in the syntax-highlighted editor. The detail view provides **Test**, **Validate**, **Save**, **Last run**, and **cURL** controls as applicable.

2. **If you edited the specification, choose Save first.**

   **Expected:** The edited JSON is written to the workspace. Correct invalid JSON before attempting to run it.

3. **Choose Test.**

   **Expected:** The Last run result shows **Passed** or **Failed**, the command that ran, and formatted validation results. Response details appear when the runner returns them; errors are shown in the result panel.

4. **To run a folder, select the folder and choose its Test folder action.**

   **Expected:** Feedback reports `Testing <n> specifications…` and then `Tested <n> specifications.` The folder summary refreshes with passing, failed, and not-yet-run counts.

5. **To reproduce an API request outside the test runner, open the cURL tab and choose Generate cURL.**

   **Expected:** A resolved shell command appears and Copy cURL becomes available. If required values are missing, the UI asks for them before generating the command.

## Use case 5: Monitor a folder and review conflicts or queued work

Use this for ongoing synchronization of mapped JSON files. The first scan runs immediately. If a file has no saved baseline, the remote file becomes the initial baseline and can replace the local file; review the target folder before starting.

### Terminal

1. **Start the web workspace in one terminal** if you also want to review the monitor dashboard:

   ```bash
   oa serve
   ```

   **Expected:** The terminal reports the local URL and remains running.

2. **Start monitoring the mapped folder in another terminal.**

   ```bash
   oa monit data/system/applications
   ```

   **Expected:** The initial scan begins immediately and the command stays active. Remote-only changes can be pulled; local-only changes are schema-validated and queued for full-file push. Divergent edits are recorded as conflicts and left untouched. With no change to process, there may be no new activity to report.

3. **Approve a new local file only after checking its proposed remote mapping.**

   ```bash
   oa monit data/system/applications --approve data/system/applications/new.json
   ```

   **Expected:** If the schema and remote operation succeed, the new resource is created and its mapping is saved. The monitor records blocked or failed actions in `.logs/`; it does not automatically publish a new file without approval.

### Web

1. **Select Monitor from the activity bar.**

   **Expected:** The dashboard shows whether monitoring is running, the monitored folder, queued task counts, the last scan, the next scheduled run, and unresolved conflicts. Choose Refresh or enable Auto refresh to update the view.

2. **Expand a queue item to review its summary and suggested remote mapping.**

   **Expected:** The task type, status, timestamp, file link, and mapping/action details are visible. A new file says that no remote write occurs until it is approved.

3. **For a conflict, open its file from the Conflicts list and compare Local with Remote.**

   **Expected:** The file comparison opens with the conflict details available in metadata. Review both versions and choose which edits to keep before saving or syncing; the monitor itself does not merge them.

4. **For a reviewed new file, choose Approve and push full file.**

   **Expected:** The UI reports the operation result and refreshes the queue. **Flush queue** is broader: after confirmation it approves all awaiting new-file tasks and processes queued full-file pushes. Use it only after reviewing every ready task.

5. **Choose View logs to investigate blocked or failed actions.**

   **Expected:** The Logs view lets you search monitor events by date, file, operation, error type, and message.

## Use case 6: Review and commit local changes

Git commits record workspace changes in the local repository. A Git commit does not push a resource to its remote service.

### Terminal

1. **Review changed files and inspect the target diff.**

   ```bash
   git status --short
   git diff -- data/system/navs/docs/home.json
   ```

   **Expected:** `git status` lists changed or untracked files; `git diff` shows the edits. Confirm that only intended changes will be committed.

2. **Stage and commit the reviewed file.**

   ```bash
   git add data/system/navs/docs/home.json
   git commit -m "Update docs home page"
   ```

   **Expected:** Git reports the new commit and changed-file summary. A later `git status --short` should no longer list that committed change.

### Web

1. **Select the changed file and open Uncommitted Changes.**

   **Expected:** The detail panel shows the file diff and a commit-message field.

2. **Enter a message and choose Commit This File.**

   **Expected:** The UI shows `Committing this file...`, then the Git result. The status bar refreshes its changed-file count.

3. **For repository-wide operations, open Git Controls from the status bar.**

   Review the branch and changed/staged counts before using Stage All, Unstage All, Revert Working, or Commit. **Revert Working** asks for confirmation and discards all unstaged working-tree changes.

   **Expected:** Git Controls shows the current branch and changed/staged totals. After an action, its feedback reports the Git result and the status bar refreshes.

## Use case 7: Run a repeatable script

Use a JSON script when the same sequence of CLI operations needs to be repeated.

### Terminal

1. **Create or review the script file**, for example `scripts/bulk.json`, and confirm every source and target. Pay particular attention to any `push` step. A minimal read-only example is:

   ```json
   {
     "items": [
       {
         "name": "Pull applications",
         "type": "pull",
         "config": {
           "remote": "search://system/applications"
         }
       }
     ]
   }
   ```

   **Expected:** The file contains an `items` array of command types and their configurations. Items marked `disabled` will be skipped.

2. **Run the script.**

   ```bash
   oa script scripts/bulk.json
   ```

   **Expected:** The terminal displays `Processing Commands` progress and the current command name. The progress advances as steps complete; errors identify a failed operation or missing handler.

### Web

1. **Open Terminal**, enter the same command, and choose Run (or press Ctrl+Enter):

   ```bash
   oa script scripts/bulk.json
   ```

   **Expected:** The terminal shows the command, its output or error, and an exit code. Successful steps produce the same results as running the script in a terminal; inspect any error output before repeating the workflow.

2. **Choose the Terminal pane position from its Pane selector.**

   Select **Left**, **Middle**, **Right**, or **Bottom** with the pane icons. Left replaces Explorer content while keeping the activity rail; Middle uses the main pane as a terminal workspace while it is open; Right and Bottom dock the full terminal beside or beneath the main view. The current position is saved as `ux.terminal.position`.

   **Expected:** The terminal moves to the selected pane. If it is on the right, the command output also appears in the center; choose **Return to workspace** to reveal the previous view. If Copilot shares the same Left, Right, or Bottom pane, use the pane tabs to switch tools.

3. **Resize the right pane if needed.**

   Drag the divider between the main view and the right pane. The width is saved as `ux.layout.rightPaneWidth`.

   **Expected:** The right pane resizes within the available workspace width and keeps that width after reload.

## Use case 8: Ask Copilot to perform a workspace task

Copilot can use bounded workspace tools for common tasks from this manual. Actions run automatically without a separate confirmation; check the target and scope before sending a request. For example, a push sends the complete JSON file and a Git commit records a local change.

### Configure Copilot

#### Terminal

1. **Set the API endpoint and format.**

   ```bash
   oa config ai.endpoint http://localhost:20128/v1
   oa config ai.type openai-compatible
   ```

   **Expected:** The CLI stores the endpoint and type in `.oa/settings/`. Copilot initializes these defaults automatically if they are missing.

2. **If your endpoint requires a token, store it encrypted.**

   ```bash
   oa config ai.token "your-token" --encrypt
   ```

   **Expected:** The setting is saved in encrypted form using the workspace key. Leave it empty only if the endpoint permits unauthenticated requests.

   If an interactive `oa copilot` request receives HTTP 401 or 403, Copilot asks for the endpoint, API type, optional model ID, and token, saves the entered token encrypted, then retries once. A one-shot command without an interactive terminal reports the error and requires configuration through `oa config`.

3. **If model discovery is unavailable, specify a model ID.**

   ```bash
   oa config ai.model your-model-id
   ```

   **Expected:** Copilot uses this ID instead of requesting the first model from `/models`.

#### Web

1. **Start `oa serve` and open its local URL.**

   **Expected:** The workspace loads and the AI endpoint/type defaults are present in Config.

2. **Open Preferences → Configuration and find the AI settings, or choose Configure AI in the Copilot view.**

   **Expected:** `ai.endpoint` shows `http://localhost:20128/v1`, `ai.type` shows `openai-compatible`, and `ai.token` is empty unless configured.

3. **For a protected endpoint, edit `ai.token` and select Encrypt, or enter the token in Configure AI.**

   **Expected:** Config shows the value as masked. The Copilot status panel indicates only whether a token is configured; it never displays the token itself.

### Use Copilot in the terminal

1. **Start an interactive session.**

   ```bash
   oa copilot
   ```

   **Expected:** The CLI displays the Copilot prompt without requiring application sign-in for local tasks. A remote sync or API test initializes the application/authentication context when needed. The endpoint must provide a model through `/models`, unless `ai.model` is set.

2. **Ask for one specific task.**

   ```text
   Validate data/system/navs/home.json and summarize any schema errors.
   ```

   **Expected:** The CLI reports each tool it ran and whether it completed, followed by the assistant's summary. Validation errors are reported without writing the file.

3. **Continue the conversation or exit.**

   Type another request, or enter `exit` or `quit`.

   **Expected:** The session retains recent chat context until exit. A one-shot request can be sent as `oa copilot "Show the current Git status"`; the command prints one response and returns.

### Use Copilot in the Web workspace

1. **Choose where to chat.** For the full Copilot workspace, open a file in Data, Specs, or Assets before choosing Copilot from the activity bar. To stay in the file view, select **Chat** in the right-side file-context panel (below the editor on narrow screens).

   **Expected:** File tabs show the filename and containing folder on two rows, with the full path available on hover. The Chat tab is selected by default, shows the open file path, and shares its conversation with the main Copilot view. Enter a message and select **Send**; file-specific prompt suggestions remain available in the main Copilot view.

2. **For the full Copilot workspace, choose Left, Middle, Right, or Bottom from the Chat pane icons.**

   **Expected:** The selected position is saved as `ux.copilot.position`. Middle shows the full chat in the main pane. Left, Right, and Bottom dock the composer in the selected pane while keeping conversation and results in the main pane. Left replaces Explorer content but keeps the navigation rail visible.

3. **Optionally attach files, then enter a request and select Send.** Choose **Attach from computer** for local text files or **Attach workspace files** to browse supported files under `data/`, `specs/`, `scripts/`, or `assets/`. Select a listed attachment's remove button before sending to detach it.

   Up to five files can be attached per message, with a 100 KB per-file limit and 250 KB total. Supported types include JSON, Markdown, plain text, and common source/configuration files.

   For example:

   ```text
   Run the test in specs/directory/sessions/create.json and explain any failures.
   ```

   **Expected:** Each attachment is listed in the composer and then shown with your sent prompt. Your prompt appears in a compact chat bubble and an in-progress indicator appears while Copilot works. The final response renders formatted text, lists, clickable links that open in a new tab, and code blocks; any completed or failed workspace actions appear beneath the response. A vertical row of prompt dots marks user messages; click a dot to scroll to that prompt, and the dot nearest the current view is highlighted.

4. **Review the action and response before continuing.**

   Examples include validating a JSON file, saving a schema-valid JSON object, running a test or an existing script containing only mapped single-file pull/push steps, pulling/pushing a mapped resource, or reviewing/committing one file.

   **Expected:** Tool errors are shown as failures. Writes are schema-validated and restricted to existing JSON files under `data/`; remote operations use an existing mapping or a valid explicit target. Copilot does not run arbitrary shell commands. Chat and attached file contents are sent to the configured endpoint and saved in this browser's chat history, so use a trusted endpoint and do not attach sensitive data.

   If Copilot and Terminal share the same **Left**, **Right**, or **Bottom** pane, use its tabs to switch between their controls. The main pane retains Copilot's conversation and results.

5. **Use AI settings to update endpoint details, or Workspace config for other settings.**

   **Expected:** Config opens in the workspace view. The current conversation is saved automatically in this browser, scoped to the workspace origin, environment, tenant, and application.

6. **Resume or start a conversation.** Reopen Copilot to restore the active chat, including its recent messages and saved file context. Use the saved-chat selector to switch to another conversation, or choose **New chat** to create a separate conversation. Choose **Clear** to empty the active conversation.

   **Expected:** Switching chats restores that conversation and its file context; the next request can continue from its recent history. A new chat starts with no messages and keeps the current file context, if one is open. Chats are stored only in this browser profile and are not synchronized to other devices. Browser storage errors appear in the Copilot view.
