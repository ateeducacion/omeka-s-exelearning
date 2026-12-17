# Serving eXeLearning content in Omeka S

## Viewer and editor

Open a media item in Omeka or use `/exelearning/viewer/{hash}` for a separate tab. Both contain an
iframe at `/exelearning/content/{hash}/index.html`. The two frames and the HTML response use the same
sandbox tokens. Author and theme scripts run without a permission prompt. Even a direct navigation to
the HTML has an opaque origin. The direct URL has no parent to play an external video.

The trusted host controls the provider, URL and position of an external player. Only supported
providers are eligible. The course's `frame-src 'self'` keeps the browser from making an early
request for a provider iframe. Author code can still contact other sites, for example through
images and media. Check the providers and scripts used by your courses before deployment.
An opaque origin prevents access to the surrounding page and its storage. The child supplies
temporary storage for iDevices. Reloading can lose progress.

The bundled editor remains a separate, trusted application. A build with
[eXeLearning #55](https://github.com/ateeducacion/exelearning/pull/55) isolates its preview locally
in a panel or a separate tab. The course stays in the browser during preview. The editor pin in
`.editor-version` still names the previous release. Test editor preview with a matching development
build until an upstream release includes the change. The published viewer ships its own player.

## Optional HTTP preview

An editor using the snapshot protocol receives the management URL, serving URL and a session-bound
CSRF header. The public export bootstrap receives none of these. Only users with permission to edit
the media can upload a ZIP in the `snapshot` field to `POST /api/exelearning/preview-session/{mediaId}`.
The server returns a random `previewId`. Send that ID with the next upload to replace the snapshot,
or use `DELETE /api/exelearning/preview-session/{mediaId}/{previewId}` to revoke it. Both operations
require the original user and media. A failed ZIP validation leaves the previous revision intact.

Treat `/exelearning/preview/{previewId}/` as a secret. Anyone with the URL can read the draft until
revocation or 30 minutes of inactivity. An expired ID returns 404. Subsequent uploads collect the
expired files. Use private temporary storage outside the web root and keep draft URLs out of shared
caches and analytics. Allow room for the previous revision, upload and extracted files. PHP and
proxy upload limits apply in addition to the 10,000 entries and 1 GiB extracted size limits.
Implicit parent directories count toward the entry limit. New previews reject nonportable names
such as `what?.txt`. Existing files on Unix are still readable with `what%3F.txt`.

## Deployment checks

- Block direct requests to extracted content and styles. Adjust [the nginx rules](../data/nginx-exelearning.conf)
  for your deployment prefix. Check that the raw file returns 403 or 404. Test this after upgrades too.
- Preserve the response sandbox, `nosniff` and anonymous CORS. Never enable credentialed CORS
  on these routes. Verify that a direct HTML request returns the sandbox CSP without
  `allow-same-origin` and that an SVG has a script-free policy. Requests for metadata, styles,
  editing and saving retain their own authorization rules.
- With [Signal Studio](https://github.com/ateeducacion/elpx-test-corpus/blob/952df876b53313c8db23c2fe8a13e7734aded752/corpus/valid/preview-isolation.elpx),
  check both script indicators, the theme, local video seeking, the form, fullscreen and the detached
  tab. On Streaming, scroll and resize during playback. A play failure should reveal the link.
- A video GET with `Range: bytes=0-63` should return 206 and 64 bytes. A start past the end should
  return 416 with the full size. The controller releases the session lock and removable PHP output
  buffers before streaming. Keep non-removable output filters and compression off these routes.
  Even a small output buffer can copy an entire memory-mapped video into PHP memory.

## Reproducing the shared files

Set `MODULE` to an absolute path to this module. From
[Content Delivery 20816de47](https://github.com/ateeducacion/exelearning-content-delivery/tree/20816de47e93c0829cede02117f828d9fafc45d7)
run

```sh
php tools/embed.php ExeLearningOmeka "$MODULE/lib/content-delivery"
```

From [eXeLearning f2cc20560](https://github.com/ateeducacion/exelearning/tree/f2cc2056055f855c91c9db584ccf16d7aa9b037a)
run

```sh
bun install --frozen-lockfile
bun run bundle:external-media
diff -r public/app/common/exe_external_media/dist "$MODULE/asset/js/exe_external_media"
```

The player is dual-licensed under AGPL-3.0-or-later or GPL-3.0-or-later. Run `make test-js` in
the module to verify the pinned build hash and the browser-side integration tests.
