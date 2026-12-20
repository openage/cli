# OA CLI Changelog

Notable changes to the OA CLI are recorded here.

Release types follow semantic versioning: **Major** for incompatible changes, **Minor** for backward-compatible features, and **Patch** for backward-compatible fixes.


## December 2026

### [2.9.0] - 2026-12-19

**Release type:** Minor

**Summary:** Added documentation browsing and composed application navigation to the local web workspace.

### Added

- Added the Help section and documentation explorer for browsing and rendering workspace guides.
- Added application JSON composition from page navigation definitions, including parent-child hierarchy assembly.

### Changed

- Preserved application-level `meta` as authored and omitted page-level navigation `meta` from served responses.
- Improved documentation loading, rendering, and navigation in the local web workspace.

### [2.8.0] - 2026-12-05

**Release type:** Minor

**Summary:** Expanded Copilot with saved chat history, richer chat and attachment workflows, and a refreshed workspace interface.

### Added

- Added saved Copilot conversations with chat switching, new chats, and restored conversation context.
- Added Copilot chat API support for conversation history, token usage, screenshots, and bounded attachments.
- Added attachment workflows for files, screenshots, and web links in the Copilot workspace.

### Changed

- Refreshed workspace navigation, panes, and icons with bundled Codicons and Tabler icons.
- Removed the unused Font Awesome package and font assets to reduce bundled assets.

## November 2026

### [2.7.0] - 2026-11-22

**Release type:** Minor

**Summary:** Improved API specification workflows with resolved cURL generation and more robust JSON file handling.

### Added

- Add resolved cURL generation for API specifications, with context values, service URLs, and prompted request inputs.
- Add copyable context template variables in the web Context view.

### Fixed

- Accept UTF-8 BOM markers when reading JSON files, including API test specifications.

## October 2026

### [2.6.0] - 2026-10-25

**Release type:** Minor

**Summary:** Expanded the web workspace with remote comparison, file monitoring, and richer explorers for data, specs, and assets.

### Added

- Added remote file and folder comparison, remote presence indicators, and line or hunk application in the local web workspace.
- Added a file monitoring workflow with conflict handling, schema validation, approval queue, dashboard, and logs.
- Added Data, Specs, and Assets explorers with reusable tabs, image previews, editable specs, and test result summaries.
- Added comprehensive feature documentation for the CLI and web workspace.

### Changed

- Centralized schema validation for CLI and web operations, and improved monitoring queue handling.
- Improved the comparison viewer toolbar, accessibility, and navigation behavior.

### Fixed

- Deferred machine-secret initialization to avoid a circular module initialization failure.
- Prevented slower directory summaries from replacing a more recent selection.
- Made remote push validation injectable for reliable API handling.

### [2.5.0] - 2026-10-24

**Release type:** Minor

**Summary:** Introduced local and remote JSON comparison with folder browsing, inline changes, and improved navigation.

### Added

- Added a two-pane local/remote JSON comparison viewer with syntax highlighting, aligned changes, inline differences, keyboard navigation, and whitespace filtering.
- Added folder comparison with `index.json` remote mappings, inherited path queries, and local/remote file presence indicators.
- Added folder file creation and remote-to-local line or hunk application in the web viewer.
- Added remote pull snapshots to file metadata for future three-way merges.
- Added focus mode, sidebar tabs, and sidebar visibility controls to file comparison.

### Changed

- Limited remote publishing in the web viewer to the full local file; remote pulls replace the full local file.
- Added browser Back and Forward navigation for folder and file views.

## September 2026

### [2.4.0] - 2026-09-22

**Release type:** Minor

**Summary:** Added web themes, pinned files, session renewal, and named remote configurations.

### Added

- Added web theme presets, light/dark/system modes, and configurable accent colors.
- Added JSON file pinning and a pinned-files view in the web interface.
- Added web session renewal support.
- Added named remote configurations for `oa pull` and `oa push`.

### Changed

- Updated pull and push metadata to support multiple named remotes while continuing to read legacy single-remote metadata as `origin`.
- Refreshed the web interface styling and theme configuration experience.

### Fixed

- Improved notification error output to include stack traces and nested causes.
- Improved test request failure handling by logging and notifying errors while retaining available response details and data.
