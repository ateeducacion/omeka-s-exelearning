<?php

declare(strict_types=1);

namespace ExeLearningTest\Doubles;

/**
 * Doctrine item entity as seen by the api.*.post events of items.
 */
class FakeItemEntity
{
    /** @var FakeMediaEntity[] */
    private array $media;

    /**
     * @param FakeMediaEntity[] $media
     */
    public function __construct(array $media)
    {
        $this->media = $media;
    }

    /**
     * @return FakeMediaEntity[]
     */
    public function getMedia(): array
    {
        return $this->media;
    }
}
