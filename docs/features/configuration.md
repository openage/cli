# Configuration

Configuration stores persistent CLI settings such as the application host, active services, logger levels, and feature defaults.

## Architecture

The settings helper reads and writes JSON files under `.oa/settings/`. Settings can be addressed with dot-separated paths, for example `logger.level`. A default settings file is combined with the active environment's settings so environment values can override defaults.

The `oa config` handler gets or sets values. Values are stored as plain JSON unless the caller explicitly requests encryption with `--encrypt`. The encryption helper uses a generated workspace key in `.oa/secret.key`. The web Config view can remove a setting by its dot-separated key; removal deletes that key from both the active environment settings and `default.json` so a default value does not reappear after refresh.

## Use cases

- Set the default log level with `oa config logger.level debug`.
- Configure `oa monit` polling independently with `oa config monit.pullIntervalMinutes 5` and `oa config monit.pushIntervalMinutes 5` (both default to five minutes).
- Keep different service or application settings for development and production.
- Encrypt a sensitive setting when storing it using `oa config <key> <value> --encrypt`.
- Configure Copilot with `ai.endpoint`, `ai.type`, and an optional encrypted `ai.token`.
- Inspect a setting without manually editing JSON.

Copilot initializes `ai.endpoint` to `http://localhost:20128/v1`, `ai.type` to `openai-compatible`, and `ai.token` to an empty value. The token is optional for local endpoints; when needed, store it encrypted with `oa config ai.token <value> --encrypt`. `ai.model` can optionally specify a model ID when the endpoint does not provide a usable `/models` response.

The Web workspace stores pane preferences as `ux.copilot.position` and `ux.terminal.position` (`left`, `middle`, `right`, or `bottom`) and `ux.layout.rightPaneWidth` (pixels). The pane icons and divider resize handle update these values automatically.

## Related features

- [Workspace and environments](./workspace-and-environments.md)
- [Diagnostics and logging](./diagnostics-and-logging.md)
- [Workflow data](./workflow-data.md)
