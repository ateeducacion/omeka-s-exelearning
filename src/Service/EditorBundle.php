<?php

declare(strict_types=1);

namespace ExeLearning\Service;

/**
 * Read-only view of the static eXeLearning editor bundled with the module.
 *
 * The embedded editor is a release artifact: official release packages ship
 * it pre-built under dist/static/, and that bundle is the only editor source
 * the module ever uses. There is no runtime install or update path; when the
 * bundle is missing (a source checkout without `make build-editor`) or
 * invalid, embedded editing is disabled. See ADR-28-01.
 */
class EditorBundle
{
    public const UNAVAILABLE_MESSAGE = 'Editing requires an embedded editor with isolated preview. Install a compatible module package or build a matching editor with "make build-editor".'; // @translate

    /**
     * Get the bundled editor directory path.
     */
    public static function getPath(): string
    {
        return static::getModuleDir() . '/dist/static';
    }

    // Older builds also had an index and assets but ran previews on the Omeka origin.
    // The release build verifies the exact player version before packaging.
    public static function isAvailable(): bool
    {
        $path = static::getPath();
        foreach (['/index.html', '/app/preview.html', '/app/embedding/manifest.json'] as $entry) {
            $file = $path . $entry;
            if (!is_file($file) || !is_readable($file) || !filesize($file)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Base module directory holding dist/static/.
     *
     * Resolved through late static binding so tests can point the helper at a
     * fixture directory by subclassing.
     */
    protected static function getModuleDir(): string
    {
        return dirname(__DIR__, 2);
    }
}
