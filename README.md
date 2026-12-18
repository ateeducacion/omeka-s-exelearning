# eXeLearning
[![CI](https://img.shields.io/github/actions/workflow/status/exelearning/omeka-s-exelearning/ci.yml?branch=main&label=CI)](https://github.com/exelearning/omeka-s-exelearning/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/exelearning/omeka-s-exelearning/graph/badge.svg)](https://codecov.io/gh/exelearning/omeka-s-exelearning)
![Omeka S Version](https://img.shields.io/badge/Omeka_S-%3E%3D4.0-blue)
![PHP Version](https://img.shields.io/badge/PHP-%3E%3D%208.3-8892bf)
![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg)
![Downloads](https://img.shields.io/github/downloads/exelearning/omeka-s-exelearning/total)
![Last Commit](https://img.shields.io/github/last-commit/exelearning/omeka-s-exelearning)

Omeka S module for eXeLearning content management. Upload, view and edit eXeLearning `.elpx` files directly within Omeka S.

<a href="https://ateeducacion.github.io/omeka-s-playground/?blueprint=https%3A%2F%2Fraw.githubusercontent.com%2Fexelearning%2Fomeka-s-exelearning%2Frefs%2Fheads%2Fmain%2Fblueprint.json" target="_blank" rel="noopener noreferrer">
  <img src="https://raw.githubusercontent.com/ateeducacion/omeka-s-playground/main/assets/playground-preview-button.svg" alt="Try eXeLearning on Omeka S Playground" width="224">
</a>

> The Playground loads the upstream main branch and its pinned editor. To test this branch,
> use a [matching editor build](docs/preview-serving-contract.md#editor-compatibility).

## Features

- **ELPX File Support**: Upload and manage eXeLearning `.elpx` files through Omeka S (only `.elpx`; plain `.zip` uploads are left to the rest of the installation)
- **Automatic Extraction**: ELPX files are automatically extracted and ready to display
- **Embedded Editor**: Edit eXeLearning content directly from Omeka S without leaving the browser
- **Automatic Thumbnails**: Generates visual thumbnails from the content's first page
- **Isolated viewer**. Author and theme scripts run inside the course. Supported videos play in place, including in a new tab and in fullscreen.

## Installation

### From Releases (Recommended)

1. **Download the latest release** from the [GitHub Releases page](https://github.com/exelearning/omeka-s-exelearning/releases).
2. Extract to your Omeka S `modules` directory as `ExeLearning`.
3. Log in to the admin panel, go to **Modules** and click **Install**.

### Server Configuration (nginx)

Apply [the nginx rules](data/nginx-exelearning.conf) with your installation prefix. Direct access to extracted documents must return 403 or 404. Keep the CSP response header on the content route.

```nginx
# Block direct access to extracted files and uploaded styles
location ^~ /files/exelearning/ {
    return 403;
}
location ^~ /files/exelearning-styles/ {
    return 403;
}

# Route content proxy and style assets to PHP
location ^~ /exelearning/content/ {
    try_files $uri /index.php$is_args$args;
}
location ^~ /exelearning/styles/ {
    try_files $uri /index.php$is_args$args;
}
```

On Apache, enable the supplied `.htaccess` rules. On either server, open an uploaded item and check that
the viewer works while its raw `/files/exelearning/{hash}/index.html` URL is inaccessible.
See [how the viewer serves content](docs/preview-serving-contract.md) for deployment checks and limits.

### From Source (Development)

```bash
git clone https://github.com/exelearning/omeka-s-exelearning.git
cd omeka-s-exelearning
make build-editor
```

By default, `make build-editor` fetches `https://github.com/exelearning/exelearning` from `main` using a shallow checkout. You can override source/ref at runtime:

```bash
EXELEARNING_EDITOR_REF=vX.Y.Z EXELEARNING_EDITOR_REF_TYPE=tag make build-editor
```

Use an [official release](https://github.com/exelearning/omeka-s-exelearning/releases) in production.
The module loads the editor from `dist/static/` in the release package. Upgrades replace the
complete module, including the editor. See [ADR-28-01](docs/architecture/adr/ADR-28-01-bundle-editor-exclusively-in-release-packages.md).

This branch requires an editor with isolated preview. The current `v4.0.6` pin predates it.
Use the [paired build instructions](docs/preview-serving-contract.md#editor-compatibility) and run
`make check-editor` before testing. With an absent or older editor, published viewing and original
ELPX downloads remain available. Editing and exports that require the editor are disabled.

## Usage

### Uploading ELPX Files

1. Navigate to an Item in Omeka S
2. Click **Add media** and select your `.elpx` file
3. Save the item — the content will be displayed in the media viewer

### Viewing content

Open a media item or use **Open in new window**. The trusted viewer positions supported external video
over its placeholder after you press Play. If a provider refuses playback, use the fallback link.
Scripts inside a package cannot access the surrounding Omeka page. Course storage is temporary.
External images, scripts on the allowlist and media may still contact third parties.
Anyone with the published package URL can read it, even if the item or medium is private.

### Editing Content

1. Go to the media page (**Admin > Items > [Your Item] > [Media]**), or to any public page
   that shows the content while logged in
2. Click **Edit in eXeLearning**
3. Make your changes and click **Save to Omeka**

With a compatible editor, the button is shown to logged-in users who may update the media in Omeka (its owner, or a
global role that may update any resource) and to the owner, admins and editors of a site the
item is published on. Site viewers cannot edit. It sits at the top right of the viewer, next to
the download and fullscreen buttons. Administrators can hide it on public pages with
**Show "Edit in eXeLearning" on public pages** in the module configuration; it is always offered
on the admin media page.

## Development

```bash
make up          # Start Docker environment (http://localhost:8080)
make down        # Stop containers
make lint        # Check code style + validate the architecture records
make fix         # Auto-fix code style
make test        # Run the unit tests
make test-coverage  # Tests + coverage gate (what CI runs)
make check-editor   # Verify both player copies and the isolated preview entry point
make package VERSION=1.2.3  # Build a .zip release
```

Default credentials: `admin@example.com` / `password` (from `blueprint.json`, the same file as the Omeka S Playground; `editor@example.com` / `1234` too)

`make test-coverage` is the blocking verification gate: it fails on any failing
test and on line coverage below `MIN_COVERAGE` (90%), and writes its reports to
`artifacts/coverage/`. Coverage is published to
[Codecov](https://codecov.io/gh/exelearning/omeka-s-exelearning), which annotates
pull requests but does not block them — see
[ADR-32-01](docs/architecture/adr/ADR-32-01-use-a-single-blocking-whole-module-coverage-gate.md).

### Releasing

Module releases are normally automatic: whenever the editor publishes a release,
`check-editor-releases.yml` bundles it, records its tag in `.editor-version` and
publishes the module with the same version number.

To ship a module-only change before the next editor release, tag a SemVer
pre-release of the *next* version and push the tag:

```bash
git tag v4.0.6-rc.1 && git push origin v4.0.6-rc.1
```

`release.yml` then packages module `4.0.6-rc.1` with the editor named in
`.editor-version` (still `v4.0.5`) and marks the GitHub release as a
pre-release, so "latest" keeps pointing at the last stable version. Omeka S
orders `4.0.5 < 4.0.6-rc.1 < 4.0.6`, so sites upgrade in sequence. Valid module
versions are `X.Y.Z` and `X.Y.Z-(alpha|beta|rc).N` only: Omeka S parses them
with Composer's semver library, which rejects other labels, and `make package`
refuses them. Run the workflow manually to override the editor ref. See
[ADR-40-01](docs/architecture/adr/ADR-40-01-decouple-module-version-from-bundled-editor-version.md).

### Architecture documentation

Architecture Decision Records (ADRs) and change documents live under
[`docs/architecture/`](docs/architecture/README.md). Use them for significant
design, security, storage, content-proxy, embedded-editor, or compatibility
changes.

Records are identified by the GitHub tracking number of the change that produced
them — here always a pull-request number, since issues are tracked upstream in
[`exelearning/exelearning`](https://github.com/exelearning/exelearning/issues).
There is no committed index:

```bash
make architecture-records   # print the ADR and change indexes
make architecture-check     # validate identifiers, metadata, cross-references
```

## Requirements

- Omeka S 4.0 or higher
- PHP 8.3 or higher with the ZipArchive extension. 8.3 is the minimum
  source-compatibility target; 8.4 is the recommended runtime where the
  corresponding Omeka S release supports it.

> Omeka S checks `omeka_version_constraint` when it discovers a module, but it
> does not check the module's PHP requirement when installing from a ZIP.
> Upgrade PHP before installing or activating this module.

## Issues and Support

Issue tracking for this module is centralized in the main
[`exelearning/exelearning`](https://github.com/exelearning/exelearning) repository.
Please [open new issues there](https://github.com/exelearning/exelearning/issues/new),
and browse [existing `omeka-s`-labeled issues](https://github.com/exelearning/exelearning/issues?q=is%3Aissue+label%3Aomeka-s)
before reporting a bug or requesting a feature.

## License

This module is licensed under the AGPL v3 or later.
