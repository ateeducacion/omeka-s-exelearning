---
id: ADR-74-01
title: "Let only the editor's preview worker register, and never in the export iframe"
status: Superseded
date: 2026-12-01
tracking_issue: 74
deciders:
  - "@erseco"
  - "claude-code"
related:
  issues:
    - "exelearning/exelearning#2773"
    - "exelearning/exelearning#2770"
  prs: [74]
  changes: []
  adrs:
    - ADR-39-02
supersedes: []
superseded_by: [ADR-1-01]
ai_assistance:
  tool: "Claude Code"
  model: "claude-opus-5-5"
---

# ADR-74-01: Let only the editor's preview worker register, and never in the export iframe

## Context

`view/exelearning/editor-bootstrap.phtml` renders the bundled static editor for
two routes: the admin editor (`EditorController::editAction()`) and the
anonymous export iframe (`EditorController::exportAction()`, `exportOnly: true`)
that builds SCORM/Web downloads for public visitors.

The bootstrap replaced `navigator.serviceWorker.register` with a stub that
resolved a fake registration. The editor serves its new-tab (Fullscreen)
preview only through its preview Service Worker (`dist/static/preview-sw.js`,
scope `…/dist/static/viewer/`), so the stub left that button dead
(exelearning/exelearning#2773).

The static editor can register two workers on the Omeka origin:

- `preview-sw.js`, from `App.registerPreviewServiceWorker()`, on every editor
  boot, including the export iframe. A rejected registration is caught and the
  editor falls back to `blob:` previews (`dist/static/app/app.bundle.js`,
  editor v4.0.6).
- `service-worker.js`, the offline PWA worker, from `dist/static/index.html`
  whenever `(display-mode: standalone)` matches. Its rejection is caught too.

## Problem

Which Service Worker registrations should the embedded editor be allowed to
make on the Omeka origin?

## Decision drivers

- The Fullscreen preview must work in the admin editor.
- Anonymous visitors using the download button must not be left with a
  persistent worker they never use, and their exports must not touch the
  worker an editor tab in the same browser is using.
- The offline PWA worker has no purpose inside Omeka.
- Keep the editor's own fallback path (`blob:` preview) for environments where
  registration fails, such as the Omeka S Playground.

## Alternatives considered

### Option 1: Keep stubbing every registration

No Fullscreen preview. Rejected: it is the bug being fixed.

### Option 2: Leave `register` untouched

Fixes Fullscreen but registers the preview worker for anonymous export visits
and lets the PWA worker install when Omeka runs as an installed app.

### Option 3: Pass only `preview-sw.js` through, outside export mode

The wrapper resolves the script URL, forwards a path ending in
`/preview-sw.js` to the real `register()` when `exportOnly` is not set, and
rejects everything else. The editor handles the rejection itself.

## Evidence

- `dist/static/app/app.bundle.js` (editor v4.0.6): `registerPreviewServiceWorker()`
  wraps `_installPreviewServiceWorker()` in `try/catch`, sets
  `_previewSwUnavailable` and returns `null` on failure.
- `dist/static/index.html` (v4.0.6): the PWA registration ends in `.catch(...)`.
- `test/ExeLearningTest/EditorBootstrapTemplateTest.php`.

## Decision

We will use Option 3.

## Consequences

### Positive

- Fullscreen preview works in the admin editor once the bundled editor
  includes exelearning/exelearning#2771 (base path of the new tab).
- Export visits register no worker.
- No offline PWA worker on the Omeka origin.

### Negative

- The Fullscreen tab renders uploaded package HTML and JavaScript as a
  top-level page on the Omeka origin, served by `preview-sw.js`. It does not
  get `ContentController`'s CSP, and its `window.opener` is the editor window,
  which holds `__OMEKA_EXE_CONFIG__.csrfToken`. The inline preview already ran
  the same content on the same origin in a `blob:` iframe, so this weakens
  defence in depth rather than adding a privilege. Published content is still
  served only through `ContentController` (ADR-39-02).

### Neutral

- The editor's preview worker keeps one content map per worker. Two editor
  tabs with the preview open share it, so one tab's refresh can reload the
  other tab's preview with its project. This is an upstream editor limitation
  that applies to every embedder.

## Risks

- A future editor that renames `preview-sw.js` would silently lose Fullscreen;
  the editor still falls back to `blob:` previews.

## Validation

- `EditorBootstrapTemplateTest`: preview-sw.js is forwarded to the original
  `register()`, export mode and other scripts are rejected, no fake
  registration is resolved, and only the bootstrap overrides `register`.
- Manual check: worker scope `…/modules/ExeLearning/dist/static/viewer/` in the
  admin editor; no registration after a public SCORM download.

## Follow-up work

- Bump `.editor-version` to a release that includes exelearning/exelearning#2771.
- Upstream: tag preview content by project (or per-project scope) in
  `preview-sw.js`, and consider sending a CSP from the worker for the new tab.

## References

- exelearning/exelearning#2773, exelearning/exelearning#2770,
  exelearning/exelearning#2771
- ADR-39-02
