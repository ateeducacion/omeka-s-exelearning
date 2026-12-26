<?php

declare(strict_types=1);

namespace ExeLearningTest\Service;

use ExeLearning\Service\ZipSafety;
use PHPUnit\Framework\TestCase;
use ZipArchive;

/**
 * Unit tests for ZipSafety.
 *
 * @covers \ExeLearning\Service\ZipSafety
 */
class ZipSafetyTest extends TestCase
{
    private string $tmpRoot;

    protected function setUp(): void
    {
        $this->tmpRoot = sys_get_temp_dir() . '/exelearning-zipsafety-' . uniqid();
        mkdir($this->tmpRoot, 0755, true);
    }

    protected function tearDown(): void
    {
        $this->removeDirectory($this->tmpRoot);
    }

    private function removeDirectory(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        foreach (array_diff(scandir($dir), ['.', '..']) as $f) {
            $p = $dir . '/' . $f;
            is_dir($p) ? $this->removeDirectory($p) : @unlink($p);
        }
        @rmdir($dir);
    }

    private function makeZip(array $entries): string
    {
        $path = $this->tmpRoot . '/in-' . uniqid() . '.zip';
        $zip = new ZipArchive();
        $zip->open($path, ZipArchive::CREATE);
        foreach ($entries as $name => $contents) {
            $zip->addFromString($name, $contents);
        }
        $zip->close();
        return $path;
    }

    // ------------------------------------------------------------------
    // isUnsafeEntry()
    // ------------------------------------------------------------------

    /**
     * @dataProvider unsafeEntryProvider
     */
    public function testIsUnsafeEntryRejects(string $name): void
    {
        $this->assertTrue(ZipSafety::isUnsafeEntry($name));
    }

    public function unsafeEntryProvider(): array
    {
        return [
            'empty' => [''],
            'leading slash' => ['/etc/passwd'],
            'backslash' => ['a\\b.txt'],
            'parent traversal' => ['../evil.css'],
            'parent traversal txt' => ['../evil.txt'],
            'absolute path txt' => ['/absolute/path.txt'],
            'mid traversal' => ['a/../../evil'],
            'trailing dotdot' => ['a/..'],
            'stream wrapper' => ['php://filter/x'],
            'phar wrapper' => ['phar://evil'],
            'http wrapper' => ['http://evil/x'],
            'backslash folder' => ['folder\\evil.txt'],
        ];
    }

    /**
     * @dataProvider safeEntryProvider
     */
    public function testIsUnsafeEntryAllows(string $name): void
    {
        $this->assertFalse(ZipSafety::isUnsafeEntry($name));
    }

    public function safeEntryProvider(): array
    {
        return [
            'root file' => ['index.html'],
            'nested' => ['app/js/main.js'],
            'dir entry' => ['libs/'],
            'dotfile' => ['.htaccess'],
            'name with dots' => ['a.b.c.css'],
            'dotdot in filename' => ['my..file.txt'],
        ];
    }

    /**
     * The table is corpus/entry-names.json of https://github.com/ateeducacion/elpx-test-corpus, v0.6.0.
     * PATH_TOO_DEEP is left out: extract() limits the folders it creates instead.
     */
    public function testEntryFiltersAgreeWithTheCorpus(): void
    {
        $names = json_decode(file_get_contents(__DIR__ . '/../../fixtures/entry-names.json'), true)['names'];
        $this->assertNotEmpty($names);
        foreach ($names as $n) {
            if ($n['refuse'] === 'PATH_TOO_DEEP') {
                continue;
            }
            $refused = ZipSafety::isUnsafeEntry($n['name']) || ZipSafety::isForbiddenEntry($n['name']);
            $this->assertSame($n['refuse'] !== null, $refused, json_encode($n));
        }
    }

    // ------------------------------------------------------------------
    // isForbiddenEntry()
    // ------------------------------------------------------------------

    /**
     * @dataProvider forbiddenEntryProvider
     */
    public function testIsForbiddenEntryRejects(string $name): void
    {
        $this->assertTrue(ZipSafety::isForbiddenEntry($name));
    }

