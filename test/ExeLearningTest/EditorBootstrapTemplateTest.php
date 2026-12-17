<?php

declare(strict_types=1);

namespace ExeLearningTest;

use PHPUnit\Framework\TestCase;

/**
 * Older editors used a service worker for previews in a new tab.
 * The bootstrap used to replace navigator.serviceWorker.register
 * with a stub that resolved a fake registration, which left that button dead
 * (exelearning/exelearning issue 2773). The bootstrap now lets preview-sw.js
 * through to the real registration and rejects every other worker, and any
 * worker at all in the anonymous export iframe (ADR-74-01).
 */
class EditorBootstrapTemplateTest extends TestCase
{
    private static function source(string $relativePath): string
    {
        $source = file_get_contents(dirname(__DIR__, 2) . '/' . $relativePath);
        self::assertIsString($source);

        return $source;
    }

    public function testPreviewWorkerIsPassedToTheRealRegistration(): void
    {
        $template = self::source('view/exelearning/editor-bootstrap.phtml');

        $this->assertStringContainsString(
            'var originalRegister = container.register.bind(container);',
            $template
        );
        $this->assertMatchesRegularExpression(
            '#if \(allowPreview && /\\\\/preview-sw\\\\\.js\$/\.test\(path\)\) \{\s*'
            . 'return originalRegister\(scriptURL, options\);#',
            $template
        );
    }

    public function testExportIframeAndOtherWorkersAreRejectedNotStubbed(): void
    {
        $template = self::source('view/exelearning/editor-bootstrap.phtml');

        $this->assertStringContainsString('var allowPreview = !cfg.exportOnly;', $template);
        $this->assertStringContainsString('return Promise.reject(new Error(', $template);
        // A resolved fake registration is what disabled the fullscreen preview.
        $this->assertStringNotContainsString('Promise.resolve({', $template);
        $this->assertDoesNotMatchRegularExpression('/scope\s*:\s*""/', $template);
    }

    public function testRegistrationIsOverriddenOnlyOnceAndOnlyInTheBootstrap(): void
    {
        $assignment = '/(?:serviceWorker|container)\s*(?:\.\s*register|\[\s*["\']register["\']\s*\])\s*=(?!=)'
            . '|defineProperty\s*\([^,]*,\s*["\']register["\']'
            . '|ServiceWorkerContainer\s*\.\s*prototype/';

        $template = self::source('view/exelearning/editor-bootstrap.phtml');
        $this->assertSame(1, preg_match_all($assignment, $template));

        $bridge = self::source('asset/js/omeka-exe-bridge.js');
        $this->assertDoesNotMatchRegularExpression($assignment, $bridge);
    }
}
