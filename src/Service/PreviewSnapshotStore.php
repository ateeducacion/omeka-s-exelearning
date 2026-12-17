<?php
declare(strict_types=1);

namespace ExeLearning\Service;

use ExeLearningOmeka\ContentDelivery\PreviewArchive;

require_once dirname(__DIR__, 2) . '/lib/content-delivery/PreviewArchive.php';

/** Private, short-lived ZIP snapshots for editors using the HTTP preview protocol. */
final class PreviewSnapshotStore
{
    private const ID = '/\A[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\z/';
    private const TTL = 1800;

    public function __construct(private string $root)
    {
    }

    /** @return array{previewId:string}|array{status:int,error:string} */
    public function replace(int $owner, int $media, string $archive, ?string $id): array
    {
        $error = ['status' => 500, 'error' => 'Could not store the preview.'];
        if (!$this->privateRoot(true)) {
            return $error;
        }
        $this->sweep();
        $previous = null;
        if ($id === null) {
            $bytes = random_bytes(16);
            $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
            $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
            $id = vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
            if (!@mkdir("$this->root/$id", 0700)) {
                return $error;
            }
        } else {
            $previous = $this->owned($id, $owner, $media);
            if (isset($previous['error'])) {
                return $previous;
            }
        }

        // Publish the pointer last. A failed extraction cannot alter the live files or their validators.
        $dir = "$this->root/$id";
        $revision = bin2hex(random_bytes(16));
        $tree = "$dir/$revision";
        $pending = "$tree.json";
        $published = false;
        try {
            if (!@mkdir($tree, 0700)) {
                return $error;
            }
            $reason = PreviewArchive::extract(
                $archive,
                $tree,
                10000,
                ZipSafety::DEFAULT_MAX_TOTAL_BYTES,
                static fn(string $path): bool => !ZipSafety::isForbiddenEntry($path)
            );
            if ($reason !== null) {
                return $reason === 'storage' ? $error : ['status' => 400, 'error' => $reason];
            }
            $meta = json_encode(compact('owner', 'media', 'revision'), JSON_THROW_ON_ERROR);
            if (@file_put_contents($pending, $meta) !== strlen($meta) || !@rename($pending, "$dir/meta.json")) {
                return $error;
            }
            $published = true;
            if ($previous) {
                $this->removeTree($dir . '/' . $previous['revision']);
            }
            return ['previewId' => $id];
        } finally {
            if (!$published) {
                @unlink($pending);
                $this->removeTree($tree);
                if (!$previous) {
                    @rmdir($dir);
                }
            }
        }
    }

    public function contentDir(string $id): ?string
    {
        $meta = $this->metadata($id);
        if (!$meta) {
            return null;
        }
        $dir = "$this->root/$id";
        $path = $dir . '/' . $meta['revision'];
        if (is_link($path) || !is_dir($path)) {
            return null;
        }
        @touch("$dir/meta.json");
        return $path;
    }

    /** @return array{status:int,error:string}|null */
    public function deleteOwned(string $id, int $owner, int $media): ?array
    {
        $meta = $this->owned($id, $owner, $media);
        if (isset($meta['error'])) {
            return $meta;
        }
        $dir = "$this->root/$id";
        if (!@unlink("$dir/meta.json")) {
            return ['status' => 500, 'error' => 'Could not revoke the preview.'];
        }
        $this->removeTree($dir);
        return null;
    }

    private function owned(string $id, int $owner, int $media): array
    {
        $meta = $this->metadata($id);
        if (!$meta) {
            return ['status' => 404, 'error' => 'Preview not found.'];
        }
        if ($meta['owner'] !== $owner || $meta['media'] !== $media) {
            return ['status' => 403, 'error' => 'Forbidden'];
        }
        return $meta;
    }

    // Another account on a shared host may have created the predictable directory in /tmp.
    private function privateRoot(bool $create = false): bool
    {
        if ($create && !is_dir($this->root)) {
            @mkdir($this->root, 0700);
        }
        if (is_link($this->root) || !is_dir($this->root) || !is_writable($this->root)) {
            return false;
        }
        if (DIRECTORY_SEPARATOR !== '/') {
            return true;
        }
        $mode = fileperms($this->root);
        return $mode !== false && ($mode & 0077) === 0
            && (!function_exists('posix_geteuid') || fileowner($this->root) === posix_geteuid());
    }

    private function metadata(string $id): ?array
    {
        $dir = "$this->root/$id";
        $file = "$dir/meta.json";
        if (!preg_match(self::ID, $id) || !$this->privateRoot() || is_link($dir) || is_link($file)
            || @filemtime($file) <= time() - self::TTL
        ) {
            return null;
        }
        $meta = json_decode((string) @file_get_contents($file), true);
        if (!is_int($meta['owner'] ?? null) || !is_int($meta['media'] ?? null)
            || !is_string($meta['revision'] ?? null) || !preg_match('/\A[a-f0-9]{32}\z/', $meta['revision'])
        ) {
            return null;
        }
        return $meta;
    }

    private function sweep(): void
    {
        foreach (new \DirectoryIterator($this->root) as $entry) {
            $dir = $entry->getPathname();
            if (preg_match(self::ID, $entry->getFilename()) && !$entry->isLink() && $entry->isDir()
                && (@filemtime("$dir/meta.json") ?: $entry->getMTime()) <= time() - self::TTL
            ) {
                $this->removeTree($dir);
            }
        }
    }

    private function removeTree(string $path): void
    {
        if (is_link($path) || !is_dir($path)) {
            @unlink($path);
            return;
        }
        $items = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($path, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($items as $item) {
            $item->isLink() || !$item->isDir() ? @unlink($item->getPathname()) : @rmdir($item->getPathname());
        }
        @rmdir($path);
    }
}
