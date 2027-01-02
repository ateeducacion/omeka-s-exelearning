<?php

declare(strict_types=1);

namespace ExeLearningTest;

use PHPUnit\Framework\TestCase;

class EditorBootstrapTemplateTest extends TestCase
{
    private static function source(string $relativePath): string
    {
        $source = file_get_contents(dirname(__DIR__, 2) . '/' . $relativePath);
        self::assertIsString($source);

        return $source;
    }

    public function testBootstrapDeclaresEmbeddedModeInTheHead(): void
    {
        $template = self::source('view/exelearning/editor-bootstrap.phtml');

        // The paired editor checks this flag before its standalone PWA code runs.
        $this->assertStringContainsString('window.__EXE_EMBEDDING_CONFIG__ = {', $template);
        $this->assertStringContainsString('themeRegistryOverride: {$themeOverrideJson}', $template);
        $this->assertStringNotContainsString('Object.defineProperty(window, "eXeLearning"', $template);
        $this->assertStringContainsString('initialProjectUrl: window.__OMEKA_EXE_CONFIG__.elpUrl', $template);
        $this->assertStringContainsString('usePackageTheme: window.__OMEKA_EXE_CONFIG__.exportOnly === true', $template);
        $this->assertStringContainsString("str_replace('</head>', " . '$configScript', $template);
    }

    public function testTheModuleLeavesTheServiceWorkerApiAlone(): void
    {
        foreach (['view/exelearning/editor-bootstrap.phtml', 'asset/js/omeka-exe-bridge.js'] as $path) {
            $this->assertStringNotContainsString('serviceWorker', self::source($path));
        }
    }
}
