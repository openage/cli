# Copilot

OA Copilot provides an AI chat for common CLI and Web workspace tasks. It uses an OpenAI-compatible Chat Completions endpoint and a fixed set of workspace-aware tools; it does not offer arbitrary shell execution.

## Configuration

Copilot initializes these settings:

| Setting | Default | Purpose |
| --- | --- | --- |
| `ai.endpoint` | `http://localhost:20128/v1` | OpenAI-compatible API base URL |
| `ai.type` | `openai-compatible` | Supported API format |
| `ai.token` | Empty | Bearer token when required by the endpoint |
| `ai.model` | Unset | Optional model ID; otherwise the first ID from `/models` is used |

If an endpoint rejects a request because authentication is missing or invalid, the interactive CLI prompts for the endpoint, supported API type, optional model ID, and token, then saves the settings and retries. Tokens entered in that prompt are encrypted automatically. You can also set a token directly from the terminal:

```bash
oa config ai.token "your-token" --encrypt
```

In the Web Config view, edit `ai.token`, enter the value, select **Encrypt**, and save. Some local endpoints allow unauthenticated access; others require a token. The endpoint must be an HTTP or HTTPS base URL without embedded credentials, query, or fragment.

## CLI use

Start a conversational session:

```bash
oa copilot
```

Send a one-shot request:

```bash
oa copilot --mode plan "Push data/system/navs/identity/home.json"
oa copilot --mode execute "Push data/system/navs/identity/home.json"
```

Copilot starts in **Plan** mode unless a mode was saved previously. In an interactive session, use `/mode plan` or `/mode execute` to switch; the choice is saved as `ai.mode` and shared with the Web workspace. The `--mode` flag selects the mode for one one-shot invocation.

Plan mode performs read-only inspection and returns the intent, targets, preconditions, exact numbered tool calls, estimated rounds, and clarifications. It never runs write, remote, test, or script actions. A plan ends with “Switch to Execute mode to run this plan.” In the Web view, **Run this plan** switches modes and offers the first sub-task for execution.

Execute mode performs bounded tool calls within the existing six-round limit. Choosing Execute authorizes supported write, remote, test, and script actions for that request without an additional confirmation dialog. Workspace path, schema, mapping, and action limits still apply. Local Copilot tasks do not require application sign-in. Remote sync initializes the configured application/authentication context when needed; API tests use the CLI test runner's normal initialization. The interactive session ends with `exit` or `quit`.

## Web use

1. Start the server with `oa serve`.
2. Optionally select a file or folder in Data, Specs, or Assets before choosing **Copilot** from the activity bar.
3. When a file is open, the composer shows its path and offers file-specific prompts. For example, data JSON suggests schema validation, while a test spec suggests running or reviewing the test. Selecting a suggestion fills the composer but does not send it.
4. In the right-side context panel (below the editor on narrow screens), **Chat** is selected by default when a file or folder opens. Its attachment chip shows the current item and path. Enter a message and select the up-arrow **Send** button, or press **Ctrl/Cmd+Enter**, to ask about it without leaving the workspace view. The conversation is shared with the main Copilot view, and the open item is included as context. The sidebar composer starts four lines tall; its action row contains the **+** attachment menu, the **Skills** picker, the Plan/Execute dropdown, and Send. Type `/` at the start of a message to search available folder skills.
5. Choose **Plan** or **Execute** from the mode dropdown in the composer action row. The initial mode is Plan; changing it saves `ai.mode`, shared with the terminal. In Plan mode, submit a request to receive a structured plan without write or remote actions. Select **Run this plan** to switch to Execute and submit its first sub-task. Choosing Execute authorizes supported actions for the request; the response and action summary show what ran. When supported local files change, a review tray above the message input offers **Keep** and **Undo**.
6. Use the pane icons to choose **Left**, **Middle**, **Right**, or **Bottom**.
7. Choose **AI settings** to enter or update endpoint details. Tokens are encrypted when saved; **Workspace config** remains available for other settings.

Choose **+** to open attachment options. Paste or drag supported files and screenshots into the drop zone, upload text files or PNG/JPEG/WebP images from the local machine, select text files under `data/`, `specs/`, `scripts/`, or `assets/`, or add an HTTP(S) web link. Screenshots are compressed to JPEG and shown as thumbnails. A web link is attached as a URL reference; the page contents are not downloaded. Up to five attachments can be included per message, with a 100 KB per-item limit and 250 KB total. Use the remove button on an attachment chip before sending to detach it. Screenshot prompts require an image-capable model at the configured OpenAI-compatible endpoint.

