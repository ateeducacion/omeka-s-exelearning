<?php

declare(strict_types=1);

namespace ExeLearningTest\Service;

use ExeLearning\Service\ElpFileService;
use ExeLearningTest\Doubles\FakeMediaEntity;
use ExeLearningTest\Doubles\RecordingEntityManager;
use Omeka\Api\Representation\MediaRepresentation;
use Omeka\Api\Manager as ApiManager;
use Doctrine\ORM\EntityManager;
use PHPUnit\Framework\TestCase;
use ReflectionClass;
use ZipArchive;

/**
 * Unit tests for ElpFileService.
 *
 * @covers \ExeLearning\Service\ElpFileService
 */
class ElpFileServiceTest extends TestCase
{
    private string $testDir;
    private string $filesPath;
    private ElpFileService $service;

    protected function setUp(): void
    {
        $this->testDir = sys_get_temp_dir() . '/exelearning-test-' . uniqid();
        $this->filesPath = $this->testDir . '/files';

        mkdir($this->testDir, 0755, true);
        mkdir($this->filesPath . '/original', 0755, true);

        // Create service with stub dependencies
        $this->service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $this->testDir . '/exelearning',
            $this->filesPath
        );
    }

    protected function tearDown(): void
    {
        $this->removeDirectory($this->testDir);
    }

    private function removeDirectory(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        $files = array_diff(scandir($dir), ['.', '..']);
        foreach ($files as $file) {
            $path = $dir . '/' . $file;
            is_dir($path) ? $this->removeDirectory($path) : unlink($path);
        }
        rmdir($dir);
    }

    private function createTestZip(string $path, array $files): void
    {
        $zip = new ZipArchive();
        $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);
        foreach ($files as $name => $content) {
            $zip->addFromString($name, $content);
        }
        $zip->close();
    }

    // =========================================================================
    // validateElpFile() tests
    // =========================================================================

    public function testValidateElpFileWithContentV3Xml(): void
    {
        $zipPath = $this->testDir . '/test.elpx';
        $this->createTestZip($zipPath, [
            'contentv3.xml' => '<?xml version="1.0"?><content></content>',
            'index.html' => '<html></html>',
        ]);

        $this->assertTrue($this->service->validateElpFile($zipPath));
    }

    public function testValidateElpFileWithContentXml(): void
    {
        $zipPath = $this->testDir . '/test.elpx';
        $this->createTestZip($zipPath, [
            'content.xml' => '<?xml version="1.0"?><content></content>',
        ]);

        $this->assertTrue($this->service->validateElpFile($zipPath));
    }

    public function testValidateElpFileWithIndexHtmlOnly(): void
    {
        $zipPath = $this->testDir . '/test.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html><body>Test</body></html>',
        ]);

        $this->assertTrue($this->service->validateElpFile($zipPath));
    }

    public function testValidateElpFileReturnsFalseForEmptyZip(): void
    {
        $zipPath = $this->testDir . '/empty.zip';
        $this->createTestZip($zipPath, [
            'random.txt' => 'Some random content',
        ]);

        $this->assertFalse($this->service->validateElpFile($zipPath));
    }

    public function testValidateElpFileReturnsFalseForNonExistentFile(): void
    {
        $this->assertFalse($this->service->validateElpFile('/non/existent/file.elpx'));
    }

    public function testValidateElpFileReturnsFalseForInvalidZip(): void
    {
        $path = $this->testDir . '/invalid.zip';
        file_put_contents($path, 'This is not a zip file');

        $this->assertFalse($this->service->validateElpFile($path));
    }

    // =========================================================================
    // getMediaHash() tests
    // =========================================================================

    public function testGetMediaHashReturnsHash(): void
    {
        $expectedHash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_extracted_hash' => $expectedHash]
        );

        $this->assertEquals($expectedHash, $this->service->getMediaHash($media));
    }

    public function testGetMediaHashReturnsNullWhenNoHash(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            []
        );

        $this->assertNull($this->service->getMediaHash($media));
    }

    /**
     * @dataProvider notAnExtractionFolderProvider
     * @param mixed $stored
     */
    public function testGetMediaHashReturnsNullUnlessItIsASha1($stored): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_extracted_hash' => $stored]
        );

        $this->assertNull($this->service->getMediaHash($media));
    }

    /**
     * @return array<string, array{0: mixed}>
     */
    public function notAnExtractionFolderProvider(): array
    {
        $sha1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';

        return [
            'empty' => [''],
            'another name' => ['other'],
            'a path' => [$sha1 . '/content'],
            'a path before it' => ['../' . $sha1],
            'one character less' => [substr($sha1, 1)],
            'one character more' => [$sha1 . '0'],
            'capital letters' => [strtoupper($sha1)],
            'a line break at the end' => [$sha1 . "\n"],
            'not text' => [[$sha1]],
        ];
    }

    // =========================================================================
    // hasPreview() tests
    // =========================================================================

    public function testHasPreviewReturnsTrue(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_has_preview' => '1']
        );

        $this->assertTrue($this->service->hasPreview($media));
    }

    public function testHasPreviewReturnsFalse(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_has_preview' => '0']
        );

        $this->assertFalse($this->service->hasPreview($media));
    }

    public function testHasPreviewReturnsFalseWhenNotSet(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            []
        );

        $this->assertFalse($this->service->hasPreview($media));
    }

    // =========================================================================
    // isProcessed() tests
    // =========================================================================

    public function testIsProcessedReturnsTrueWhenMarked(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_processed' => '1']
        );

        $this->assertTrue($this->service->isProcessed($media));
    }

    public function testIsProcessedReturnsFalseWhenNotMarked(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_has_preview' => '1']
        );

        $this->assertFalse($this->service->isProcessed($media));
    }

    public function testIsProcessedReturnsFalseWhenAbsent(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            []
        );

        $this->assertFalse($this->service->isProcessed($media));
    }

    // =========================================================================
    // getMediaFilePath() tests
    // =========================================================================

    public function testGetMediaFilePath(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'abc123.elpx',
            1
        );

        $expected = $this->filesPath . '/original/abc123.elpx';
        $this->assertEquals($expected, $this->service->getMediaFilePath($media));
    }

    // =========================================================================
    // generateHash() tests (protected method)
    // =========================================================================

    public function testGenerateHashReturns40CharHex(): void
    {
        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('generateHash');
        $method->setAccessible(true);

        $hash = $method->invokeArgs($this->service, [$this->testDir . '/test.txt']);

        $this->assertEquals(40, strlen($hash));
        $this->assertMatchesRegularExpression('/^[a-f0-9]{40}$/', $hash);
    }

    public function testGenerateHashIsUnique(): void
    {
        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('generateHash');
        $method->setAccessible(true);

        $hash1 = $method->invokeArgs($this->service, [$this->testDir . '/test1.txt']);
        $hash2 = $method->invokeArgs($this->service, [$this->testDir . '/test2.txt']);

        $this->assertNotEquals($hash1, $hash2);
    }

    // =========================================================================
    // deleteDirectory() tests (protected method)
    // =========================================================================

    public function testDeleteDirectoryRemovesDirectory(): void
    {
        $dir = $this->testDir . '/to-delete';
        mkdir($dir . '/subdir', 0755, true);
        file_put_contents($dir . '/file.txt', 'test');
        file_put_contents($dir . '/subdir/nested.txt', 'nested');

        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('deleteDirectory');
        $method->setAccessible(true);
        $method->invokeArgs($this->service, [$dir]);

        $this->assertDirectoryDoesNotExist($dir);
    }

    public function testDeleteDirectoryDoesNothingForNonExistent(): void
    {
        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('deleteDirectory');
        $method->setAccessible(true);

        // Should not throw
        $method->invokeArgs($this->service, ['/non/existent/directory']);
        $this->assertTrue(true);
    }

    // =========================================================================
    // extractZip() tests (protected method)
    // =========================================================================

    public function testExtractZipExtractsFiles(): void
    {
        $zipPath = $this->testDir . '/test.zip';
        $extractPath = $this->testDir . '/extracted';

        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
            'css/styles.css' => 'body { color: red; }',
        ]);

        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('extractZip');
        $method->setAccessible(true);
        $method->invokeArgs($this->service, [$zipPath, $extractPath]);

        $this->assertFileExists($extractPath . '/index.html');
        $this->assertFileExists($extractPath . '/css/styles.css');
    }

    public function testExtractZipThrowsForInvalidZip(): void
    {
        $invalidPath = $this->testDir . '/invalid.zip';
        file_put_contents($invalidPath, 'not a zip');

        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('extractZip');
        $method->setAccessible(true);

        $this->expectException(\Exception::class);
        $this->expectExceptionMessage('Failed to extract ZIP file');
        $method->invokeArgs($this->service, [$invalidPath, $this->testDir . '/out']);
    }

    // =========================================================================
    // log() tests (protected method)
    // =========================================================================

    public function testLogDoesNothingWithoutLogger(): void
    {
        $reflection = new ReflectionClass($this->service);
        $method = $reflection->getMethod('log');
        $method->setAccessible(true);

        // Should not throw - just does nothing without a logger
        $method->invokeArgs($this->service, ['info', 'Test message']);
        $this->assertTrue(true);
    }

    // =========================================================================
    // createSecurityHtaccess() tests (protected method)
    // =========================================================================

    public function testCreateSecurityHtaccess(): void
    {
        $basePath = $this->testDir . '/exelearning';
        mkdir($basePath, 0755, true);

        // Create service with this base path
        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath
        );

        $reflection = new ReflectionClass($service);
        $method = $reflection->getMethod('createSecurityHtaccess');
        $method->setAccessible(true);
        $method->invoke($service);

        $htaccessPath = $basePath . '/.htaccess';
        $this->assertFileExists($htaccessPath);

        $content = file_get_contents($htaccessPath);
        $this->assertStringContainsString('Deny from all', $content);
        $this->assertStringContainsString('Require all denied', $content);
    }

    // =========================================================================
    // cleanupMediaByHash() tests
    // =========================================================================

    public function testCleanupMediaByHashIgnoresAnEmptyHash(): void
    {
        // entity.remove.post hands Module a Doctrine entity, so cleanup goes
        // through the hash rather than a representation.
        $this->service->cleanupMediaByHash('');
        $this->assertDirectoryExists($this->testDir);
    }

    public function testCleanupMediaByHashOnlyRemovesAnExtractionFolder(): void
    {
        $basePath = $this->testDir . '/exelearning';
        $sha1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        mkdir($basePath . '/' . $sha1 . '/content', 0755, true);
        mkdir($basePath . '/other', 0755);

        $this->service->cleanupMediaByHash('other');
        $this->service->cleanupMediaByHash($sha1 . '/content');
        $this->assertDirectoryExists($basePath . '/other');
        $this->assertDirectoryExists($basePath . '/' . $sha1 . '/content');

        $this->service->cleanupMediaByHash($sha1);
        $this->assertDirectoryDoesNotExist($basePath . '/' . $sha1);
    }

    public function testCleanupMediaByHashKeepsAFolderThatAnotherMediaUses(): void
    {
        // An item copied through the API by an earlier version names the same
        // folder as the first one.
        $sha1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $folder = $this->testDir . '/exelearning/' . $sha1;
        mkdir($folder, 0755, true);
        $database = $this->mediaTable(['exelearning_extracted_hash' => $sha1]);
        $service = $this->serviceOn($database);

        $service->cleanupMediaByHash($sha1);
        $this->assertDirectoryExists($folder);

        $database->exec('DELETE FROM media');
        $service->cleanupMediaByHash($sha1);
        $this->assertDirectoryDoesNotExist($folder);
    }

    public function testCleanupMediaByHashOnlyLooksAtTheFolderOfOtherMedia(): void
    {
        $sha1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $folder = $this->testDir . '/exelearning/' . $sha1;
        mkdir($folder, 0755, true);

        $this->serviceOn($this->mediaTable(['title' => $sha1], null))->cleanupMediaByHash($sha1);
        $this->assertDirectoryDoesNotExist($folder);
    }

    /**
     * @dataProvider newExtractionProvider
     */
    public function testANewExtractionKeepsAFolderThatAnotherMediaUses(string $method): void
    {
        $sha1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $folder = $this->testDir . '/exelearning/' . $sha1;
        mkdir($folder, 0755, true);
        $path = $this->testDir . '/new.elpx';
        $this->createTestZip($path, ['index.html' => '<html></html>', 'content.xml' => '<ode></ode>']);
        copy($path, $this->filesPath . '/original/shared.elpx');
        $data = ['exelearning_extracted_hash' => $sha1];
        $media = new MediaRepresentation('http://example.com/shared.elpx', 'Test File', 'shared.elpx', 1, $data);

        $this->serviceOn($this->mediaTable($data))->$method($media, $path);
        $this->assertDirectoryExists($folder);

        $this->serviceOn($this->mediaTable())->$method($media, $path);
        $this->assertDirectoryDoesNotExist($folder);
    }

    /**
     * @return array<string, array{0: string}>
     */
    public function newExtractionProvider(): array
    {
        return ['process again' => ['processUploadedFile'], 'replace' => ['replaceFile']];
    }

    /**
     * A media table with a row for each value, so that the query really runs.
     *
     * @param mixed ...$rows
     */
    private function mediaTable(...$rows): \PDO
    {
        $database = new \PDO('sqlite::memory:');
        $database->exec('CREATE TABLE media (data TEXT)');
        foreach ($rows as $data) {
            $database->prepare('INSERT INTO media VALUES (?)')->execute([json_encode($data)]);
        }
        return $database;
    }

    private function serviceOn(\PDO $database): ElpFileService
    {
        $entityManager = new class($database) extends EntityManager {
            private \PDO $database;

            public function __construct(\PDO $database)
            {
                $this->database = $database;
            }

            public function getConnection()
            {
                return new class($this->database) {
                    private \PDO $database;

                    public function __construct(\PDO $database)
                    {
                        $this->database = $database;
                    }

                    public function fetchOne(string $sql, array $params = [])
                    {
                        $statement = $this->database->prepare($sql);
                        $statement->execute($params);
                        return $statement->fetchColumn();
                    }
                };
            }
        };
        return new ElpFileService(new ApiManager(), $entityManager, $this->testDir . '/exelearning', $this->filesPath);
    }

    // =========================================================================
    // isExeLearningMedia() — what this module actually claims
    // =========================================================================

    /**
     * @dataProvider claimedMediaProvider
     * @param array<string, mixed> $mediaData
     */
    public function testIsExeLearningMediaClaimsElpxAndNothingElse(
        string $filename,
        array $mediaData,
        bool $expected
    ): void {
        $media = new MediaRepresentation(
            'http://example.com/' . $filename,
            'Test File',
            $filename,
            1,
            $mediaData
        );

        $this->assertSame($expected, ElpFileService::isExeLearningMedia($media));
    }

    /**
     * @return array<string, array{0: string, 1: array<string, mixed>, 2: bool}>
     */
    public function claimedMediaProvider(): array
    {
        return [
            'elpx' => ['course.elpx', [], true],
            'uppercase elpx' => ['COURSE.ELPX', [], true],
            // .zip is an installation-wide type; claiming it stamped this
            // module's renderer onto every archive on the site.
            'plain zip' => ['archive.zip', [], false],
            'plain zip uppercase' => ['ARCHIVE.ZIP', [], false],
            'octet-stream-ish binary' => ['blob.bin', [], false],
            'pdf' => ['doc.pdf', [], false],
            'no extension' => ['course', [], false],
            // A package extracted under the old, looser rule keeps working: it
            // is keyed off the module's own marker, not an extension it no
            // longer advertises.
            'zip this module extracted' => ['legacy.zip', ['exelearning_extracted_hash' => 'abc'], true],
            'zip with an empty marker' => ['legacy.zip', ['exelearning_extracted_hash' => ''], false],
        ];
    }

    // =========================================================================
    // Processing-failure marker
    // =========================================================================

    public function testProcessingErrorIsAbsentByDefault(): void
    {
        $media = new MediaRepresentation('http://e/f.elpx', 'T', 'f.elpx', 1, []);

        $this->assertNull($this->service->getProcessingError($media));
        $this->assertFalse($this->service->hasProcessingError($media));
    }

    public function testProcessingErrorReadsTheRecordedReason(): void
    {
        $media = new MediaRepresentation('http://e/f.elpx', 'T', 'f.elpx', 1, [
            'exelearning_process_error' => 'Media file not found: /srv/original/f.elpx',
        ]);

        $this->assertSame(
            'Media file not found: /srv/original/f.elpx',
            $this->service->getProcessingError($media)
        );
        $this->assertTrue($this->service->hasProcessingError($media));
    }

    public function testAClearedMarkerDoesNotCountAsAFailure(): void
    {
        $media = new MediaRepresentation('http://e/f.elpx', 'T', 'f.elpx', 1, [
            'exelearning_process_error' => '',
        ]);

        $this->assertNull($this->service->getProcessingError($media));
        $this->assertFalse($this->service->hasProcessingError($media));
    }

    public function testAFailedProcessingAttemptRecordsWhyAndRethrows(): void
    {
        // Without the marker, an unreadable file never reaches the processed
        // flag, so the admin view re-extracted and re-logged it on every render.
        $entity = new FakeMediaEntity('missing.elpx', 7, []);
        $service = new ElpFileService(
            new ApiManager(),
            new RecordingEntityManager($entity),
            $this->testDir . '/exelearning',
            $this->filesPath
        );
        $media = new MediaRepresentation('http://e/m.elpx', 'T', 'missing.elpx', 7, []);

        try {
            $service->processUploadedFile($media);
            $this->fail('processUploadedFile() must still throw');
        } catch (\Throwable $e) {
            $this->assertStringContainsString('Media file not found', $e->getMessage());
        }

        $this->assertStringContainsString(
            'Media file not found',
            $entity->data['exelearning_process_error'] ?? ''
        );
    }

    public function testBookkeepingFailureNeverMasksTheRealError(): void
    {
        // Recording why processing failed must not replace the reason it failed.
        $brokenEntityManager = new class extends EntityManager {
            public function find(string $className, $id)
            {
                throw new \RuntimeException('entity manager closed');
            }
        };
        $service = new ElpFileService(
            new ApiManager(),
            $brokenEntityManager,
            $this->testDir . '/exelearning',
            $this->filesPath
        );
        $media = new MediaRepresentation('http://e/m.elpx', 'T', 'missing.elpx', 7, []);

        $this->expectException(\Exception::class);
        $this->expectExceptionMessageMatches('/Media file not found/');

        $service->processUploadedFile($media);
    }

    public function testASuccessfulProcessClearsAStaleFailureMarker(): void
    {
        $zipPath = $this->filesPath . '/original/good.elpx';
        $this->createTestZip($zipPath, [
            'content.xml' => '<odeNavStructureSync/>',
            'index.html' => '<html></html>',
        ]);

        $entity = new FakeMediaEntity('good.elpx', 8, [
            'exelearning_process_error' => 'Media file not found',
        ]);
        $service = new ElpFileService(
            new ApiManager(),
            new RecordingEntityManager($entity),
            $this->testDir . '/exelearning',
            $this->filesPath
        );
        $media = new MediaRepresentation('http://e/g.elpx', 'T', 'good.elpx', 8, [
            'exelearning_process_error' => 'Media file not found',
        ]);

        $service->processUploadedFile($media);

        $this->assertSame('', $entity->data['exelearning_process_error']);
        $this->assertSame('1', $entity->data['exelearning_processed']);
    }

    public function testProcessingRecordsItsFolderWhenTheDataIsNotAnArray(): void
    {
        // Omeka stores any JSON value sent as the data of a new media.
        $this->createTestZip($this->filesPath . '/original/text.elpx', [
            'index.html' => '<html></html>',
        ]);
        $entity = new class {
            /** @var mixed */
            public $data = 'text';

            public function getData()
            {
                return $this->data;
            }

            public function setData($data): void
            {
                $this->data = $data;
            }
        };
        $service = new ElpFileService(
            new ApiManager(),
            new RecordingEntityManager($entity),
            $this->testDir . '/exelearning',
            $this->filesPath
        );

        $result = $service->processUploadedFile(
            new MediaRepresentation('http://e/t.elpx', 'T', 'text.elpx', 9, [])
        );

        $this->assertSame($result['hash'], $entity->data['exelearning_extracted_hash']);
        $this->assertSame('1', $entity->data['exelearning_processed']);
    }

    // =========================================================================
    // isTeacherModeVisible() tests
    // =========================================================================

    public function testIsTeacherModeVisibleReturnsFalseWhenNotSet(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            []
        );

        $this->assertFalse($this->service->isTeacherModeVisible($media));
    }

    public function testIsTeacherModeVisibleReturnsFalseForZero(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_teacher_mode_visible' => '0']
        );

        $this->assertFalse($this->service->isTeacherModeVisible($media));
    }

    public function testIsTeacherModeVisibleReturnsFalseForFalse(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_teacher_mode_visible' => 'false']
        );

        $this->assertFalse($this->service->isTeacherModeVisible($media));
    }

    public function testIsTeacherModeVisibleReturnsFalseForNo(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_teacher_mode_visible' => 'no']
        );

        $this->assertFalse($this->service->isTeacherModeVisible($media));
    }

    public function testIsTeacherModeVisibleReturnsTrueForOne(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_teacher_mode_visible' => '1']
        );

        $this->assertTrue($this->service->isTeacherModeVisible($media));
    }

    public function testIsTeacherModeVisibleReturnsTrueForYes(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_teacher_mode_visible' => 'yes']
        );

        $this->assertTrue($this->service->isTeacherModeVisible($media));
    }

    // =========================================================================
    // setTeacherModeVisible() tests
    // =========================================================================

    public function testSetTeacherModeVisibleCallsUpdateMediaData(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1
        );

        // Should not throw - updateMediaData handles entity not found gracefully
        $this->service->setTeacherModeVisible($media, true);
        $this->assertTrue(true);
    }

    public function testSetTeacherModeVisibleFalse(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1
        );

        // Should not throw
        $this->service->setTeacherModeVisible($media, false);
        $this->assertTrue(true);
    }

    // =========================================================================
    // Additional validateElpFile tests
    // =========================================================================

    public function testValidateElpFileWithAllContentTypes(): void
    {
        // Test with contentv3.xml, content.xml, and index.html together
        $zipPath = $this->testDir . '/complete.elpx';
        $this->createTestZip($zipPath, [
            'contentv3.xml' => '<?xml version="1.0"?><content></content>',
            'content.xml' => '<?xml version="1.0"?><content></content>',
            'index.html' => '<html><body>Test</body></html>',
            'css/styles.css' => 'body { color: red; }',
        ]);

        $this->assertTrue($this->service->validateElpFile($zipPath));
    }

    // =========================================================================
    // getMediaFilePath edge cases
    // =========================================================================

    public function testGetMediaFilePathWithSubdirectory(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/subdir/file.elpx',
            'Test File',
            'subdir/abc123.elpx',
            1
        );

        $expected = $this->filesPath . '/original/subdir/abc123.elpx';
        $this->assertEquals($expected, $this->service->getMediaFilePath($media));
    }

    // =========================================================================
    // processUploadedFile() tests
    // =========================================================================

    public function testProcessUploadedFileThrowsWhenFileNotExists(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'nonexistent.elpx',
            1
        );

        $this->expectException(\Exception::class);
        $this->expectExceptionMessage('Media file not found');
        $this->service->processUploadedFile($media);
    }

    public function testProcessUploadedFileExtractsContent(): void
    {
        // Create a test zip file in the files directory
        $zipPath = $this->filesPath . '/original/test.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html><body>Test</body></html>',
            'contentv3.xml' => '<?xml version="1.0"?><content></content>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/test.elpx',
            'Test File',
            'test.elpx',
            1
        );

        $result = $this->service->processUploadedFile($media);

        $this->assertArrayHasKey('hash', $result);
        $this->assertArrayHasKey('hasPreview', $result);
        $this->assertArrayHasKey('extractPath', $result);
        $this->assertTrue($result['hasPreview']);
        $this->assertDirectoryExists($result['extractPath']);
        $this->assertFileExists($result['extractPath'] . '/index.html');
    }

    public function testProcessUploadedFileWithoutIndexHtml(): void
    {
        $zipPath = $this->filesPath . '/original/no-index.elpx';
        $this->createTestZip($zipPath, [
            'contentv3.xml' => '<?xml version="1.0"?><content></content>',
            'content/page1.html' => '<html></html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/no-index.elpx',
            'Test File',
            'no-index.elpx',
            1
        );

        $result = $this->service->processUploadedFile($media);

        $this->assertFalse($result['hasPreview']);
    }

    public function testProcessUploadedFileCreatesBasePathIfNotExists(): void
    {
        // Remove the base path if it exists
        $basePath = $this->testDir . '/exelearning-new';

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath
        );

        $zipPath = $this->filesPath . '/original/new-test.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/new-test.elpx',
            'Test File',
            'new-test.elpx',
            1
        );

        $result = $service->processUploadedFile($media);

        $this->assertDirectoryExists($basePath);
        $this->assertFileExists($basePath . '/.htaccess');
    }

    public function testProcessUploadedFileCreatesHtaccessIfMissing(): void
    {
        // Create base path without .htaccess
        $basePath = $this->testDir . '/exelearning-htaccess';
        mkdir($basePath, 0755, true);
        // Ensure no .htaccess exists
        @unlink($basePath . '/.htaccess');

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath
        );

        $zipPath = $this->filesPath . '/original/htaccess-test.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/htaccess-test.elpx',
            'Test File',
            'htaccess-test.elpx',
            1
        );

        $result = $service->processUploadedFile($media);

        $this->assertFileExists($basePath . '/.htaccess');
    }

    // =========================================================================
    // replaceFile() tests
    // =========================================================================

    public function testReplaceFileThrowsForInvalidFile(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1
        );

        // Create an invalid file (not a zip)
        $invalidPath = $this->testDir . '/invalid.txt';
        file_put_contents($invalidPath, 'This is not a zip');

        $this->expectException(\Exception::class);
        $this->expectExceptionMessage('Invalid eXeLearning file');
        $this->service->replaceFile($media, $invalidPath);
    }

    public function testReplaceFileWithValidFile(): void
    {
        // Create original file
        $originalPath = $this->filesPath . '/original/replace-test.elpx';
        $this->createTestZip($originalPath, [
            'index.html' => '<html>Original</html>',
        ]);

        // Create new file to replace with
        $newPath = $this->testDir . '/new-file.elpx';
        $this->createTestZip($newPath, [
            'index.html' => '<html>New content</html>',
            'contentv3.xml' => '<?xml version="1.0"?><content></content>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/replace-test.elpx',
            'Test File',
            'replace-test.elpx',
            1
        );

        $result = $this->service->replaceFile($media, $newPath);

        $this->assertArrayHasKey('hash', $result);
        $this->assertArrayHasKey('hasPreview', $result);
        $this->assertTrue($result['hasPreview']);
    }

    public function testReplaceFileCleansUpOldContent(): void
    {
        // Create base path and old extracted content
        $basePath = $this->testDir . '/exelearning-cleanup';
        $oldHash = sha1('old');
        $oldExtractPath = $basePath . '/' . $oldHash;
        mkdir($oldExtractPath, 0755, true);
        file_put_contents($oldExtractPath . '/old-file.html', 'old content');

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath
        );

        // Create original file
        $originalPath = $this->filesPath . '/original/cleanup-test.elpx';
        $this->createTestZip($originalPath, [
            'index.html' => '<html>Original</html>',
        ]);

        // Create new file
        $newPath = $this->testDir . '/new-cleanup.elpx';
        $this->createTestZip($newPath, [
            'index.html' => '<html>New</html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/cleanup-test.elpx',
            'Test File',
            'cleanup-test.elpx',
            1,
            ['exelearning_extracted_hash' => $oldHash]
        );

        $result = $service->replaceFile($media, $newPath);

        // Old directory should be deleted
        $this->assertDirectoryDoesNotExist($oldExtractPath);
        // New directory should exist
        $this->assertDirectoryExists($result['extractPath']);
    }

    // =========================================================================
    // updateMediaData() tests (via EntityManager stub)
    // =========================================================================

    public function testUpdateMediaDataLogsError(): void
    {
        // Test that updateMediaData handles entity not found
        $basePath = $this->testDir . '/exelearning-update';

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath,
            null
        );

        // Create test file
        $originalPath = $this->filesPath . '/original/log-test.elpx';
        $this->createTestZip($originalPath, [
            'index.html' => '<html></html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/log-test.elpx',
            'Test File',
            'log-test.elpx',
            999  // Non-existent ID
        );

        $result = $service->processUploadedFile($media);

        // Should complete without throwing
        $this->assertArrayHasKey('hash', $result);
    }

    // =========================================================================
    // Constructor and property tests
    // =========================================================================

    public function testServiceConstructorSetsProperties(): void
    {
        $api = new ApiManager();
        $entityManager = new EntityManager();
        $basePath = '/test/base/path';
        $filesPath = '/test/files/path';

        $service = new ElpFileService($api, $entityManager, $basePath, $filesPath);

        $reflection = new ReflectionClass($service);

        $basePathProp = $reflection->getProperty('basePath');
        $basePathProp->setAccessible(true);
        $this->assertEquals($basePath, $basePathProp->getValue($service));

        $filesPathProp = $reflection->getProperty('filesPath');
        $filesPathProp->setAccessible(true);
        $this->assertEquals($filesPath, $filesPathProp->getValue($service));
    }

    public function testServiceConstructorWithNullLogger(): void
    {
        $api = new ApiManager();
        $entityManager = new EntityManager();
        $basePath = '/test/base/path';
        $filesPath = '/test/files/path';

        $service = new ElpFileService($api, $entityManager, $basePath, $filesPath, null);

        $reflection = new ReflectionClass($service);
        $loggerProp = $reflection->getProperty('logger');
        $loggerProp->setAccessible(true);
        $this->assertNull($loggerProp->getValue($service));
    }

    public function testServiceConstructorWithoutLogger(): void
    {
        $api = new ApiManager();
        $entityManager = new EntityManager();
        $basePath = '/test/base/path';
        $filesPath = '/test/files/path';

        // Call without logger argument
        $service = new ElpFileService($api, $entityManager, $basePath, $filesPath);

        $reflection = new ReflectionClass($service);
        $loggerProp = $reflection->getProperty('logger');
        $loggerProp->setAccessible(true);
        $this->assertNull($loggerProp->getValue($service));
    }

    // =========================================================================
    // log() tests with actual logger
    // =========================================================================

    public function testLogCallsLoggerInfo(): void
    {
        $logger = new \Laminas\Log\Logger();

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $this->testDir . '/exelearning',
            $this->filesPath,
            $logger
        );

        $reflection = new ReflectionClass($service);
        $method = $reflection->getMethod('log');
        $method->setAccessible(true);
        $method->invokeArgs($service, ['info', 'Test info message']);

        $messages = $logger->getMessages();
        $this->assertCount(1, $messages);
        $this->assertEquals('info', $messages[0]['level']);
        $this->assertStringContainsString('Test info message', $messages[0]['message']);
    }

    public function testLogCallsLoggerErr(): void
    {
        $logger = new \Laminas\Log\Logger();

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $this->testDir . '/exelearning',
            $this->filesPath,
            $logger
        );

        $reflection = new ReflectionClass($service);
        $method = $reflection->getMethod('log');
        $method->setAccessible(true);
        $method->invokeArgs($service, ['err', 'Test error message']);

        $messages = $logger->getMessages();
        $this->assertCount(1, $messages);
        $this->assertEquals('err', $messages[0]['level']);
    }

    public function testLogCallsLoggerWarn(): void
    {
        $logger = new \Laminas\Log\Logger();

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $this->testDir . '/exelearning',
            $this->filesPath,
            $logger
        );

        $reflection = new ReflectionClass($service);
        $method = $reflection->getMethod('log');
        $method->setAccessible(true);
        $method->invokeArgs($service, ['warn', 'Test warning message']);

        $messages = $logger->getMessages();
        $this->assertCount(1, $messages);
        $this->assertEquals('warn', $messages[0]['level']);
    }

    // =========================================================================
    // updateMediaData() tests with entity found
    // =========================================================================

    public function testUpdateMediaDataWithEntityFound(): void
    {
        $logger = new \Laminas\Log\Logger();

        // Create a mock entity manager that returns a media entity
        $mockMediaEntity = new class {
            private array $data = [];
            public function getData(): ?array { return $this->data; }
            public function setData(array $data): void { $this->data = $data; }
        };

        $mockEntityManager = new class($mockMediaEntity) extends EntityManager {
            private $entity;
            public function __construct($entity) { $this->entity = $entity; }
            public function find(string $class, $id) {
                return $this->entity;
            }
            public function persist($entity): void {}
            public function flush(): void {}
            public function refresh($entity): void {}
        };

        $basePath = $this->testDir . '/exelearning-update-entity';
        $service = new ElpFileService(
            new ApiManager(),
            $mockEntityManager,
            $basePath,
            $this->filesPath,
            $logger
        );

        // Create a test zip file
        $zipPath = $this->filesPath . '/original/update-entity-test.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/update-entity-test.elpx',
            'Test File',
            'update-entity-test.elpx',
            1
        );

        $result = $service->processUploadedFile($media);

        $this->assertArrayHasKey('hash', $result);
        // Check that the entity data was set
        $entityData = $mockMediaEntity->getData();
        $this->assertArrayHasKey('exelearning_extracted_hash', $entityData);
        $this->assertArrayHasKey('exelearning_has_preview', $entityData);
    }

    // =========================================================================
    // Error handling edge cases
    // =========================================================================

    public function testProcessUploadedFileLogsDebugInfo(): void
    {
        $logger = new \Laminas\Log\Logger();

        $basePath = $this->testDir . '/exelearning-debug';
        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath,
            $logger
        );

        $zipPath = $this->filesPath . '/original/debug-test.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
            'contentv3.xml' => '<?xml version="1.0"?>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/debug-test.elpx',
            'Test File',
            'debug-test.elpx',
            1
        );

        $service->processUploadedFile($media);

        // Should have logged multiple info messages
        $messages = $logger->getMessages();
        $infoMessages = array_filter($messages, fn($m) => $m['level'] === 'info');
        $this->assertGreaterThan(3, count($infoMessages));
    }

    // =========================================================================
    // Screenshot detection / URL tests
    // =========================================================================

    public function testHasScreenshotReturnsFalseWhenNotSet(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            []
        );

        $this->assertFalse($this->service->hasScreenshot($media));
    }

    public function testHasScreenshotReturnsTrueWhenFlagged(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_has_screenshot' => '1']
        );

        $this->assertTrue($this->service->hasScreenshot($media));
    }

    public function testHasScreenshotReturnsFalseForZeroFlag(): void
    {
        $media = new MediaRepresentation(
            'http://example.com/file.elpx',
            'Test File',
            'file.elpx',
            1,
            ['exelearning_has_screenshot' => '0']
        );

        $this->assertFalse($this->service->hasScreenshot($media));
    }

    public function testProcessUploadedFileDetectsScreenshot(): void
    {
        $zipPath = $this->filesPath . '/original/with-screenshot.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
            'contentv3.xml' => '<?xml version="1.0"?><c/>',
            'screenshot.png' => 'fake png bytes',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/with-screenshot.elpx',
            'With Screenshot',
            'with-screenshot.elpx',
            1
        );

        $result = $this->service->processUploadedFile($media);

        $this->assertArrayHasKey('hasScreenshot', $result);
        $this->assertTrue($result['hasScreenshot']);
        $this->assertFileExists($result['extractPath'] . '/screenshot.png');
    }

    public function testProcessUploadedFileWithoutScreenshot(): void
    {
        $zipPath = $this->filesPath . '/original/no-screenshot.elpx';
        $this->createTestZip($zipPath, [
            'index.html' => '<html></html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/no-screenshot.elpx',
            'No Screenshot',
            'no-screenshot.elpx',
            1
        );

        $result = $this->service->processUploadedFile($media);

        $this->assertArrayHasKey('hasScreenshot', $result);
        $this->assertFalse($result['hasScreenshot']);
        $this->assertFileDoesNotExist($result['extractPath'] . '/screenshot.png');
    }

    public function testReplaceFileRefreshesScreenshotFlag(): void
    {
        $basePath = $this->testDir . '/exelearning-screenshot-replace';

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath
        );

        // Original .elpx with screenshot
        $originalPath = $this->filesPath . '/original/replace-screenshot.elpx';
        $this->createTestZip($originalPath, [
            'index.html' => '<html>old</html>',
            'screenshot.png' => 'old png',
        ]);

        // Replacement .elpx WITHOUT screenshot
        $newPath = $this->testDir . '/new-without-screenshot.elpx';
        $this->createTestZip($newPath, [
            'index.html' => '<html>new</html>',
        ]);

        $media = new MediaRepresentation(
            'http://example.com/replace-screenshot.elpx',
            'Replace Screenshot',
            'replace-screenshot.elpx',
            1
        );

        $result = $service->replaceFile($media, $newPath);

        $this->assertFalse($result['hasScreenshot']);
        $this->assertFileDoesNotExist($result['extractPath'] . '/screenshot.png');
    }

    public function testReplaceFileWithoutOldHash(): void
    {
        $basePath = $this->testDir . '/exelearning-no-hash';

        $service = new ElpFileService(
            new ApiManager(),
            new EntityManager(),
            $basePath,
            $this->filesPath
        );

        // Create original file
        $originalPath = $this->filesPath . '/original/no-hash-test.elpx';
        $this->createTestZip($originalPath, [
            'index.html' => '<html>Original</html>',
        ]);

        // Create new file
        $newPath = $this->testDir . '/new-no-hash.elpx';
        $this->createTestZip($newPath, [
            'index.html' => '<html>New</html>',
        ]);

        // Media without hash
        $media = new MediaRepresentation(
            'http://example.com/no-hash-test.elpx',
            'Test File',
            'no-hash-test.elpx',
            1,
            [] // No existing hash
        );

        $result = $service->replaceFile($media, $newPath);

        // Should complete successfully even without old hash
        $this->assertArrayHasKey('hash', $result);
    }
}
