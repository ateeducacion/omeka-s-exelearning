<?php

declare(strict_types=1);

namespace Laminas\Http;

use Laminas\Uri\Http as HttpUri;

/**
 * Minimal stub for Laminas\Http\Request for tests.
 */
class Request
{
    private HttpUri $uri;
    private string $basePath = '';

    public function __construct()
    {
        $this->uri = new HttpUri();
    }

    private string $method = 'GET';
    private array $server = [];

    public function setMethod(string $method): self
    {
        $this->method = $method;
        return $this;
    }

    public function getMethod(): string
    {
        return $this->method;
    }

    public function setServer(array $server): void
    {
        $this->server = $server;
    }

    public function getServer(string $name)
    {
        return $this->server[$name] ?? null;
    }

    public function getUri(): HttpUri
    {
        return $this->uri;
    }

    public function getBasePath(): string
    {
        return $this->basePath;
    }
}
