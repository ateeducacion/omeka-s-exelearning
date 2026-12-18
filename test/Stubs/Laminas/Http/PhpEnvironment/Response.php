<?php
declare(strict_types=1);

namespace Laminas\Http\PhpEnvironment;

class Response extends \Laminas\Http\Response
{
    public bool $headersSent = false;

    public function sendHeaders(): self
    {
        $this->headersSent = true;
        return $this;
    }
}
