<?php
declare(strict_types=1);

namespace ExeLearning\Service;

/**
 * Canonical registry of formats offered by the embed multi-format download
 * split-button. The actual format generation is produced client-side by the
 * eXeLearning `SharedExporters` bundle; this class only describes the
 * options exposed in the UI and the filename suffix convention.
 */
final class DownloadFormats
{
    /**
     * @return array<int, array<string, mixed>>
     */
    public static function all(): array
    {
        return [
            [
                'id' => 'elpx',
                'label' => 'Download .elpx', // @translate
                'suffix' => '.elpx',
                'mime' => 'application/zip',
                'client' => false,
            ],
            [
                'id' => 'html5',
                'label' => 'Web', // @translate
                'suffix' => '_web.zip',
                'mime' => 'application/zip',
                'client' => true,
            ],
            [
                'id' => 'scorm12',
                'label' => 'SCORM 1.2', // @translate
                'suffix' => '_scorm.zip',
                'mime' => 'application/zip',
                'client' => true,
            ],
            [
                'id' => 'ims',
                'label' => 'IMS Package', // @translate
                'suffix' => '_ims.zip',
                'mime' => 'application/zip',
                'client' => true,
            ],
            [
                'id' => 'epub3',
                'label' => 'EPUB3', // @translate
                'suffix' => '.epub',
                'mime' => 'application/epub+zip',
                'client' => true,
            ],
        ];
    }

    /**
     * Canonical whitelist of every known format id (used as a sanitizer
     * allowlist).
     *
     * @return string[]
     */
    public static function defaultIds(): array
    {
        return array_map(static fn ($f) => $f['id'], self::all());
    }

    /**
     * Formats enabled by default when the module is freshly configured.
     *
     * Conservative subset (elpx + html5 + scorm12); the admin can opt
     * into IMS / EPUB3 from Module → Settings.
     *
     * @return string[]
     */
    public static function enabledByDefault(): array
    {
        return ['elpx', 'html5', 'scorm12'];
    }

