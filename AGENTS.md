# ExeLearning for Omeka S

Upload, preview and edit ELPX media. PHP 8.3 is the minimum source-compatibility target;
check `config/module.ini` and CI for supported Omeka S and runtime versions.
`CLAUDE.md` and `.github/copilot-instructions.md` point here.

## Working rules

- Write guidance, new documentation and PRs in English. Use English `feature/` or `hotfix/` branches.
- Read the implementation and callers first. Extend Omeka through its existing hooks, routes and
  service factories; do not patch core or introduce a parallel framework.
- Keep uploaded content behind `ContentController`. Preserve ZIP/path validation, iframe isolation,
  content-type-specific headers, CSRF checks and authorization as separate boundaries.
- Derive the request prefix from the request URI (`extractBasePath()` in the controllers and the
  renderer); `getBasePath()` is unreliable in scoped installations. Keep the embedded editor and
  uploaded preview as separate trust contexts.
- PSR2 applies. Factories stay wiring-only. Test stubs are in `test/Stubs/`; collaborator doubles
  are in `test/ExeLearningTest/Doubles/`. Preserve gettext translation handling.

## Verification and commands

```sh
make lint              # PSR2 plus architecture records
make test              # PHPUnit
make test-coverage     # full suite plus MIN_COVERAGE gate
make architecture-check
```

PHP changes must pass lint and the full coverage gate. `MIN_COVERAGE` is a ratchet (90 currently),
covering `src/` and root `Module.php`, excluding factories; never lower it or narrow measurement to
make a change pass. See ADR-32-01. Guidance-only changes require frontmatter/link/symlink checks,
workflow validation and archive exclusions; run `make architecture-check` as well.
Report failures and missing prerequisites explicitly; fix the cause without weakening the gate.

`make up`, `make shell`, `make down` manage the local development environment.
`make build-editor` uses Bun and the editor source checkout. `make package VERSION=X.Y.Z` builds
an artifact and rewrites metadata; use the release skill before invoking it.

## Skills

Load only the skill matching the work. Community Omeka S skills are vendored under
`.agents/skills/`; local `exelearning-*` skills hold this repository's procedures.
When community and project-specific skills conflict, follow the project-specific
skills and the accepted architecture decisions.

| Skill | Task |
| --- | --- |
| `omeka-s-router` | Orient a task that spans module, Blueprint, Playground and compose files |
| `omeka-s-module-development` | Upstream Omeka S module structure, lifecycle and packaging |
| `omeka-s-testing` | Upstream PHPUnit, fixtures and CI guidance |
| `omeka-s-mutation-testing` | Infection and StrykerJS campaigns and survivor triage |
| `omeka-s-security` | ACL, input, upload and template security review |
| `omeka-s-blueprints` | `blueprint.json` authoring and validation |
| `omeka-s-playground` | Playground previews and share links |
| `omeka-s-docker` | `docker-compose.yml` and the `erseco/alpine-omeka-s` image |
| `omeka-s-rest-api` | `/api/exelearning` and REST/JSON-LD integration |
| `exelearning-module-development` | This module's lifecycle, wiring, settings and storage |
| `exelearning-testing` | This module's stubs, doubles and coverage gate |
| `omeka-s-api-and-adapters` | API listeners, entity/representation payloads and custom endpoints |
| `elpx-editor-boundaries` | ZIP extraction, content proxy, preview and editor messages |
| `add-service`, `add-route`, `add-event` | Concrete integration procedures |
| `verify`, `release`, `i18n` | Verification, packaging and translation workflows |
| `github-actions-hardening` | CI workflow review and changes |

For durable architecture decisions and significant cross-cutting changes, read
[the record procedure](.agents/references/architecture-records.md) and `docs/architecture/README.md`.
Use PR tracking numbers, preserve accepted history, and run `make architecture-check`.
Do not create architecture records for routine guidance or copy edits.

`.distignore` controls the release ZIP; `.gitattributes` controls source archives. They serve distinct
purposes. Keep agent tooling out of both, while retaining `dist/static/` in the release.

## Agent skills and automation

Read the matching skill in `.agents/skills/` when its task applies; load its references only as needed.
Claude Code uses symlinks in `.claude/skills/`, with `CLAUDE.md` pointing here.
Keep local procedures specific to this repository and update them when their paths or contracts change.

`github-actions-hardening` covers workflow changes. Repository policy uses version tags, not commit
SHAs: `actions/checkout@v7`, `peter-evans/create-pull-request@v8`. The exception is
`erseco/update-agent-skills`, pinned to a reviewed commit SHA with its version in a comment.
Use least-privilege jobs and pass untrusted values through environment variables, never inline scripts.

Install external skills with `gh skills install OWNER/REPO PATH --dir .agents/skills`;
refresh them with `gh skills update --all`. Keep vendored files verbatim and retain provenance
and licenses. Project rules take precedence over upstream advice. The weekly/manual updater opens
reviewable PRs; review instructions as behavior changes. Default-token PRs do not automatically run CI.
See [the skill assessment](.agents/references/skill-assessment.md) for the selection rationale.
