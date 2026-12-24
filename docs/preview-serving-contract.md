# Serving eXeLearning content in Omeka S

## Viewer and editor

**Anyone with a published package URL can open it.** Marking an item or
medium private restricts its metadata. The content and viewer routes still
accept the package hash. Keep confidential material out of these packages.

On a server, open a media item in Omeka or use `/exelearning/viewer/{hash}` for a separate tab. Both contain an
iframe at `/exelearning/content/{hash}/index.html`. The two frames and the HTML response use the same
sandbox tokens. Author and theme scripts run without a permission prompt. Even a direct navigation to
the HTML has an opaque origin. The direct URL has no parent to play an external video.

The module calls `window.exeExternalMediaHost.observe('.exelearning-player iframe.exelearning-iframe[sandbox]')`
once per page. The shared host tracks added, replaced and removed frames and handles the media
channel with its strict provider policy and inline placement. Omeka owns the wrapper, fullscreen
control and URLs. For custom themes use `.exelearning-viewer[data-media-id="42"]` and
`.exelearning-iframe`. The same item can appear in more than one block, so the former per-media
DOM IDs have been removed.

The trusted host controls the provider, URL and position of an external player. Only supported
providers are eligible. An ordinary embed plays in its own box. A video that an activity drives,
in Interactive Video and the question games, plays inside that activity's video area. The host
draws both over the frame, in `.exelearning-player`. The course's `frame-src 'self'` keeps the
browser from making an early request for a provider iframe. Author code can still contact other
sites, for example through images and media. Check the providers and scripts used by your courses
before deployment.
An opaque origin prevents access to the surrounding page and its storage. The child supplies
temporary storage for iDevices. Reloading can lose progress.

Course pages keep their framing policy. HTML under `content/resources/` can
be an embedded website. Only those documents omit `X-Frame-Options` and
`frame-ancestors` because their course parent has an opaque origin.
Other sites can also frame them if they have access to the URL. The
response sandbox and file access checks still apply.

The shared player offers the original file only when this viewer has an enabled
ELPX download button. It verifies the active frame and a recent user gesture.
The course supplies no URL. A standalone course keeps its own download function.

## Omeka S Playground

The [blueprint](../blueprint.json) sets
`x-playground.phpConstants.EXELEARNING_PLAYGROUND` to `true`. Keep this flag
when adapting the demo. In Playground, the service worker serves a virtual
Omeka installation. A navigation from the opaque frame can reach GitHub Pages
instead and return its 404 page.

Only in this mode, the trusted page reads the media metadata and original ELPX
from the same origin. The detached link includes `media_id` so it can resolve
the same package. The returned content path must match the requested hash.
The standalone eXeLearning reader delivers each page to the existing sandbox. The demo requires
access to the original and holds the package in memory. Server installations
continue to stream files, including video ranges, through the content controller.

To verify a change, open a **fresh** instance using the preview link on the PR.
Open `really-simple-test-project.elpx`, advance from Page 1 to Page 1 - 1
in the media page and in a new tab, then download the original file.

## Editor compatibility

