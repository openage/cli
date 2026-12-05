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
oa copilot "Validate data/system/navs/home.json and explain any errors"
```

Local Copilot tasks do not require application sign-in. A remote sync task initializes the configured application and authentication context when needed; API tests use the CLI test runner's normal initialization. The interactive session ends with `exit` or `quit`. Tool operations and their status are printed before the assistant's response.

## Web use

1. Start the server with `oa serve`.
2. Optionally select a file in Data, Specs, or Assets before choosing **Copilot** from the activity bar.
3. When a file was open, the composer shows its path and offers file-specific prompts. For example, data JSON suggests schema validation, while a test spec suggests running or reviewing the test. Selecting a suggestion fills the composer but does not send it.
4. In the right-side file-context panel (below the editor on narrow screens), **Chat** is selected by default when a file opens. Enter a message and select **Send** to ask about that file without leaving the file view. The conversation is shared with the main Copilot view, and the open file path is included as context.
5. Use the pane icons to choose **Left**, **Middle**, **Right**, or **Bottom**. Enter a request and select **Send**; a working indicator appears while the request runs, then the response and a summary of performed actions appear in the chat.
6. Choose **AI settings** to enter or update endpoint details. Tokens are encrypted when saved; **Workspace config** remains available for other settings.

Use **Attach from computer** or **Attach workspace files** to add supported text files to a prompt. Workspace attachments are selected from `data/`, `specs/`, `scripts/`, or `assets/`. Up to five files can be attached per message, with a 100 KB per-file limit and 250 KB total. The attachment chips appear in the composer and with the sent prompt; use the remove button on a chip before sending to detach it.

The conversation uses compact user-message bubbles and formatted Copilot responses. Responses render paragraphs, lists, clickable Markdown and plain-text HTTP(S) links that open in a new tab, inline code, and fenced code blocks; performed workspace actions appear beneath the response. A vertical prompt rail marks each user prompt, highlights the prompt nearest the current scroll position, and scrolls to a prompt when selected.

Web chat sessions are saved in the current browser's local storage, scoped to the workspace origin, environment, tenant, and application. Reopening Copilot restores the active conversation, recent message context, its open-file context, and sent attachments. Use the saved-chat selector to resume another conversation, **New chat** to start a separate one, or **Clear** to empty the active conversation. Attached file contents and chat history are stored in that browser profile and are sent to the configured AI endpoint when you send a prompt. Browser storage failures are shown in the view. Chat history is not synchronized to other devices; do not attach sensitive material to an untrusted endpoint or use browser persistence for sensitive material.

The selected chat position is stored in `ux.copilot.position`. In **Left**, **Right**, or **Bottom**, the composer is docked in that pane while conversation results stay in the main pane. Left replaces Explorer content but leaves the navigation rail visible. If Terminal shares the same Left, Right, or Bottom pane, use its tabs to switch tools; drag the divider to resize the right pane.

If a request returns an authentication error, the Web view opens the setup form so you can update the endpoint, type, optional model, and token, then save and retry. The Copilot API accepts same-origin requests addressed to a loopback host, including same-origin requests forwarded through a local development proxy. It does not expose the configured token in the status response.

## Supported tasks and boundaries

Copilot can inspect application context without returning session tokens; list and read files in `data/`, `specs/`, `scripts/`, and `assets/`; read settings with secret values redacted; change only logger and monitor interval settings; validate JSON; write a complete JSON object to an existing `data/` file after schema validation; run a test specification; run an existing script; pull or push one mapped JSON resource; and inspect Git status/diffs or commit one named workspace file.

Pull and push replace or send the complete JSON resource. A file must have an origin mapping, or the request must include a compatible explicit remote URI such as `get:https://service/collection/id`, `create:https://service/collection`, or `update:https://service/collection/id`. JSON writes are limited to existing files under `data/` and are rejected if schema validation fails.

Copilot performs tool actions automatically without asking for confirmation. Review the request and proposed target before sending it, especially before pushing, running scripts, or committing. Chat messages and any requested workspace content are sent to the configured AI endpoint; use a trusted endpoint and avoid including sensitive data when the endpoint is not local. Access is limited to the tool set and workspace paths; file contents and tool output are treated as untrusted input. Scripts run by Copilot are restricted to mapped single-file pull/push operations. Copilot does not repeat an identical tool call within a turn. If a turn reaches its six-round or six-action limit, it makes one final request without tools to summarize results already received; that summary cannot start additional actions.

## Related features

- [Configuration](./configuration.md)
- [Local web workspace](./local-web-workspace.md)
- [Scripted workflows](./scripted-workflows.md)
- [Schema validation](./schema-validation.md)
