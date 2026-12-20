# Local web workspace

The local web workspace provides a browser-based view of selected workspace files and related CLI operations.

## Architecture

`oa serve` starts an HTTP server using the configured workspace folder and port. It serves the UI and exposes local APIs for directory/file access, resource metadata, CLI command execution, context/configuration, authentication, and Git operations.

When serving an application JSON at `$content/system/applications/<application-code>.json`, the response is composed from the application file and matching page definitions under `$content/system/navs/<application-code>/`. Navigation fields are merged without copying page-level `meta`; parent-child links are assembled before the response is returned. If the application has no navigation registry, entries are built from the page files. The application-level `meta` is preserved as written; referenced assets such as `assets/structure.json` are not injected. Source files are not modified.

The browser UI has separate Data Explorer, Specs Explorer, Assets Explorer, and Copilot roots. The activity rail groups workspace views (Home, Data, Specs, Assets, Copilot) separately from operational views (Monitor and Logs). The Copilot API accepts loopback clients and same-origin requests addressed to a loopback host, including requests forwarded through a local development proxy. It exposes the configured endpoint, model, and token-presence status without returning the token. Its supported workspace tools can inspect context and files, validate or update schema-checked JSON, run tests and existing scripts, sync mapped resources, and review or commit individual Git files. Copilot starts in Plan mode, which permits read-only inspection but blocks write, remote, test, and script actions at dispatch. Execute mode permits supported actions without a separate confirmation dialog while retaining workspace, schema, mapping, and action-limit checks. The selected mode is saved as `ai.mode` and shared with the terminal. Copilot also offers prompts based on the file selected in Data, Specs, or Assets; choosing a prompt fills the composer but waits for the user to send it.

Navigation, file, pane, and chat controls use a locally bundled selection of Microsoft VS Code Codicons. The source and CC BY 4.0 attribution are recorded in [NOTICE](../../web/icons/NOTICE.txt).

Copilot and Terminal can each be positioned Left, Middle, Right, or Bottom using the pane icons. Left replaces the Explorer content while preserving the navigation rail. For Copilot in a side or bottom pane, the composer is docked there while the conversation and results remain in the main pane. Terminal uses the full selected pane; Middle replaces the main view while Terminal is open, and right-docked command results also appear in the main pane. When both tools share the same Left, Right, or Bottom pane, tabs switch between them. Right-pane tabs are hidden while a file context panel is open there. Drag the divider to resize the right pane. Pane positions and width are saved in workspace configuration. Explorer tabs reuse the current tab for a newly opened item; file tabs show the filename on the first row and its containing folder on the second, with the full path in the tooltip. Pinning keeps a tab open, the plus button creates a blank tab, and a horizontally scrollable tab strip and tab-list menu provide access when many tabs are open without displacing toolbar actions. The explorer toolbar shows context-sensitive actions on the selected item's row. The file explorer expands the active file's parent folders and highlights the active file. The explorer pane can be hidden, and focus mode keeps the explorer tab bar available.

Progress indicators do not block navigation. Configuration reads time out after 10 seconds; if loading fails, Preferences shows the error and a retry action instead of leaving the progress indicator active.

The Context view displays the active session and identity summary. Each value has a copy action for its corresponding `{{context...}}` template variable, while the group actions continue to copy the related `$context` JSON URL.

Data Explorer browses `$content`, Specs Explorer browses `$specs`, and Assets Explorer browses the workspace `assets/` directory. Assets are served from `/assets/<path>` and supported image files (SVG, PNG, JPEG, WebP, and ICO) render in an image preview with an option to open the source in a new tab. Text assets use the standard file editor and show save feedback; changed asset files expose their Git diff and commit action in the **Uncommitted Changes** context tab. Other non-image files remain available through the ordinary file view.

The browser UI lets users inspect metadata, open files in VS Code, and invoke common commands. Git status and diffs are read from Git commands; actions include staging, unstaging, reverting working-tree changes, and committing. File and directory responses include Git working-tree status, not remote sync status. The server checks requested paths against the workspace boundaries before accessing files.