    public function forbiddenEntryProvider(): array
    {
        return [
            // Server-configuration files.
            'htaccess' => ['.htaccess'],
            'htaccess uppercase' => ['.HTACCESS'],
            'nested htaccess' => ['folder/.htaccess'],
            'htpasswd' => ['.htpasswd'],
            'user ini' => ['.user.ini'],
            'nested user ini' => ['assets/.user.ini'],
            'php ini' => ['php.ini'],
            'web config' => ['web.config'],
            // Server-executable extensions (case-insensitive).
            'php script' => ['shell.php'],
            'phtml uppercase' => ['assets/shell.PHTML'],
            'phar payload' => ['assets/payload.phar'],
            'pht script' => ['assets/shell.pht'],
            'phtm script' => ['assets/shell.phtm'],
            'phps source' => ['assets/shell.phps'],
            'phpt test' => ['assets/shell.phpt'],
            'php3 script' => ['assets/shell.php3'],
            'php4 script' => ['assets/shell.php4'],
            'php5 script' => ['assets/shell.php5'],
            'php7 script' => ['assets/shell.php7'],
            'php8 script' => ['assets/shell.php8'],
            'shtml script' => ['assets/shell.shtml'],
            'cgi script' => ['assets/run.cgi'],
            'perl script' => ['assets/run.pl'],
            'python script' => ['assets/run.py'],
            'asp script' => ['assets/run.asp'],
            'aspx script' => ['assets/run.aspx'],
            'jsp script' => ['assets/run.jsp'],
            'jspx script' => ['assets/run.jspx'],
            'php trailing tab' => ['file.php' . "\t"],
            'php trailing newline' => ['file.php' . "\n"],
            // Extension smuggling: PHP family in any position, trailing dot/space.
            'php double ext' => ['shell.php.txt'],
            'php mid ext upper' => ['assets/x.PHP.png'],
            'php trailing dot' => ['file.php.'],
            'php trailing space' => ['file.php '],
            'php backslash dir' => ['folder\\shell.PHP'],
            // On Windows this suffix names the file itself.
            'php stream' => ['shell.php::$DATA'],
            'htaccess stream' => ['.htaccess::$DATA'],
            'php stream and dot' => ['shell.php.::$DATA'],
            'php trailing colon' => ['shell.php:'],
            'php5 ini' => ['php5.ini'],
            'php after a colon' => ['a/x:shell.php'],
            'cgi after a colon' => ['a/b c:run.cgi'],
            'shtm page' => ['page.shtm'],
            'cshtml page' => ['assets/run.cshtml'],
            'ashx handler' => ['assets/run.ashx'],
            'asmx service' => ['assets/run.asmx'],
            'fcgi script' => ['assets/run.fcgi'],
            'stm include' => ['assets/run.stm'],
        ];
    }

    /**
     * @dataProvider forbiddenSafeEntryProvider
     */
    public function testIsForbiddenEntryAllows(string $name): void
    {
        $this->assertFalse(ZipSafety::isForbiddenEntry($name));
    }

    public function forbiddenSafeEntryProvider(): array
    {
        return [
            'content xml' => ['content.xml'],
            'index html' => ['index.html'],
            'app js' => ['assets/app.js'],
            'long chinese name' => ['a/' . str_repeat('微', 251) . '.png'],
            'stm before pdf' => ['assets/datasheet.stm.pdf'],
            'colon in a name' => ['assets/10:30.png'],
            'code before colon' => ['assets/main.py: bucles.png'],
            'colon before php' => ['assets/Tema 1: PHP.pdf'],
            // eXeLearning names each page after its title.
            'page titled php' => ['html/php.html'],
            'page titled stm' => ['html/stm.html'],
            'style css' => ['assets/style.css'],
            'image svg' => ['assets/image.svg'],
            'readme txt' => ['assets/readme.txt'],
            // Regression guards: PHP-family-only policy must not over-block these.
            'polish png' => ['flags/pl.png'],
            'python svg' => ['icons/py.svg'],
            'perl png' => ['icons/chart.pl.png'],
            'python txt' => ['notes/py.txt'],
            'cgi double ext' => ['assets/shell.cgi.txt'],
            'asp double ext' => ['assets/shell.asp.txt'],
            'minified js' => ['assets/jquery.min.js'],
        ];
    }

    // ------------------------------------------------------------------
    // extractFile() / extract()
    // ------------------------------------------------------------------

    public function testExtractFileWritesAllEntries(): void
    {
        $zip = $this->makeZip([
            'index.html' => '<html></html>',
            'app/main.js' => 'console.log(1)',
            'libs/dir/' => '',
        ]);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest);

