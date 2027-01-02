---
tracking_issue: 1
title: "Isolated content viewer"
status: draft
date: 2026-12-17
authors: ["https://github.com/ateeducacion/omeka-s-exelearning/pull/1"]
implementation_prs: [1]
related_issues: []
related_adrs: [ADR-1-01, ADR-39-02, ADR-63-01, ADR-58-01, ADR-74-01]
supersedes: []
superseded_by: []
ai_assistance:
  tool: "Codex"
  model: "GPT-6"
---

# Isolated content viewer — design

## Current behavior

At `9ebbb6a`, `ExeLearningRenderer` let the uploaded course run scripts with the site's origin.
The separate tab went directly to the document. `ContentController` read the entire asset into
memory. A nested item upload could reach the viewer before its content was extracted.

## Technical design

[ATE PR #1](https://github.com/ateeducacion/omeka-s-exelearning/pull/1) uses the same opaque
course boundary for embedded viewing and a new tab. `ElpFileService::SANDBOX` defines the
tokens. The HTML response also carries them. The viewer controls playback, while the
course determines the position of its own placeholder. See the [serving contract](../../../preview-serving-contract.md)
for URL shapes, the player revision and reproducible deployment checks.

## Affected areas

The module distributes the namespaced `AssetResponse` class, its license and the browser
files under `asset/js/exe_external_media`.

## Data model or storage impact

No database or file migration. Unsaved preview uses the editor's browser resources. Earlier
test builds could leave temporary files. See [cleanup instructions](../../../preview-serving-contract.md#local-preview-and-upgrades).

## Omeka S resource/media impact

`Module::handleItemSave` handles nested uploads on item creation and update. It only processes the
packages uploaded in the same request. Direct media creation still uses the existing hook. Both paths use
the same extraction service and existing media metadata.

## Module configuration impact

No new setting or upgrade migration. Register the routes and factories in `config/module.config.php`.

## Admin UI impact

A successful save updates each iframe and new-tab link for the edited media, including repeated
blocks. Each copy keeps its teacher-mode flag.

## Public rendering impact

Both views use the same host bundle to track the module's sandboxed package frames. Each
fullscreen button targets its own wrapper, including the iframe and separate player.
The player supplies an error link if needed.

The [Playground blueprint](../../../preview-serving-contract.md#omeka-s-playground)
selects the same reader as Drive from the eXeLearning distribution. The host checks
the media path and supplies the original file to that reader. Both frames keep the
same sandbox. A save refreshes the local copy and its detached link.

## Content proxy impact

`ContentController` checks canonical file containment, reads at most 8 KiB for the HTML insertion
point and streams the rest. Binary assets support HEAD, a single range and revision validators.
Only session-independent file responses permit anonymous cross-origin reads. Keep direct access
to extracted files blocked when deploying the updated server configuration.

## Embedded editor impact

The static editor previews locally in a panel or another tab. The module supplies save credentials
only to authorized editors. In embedded mode the static editor skips service worker
registration and cleanup in both the editor and anonymous export.

## Security considerations

Check the method, identity, CSRF token and `EditPermission` on writes. Preserve the existing
ZIP and path checks on upload. Keep the editor's message source and origin checks. Test
a direct HTML request as well as a framed one.

## Privacy considerations

The published content hash grants access to the files. External images, scripts and media may
contact providers. The module stores no temporary copy of an unsaved preview.

## Accessibility considerations

The iframe has a title. Use the existing keyboard controls and check that Escape restores
the play control. Verify that media stays over its placeholder when resizing or scrolling.

## Internationalization considerations

Gettext covers the incompatible-editor warning and disabled export label in English and
Spanish. The player supplies its own translation fallbacks.

## Backward compatibility

Keep published hashes, metadata, source downloads, JSON-LD URLs and teacher mode. Older Unix
files with literal question marks still resolve.
Courses depending on the site's storage, direct window access or unsupported external frames
need adaptation. The current editor pin predates isolated preview. Editing and editor-based
exports require a [matching build](../../../preview-serving-contract.md#editor-compatibility).

## Migration/rollout

Pair the editor and module, then run `make check-editor`. Apply the web-server rules and test
the packaged module on a copy of the site before upgrading. Existing media need no reimport. A rollback to a version with same-origin scripts
would restore that exposure. Stop serving untrusted packages before such a rollback.

## Testing strategy

Run `make lint`, `make test-coverage` with its existing 90% gate, `make test-js` and
`make check-untranslated`. The controller, renderer, event and browser tests exercise the
integration. Check unsaved edits without an upload, save, fresh validators and anonymous
export in Omeka. Repeat playback in a separate tab and run the corpus across
Chromium, Firefox and WebKit.

## Performance

A local HTTP run served a 200 MiB MP4 with PHP limited to 96 MiB. Compare the digest and
request ranges near the beginning, middle and end. Keep removable output buffers off the
streaming path to avoid copying an entire memory-mapped file into PHP memory.

## Risks and mitigations

An incorrect server rule can bypass the proxy. Check the original extraction path for
403 or 404. Treat URL logs as sensitive. Validate the paired player files against the
independently pinned build hash whenever either side changes.

## Open questions

Which upstream editor release will first carry the automatic local preview used in the pilot?

## ADRs required or referenced

| Decision | ADR | Status |
| --- | --- | --- |
| Isolate the course and play video on the trusted host | [ADR-1-01](../../adr/ADR-1-01-run-course-scripts-in-an-opaque-origin.md) | Proposed |
| Previous temporary iframe policy | ADR-39-02 | Proposed |
| Preserve course downloads | ADR-63-01 | Proposed |
| Authorize site editors per media | ADR-58-01 | Proposed |
| Earlier exception for the preview worker | ADR-74-01 | Superseded |
