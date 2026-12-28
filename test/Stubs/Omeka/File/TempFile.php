<?php
declare(strict_types=1);

namespace Omeka\File;

/** The part of Omeka's TempFile that decides whether an upload is accepted. */
class TempFile
{
    protected $mediaType;

    private string $path;

    private string $sourceName;

    public function __construct(string $path, string $sourceName)
    {
        $this->path = $path;
        $this->sourceName = $sourceName;
    }

    public function getTempPath()
    {
        return $this->path;
    }

    public function getExtension()
    {
        return strtolower(pathinfo($this->sourceName, PATHINFO_EXTENSION));
    }

    public function getMediaType()
    {
        return $this->mediaType ??= (new \finfo(FILEINFO_MIME_TYPE))->file($this->path);
    }
}
