---
id: ADR-1-01
title: "Run course scripts in an opaque origin"
status: Proposed
date: 2026-12-17
deciders: ["https://github.com/ateeducacion/omeka-s-exelearning/pull/1"]
tracking_issue: 1
related:
  issues: []
  prs: [1]
  changes: [1-isolated-content-viewer]
  adrs: [ADR-39-02, ADR-63-01]
supersedes: [ADR-74-01]
superseded_by: []
ai_assistance:
  tool: "Codex"
  model: "GPT-6"
---

# ADR-1-01: Run course scripts in an opaque origin

## Context

[ADR-39-02](ADR-39-02-preserve-current-iframe-behaviour-pending-opaque-origin-viewer.md)
recorded the temporary viewer policy. A package can contain JavaScript in a theme, an iDevice or
an author script. Omeka may display it while a site administrator is signed in.

## Problem

The renderer at `9ebbb6a` combined script execution and same-origin access. Opening the document URL
also bypassed the iframe attribute. Removing origin access alone leaves some video providers
unable to play and some iDevices unable to initialize storage.

## Decision drivers

- Keep course scripts, media, downloads and teacher mode working across views.
- Preserve the security boundary on direct navigation.
- Share the PHP and player implementations with the other eXeLearning integrations.

## Alternatives considered

Disabling scripts breaks interactive content. A dedicated content domain adds deployment and
routing requirements. [The earlier implementation](https://github.com/exelearning/omeka-s-exelearning/pull/21)
solved playback with a local relay that would need independent maintenance. An early draft of
this PR also accepted preview ZIPs. The paired static editor previews unsaved changes in the
browser without that upload. The earlier bundled editor did not use the upload either.

## Evidence

In [the ATE implementation](https://github.com/ateeducacion/omeka-s-exelearning/pull/1),
Signal Studio ran both scripts while the course reported a null origin. The trusted viewer
kept the player aligned after scrolling, resizing and switching to fullscreen. With external
frames permitted inside the course, the browser sometimes contacted the provider before a click.

## Decision

Use `allow-scripts allow-forms allow-downloads` on both the course iframe and the
[HTML response sandbox](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox).
Keep the trusted viewer outside it. Use the same viewer in a new tab without an opener.
Keep provider frames out of the course with `frame-src 'self'`. The shared player validates
requests and builds the provider URL on the host. The course cannot select
an arbitrary URL for the host to frame.

Keep ZIP validation, media permissions, CSRF and session ownership in Omeka. Delegate range
planning and streaming to the namespaced PHP library. Keep preview local to the static editor.
Offer only the normal save path to authorized editors. Disable editor entry points when the
isolated preview shell is absent. Check the paired scripts before packaging.

The paired editor opens its own preview shell. It no longer needs the worker exception in
[ADR-74-01](ADR-74-01-let-only-the-editor-preview-worker-register.md). Omeka declares
embedded mode before editor startup. The static editor skips its standalone service
worker setup and cleanup during editing and anonymous export. The module leaves the
browser's service worker API intact.

In Omeka S Playground the PHP service worker cannot serve an opaque iframe navigation
reliably. Only the demo blueprint opts into the eXeLearning package reader. The trusted page
loads the original ELPX and delivers pages to the sandbox. This costs memory proportional
to the package size. Server deployments keep URL-based delivery and byte ranges.

## Consequences

The course can use temporary storage. A reload can discard progress. Unsupported external
frames require a link or an approved player integration. Anonymous reads allow fonts and
modules to load across the origin boundary. A direct HTML URL lacks a trusted player host.

## Risks

A raw file URL that skips the controller would also skip the response sandbox. Protect
the extraction directories at the server. An opaque origin still permits some network traffic.
The published hash is a locator. Anyone with the URL can read those assets. Check that the
package is suitable for publication before upload.

## Validation

Run `make lint`, `make test-coverage` and `make test-js`. Use the
[deployment checks](../../preview-serving-contract.md) to verify served headers, media requests,
storage isolation and the detached viewer in a real installation.

## Follow-up work

Verify the next bundled editor release against the same tests before updating the version pin.

## References

- [Design and rollout](../changes/1-isolated-content-viewer/design.md)
- [Downloads in the viewer](ADR-63-01-let-the-package-download-button-work-inside-the-viewer.md)
- [Shared player protocol](https://github.com/ateeducacion/exelearning/blob/28b2b7c6db156def05b2a332ca3e8abfdec2ed5c/doc/development/external-media-vendoring.md)
