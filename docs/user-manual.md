# OA CLI and Web Use-Case Manual

This manual is organized around common tasks in the terminal and the OA web workspace. Replace example paths with files from your workspace. Output varies by command and configuration; the examples below describe the expected result, not a byte-for-byte transcript.

## Before using the web workspace

For a repeatable pre-release browser verification, use the [Web workspace release test cases](./web-release-test-cases.md).

From the workspace root, start the local server:

```bash
oa serve
```

**Expected in the terminal:** `Server running at http://localhost:<port>`. Leave this process running and open that URL in a browser. The port comes from the workspace settings.

The workflows below use the browser's Data Explorer, Specs Explorer, Context and Config views, Monitor view, Copilot, and Terminal. Copilot and Terminal can be docked in different panes.

Web buttons show their function on hover and include a keyboard shortcut when one is available. Use **Ctrl/Cmd+S** to save the open file, **Ctrl/Cmd+Enter** to send a Copilot message or run a focused Terminal command, **Ctrl/Cmd+L** to clear focused Terminal output, and **Alt+Up**/**Alt+Down** to navigate file differences. Press **Ctrl+P** (Mac: **Cmd+P**) to open Quick Open for fast file navigation; typing a filename fuzzy-searches project files. Prefix a query with **>** for Command Palette mode, **:** to go to a line number, **@** to go to a symbol in the current file, or **#** to search symbols across the workspace.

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

   **Expected:** The file tab shows the filename on its first row and the containing folder on its second; hover to see the full path. The file context panel appears in the full-height right pane. Remote mapping and synchronization details are available in its tabs. If the remote service is unavailable, its state may show as unavailable rather than absent.

2. **Choose Local, Remote, or Compare.**

   **Expected:** Local is selected by default and shows the editable local file; Remote shows the read-only remote version and disables Save; Compare shows both versions. Your selection is saved in `ux.file.viewMode`. In Compare, switch between side-by-side and unified layout when useful.

3. **Use the always-docked file context panel.**

   The panel opens in the full-height right pane. There is no inline placement option; while the file context panel is open, right-pane tabs are hidden.

   **Expected:** The available file context tabs appear in the right pane. Copilot and Terminal remain available from their usual controls.

   For a folder, the same right pane shows folder context tabs (such as Remote metadata and Chat). Use the folder toolbar's sidebar button to hide or restore it.

4. **Resize the right pane if needed.**

   Drag the divider between the main workspace and right pane. For keyboard access, focus the divider and press Left or Right.

   **Expected:** The panel width changes without changing the file contents. Its width is saved in `ux.layout.rightPaneWidth` and restored when the workspace is reopened.

5. **Review the differences before editing.**

   In Compare mode, use the difference controls to move between changes. You can edit the local pane directly, or apply a remote line or hunk to the local version.

   **Expected:** The comparison updates to reflect your local edits. Applying a remote line or hunk reports that the change is local and still needs saving.

6. **Choose Save.**

   **Expected:** The status reads `Local file saved.` The local file is now updated; the remote version is not yet changed.

7. **Choose Push full local file and confirm.**

   **Expected:** The status reads `Full local file pushed.` The Logs tab records the result. Push validates the file before sending; if validation or the request fails, review the error in the Logs tab.

8. **If you instead choose Pull full remote file, read the confirmation carefully.**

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

Copilot can use bounded workspace tools for common tasks from this manual. It starts in **Plan** mode, where it analyzes the task and does not perform write, remote, test, or script actions. **Execute** mode runs bounded actions after confirmation for write, remote, test, or script actions. Both modes use the same workspace path, schema, mapping, redaction, and six-round guardrails.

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

   **Expected:** The CLI announces the active mode (Plan by default) and displays the Copilot prompt without requiring application sign-in for local tasks. A remote sync or API test initializes the application/authentication context when needed. The endpoint must provide a model through `/models`, unless `ai.model` is set.

2. **Ask for one specific task while in Plan mode.**

   ```text
   Validate data/system/navs/home.json and summarize any schema errors.
   ```

   **Expected:** Copilot returns the intent, target paths, relevant preconditions, exact numbered tool calls, estimated rounds, and clarifications. It ends with **Switch to Execute mode to run this plan.** Read-only inspection may run, but write, remote, test, and script actions are blocked.

3. **Switch modes and continue.**

   Enter `/mode execute` to switch to Execute, or `/mode plan` to return to Plan. Execute asks whether write, remote, test, or script actions are allowed for that request before sending it. A declined confirmation leaves mutations blocked. To choose a mode for one command, use `oa copilot --mode plan "Validate data/system/navs/home.json"` or `oa copilot --mode execute "Push data/system/navs/identity/home.json"`.

   **Expected:** Interactive mode changes are saved as `ai.mode` and restored by the next CLI session and Web workspace. The session retains recent chat context until exit. A one-shot command prints one response and returns; when `--mode` is omitted, it uses the saved mode.

4. **Continue the conversation or exit.**

   Type another request, or enter `exit` or `quit`.

   **Expected:** Copilot continues with the current mode. If an Execute turn reaches the six-round tool limit, the final response reports remaining planned steps when available so you can continue with a narrower request.

### Use Copilot in the Web workspace

1. **Choose where to chat.** For the full Copilot workspace, open a file or folder in Data, Specs, or Assets before choosing Copilot from the activity bar. To stay in the file view, select **Chat** in the right-side context panel (below the editor on narrow screens).

   **Expected:** File tabs show the filename and containing folder on two rows, with the full path available on hover. The Chat tab is selected by default and shows the open file or folder as an attachment at the top of the sidebar. It shares its conversation with the main Copilot view. Folder views also have a **Skills** tab for managing folder-scoped Copilot guidance. Enter a message and select **Send**; file-specific prompt suggestions remain available in the main Copilot view.

#### Create and use a folder skill

1. **Select a folder in Data, Specs, or Assets and open its Skills tab.** Enter a name such as `review-json`, a description, and instructions, then choose **Save skill**.

   **Expected:** The skill appears in the folder's Skills list and is saved as `copilot.skills` in that folder's `index.json` under `.oa/meta/`. Folder skills require a name made from letters, numbers, and hyphens, plus a non-empty description and instructions.

2. **Open a nested folder and review its Skills list.** Choose **Override** beside an inherited skill to create a child-specific version. Edit or remove a skill defined in the current folder as needed.

   **Expected:** Parent skills are listed as inherited. A same-name skill saved in the child replaces the parent version only for that child and its descendants. Removing the child override reveals the inherited parent version again.

3. **Open Chat for that folder or choose Copilot from the activity bar.** In the composer, type `/` at the beginning of the message, filter by name or description, and select a skill using the mouse or arrow keys plus Enter. You can also open the action-row **Skills** picker.

   **Expected:** The selected `/skill-name` is inserted at the beginning of the prompt. Add a request after it, for example `/review-json Check this file for missing required properties`, then send. Copilot receives the skill instructions and your request; the existing Plan/Execute approvals and tool restrictions still apply. The selected skill's instructions are included when chat history is sent to the configured endpoint.

2. **For the full Copilot workspace, choose Left, Middle, Right, or Bottom from the Chat pane icons.**

   **Expected:** The selected position is saved as `ux.copilot.position`. Middle shows the full chat in the main pane. Left, Right, and Bottom dock the composer in the selected pane while keeping conversation and results in the main pane. Left replaces Explorer content but keeps the navigation rail visible.

3. **Choose Plan or Execute from the composer’s mode dropdown.** Plan is the default on a fresh workspace. A one-time hint explains that Plan analyzes without executing. Changing the mode saves `ai.mode` and is shared with the terminal.

   **Expected:** Reloading the Web workspace or starting `oa copilot` restores the latest saved mode. The mode is saved as `ai.mode`, alongside the `ai.*` endpoint and model settings.

4. **Optionally attach files, screenshots, or a web link, then enter a request and select the up-arrow Send button.** Choose **+** in the composer action row to open the attachment menu. Paste or drag supported files and screenshots into its drop zone, upload text files or PNG/JPEG/WebP images from the local machine, select supported workspace files under `data/`, `specs/`, `scripts/`, or `assets/`, or choose **Add link from the web** and enter an HTTP(S) URL. Web links are attached as URL references; the page contents are not downloaded. Screenshots are compressed to JPEG and shown as thumbnails. Use the remove button on an attachment chip before sending to detach it.

   Up to five attachments can be included per message, with a 100 KB per-item limit and 250 KB total. Supported text types include JSON, Markdown, plain text, and common source/configuration files. Screenshot prompts require an image-capable model at the configured endpoint.

   For example:

   ```text
   Run the test in specs/directory/sessions/create.json and explain any failures.
   ```

   **Expected:** Each attachment is listed in the composer and then shown with your sent prompt; screenshots display as thumbnails and are sent as visual context. Your prompt appears left-aligned beside an avatar with the current workspace user's initials; role and name headings are not shown. An in-progress indicator appears while Copilot works. In Plan mode, the response is a structured plan with intent, targets, preconditions, exact numbered tool calls, estimated rounds, and clarifications; a **Run this plan** button switches to Execute and submits the plan's first sub-task. In Execute mode, Copilot asks before write or remote actions. Attached web links and links in responses open in a new tab; workspace paths under `data/`, `specs/`, and `assets/` open in their explorer, while `scripts/` paths open through the local file API. Responses render formatted text, lists, and code blocks; completed, blocked, or failed actions appear beneath the response. A vertical row of prompt dots marks user messages; click a dot to scroll to that prompt, and the dot nearest the current view is highlighted.

5. **Review the plan, confirmation, actions, and response before continuing.**

   Examples include validating a JSON file, saving a schema-valid JSON object, running a test or an existing script containing only mapped single-file pull/push steps, pulling/pushing a mapped resource, or reviewing/committing one file.

   **Expected:** Plan mode does not dispatch write, remote, test, or script actions. Execute mode asks for confirmation before write, remote, test, or script actions; declines block them. Writes are schema-validated and restricted to existing JSON files under `data/`; remote operations use an existing mapping or a valid explicit target. Copilot does not run arbitrary shell commands. When a supported action changes a local file (`save_json_file`, `pull_resource`, or a script pull step), the review tray above the message input offers **Keep** and **Undo**. Keep dismisses the undo option; Undo restores the previous contents only if the file still matches Copilot's resulting contents, so a later edit is never overwritten. Snapshots are kept in the running server's memory for up to 30 minutes (1 MB per file and 10 MB total); they are unavailable after server restart. Remote pushes and Git commits cannot be undone here. Chat and attached file contents are sent to the configured endpoint and saved in this browser's chat history, so use a trusted endpoint and do not attach sensitive data.

   If Copilot and Terminal share the same **Left**, **Right**, or **Bottom** pane, use its tabs to switch between their controls. The main pane retains Copilot's conversation and results.

6. **Use AI settings to update endpoint details, or Workspace config for other settings.**

   **Expected:** Config opens in the workspace view. The current conversation is saved automatically in this browser, scoped to the workspace origin, environment, tenant, and application.

7. **Resume, clear, or start a conversation.** Reopen Copilot to restore the active chat, including its recent messages and saved file context. Use the saved-chat selector to switch to another conversation. Choose **Clear** to empty the active conversation, remove its saved file context, and discard pending attachments; choose **New chat** to create a separate conversation with no inherited file or attachment context.

   **Expected:** Switching chats restores that conversation and its file context; the next request can continue from its recent history. A new chat starts with no messages and can inspect the current workspace afresh; sending from a file's Chat panel supplies that currently open file as context. Clear and New chat are unavailable while a response is in progress. Chats are stored only in this browser profile and are not synchronized to other devices. Browser storage errors appear in the Copilot view.
