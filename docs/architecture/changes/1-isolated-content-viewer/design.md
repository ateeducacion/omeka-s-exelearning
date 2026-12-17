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
for URL shapes, library revisions and reproducible deployment checks.

## Affected areas

The changes below refer to `68ebe8b`. The two PHP classes under `lib/content-delivery` and
the browser files under `asset/js/exe_external_media` are distributed with the module.

## Data model or storage impact

`PreviewSnapshotStore` uses private, site-specific temporary storage. A random ID selects a
directory. Each upload extracts to a new revision. Publish its metadata by renaming the pointer
only after successful validation. A replacement can temporarily require space for two revisions
and the incoming ZIP. No database changes.

## Omeka S resource/media impact

`Module::handleItemSave` handles nested uploads on item creation and update. It skips processed,
failed and unrelated media. Direct media creation still uses the existing hook. Both paths use
the same extraction service and existing media metadata.

## Module configuration impact

No new setting or upgrade migration. Register the routes and factories in `config/module.config.php`.

## Admin UI impact

The editor keeps its own origin. A successful save updates the iframe and new-tab link for that
media only. The current teacher-mode flag survives the replacement.

## Public rendering impact

The media renderer and `view/exelearning/viewer.phtml` load the same host bundle. Fullscreen
includes both the iframe and its separate player. The player supplies an error link if needed.

## Content proxy impact

`ContentController` checks canonical file containment, reads at most 8 KiB for the HTML insertion
point and streams the rest. Binary assets support HEAD, a single range and revision validators.
Only session-independent file responses permit anonymous cross-origin reads. Keep direct access
to extracted files blocked when deploying the updated server configuration.

## Embedded editor impact

The matching browser editor previews locally. `PreviewSessionController` supports editors
that use the HTTP snapshot protocol. Only an authenticated edit bootstrap provides management
credentials. The existing worker restriction for older editors still applies.

## Security considerations

Check the method, identity, CSRF token and `EditPermission` before a snapshot write. Bind
replacement and deletion to the original owner and media. Reject unsafe paths, forbidden
extensions and collisions before publication. Keep the editor's message source and origin
checks. Test a direct HTML request as well as a framed one.

## Privacy considerations

Temporary metadata holds the owner ID, media ID and revision. Anyone with the unguessable
URL can read a live draft. Revocation removes its pointer. Idle drafts expire after 30 minutes
and the next upload collects expired files. Include leftover temporary files in host cleanup
after uninstall. External images, scripts and media may contact providers.

## Accessibility considerations

The iframe has a title. Use the existing keyboard controls and check that Escape restores
the play control. Verify that media stays over its placeholder when resizing or scrolling.

## Internationalization considerations

Existing gettext labels and package translations are reused. The player provides its own
translation fallbacks. No new module catalog entries.

## Backward compatibility

Keep published hashes, metadata, source downloads, JSON-LD URLs and teacher mode. Older Unix
files with literal question marks still resolve. New preview ZIPs require portable names.
Courses depending on the site's storage, direct window access or unsupported external frames
need adaptation. The editor pin has not changed.

## Migration/rollout

Apply the web-server rules first. Test the packaged module on a copy of the site before
upgrading. Existing media need no reimport. A rollback to a version with same-origin scripts
would restore that exposure. Stop serving untrusted packages before such a rollback.

## Testing strategy

Run `make lint`, `make test-coverage` with its existing 90% gate, `make test-js` and
`make check-untranslated`. The controller, renderer, store, event and browser tests exercise
the integration. Check creation, rejected replacement, expiry, fresh validators, revocation
and anonymous export in Omeka. Repeat playback in a separate tab and run the corpus across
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
| Restrict editor service workers | ADR-74-01 | Proposed |
