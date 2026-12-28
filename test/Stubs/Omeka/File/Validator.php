<?php
declare(strict_types=1);

namespace Omeka\File;

use Omeka\Stdlib\ErrorStore;

class Validator
{
    protected $mediaTypes;

    public function __construct(?array $mediaTypes = null)
    {
        $this->mediaTypes = $mediaTypes;
    }

    public function validate(TempFile $tempFile, ?ErrorStore $errorStore = null)
    {
        return in_array($tempFile->getMediaType(), $this->mediaTypes);
    }
}
