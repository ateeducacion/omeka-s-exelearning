<?php
declare(strict_types=1);

namespace ExeLearningTest\Service;

use ExeLearning\Service\PreviewSnapshotStore;
use PHPUnit\Framework\TestCase;
use ZipArchive;

class PreviewSnapshotStoreTest extends TestCase
{
    private PreviewSnapshotStore $store;
    private string $root;

    protected function setUp(): void
    {
        $this->root = sys_get_temp_dir() . '/exelearning-' . bin2hex(random_bytes(6));
        $this->store = new PreviewSnapshotStore($this->root);
    }

    protected function tearDown(): void
    {
        if (is_dir($this->root)) {
            $files = new \RecursiveIteratorIterator(
                new \RecursiveDirectoryIterator($this->root, \FilesystemIterator::SKIP_DOTS),
                \RecursiveIteratorIterator::CHILD_FIRST
            );
            foreach ($files as $file) {
                $file->isDir() ? rmdir($file->getPathname()) : unlink($file->getPathname());
            }
            rmdir($this->root);
        }
    }

    private function publish(array $files, ?string $id = null): array
    {
        $input = tempnam(sys_get_temp_dir(), 'upload');
        try {
            $zip = new ZipArchive();
            $zip->open($input, ZipArchive::OVERWRITE);
            foreach ($files as $name => $contents) {
                $zip->addFromString($name, $contents);
            }
            $zip->close();
            return $this->store->replace(7, 42, $input, $id);
        } finally {
            unlink($input);
        }
    }

    public function testInvalidReplacementsKeepThePriorRevisionAndCleanStaging(): void
    {
        $id = $this->publish(['index.html' => 'original', 'path/a+b.mp4' => 'movie'])['previewId'];
        $tree = $this->store->contentDir($id);
        $this->assertSame('movie', file_get_contents("$tree/path/a+b.mp4"));
        $entries = scandir("$this->root/$id");
        foreach ([
            ['what?.txt' => 'nonportable'],
            ['File.txt' => 'a', 'file.txt' => 'b'],
            ['../outside' => 'traversal'],
            ['directory.php/file.js' => 'implicit parent'],
            ['shell.php.png' => 'executable'],
            ['.htaccess' => 'denied'],
        ] as $files) {
            $result = $this->publish(['index.html' => 'replacement'] + $files, $id);
            $this->assertSame('invalid_entry', $result['error']);
            $this->assertSame($tree, $this->store->contentDir($id));
            $this->assertSame('original', file_get_contents("$tree/index.html"));
            $this->assertSame($entries, scandir("$this->root/$id"));
        }
        $this->assertSame('missing_index', $this->publish(['file.txt' => 'no page'])['error']);
        $this->assertSame('invalid_zip', $this->store->replace(7, 42, __FILE__, null)['error']);
        $this->assertSame(['.', '..', $id], scandir($this->root));
        $this->assertSame($id, $this->publish(['index.html' => 'fresh'], $id)['previewId']);
        $this->assertDirectoryDoesNotExist($tree);
        $this->assertSame('fresh', file_get_contents($this->store->contentDir($id) . '/index.html'));
    }

    public function testReadRenewsALiveDraftAndExpiredDraftsAreNeverRevived(): void
    {
        $id = $this->publish(['index.html' => 'test'])['previewId'];
        $meta = "$this->root/$id/meta.json";
        touch($meta, time() - 1790);
        clearstatcache();
        $this->assertNotNull($this->store->contentDir($id));
        clearstatcache();
        $this->assertGreaterThan(time() - 60, filemtime($meta));
        touch($meta, time() - 1801);
        clearstatcache();
        $this->assertNull($this->store->contentDir($id));
        $this->assertSame(404, $this->store->deleteOwned($id, 7, 42)['status']);
        $this->assertSame(404, $this->publish(['index.html' => 'test'], $id)['status']);
        $this->assertDirectoryDoesNotExist("$this->root/$id");
        $this->assertNull($this->store->contentDir('../' . $id));
    }

    public function testPreviewRootMustBePrivateOnUnix(): void
    {
        $id = $this->publish(['index.html' => 'private'])['previewId'];
        if (DIRECTORY_SEPARATOR === '/') {
            chmod($this->root, 0755);
            clearstatcache();
            $this->assertSame(500, $this->publish(['index.html' => 'another'])['status']);
            $this->assertNull($this->store->contentDir($id));
            chmod($this->root, 0700);
            clearstatcache();
        }
        $this->assertNotNull($this->store->contentDir($id));
    }

    public function testCorruptMetadataCannotSelectAnArbitraryDirectory(): void
    {
        $id = $this->publish(['index.html' => 'test'])['previewId'];
        $meta = "$this->root/$id/meta.json";
        foreach (['bad json', '{"owner":7,"media":42,"revision":"../other"}', '{"owner":7,"media":42,"revision":[]}'] as $value) {
            file_put_contents($meta, $value);
            $this->assertNull($this->store->contentDir($id));
            $this->assertSame(404, $this->store->deleteOwned($id, 7, 42)['status']);
        }
    }
}
