<?php

declare(strict_types=1);

namespace ExeLearningTest\Service;

use ExeLearning\Service\ElpxValidator;
use Omeka\File\TempFile;
use Omeka\File\Validator;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ExeLearning\Service\ElpxValidator
 */
class ElpxValidatorTest extends TestCase
{
    /** valid/downloads of https://github.com/ateeducacion/elpx-test-corpus, v0.6.1: it has a Word document inside. */
    private const PACKAGE = __DIR__ . '/../../fixtures/downloads.elpx';

    /** @var string[] */
    private array $files = [];

    protected function tearDown(): void
    {
        array_map('unlink', array_filter($this->files, 'is_file'));
    }

    private function file(string $contents): string
    {
        $this->files[] = $path = tempnam(sys_get_temp_dir(), 'elpx');
        file_put_contents($path, $contents);
        return $path;
    }

    private function validate(string $path, string $name, array $allowed = ['application/zip']): array
    {
        $tempFile = new TempFile($path, $name);
        return [(new ElpxValidator(new Validator($allowed)))->validate($tempFile), $tempFile->getMediaType()];
    }

    public function testAPackageIsAZipWhateverPhpGuesses(): void
    {
        $this->assertNotSame('application/zip', (new TempFile(self::PACKAGE, 'a.elpx'))->getMediaType());

        $this->assertSame([true, 'application/zip'], $this->validate(self::PACKAGE, 'Mi curso.ELPX'));
        // The guess stays when the site accepts it.
        $guess = (new TempFile(self::PACKAGE, 'a.elpx'))->getMediaType();
        $this->assertSame([true, $guess], $this->validate(self::PACKAGE, 'a.elpx', [$guess]));
        // The site still decides if it takes ZIP files.
        $this->assertSame([false, 'application/zip'], $this->validate(self::PACKAGE, 'a.elpx', ['image/png']));
    }

    public function testAPackageIsWhatTheModuleProcesses(): void
    {
        $contents = file_get_contents(self::PACKAGE);
        $onlyIndex = $this->file(str_replace('content.xml', 'another.xml', $contents));

        $this->assertSame([true, 'application/zip'], $this->validate($onlyIndex, 'a.elpx'));
    }

    public function testAnyOtherFileIsLeftToOmeka(): void
    {
        $contents = file_get_contents(self::PACKAGE);
        $files = [
            'other extension' => [self::PACKAGE, 'a.zip'],
            'not a ZIP' => [$this->file("\x7fELF" . str_repeat("\0", 60)), 'a.elpx'],
            'a ZIP at the end of an image' => [$this->file('GIF89a' . $contents), 'a.elpx'],
            'broken ZIP' => [$this->file(substr($contents, 0, 900)), 'a.elpx'],
            'no content.xml' => [$this->file(str_replace(['content.xml', 'index.html'], ['another.xml', 'other.html'], $contents)), 'a.elpx'],
            'empty' => [$this->file(''), 'a.elpx'],
        ];
        foreach ($files as $what => [$path, $name]) {
            $guess = (new TempFile($path, $name))->getMediaType();
            $this->assertSame([$guess === 'application/zip', $guess], $this->validate($path, $name), $what);
            $this->assertFileExists($path, $what);
        }
    }
}