Buttons show their function on hover, with a keyboard shortcut included for supported actions. Use **Ctrl/Cmd+S** to save the open file, **Ctrl/Cmd+Enter** to send a Copilot message or run a focused Terminal command, **Ctrl/Cmd+L** to clear focused Terminal output, and **Alt+Up**/**Alt+Down** to navigate differences in the comparison viewer. Keyboard shortcuts act on the relevant editor or input; buttons remain available by keyboard focus and Enter/Space.

Mapped JSON files open in a local/remote comparison viewer with **Local**, **Remote**, and **Compare** modes. Local is the default; the mode selector appears in the file context bar, without repeating the filename or path. The selected mode is saved as `ux.file.viewMode`. Local mode keeps the editable local file, Remote mode shows the read-only remote version and disables the Save action, and Compare shows both; Compare also supports side-by-side or unified layout. The file context panel is always docked in the full-height right pane. There is no placement toggle, and right-pane tabs are hidden while the file context panel is open. Resize it with the right-pane divider; the width is saved as `ux.layout.rightPaneWidth`. Existing `ux.file.sidebarPosition` values are normalized to `right`. Folder `index.json` metadata maps the folder to a service and collection; deeper folders add inherited `path-N` query values. Folder views refresh local and remote listings and show metadata-backed remote presence when the service is unavailable. File views support full-file pulls and pushes, remote-to-local line or hunk application, and save the exact pulled content as the latest merge base. Open non-image files are checked for disk changes every two seconds and refreshed automatically when there are no unsaved browser edits; unsaved edits are preserved and a notice is shown instead. The file sidebar's Logs tab records recent push and pull results, including errors, and restores them from browser storage. Browser history restores folder and file selections.

The right-side context panel is available for files and folders in Data, Specs, and Assets. Its tabs show the context available for the selected item, with Codicon labels that expand to use the available tab-row width. Folder toolbars can hide or restore the right context panel; the panel remains docked right and uses the saved pane width. The **Chat** tab supports file- or folder-specific Copilot requests. The current item appears as an attachment chip at the top of the sidebar. On narrow screens the panel appears below the editor. Chat shows the shared conversation history and a composer; send a message to ask about the attached item. It shows an in-progress indicator while a request runs and displays the response and returned action summary when complete. Folder **Skills** tabs let users save Copilot skill names, descriptions, and instructions to `index.json` metadata under `.oa/meta/`; descendants inherit parent skills and same-name child skills override them. The Chat and full Copilot composers list available skills, which can be selected by typing `/` at the start of a message.

Spec files use a syntax-highlighted editable JSON view, with save, validate, and test actions in the toolbar. The Last run and cURL tabs show the current spec's test result and a generated shell command; file specs also have the Chat tab. Last run formats the server response data as JSON. Generate cURL resolves configured service URLs and context variables from the current workspace and prompts for other simple template variables; the command can then be copied. Specs folders summarize passing, failed, and not-yet-run files and can run the folder's tests. The summary scans nested folders concurrently; opening a large spec tree may still require multiple directory reads.

## Use cases

The Changelog view groups releases by month and displays each version's explicit release type and summary.

The Help view lists Markdown guides and subfolders from the project's `docs/` folder. Select a folder or breadcrumb to navigate the documentation tree; select a guide to render its Markdown as HTML in the docs view. Relative links to other Markdown guides open them in the same view.

- Browse local content and spec files without switching to a terminal.
- Browse assets, preview supported images, edit text files, and review or commit a changed file from the workspace `assets/` directory.
- Keep several files and folders open in tabs while preserving quick access to tab actions; file tabs show the filename and containing folder on separate rows.
- Run one spec or a folder's specs and review structured pass/fail details.
- Inspect or edit a file and run pull, push, or test operations from its detail view.
- Switch a mapped JSON file between Local, Remote, and Compare views (Local is the default), choose side-by-side or unified comparison, and resize the always-docked context panel with the right-pane divider.
- Ask Copilot about the open Data, Specs, or Assets file from its Chat sidebar tab.
- Review staged and unstaged Git diffs before committing.
- Open a workspace file directly in VS Code.
- Inspect a content file's remote metadata independently of its Git status.
- Ask Copilot to perform supported workspace tasks without switching to a terminal.

## Related features

- [Local-to-remote metadata](./local-remote-metadata.md)
- [Schema validation](./schema-validation.md)
- [Diagnostics and logging](./diagnostics-and-logging.md)