The conversation uses compact, left-aligned messages with an initials avatar and no visible role/name heading, alongside formatted Copilot responses. Attached web links and Markdown/plain-text HTTP(S) links open in a new tab. Workspace paths under `data/`, `specs/`, and `assets/` open the matching explorer; `scripts/` paths open through the workspace's file API. Responses also render paragraphs, lists, inline code, and fenced code blocks. A vertical prompt rail marks each user prompt, highlights the prompt nearest the current scroll position, and scrolls to a prompt when selected.

### Folder-specific skills

1. Select a folder in Data, Specs, or Assets and open its **Skills** context tab.
2. Enter a name such as `review-json`, a short description, and the instructions Copilot should follow; choose **Save skill**. The skill is saved in that folder's `index.json` under `.oa/meta/` and is available from its Chat tab and the full Copilot view when that folder or one of its files is open.
3. Open a nested folder to see skills inherited from its parents. Choose **Override** to define a child version with the same name; editing the child copy does not change the parent. Removing a local skill reveals the inherited version again.
4. In Chat, type `/` at the beginning of a message, then filter the list by the skill name or description. Select an option with the mouse or the arrow keys and Enter, add the request, and send. The action-row **Skills** button opens the same list. For example, `/review-json Check this file for missing required properties` sends the selected skill instructions together with the request.

Folder skill instructions are user-authored guidance, not a way to add tools or bypass Plan/Execute restrictions. They are sent to the configured AI endpoint with the message, so use only trusted skill metadata and endpoints.

Web chat sessions are saved in the workspace's `.ai/chats` folder and mirrored in the current browser's local storage, scoped to the workspace origin, environment, tenant, and application. Each chat stores its title, timestamps, ordered messages, and token usage reported by the endpoint. Reopening Copilot restores the active conversation, recent message context, its open workspace context, and sent attachments. Use the saved-chat selector to resume another conversation. **New chat** starts a separate empty conversation and clears inherited file and pending attachment context; workspace context can be inspected again on the next request, and the file or folder Chat panel supplies its currently open item when you send from there. **Clear** empties the active conversation, file context, and pending attachments. Both actions are blocked while a request is running. Attached file contents and chat history are sent to the configured AI endpoint when you send a prompt. Storage failures are shown in the view. Chat files remain local to the workspace and browser profile; do not attach sensitive material to an untrusted endpoint.

After Copilot changes a local JSON file with `save_json_file`, `pull_resource`, or a pull step in an allowed script, a review tray above the message input offers **Keep** and **Undo** for each changed file. **Keep** dismisses its undo option. **Undo** restores the original file only if its current contents still match Copilot's resulting contents; it refuses to overwrite a later edit. Snapshots are kept by the running local server in memory for up to 30 minutes, with a 1 MB per-file and 10 MB total limit. Undo is not available after the server restarts, and does not reverse remote pushes, Git commits, or other remote effects.

The selected chat position is stored in `ux.copilot.position`. In **Left**, **Right**, or **Bottom**, the composer is docked in that pane while conversation results stay in the main pane. Left replaces Explorer content but leaves the navigation rail visible. If Terminal shares the same Left, Right, or Bottom pane, use its tabs to switch tools; drag the divider to resize the right pane.

If a request returns an authentication error, the Web view opens the setup form so you can update the endpoint, type, optional model, and token, then save and retry. The Copilot API accepts same-origin requests addressed to a loopback host, including same-origin requests forwarded through a local development proxy. It does not expose the configured token in the status response.

## Supported tasks and boundaries

Copilot can inspect application context without returning session tokens; list and read files in `data/`, `specs/`, `scripts/`, and `assets/`; read settings with secret values redacted; change only logger and monitor interval settings; validate JSON; write a complete JSON object to an existing `data/` file after schema validation; run a test specification; run an existing script; pull or push one mapped JSON resource; and inspect Git status/diffs or commit one named workspace file.

Pull and push replace or send the complete JSON resource. A file must have an origin mapping, or the request must include a compatible explicit remote URI such as `get:https://service/collection/id`, `create:https://service/collection`, or `update:https://service/collection/id`. JSON writes are limited to existing files under `data/` and are rejected if schema validation fails.

Plan mode blocks write, remote, test, and script tool calls at dispatch even if the model attempts them. Execute mode permits supported actions without a separate confirmation dialog, while retaining workspace/path/schema/mapping restrictions and the six-round or six-action limit. Chat messages and any requested workspace content are sent to the configured AI endpoint; use a trusted endpoint and avoid including sensitive data when the endpoint is not local. Access is limited to the tool set and workspace paths; file contents and tool output are treated as untrusted input. Scripts run by Copilot are restricted to mapped single-file pull/push operations. Copilot does not repeat an identical tool call within a turn. If an Execute turn reaches its six-round or six-action budget, it makes one final request without tools and reports remaining planned steps when available.

## Related features

- [Configuration](./configuration.md)
- [Local web workspace](./local-web-workspace.md)
- [Scripted workflows](./scripted-workflows.md)
- [Schema validation](./schema-validation.md)
