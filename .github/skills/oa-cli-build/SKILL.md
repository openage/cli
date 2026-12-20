---
name: oa-cli-build
description: Build and verify OA CLI distributables using the repository's current scripts.
---

# OA CLI build

Use this skill when asked to build or verify an OA CLI executable or distribution package. Work from the CLI repository root.

## Before building

1. Read `package.json`, `package-lock.json`, and the build script being used. Treat the package scripts and their actual target files as the source of truth; do not rely on outdated build instructions elsewhere.
2. Check `git status --short`. Preserve existing changes and never clean or overwrite unrelated work.
3. Confirm the requested target platform is supported by an existing build script. Do not infer support from a script name alone; verify its target exists before running it.
4. For Windows builds, confirm Node.js meets the `engines.node` requirement and dependencies are already installed. Restore/install dependencies only if required by a manifest change or a missing-dependency failure.
5. Inspect the script's output paths before running it. The Windows builder overwrites generated outputs under `build/` and `../../builds/`; it also replaces the distribution `web/` and `setup/` folders there. Stop and ask before proceeding if those paths contain user data or changes that must be preserved.

## Windows build

Run the configured build and tests from the repository root:

```powershell
npm test
npm run build:win
```

The builder creates `build/oa.exe` and distributes `oa.exe`, `oa-cli-v<version>-windows.zip`, `web/`, and `setup/` under `../../builds/`.

## Verify the result

- Run the built executable with `--version` and `--help`; confirm the reported version matches `package.json`.
- Confirm the executable and versioned ZIP exist and are non-empty.
- Inspect the ZIP contents and confirm it includes the executable, README, `web/`, and `setup/`.
- Report the exact output paths, test result, smoke-test result, and any build warnings. Distinguish non-fatal warnings from failures; do not claim a successful build if a required check failed.

Do not change versions, create commits or tags, push changes, or publish a release as part of a build-only request. Do not run npm publication unless explicitly requested.
