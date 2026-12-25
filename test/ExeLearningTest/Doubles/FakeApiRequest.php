<?php

declare(strict_types=1);

namespace ExeLearningTest\Doubles;

use Omeka\Api\Request;

/**
 * Omeka API request carrying the posted media-edit payload.
 */
class FakeApiRequest
{
    /** @var mixed */
    private $content;
    private string $operation;

    /**
     * @param mixed $content
     */
    public function __construct($content, string $operation = Request::UPDATE)
    {
        $this->content = $content;
        $this->operation = $operation;
    }

    public function getOperation(): string
    {
        return $this->operation;
    }

    /**
     * @return mixed
     */
    public function getContent()
    {
        return $this->content;
    }
}