        $this->assertFileExists($dest . '/index.html');
        $this->assertFileExists($dest . '/app/main.js');
        $this->assertSame('<html></html>', file_get_contents($dest . '/index.html'));
        $this->assertSame('console.log(1)', file_get_contents($dest . '/app/main.js'));
    }

    public function testExtractFileStripsPrefix(): void
    {
        $zip = $this->makeZip([
            'theme/' => '',
            'theme/style.css' => 'a{}',
            'theme/img/bg.png' => 'png',
            'outside.css' => 'b{}',
        ]);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest, ZipSafety::DEFAULT_MAX_FILES, ZipSafety::DEFAULT_MAX_TOTAL_BYTES, 'theme/');

        $this->assertFileExists($dest . '/style.css');
        $this->assertFileExists($dest . '/img/bg.png');
        $this->assertFileDoesNotExist($dest . '/outside.css');
        $this->assertDirectoryDoesNotExist($dest . '/theme');
    }

    public function testExtractFileThrowsOnMissingArchive(): void
    {
        $this->expectException(\RuntimeException::class);
        ZipSafety::extractFile($this->tmpRoot . '/nope.zip', $this->tmpRoot . '/out');
    }

    public function testExtractFileThrowsOnNonZip(): void
    {
        $bogus = $this->tmpRoot . '/bogus.zip';
        file_put_contents($bogus, 'not a zip');
        $this->expectException(\RuntimeException::class);
        ZipSafety::extractFile($bogus, $this->tmpRoot . '/out');
    }

    public function testExtractRejectsTraversalEntry(): void
    {
        // addFromString preserves the literal name; extract() must refuse it.
        $zip = $this->makeZip(['../escape.txt' => 'pwn']);
        $dest = $this->tmpRoot . '/out';

        $this->expectException(\RuntimeException::class);
        try {
            ZipSafety::extractFile($zip, $dest);
        } finally {
            // The escaped file must never have been written outside dest.
            $this->assertFileDoesNotExist($this->tmpRoot . '/escape.txt');
        }
    }

    public function testExtractRejectsForbiddenEntry(): void
    {
        // Inert text contents only; no executable code is included.
        $zip = $this->makeZip([
            'content.xml' => '<package></package>',
            'index.html' => '<html><body>ok</body></html>',
            '.htaccess' => "AddType application/x-httpd-php .txt\n",
            'payload.txt' => 'inert text payload',
        ]);
        $dest = $this->tmpRoot . '/out';

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessageMatches('/forbidden archive entry/');
        try {
            ZipSafety::extractFile($zip, $dest);
        } finally {
            // The forbidden entry and its companion payload must not be left behind.
            $this->assertFileDoesNotExist($dest . '/.htaccess');
            $this->assertFileDoesNotExist($dest . '/payload.txt');
            // Atomic rejection: even the benign entries listed before the forbidden
            // one must not have been written (validate-then-write two-pass).
            $this->assertFileDoesNotExist($dest . '/content.xml');
            $this->assertFileDoesNotExist($dest . '/index.html');
        }
    }

    public function testExtractRejectsExecutableEntry(): void
    {
        // The entry is named like a PHP script but holds inert text only.
        $zip = $this->makeZip([
            'content.xml' => '<package></package>',
            'index.html' => '<html><body>ok</body></html>',
            'payload.php' => 'inert placeholder text',
        ]);
        $dest = $this->tmpRoot . '/out';

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessageMatches('/forbidden archive entry/');
        try {
            ZipSafety::extractFile($zip, $dest);
        } finally {
            $this->assertFileDoesNotExist($dest . '/payload.php');
            // Atomic rejection: benign entries listed before the forbidden one are
            // not written either.
            $this->assertFileDoesNotExist($dest . '/content.xml');
            $this->assertFileDoesNotExist($dest . '/index.html');
        }
    }

    public function testExtractRejectsTooManyEntries(): void
    {
        $zip = $this->makeZip([
            'a.txt' => '1',
            'b.txt' => '2',
            'c.txt' => '3',
        ]);
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessageMatches('/too many entries/');
        ZipSafety::extractFile($zip, $this->tmpRoot . '/out', 2);
    }

    public function testExtractEnforcesUncompressedSizeCap(): void
    {
        // A single entry larger than the cap (zip-bomb proxy). The cap is on
        // bytes actually written, so a highly-compressible payload still trips.
        $zip = $this->makeZip(['big.bin' => str_repeat('A', 5000)]);
        $dest = $this->tmpRoot . '/out';

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessageMatches('/uncompressed size/');
        try {
            ZipSafety::extractFile($zip, $dest, ZipSafety::DEFAULT_MAX_FILES, 1000);
        } finally {
            // Partial output of the oversized entry must be cleaned up.
            $this->assertFileDoesNotExist($dest . '/big.bin');
        }
    }

    public function testExtractAllowsArchiveWithinCaps(): void
    {
        $zip = $this->makeZip(['small.txt' => str_repeat('x', 100)]);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest, 10, 1000);

        $this->assertFileExists($dest . '/small.txt');
        $this->assertSame(100, strlen((string) file_get_contents($dest . '/small.txt')));
    }

    public function testExtractAllowsExactlyTheMaximumEntryCount(): void
    {
        $zip = $this->makeZip(['a.txt' => '1', 'b.txt' => '2']);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest, 2);

        $this->assertFileExists($dest . '/a.txt');
        $this->assertFileExists($dest . '/b.txt');
    }

    public function testExtractCountsTheFoldersItCreates(): void
    {
        // Three entries that need four folders.
        $zip = $this->makeZip(['a/one.txt' => '1', 'b/c/' => '', 'd/two.txt' => '2']);

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('Archive contains too many folders.');
        ZipSafety::extractFile($zip, $this->tmpRoot . '/out', 3);
    }

    public function testExtractAllowsExactlyTheMaximumFolderCount(): void
    {
        // A folder shared by several entries counts once.
        $zip = $this->makeZip(['a/b/' => '', 'a/b/one.txt' => '1', 'a/b/c/two.txt' => '2']);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest, 3);

        $this->assertFileExists($dest . '/a/b/one.txt');
        $this->assertFileExists($dest . '/a/b/c/two.txt');
    }

    public function testExtractAllowsExactlyTheMaximumTotalBytes(): void
    {
        $zip = $this->makeZip(['exact.bin' => str_repeat('x', 100)]);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest, ZipSafety::DEFAULT_MAX_FILES, 100);

        $this->assertSame(100, strlen((string) file_get_contents($dest . '/exact.bin')));
    }

    public function testExtractWritesZeroByteEntries(): void
    {
        $zip = $this->makeZip(['empty.txt' => '']);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest);

        $this->assertFileExists($dest . '/empty.txt');
        $this->assertSame('', file_get_contents($dest . '/empty.txt'));
    }

    public function testExtractWithPrefixSkipsNamesThatOnlyShareThePrefixText(): void
    {
        $zip = $this->makeZip([
            'theme/style.css' => 'a{}',
            'theme-other/style.css' => 'b{}',
        ]);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest, ZipSafety::DEFAULT_MAX_FILES, ZipSafety::DEFAULT_MAX_TOTAL_BYTES, 'theme/');

        $this->assertFileExists($dest . '/style.css');
        $this->assertDirectoryDoesNotExist($dest . '/theme-other');
    }

    public function testExtractCreatesNestedDirectories(): void
    {
        $zip = $this->makeZip(['a/b/c/deep.txt' => 'deep']);
        $dest = $this->tmpRoot . '/out';

        ZipSafety::extractFile($zip, $dest);

        $this->assertDirectoryExists($dest . '/a/b/c');
        $this->assertSame('deep', file_get_contents($dest . '/a/b/c/deep.txt'));
    }

    public function testExtractThrowsWhenDirectoryEntryCollidesWithExistingFile(): void
    {
        $dest = $this->tmpRoot . '/out';
        mkdir($dest, 0755, true);
        // 'a' already exists as a regular file, so creating dir 'a' must fail.
        file_put_contents($dest . '/a', 'i-am-a-file');
        $zip = $this->makeZip(['a/b.txt' => 'x']);

        $this->expectException(\RuntimeException::class);
        ZipSafety::extractFile($zip, $dest);
    }

    public function testExtractThrowsWhenTargetPathIsExistingDirectory(): void
    {
        $dest = $this->tmpRoot . '/out';
        // 'x' already exists as a directory, so opening it as a file must fail.
        mkdir($dest . '/x', 0755, true);
        $zip = $this->makeZip(['x' => 'file-content']);

        $this->expectException(\RuntimeException::class);
        ZipSafety::extractFile($zip, $dest);
    }
}