    /**
     * Sanitize a stored or submitted list of format ids.
     *
     * @param mixed $input  Array, comma-separated string, or null/missing.
     * @return string[]     Canonical-ordered subset of {@see self::all()}.
     */
    public static function sanitize($input): array
    {
        if (is_string($input)) {
            $input = array_filter(array_map('trim', explode(',', $input)));
        }
        if (!is_array($input)) {
            return self::defaultIds();
        }

        $valid = self::defaultIds();
        $set = array_map('strval', $input);
        $out = [];
        foreach ($valid as $id) {
            if (in_array($id, $set, true)) {
                $out[] = $id;
            }
        }
        return $out;
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function get(string $id): ?array
    {
        foreach (self::all() as $fmt) {
            if ($fmt['id'] === $id) {
                return $fmt;
            }
        }
        return null;
    }


    /**
     * Render the multi-format split-button as HTML.
     *
     * Shared between the file renderer and the public/admin item partials so
     * the markup stays consistent. The `<a>`/`<button>` elements expose the
     * data attributes consumed by `asset/js/omeka-exe-download.js`.
     *
     * @param \Laminas\View\Renderer\PhpRenderer            $view
     * @param \Omeka\Api\Representation\MediaRepresentation $media
     * @param string[]                                      $formatIds
     * @param string                                        $variant
     *        'default' (public site) or 'admin'. Both render the active
     *        theme's `.button`; 'admin' only adds a modifier class.
     */
    public static function renderSplitButton($view, $media, array $formatIds, string $variant = 'default'): string
    {
        $editorInstalled = \ExeLearning\Service\EditorBundle::isAvailable();

        $items = [];
        foreach ($formatIds as $id) {
            $fmt = self::get($id);
            if (!$fmt) {
                continue;
            }
            // Without the bundled editor only the raw `.elpx` download
            // works (it's just the original attachment). Mark the others as
            // disabled so the UI is honest about what is reachable.
            $fmt['disabled'] = $fmt['client'] && !$editorInstalled;
            $items[] = $fmt;
        }
        if (empty($items)) {
            return '';
        }

        // If the editor is missing and the .elpx item is enabled, promote it
        // as the primary action so the visible button stays functional.
        if (!$editorInstalled) {
            usort($items, static function (array $a, array $b): int {
                return ($a['disabled'] ? 1 : 0) <=> ($b['disabled'] ? 1 : 0);
            });
        }

        $primary = array_shift($items);
        $dropdown = $items;

        // Prefer the original uploaded filename (`source()`) over the storage
        // filename (`filename()`, which is the SHA1 hash) so downloads land
        // with a human-readable name like `really-simple-test-project_web.zip`
        // instead of `<hash>_web.zip`.
        $sourceName = '';
        if (method_exists($media, 'source') && $media->source()) {
            $sourceName = (string) $media->source();
        } elseif (method_exists($media, 'filename')) {
            $sourceName = (string) $media->filename();
        }
        $slug = pathinfo($sourceName ?: ('media-' . $media->id()), PATHINFO_FILENAME);
        $slug = preg_replace('/[^A-Za-z0-9._-]+/', '-', $slug) ?: ('media-' . $media->id());

        $dataAttrs = sprintf(
            'data-media-id="%d" data-elp-url="%s" data-slug="%s"',
            $media->id(),
            $view->escapeHtmlAttr($media->originalUrl()),
            $view->escapeHtmlAttr($slug)
        );

        // Both variants use the active theme's own `.button`, so the toolbar
        // looks like the rest of the admin or of the public theme; the variant
        // only tags the root for context-specific tweaks.
        $rootClasses = 'exelearning-download';
        if ($variant === 'admin') {
            $rootClasses .= ' exelearning-download--admin';
        }

        $html = '<div class="' . $rootClasses . '" ' . $dataAttrs . '>';
        $html .= self::renderItem($view, $primary, true);

        if (!empty($dropdown)) {
            $html .= '<button type="button" class="button exelearning-download__toggle" aria-haspopup="true" aria-expanded="false" aria-label="'
                . $view->escapeHtmlAttr($view->translate('More download formats')) . '">';
            $html .= '<span class="o-icon-exelearning-caret" aria-hidden="true"></span>';
            $html .= '</button>';
            $html .= '<ul class="exelearning-download__menu" role="menu" hidden>';
            foreach ($dropdown as $fmt) {
                $html .= '<li role="none">' . self::renderItem($view, $fmt, false) . '</li>';
            }
            $html .= '</ul>';
        }

        $html .= '</div>';
        return $html;
    }

    /**
     * Enqueue the download orchestrator JS and i18n payload exactly once
     * per request.
     *
     * @param \Laminas\View\Renderer\PhpRenderer $view
     */
    public static function enqueueDownloadAssets($view): void
    {
        // Keyed on the view instance rather than a plain flag: Omeka builds one
        // PhpRenderer per request, so "once per view" is "once per request",
        // and the guard no longer survives across the whole PHP process the way
        // a function-static does. That difference only shows up under PHPUnit,
        // where a single process renders many independent views and an
        // unresettable flag silently disabled every assertion after the first.
        //
        // SplObjectStorage, not spl_object_id(): ids are recycled once an
        // object is collected, so an id-keyed array could match a *new* view
        // against a freed one and skip the enqueue. Holding the views costs one
        // entry per request in production and a few hundred bytes under test.
        static $enqueuedFor = null;
        if ($enqueuedFor === null) {
            $enqueuedFor = new \SplObjectStorage();
        }
        if ($enqueuedFor->offsetExists($view)) {
            return;
        }
        $enqueuedFor->offsetSet($view, null);
        $view->headScript()->appendFile(
            $view->assetUrl('js/omeka-exe-download.js', 'ExeLearning')
        );
        $i18n = json_encode([
            'preparing' => $view->translate('Preparing download…'),
            'failed' => $view->translate('Download failed. Please try again.'),
        ], JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP);
        $view->headScript()->appendScript('window.OMEKA_EXE_DOWNLOAD_I18N = ' . $i18n . ';');
    }

    /**
     * @param \Laminas\View\Renderer\PhpRenderer $view
     * @param array<string, mixed>               $fmt
     */
    private static function renderItem($view, array $fmt, bool $isPrimary): string
    {
        // The primary action is a theme button; menu entries are plain rows.
        $classes = $isPrimary ? 'button exelearning-download__primary' : 'exelearning-download__item';
        $disabled = !empty($fmt['disabled']);
        if ($disabled) {
            $classes .= ' exelearning-download__item--disabled';
        }
        $label = $view->translate((string) $fmt['label']);

        $icon = $isPrimary ? '<span class="o-icon-exelearning-download" aria-hidden="true"></span>' : '';

        $title = $disabled
            ? $view->escapeHtmlAttr($view->translate('This format requires a compatible embedded editor.'))
            : '';

        if ($fmt['id'] === 'elpx') {
            return sprintf(
                '<a href="#" class="%s" data-format="%s" data-suffix="%s" download role="%s"%s>'
                    . '%s<span class="exelearning-download__label">%s</span>'
                . '</a>',
                $view->escapeHtmlAttr($classes),
                $view->escapeHtmlAttr($fmt['id']),
                $view->escapeHtmlAttr($fmt['suffix']),
                $isPrimary ? 'button' : 'menuitem',
                $title ? ' title="' . $title . '"' : '',
                $icon,
                $view->escapeHtml($label)
            );
        }

        return sprintf(
            '<button type="button" class="%s" data-format="%s" data-suffix="%s" data-mime="%s" role="%s"%s%s>'
                . '%s<span class="exelearning-download__label">%s</span>'
            . '</button>',
            $view->escapeHtmlAttr($classes),
            $view->escapeHtmlAttr($fmt['id']),
            $view->escapeHtmlAttr($fmt['suffix']),
            $view->escapeHtmlAttr($fmt['mime']),
            $isPrimary ? 'button' : 'menuitem',
            $disabled ? ' disabled aria-disabled="true"' : '',
            $title ? ' title="' . $title . '"' : '',
            $icon,
            $view->escapeHtml($label)
        );
    }
}