The editor is a trusted application. Use eXeLearning [5a3156e9d](https://github.com/ateeducacion/exelearning/commit/5a3156e9d388f277a70261aeef7b05c5f9afe04f)
or a release containing those changes to test this branch. Ctrl/Cmd+S must reach
Omeka without downloading a local copy from the hidden Save button.
Both the editor and export iframe use `initialProjectUrl`. They wait for
`DOCUMENT_LOADED` with `projectImported: true` before saving or exporting.
The editor keeps its interactive theme policy. Only the background export frame
enables `usePackageTheme` to use the packaged files without installing them.
The [media bundle revision](#reproducing-the-shared-files) identifies only the player.
From a clean module checkout with Bun and Node installed, set `REVISION` to the full editor
commit ID and run

```sh
EXELEARNING_EDITOR_REPO_URL=https://github.com/ateeducacion/exelearning.git \
EXELEARNING_EDITOR_REF="$REVISION" EXELEARNING_EDITOR_REF_TYPE=branch make build-editor
make check-editor
```

The build replaces the local `exelearning/` source directory. At runtime the module checks for
`index.html` and `app/preview.html`. The latter is absent in `v4.0.6`, which allowed same-origin
scripts in the editor preview. Do not copy the marker into an older build. `make package` also
checks both media manifests and verifies the scripts against the pinned build before changing
module metadata. These checks do not validate the full editor. Use a complete paired build
that skips standalone service worker registration and cleanup when
`window.__EXE_EMBEDDING_CONFIG__` is set. Earlier pilot builds may share the same player files.

Wait for a matching upstream editor release before updating `.editor-version` and the Playground
blueprint together, then build and test the module package. The current pin still refers to
`v4.0.6`. Published viewing is independent of the embedded editor. Omeka disables editing and
editor-based exports when the required entry points are missing.

## Local preview and upgrades

The static editor builds the preview in the browser from the current project, including unsaved edits. It owns
the preview frame, detached tab and cleanup. Omeka receives the project on save. It has no
temporary archive endpoint, preview credential or draft cache. Published media keep their hashes.
Existing files with a literal question mark on Unix are still readable with `what%3F.txt`.

Replace the complete module tree on upgrade to avoid stale controllers and mismatched scripts.
Testers of early builds of this PR can retire the old preview directory once those builds are
offline. It was `sys_get_temp_dir() . '/omeka-exelearning-' . hash('sha256', OMEKA_PATH)`.
Confirm the site path and ownership first. Keep the published `files/exelearning/` directory.

## Deployment checks

- Compare the site's service worker registrations before and after editing and anonymous export.
  Both workflows must leave existing registrations intact and add none.
- Block direct requests to extracted content and styles. Adjust [the nginx rules](../data/nginx-exelearning.conf)
  for your deployment prefix. Check that the raw file returns 403 or 404. Test this after upgrades too.
- Preserve the response sandbox, `nosniff` and anonymous CORS. Never enable credentialed CORS
  on these routes. Verify that a direct HTML request returns the sandbox CSP without
  `allow-same-origin` and that an SVG has a script-free policy. Requests for metadata, styles,
  editing and saving retain their own authorization rules.
- With [Signal Studio](https://github.com/ateeducacion/elpx-test-corpus/blob/952df876b53313c8db23c2fe8a13e7734aded752/corpus/valid/preview-isolation.elpx),
  check both script indicators, the theme, local video seeking, the form, fullscreen and the detached
  tab. On Streaming, scroll and resize during playback. A play failure should reveal the link.
- Edit a text iDevice without saving. Check the change in the preview panel and detached tab,
  reopen after another edit, and inspect network traffic. Neither preview should send a ZIP or
  change the published item. Save explicitly and check the new content in both published views.
- Render the same media in two blocks alongside another item. Open the second copy in fullscreen
  and confirm its video stays inside. After saving, both copies and their new-tab links should
  use the new hash. The other item should keep its old URL.
- A video GET with `Range: bytes=0-63` should return 206 and 64 bytes. A start past the end should
  return 416 with the full size. The controller releases the session lock and removable PHP output
  buffers before streaming. Keep non-removable output filters and compression off these routes.
  Even a small output buffer can copy an entire memory-mapped video into PHP memory.

## Reproducing the shared files

Set `MODULE` to an absolute path to this module. From
[Content Delivery bbf35dbbe](https://github.com/ateeducacion/exelearning-content-delivery/tree/bbf35dbbeb66c4834ebbae8dcf414d0d56bfbe1f)
run

```sh
php tools/embed.php ExeLearningOmeka "$MODULE/lib/content-delivery" --check
```

The check compares `AssetResponse.php` and its license and rejects the obsolete `PreviewArchive.php`. Omit
`--check` to regenerate the namespaced copy, then check it again. Omeka owns ZIP validation,
file lookup, permissions, session handling and response headers.

From [eXeLearning 5a3156e9d](https://github.com/ateeducacion/exelearning/tree/5a3156e9d388f277a70261aeef7b05c5f9afe04f)
run

```sh
bun install --frozen-lockfile
bun run bundle:external-media
diff -r public/app/common/exe_external_media/dist "$MODULE/asset/js/exe_external_media"
```

The adapter uses player `1.2.0-rc.3`, protocol 1, with `inline-slot-v1`, `inline-slot-v2` and
`viewer-lifecycle-v1`.
The player is dual-licensed under AGPL-3.0-or-later or GPL-3.0-or-later. Run `make test-js`
in the module to verify the pinned build hash and run the integration tests.

The editor client and optional Playground reader come from
[eXeLearning #55](https://github.com/ateeducacion/exelearning/tree/5a3156e9d388f277a70261aeef7b05c5f9afe04f/public/app/embedding).
Run `make verify-reader EDITOR_SOURCE_DIR=../exelearning` with that checkout.
Update both files and the CI reference together. The reader includes the
fflate license. The reader and the editor preview share page preparation.
Only Playground loads the ZIP reader. Server installations continue
to serve assets through the controller.

The editor confirms the initial import before Omeka enables saving. The
host requests the current ELPX through `REQUEST_SAVE`, sends the binary
body to Omeka and acknowledges a successful write with `CONFIRM_SAVE`.
A rejected write leaves the editor open. A confirmed save closes it only
if the exported revision is still current. The module needs no direct
access to the editor's document or asset managers.
