<?php
declare(strict_types=1);

namespace ExeLearning\Service;

use Omeka\File\TempFile;
use Omeka\File\Validator;
use Omeka\Stdlib\ErrorStore;
use ZipArchive;

/**
 * Tells Omeka that an .elpx package is a ZIP file.
 *
 * PHP guesses the type of a ZIP from the files inside. A small package with an
 * office document is `application/octet-stream` to it, which Omeka refuses and
 * this module must not allow for the whole site (see Module::WHITELIST_ADDITIONS).
 * If Omeka refuses it, its validator decides again with the type corrected.
 */
class ElpxValidator extends Validator
{
    private Validator $validator;

    public function __construct(Validator $validator)
    {
        $this->validator = $validator;
    }

    public function validate(TempFile $tempFile, ?ErrorStore $errorStore = null)
    {
        if ($tempFile->getExtension() === 'elpx'
            && !$this->validator->validate($tempFile)
            && $this->isPackage($tempFile->getTempPath())
        ) {
            // TempFile guesses its type once, keeps it for the media, and has no setter.
            (function (): void {
                $this->mediaType = 'application/zip';
            })->call($tempFile);
        }

        return $this->validator->validate($tempFile, $errorStore);
    }

    private function isPackage(string $path): bool
    {
        // Its start also leaves out empty files, which ZipArchive takes for a ZIP.
        if (file_get_contents($path, false, null, 0, 4) !== "PK\x03\x04") {
            return false;
        }
        $zip = new ZipArchive();
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            return false;
        }
        $found = ElpFileService::hasPackageEntry($zip);
        $zip->close();

        return $found;
    }
}
