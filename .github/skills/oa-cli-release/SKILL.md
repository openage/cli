---
name: oa-cli-release
description: Prepare, build, and release OA CLI versions from verified repository changes.
---

# OA CLI release

Use this skill when asked to prepare or release an OA CLI version. Work from the CLI repository root and keep versioning, packaging, Git, and publication as distinct steps.

## Review the release scope

1. Read `package.json`, `package-lock.json`, `CHANGELOG.md`, the latest release tag, and the commits and file changes since that tag.
2. Check `git status --short` and the current branch. Preserve user changes; do not stage, commit, tag, or release unrelated modifications.
3. Summarize the changes since the previous release and determine the appropriate SemVer bump. Ask the user when the intended scope or version is ambiguous; do not silently invent a version.
4. Inspect the build and release scripts and their output paths before using them. Confirm generated outputs will not overwrite user data.

## Prepare and validate

- Keep `package.json` and `package-lock.json` versions synchronized.
- Add a dated `CHANGELOG.md` entry that covers the user-visible changes and fixes since the previous release tag. Verify each claim against the diff and tests.
- Review versioned distribution files such as `scripts/dist-readme.md`; update them when they would otherwise advertise a stale version.
- Run `npm test` and the requested platform build. For the Windows distribution, use `npm run build:win`, then smoke-test `oa.exe --version` and `oa.exe --help`, check the version against the manifest, and inspect the ZIP contents.
- Run `npm pack --dry-run` only when validating an npm package artifact. Do not publish to npm unless that destination is explicitly requested and authentication is available.
- Summarize validation results and stop to resolve failures before creating a release.

## Tag and publish

1. Confirm the intended commit, version, changelog, and assets. Check that the release tag does not already exist before creating it.
2. When requested, create an annotated `v<version>` tag for the verified release commit. Push only the intended branch and tag; never force-push or amend a commit unless explicitly requested.
3. Create or update a GitHub Release from that exact tag. Use release notes covering all changes since the previous release and attach only verified artifacts for supported platforms.
4. Verify the draft has the correct tag, title, notes, and assets. Clearly distinguish a saved draft from a published release.
5. Publishing makes the release public. Before clicking a publish action or otherwise publishing, obtain the user's explicit confirmation for that release and its assets. If only a draft was requested, leave it unpublished.

Do not report a release as published until the public release page and its assets have been verified. If repository release automation or the required credentials are unavailable, explain the blocker rather than claiming success.
