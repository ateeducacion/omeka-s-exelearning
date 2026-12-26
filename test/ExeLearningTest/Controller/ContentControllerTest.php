<?php

declare(strict_types=1);

namespace ExeLearningTest\Controller;

use ExeLearning\Controller\ContentController;
use Laminas\Http\PhpEnvironment\Response;
use PHPUnit\Framework\TestCase;
use ReflectionClass;

/**
 * Unit tests for ContentController.
 *
 * @covers \ExeLearning\Controller\ContentController
 */
class ContentControllerTest extends TestCase
{
    private ContentController $controller;
    private string $testBasePath;
    private string $body;

    protected function setUp(): void
    {
        $this->testBasePath = sys_get_temp_dir() . '/exelearning-test-' . uniqid();
        mkdir($this->testBasePath, 0755, true);
        $this->controller = new ContentController($this->testBasePath);
    }

    private function serve(): Response
    {
        ob_start();
        try {
            $response = $this->controller->serveAction();
            $this->body = ob_get_contents() . $response->getContent();
            if (ob_get_length() > 0) {
                $this->assertTrue($response->headersSent);
            }
            return $response;
        } finally {
            ob_end_clean();
        }
    }

    protected function tearDown(): void
    {
        $this->removeDirectory($this->testBasePath);
    }

    private function removeDirectory(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        $files = array_diff(scandir($dir), ['.', '..']);
        foreach ($files as $file) {
            $path = $dir . '/' . $file;
            !is_link($path) && is_dir($path) ? $this->removeDirectory($path) : unlink($path);
        }
        rmdir($dir);
    }

    /**
     * Helper to call protected methods via reflection.
     */
    private function callProtectedMethod(object $object, string $method, array $args = [])
    {
        $reflection = new ReflectionClass($object);
        $method = $reflection->getMethod($method);
        $method->setAccessible(true);
        return $method->invokeArgs($object, $args);
    }

    // =========================================================================
    // sanitizePath() tests
    // =========================================================================

    public function testSanitizePathWithNormalPath(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['css/styles.css']);
        $this->assertEquals('css/styles.css', $result);
    }

    public function testSanitizePathWithIndexHtml(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['index.html']);
        $this->assertEquals('index.html', $result);
    }

    public function testSanitizePathWithEmptyPath(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['']);
        $this->assertEquals('index.html', $result);
    }

    public function testSanitizePathWithDotSlash(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['./css/styles.css']);
        $this->assertEquals('css/styles.css', $result);
    }

    public function testSanitizePathRejectsDirectoryTraversal(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['../../../etc/passwd']);
        $this->assertNull($result);
    }

    public function testSanitizePathRejectsDoubleDotInMiddle(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['css/../../../etc/passwd']);
        $this->assertNull($result);
    }

    public function testSanitizePathRejectsBackslashes(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['css\\styles.css']);
        $this->assertNull($result);
    }

    public function testSanitizePathRejectsNullBytes(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ["css\0/styles.css"]);
        $this->assertNull($result);
    }

    public function testSanitizePathDoesNotDecodeRouteParametersTwice(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['css%2Fstyles.css']);
        $this->assertSame('css%2Fstyles.css', $result);
    }

    public function testSanitizePathWithDeepPath(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['a/b/c/d/e/file.js']);
        $this->assertEquals('a/b/c/d/e/file.js', $result);
    }

    // =========================================================================
    // MIME type tests
    // =========================================================================

    public function testMimeTypesPropertyExists(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertIsArray($mimeTypes);
        $this->assertArrayHasKey('html', $mimeTypes);
        $this->assertArrayHasKey('css', $mimeTypes);
        $this->assertArrayHasKey('js', $mimeTypes);
        $this->assertArrayHasKey('png', $mimeTypes);
        $this->assertArrayHasKey('jpg', $mimeTypes);
        $this->assertArrayHasKey('svg', $mimeTypes);
        $this->assertArrayHasKey('woff2', $mimeTypes);
        $this->assertArrayHasKey('mp4', $mimeTypes);
        $this->assertArrayHasKey('pdf', $mimeTypes);
    }

    public function testMimeTypeForHtml(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertEquals('text/html', $mimeTypes['html']);
        $this->assertEquals('text/html', $mimeTypes['htm']);
    }

    public function testMimeTypeForCss(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertEquals('text/css', $mimeTypes['css']);
    }

    public function testMimeTypeForJavascript(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertEquals('application/javascript', $mimeTypes['js']);
    }

    public function testMimeTypeForImages(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertEquals('image/png', $mimeTypes['png']);
        $this->assertEquals('image/jpeg', $mimeTypes['jpg']);
        $this->assertEquals('image/jpeg', $mimeTypes['jpeg']);
        $this->assertEquals('image/gif', $mimeTypes['gif']);
        $this->assertEquals('image/svg+xml', $mimeTypes['svg']);
        $this->assertEquals('image/webp', $mimeTypes['webp']);
    }

    public function testMimeTypeForFonts(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertEquals('font/woff', $mimeTypes['woff']);
        $this->assertEquals('font/woff2', $mimeTypes['woff2']);
        $this->assertEquals('font/ttf', $mimeTypes['ttf']);
    }

    public function testMimeTypeForMedia(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('mimeTypes');
        $property->setAccessible(true);
        $mimeTypes = $property->getValue($this->controller);

        $this->assertEquals('audio/mpeg', $mimeTypes['mp3']);
        $this->assertEquals('video/mp4', $mimeTypes['mp4']);
        $this->assertEquals('video/webm', $mimeTypes['webm']);
        $this->assertEquals('audio/ogg', $mimeTypes['ogg']);
    }

    // =========================================================================
    // Hash validation tests (via regex pattern from serveAction)
    // =========================================================================

    /**
     * @dataProvider validHashProvider
     */
    public function testValidHashFormat(string $hash): void
    {
        $this->assertMatchesRegularExpression('/^[a-f0-9]{40}$/i', $hash);
    }

    /**
     * @dataProvider invalidHashProvider
     */
    public function testInvalidHashFormat(string $hash): void
    {
        $this->assertDoesNotMatchRegularExpression('/^[a-f0-9]{40}$/i', $hash);
    }

    public function validHashProvider(): array
    {
        return [
            'lowercase sha1' => ['da39a3ee5e6b4b0d3255bfef95601890afd80709'],
            'uppercase sha1' => ['DA39A3EE5E6B4B0D3255BFEF95601890AFD80709'],
            'mixed case sha1' => ['Da39A3eE5e6B4b0D3255BfEf95601890AfD80709'],
            'all zeros' => ['0000000000000000000000000000000000000000'],
            'all f' => ['ffffffffffffffffffffffffffffffffffffffff'],
        ];
    }

    public function invalidHashProvider(): array
    {
        return [
            'too short' => ['da39a3ee5e6b4b0d3255bfef9560189'],
            'too long' => ['da39a3ee5e6b4b0d3255bfef95601890afd807090'],
            'contains g' => ['ga39a3ee5e6b4b0d3255bfef95601890afd80709'],
            'contains special char' => ['da39a3ee5e6b4b0d3255bfef95601890afd8070!'],
            'empty string' => [''],
            'path traversal attempt' => ['../../../etc/passwd'],
            'contains spaces' => ['da39a3ee 5e6b4b0d3255bfef95601890afd80709'],
        ];
    }

    // =========================================================================
    // notFound() tests
    // =========================================================================

    public function testNotFoundReturns404(): void
    {
        $response = $this->callProtectedMethod($this->controller, 'notFound', ['Test message']);

        $this->assertEquals(404, $response->getStatusCode());
        $this->assertEquals('Test message', $response->getContent());
        $this->assertStringContainsString('text/plain', $response->getHeaders()->get('Content-Type')->getFieldValue());
    }

    public function testNotFoundDefaultMessage(): void
    {
        $response = $this->callProtectedMethod($this->controller, 'notFound', []);

        $this->assertEquals(404, $response->getStatusCode());
        $this->assertEquals('Not found', $response->getContent());
    }

    // =========================================================================
    // addSecurityHeaders() tests
    // =========================================================================

    public function testAddSecurityHeadersForHtml(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'text/html']);

        $this->assertNotNull($headers->get('X-Frame-Options'));
        $this->assertEquals('SAMEORIGIN', $headers->get('X-Frame-Options')->getFieldValue());

        $this->assertNotNull($headers->get('X-Content-Type-Options'));
        $this->assertEquals('nosniff', $headers->get('X-Content-Type-Options')->getFieldValue());

        $this->assertNotNull($headers->get('Content-Security-Policy'));
        $this->assertNotNull($headers->get('Referrer-Policy'));
        $this->assertNotNull($headers->get('Permissions-Policy'));
    }

    public function testAddSecurityHeadersForNonHtml(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'image/png']);

        $this->assertNotNull($headers->get('X-Frame-Options'));
        $this->assertNotNull($headers->get('X-Content-Type-Options'));

        // CSP should NOT be added for non-HTML content
        $this->assertNull($headers->get('Content-Security-Policy'));
    }

    public function testAddSecurityHeadersForCss(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'text/css']);

        $this->assertNotNull($headers->get('X-Frame-Options'));
        $this->assertNull($headers->get('Content-Security-Policy'));
    }

    public function testAddSecurityHeadersForJavascript(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'application/javascript']);

        $this->assertNotNull($headers->get('X-Frame-Options'));
        $this->assertNull($headers->get('Content-Security-Policy'));
    }

    /**
     * @return array<string, string[]> Sources of the HTML policy keyed by directive.
     */
    private function htmlCspDirectives(): array
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'text/html']);

        $directives = [];
        foreach (explode('; ', $headers->get('Content-Security-Policy')->getFieldValue()) as $directive) {
            $sources = explode(' ', $directive);
            $directives[array_shift($sources)] = $sources;
        }
        return $directives;
    }

    public function testCspAllowsPlayerScriptsButKeepsProviderFramesOnTheHost(): void
    {
        $directives = $this->htmlCspDirectives();

        // The interactive video iDevices load their player API from these origins.
        foreach ([
            'https://www.youtube.com',
            'https://www.youtube-nocookie.com',
            'https://youtu.be',
            'https://player.vimeo.com',
            'https://mediateca.educa.madrid.org',
            'https://cdn.jsdelivr.net',
        ] as $origin) {
            $this->assertContains($origin, $directives['script-src']);
        }
        $this->assertSame(["'self'"], $directives['frame-src']);
        $this->assertContains('https:', $directives['img-src']);
        $this->assertContains('https:', $directives['media-src']);
    }

    public function testCspKeepsScriptsAndConnectionsRestricted(): void
    {
        $directives = $this->htmlCspDirectives();

        $this->assertNotContains('https:', $directives['script-src']);
        $this->assertNotContains('*', $directives['script-src']);
        $this->assertSame(["'self'"], $directives['connect-src']);
    }

    public function testCspContainsRequiredDirectives(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'text/html']);

        $csp = $headers->get('Content-Security-Policy')->getFieldValue();

        $this->assertStringContainsString("default-src 'self'", $csp);
        $this->assertStringContainsString("script-src 'self' 'unsafe-inline' 'unsafe-eval'", $csp);
        $this->assertStringContainsString("style-src 'self' 'unsafe-inline'", $csp);
        $this->assertStringContainsString("img-src 'self' data: blob: https:", $csp);
        // fflate, used by the package's download-source-file button to rebuild
        // the .elpx, compresses in blob: workers (ADR-63-01).
        $this->assertStringContainsString("worker-src 'self' blob:", $csp);
        $this->assertStringContainsString("frame-ancestors 'self'", $csp);
        $this->assertStringContainsString("form-action 'none'", $csp);
    }

    // =========================================================================
    // Constructor tests
    // =========================================================================

    public function testConstructorSetsBasePath(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('basePath');
        $property->setAccessible(true);

        $this->assertEquals($this->testBasePath, $property->getValue($this->controller));
    }

    // =========================================================================
    // Additional sanitizePath edge cases
    // =========================================================================

    public function testSanitizePathWithMultipleSlashes(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['css///styles.css']);
        $this->assertEquals('css/styles.css', $result);
    }

    public function testSanitizePathWithOnlyDots(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', ['./././']);
        $this->assertEquals('index.html', $result);
    }

    public function testSanitizePathWithEncodedDoubleDot(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'sanitizePath', [rawurldecode('%2e%2e/etc/passwd')]);
        $this->assertNull($result);
    }

    // =========================================================================
    // serveAction() tests
    // =========================================================================

    public function testServeActionReturns404ForInvalidHash(): void
    {
        $this->controller->setRouteParams(['hash' => 'invalid', 'file' => 'index.html']);

        $response = $this->serve();

        $this->assertEquals(404, $response->getStatusCode());
        $this->assertStringContainsString('Invalid content identifier', $response->getContent());
    }

    public function testServeActionReturns404ForEmptyHash(): void
    {
        $this->controller->setRouteParams(['hash' => '', 'file' => 'index.html']);

        $response = $this->serve();

        $this->assertEquals(404, $response->getStatusCode());
    }

    public function testServeActionReturns404ForDirectoryTraversal(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $this->controller->setRouteParams(['hash' => $hash, 'file' => '../../../etc/passwd']);

        $response = $this->serve();

        $this->assertEquals(404, $response->getStatusCode());
        $this->assertStringContainsString('Invalid file path', $response->getContent());
    }

    public function testServeActionReturns404ForNonExistentFile(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';

        // Create the hash directory but no files
        mkdir($this->testBasePath . '/' . $hash, 0755, true);

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'nonexistent.html']);

        $response = $this->serve();

        $this->assertEquals(404, $response->getStatusCode());
        $this->assertStringContainsString('File not found', $response->getContent());
    }

    public function testServeActionServesHtmlFile(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/index.html', '<html><body>Test</body></html>');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'index.html']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('text/html', $response->getHeaders()->get('Content-Type')->getFieldValue());
        $this->assertStringContainsString('<html>', $response->getContent());
        $this->assertNotNull($response->getHeaders()->get('Content-Security-Policy'));
    }

    public function testServeActionServesCssFile(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir . '/css', 0755, true);
        file_put_contents($hashDir . '/css/styles.css', 'body { color: red; }');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'css/styles.css']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('text/css', $response->getHeaders()->get('Content-Type')->getFieldValue());
    }

    public function testServeActionServesJsFile(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir . '/js', 0755, true);
        file_put_contents($hashDir . '/js/script.js', 'console.log("test");');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'js/script.js']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('javascript', $response->getHeaders()->get('Content-Type')->getFieldValue());
    }

    public function testServeActionServesImageFile(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir . '/images', 0755, true);
        // Create a minimal PNG
        file_put_contents($hashDir . '/images/test.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'images/test.png']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('image/png', $response->getHeaders()->get('Content-Type')->getFieldValue());
    }

    public function testServeActionDefaultsToIndexHtml(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/index.html', '<html>Default</html>');

        // Don't pass file param
        $this->controller->setRouteParams(['hash' => $hash]);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('Default', $response->getContent());
    }

    public function testServeActionSetsSecurityHeaders(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/index.html', '<html>Test</html>');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'index.html']);

        $response = $this->serve();

        $headers = $response->getHeaders();
        $this->assertNotNull($headers->get('X-Frame-Options'));
        $this->assertNotNull($headers->get('X-Content-Type-Options'));
        $this->assertNotNull($headers->get('Cache-Control'));
    }

    public function testServeActionSetsCacheHeaders(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/test.css', 'body {}');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'test.css']);

        $response = $this->serve();

        $cacheControl = $response->getHeaders()->get('Cache-Control')->getFieldValue();
        $this->assertStringContainsString('public', $cacheControl);
        $this->assertStringContainsString('max-age=3600', $cacheControl);
    }

    public function testServeActionSetsContentLength(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        $content = 'Test content here';
        file_put_contents($hashDir . '/test.txt', $content);

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'test.txt']);

        $response = $this->serve();

        $contentLength = $response->getHeaders()->get('Content-Length')->getFieldValue();
        $this->assertEquals(strlen($content), (int) $contentLength);
    }

    public function testServeActionUsesOctetStreamForUnknownExtension(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/data.xyz', 'Some binary data');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'data.xyz']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('application/octet-stream', $response->getHeaders()->get('Content-Type')->getFieldValue());
    }

    public function testServeActionWithUppercaseHash(): void
    {
        $hash = 'DA39A3EE5E6B4B0D3255BFEF95601890AFD80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/index.html', '<html>Uppercase</html>');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'index.html']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
    }

    public function testServeActionReturns404ForDirectoryAsFile(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir . '/subdir', 0755, true);

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'subdir']);

        $response = $this->serve();

        $this->assertEquals(404, $response->getStatusCode());
    }

    public function testServeActionReturns404ForNonExistentHashDirectory(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        // Don't create the hash directory

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'index.html']);

        $response = $this->serve();

        $this->assertEquals(404, $response->getStatusCode());
    }

    // =========================================================================
    // Active-document (SVG/XML) CSP hardening tests
    // =========================================================================

    public function testIsActiveDocumentTypeDetectsSvgAndXml(): void
    {
        $this->assertTrue($this->callProtectedMethod($this->controller, 'isActiveDocumentType', ['image/svg+xml']));
        $this->assertTrue($this->callProtectedMethod($this->controller, 'isActiveDocumentType', ['application/xml']));
        $this->assertFalse($this->callProtectedMethod($this->controller, 'isActiveDocumentType', ['image/png']));
        $this->assertFalse($this->callProtectedMethod($this->controller, 'isActiveDocumentType', ['text/css']));
    }

    public function testAddSecurityHeadersForSvgUsesSandboxedCsp(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'image/svg+xml']);

        $csp = $headers->get('Content-Security-Policy');
        $this->assertNotNull($csp, 'SVG must receive a CSP');
        $value = $csp->getFieldValue();
        $this->assertStringContainsString("default-src 'none'", $value);
        $this->assertStringContainsString("script-src 'none'", $value);
        $this->assertStringContainsString('sandbox', $value);
    }

    public function testAddSecurityHeadersForXmlUsesSandboxedCsp(): void
    {
        $headers = new \Laminas\Http\Headers();
        $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'application/xml']);

        $csp = $headers->get('Content-Security-Policy');
        $this->assertNotNull($csp);
        $this->assertStringContainsString("script-src 'none'", $csp->getFieldValue());
    }

    public function testServeActionServesSvgWithSandboxedCsp(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/evil.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'evil.svg']);

        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertStringContainsString('image/svg+xml', $response->getHeaders()->get('Content-Type')->getFieldValue());
        $csp = $response->getHeaders()->get('Content-Security-Policy');
        $this->assertNotNull($csp, 'SVG served same-origin must carry a script-free CSP');
        $this->assertStringContainsString("script-src 'none'", $csp->getFieldValue());
        $this->assertStringContainsString('sandbox', $csp->getFieldValue());
    }

    public function testServeActionImageStillHasNoCsp(): void
    {
        $hash = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
        $hashDir = $this->testBasePath . '/' . $hash;
        mkdir($hashDir, 0755, true);
        file_put_contents($hashDir . '/p.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));

        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'p.png']);
        $response = $this->serve();

        $this->assertEquals(200, $response->getStatusCode());
        $this->assertNull($response->getHeaders()->get('Content-Security-Policy'));
    }

    public function testOnlyEmbeddedWebsitesCanHaveAnOpaqueParent(): void
    {
        foreach (['index.html', 'html/page.html', 'content/resources/site/index.html'] as $file) {
            $headers = new \Laminas\Http\Headers();
            $this->callProtectedMethod($this->controller, 'addSecurityHeaders', [$headers, 'text/html', '', $file]);
            $csp = $headers->get('Content-Security-Policy')->getFieldValue();
            $embedded = $file === 'content/resources/site/index.html';
            $this->assertSame($embedded, $headers->get('X-Frame-Options') === null);
            $this->assertSame(!$embedded, str_contains($csp, "frame-ancestors 'self'"));
            $this->assertStringContainsString('sandbox allow-scripts allow-forms allow-downloads;', $csp);
        }
    }

    public function testDocumentAndDetachedViewerKeepScriptsIsolated(): void
    {
        $hash = str_repeat('c', 40);
        $dir = "$this->testBasePath/$hash";
        mkdir("$dir/html", 0700, true);
        $html = '<!doctype html><html><head><script>window.course = 1</script></head>' . str_repeat('x', 8192);
        file_put_contents("$dir/index.html", $html);
        file_put_contents("$dir/html/lesson.html", $html);
        $this->controller->getRequest()->getUri()->setPath("/scope/exelearning/content/$hash/html/lesson.html");
        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'html/lesson.html']);
        $this->controller->setQueryParams(['exe-teacher' => '1']);
        $response = $this->serve();
        $headers = $response->getHeaders();
        $csp = $headers->get('Content-Security-Policy')->getFieldValue();
        $this->assertStringContainsString('sandbox allow-scripts allow-forms allow-downloads;', $csp);
        $this->assertStringNotContainsString('allow-same-origin', $csp);
        $this->assertStringContainsString("connect-src 'self' http://localhost/scope/exelearning/content/$hash/", $csp);
        $this->assertSame('no-store', $headers->get('Cache-Control')->getFieldValue());
        $this->assertSame('no-referrer', $headers->get('Referrer-Policy')->getFieldValue());
        $this->assertSame((string) strlen($this->body), $headers->get('Content-Length')->getFieldValue());
        $this->assertStringStartsWith('<!doctype html><html><head><script src="../../../../modules/ExeLearning/', $this->body);
        $this->assertMatchesRegularExpression('~exe-external-media-child.min.js\?v=\d+"></script><script>window.course~', $this->body);
        $this->assertStringEndsWith(str_repeat('x', 8192), $this->body);
        $this->controller->getRequest()->setMethod('HEAD');
        $this->assertSame($headers->get('Content-Length')->getFieldValue(), $this->serve()->getHeaders()->get('Content-Length')->getFieldValue());
        $this->assertSame('', $this->body);
        $view = $this->controller->viewerAction();
        $this->assertTrue($view->isTerminal());
        $this->assertSame('exelearning/viewer', $view->getTemplate());
        $this->assertTrue($view->getVariable('teacher'));
        $this->assertSame($hash, $view->getVariable('hash'));
        $this->controller->setRouteParams(['hash' => '../']);
        $this->assertSame(404, $this->controller->viewerAction()->getStatusCode());
    }

    public function testMediaRangesAndValidators(): void
    {
        $hash = str_repeat('b', 40);
        mkdir("$this->testBasePath/$hash");
        file_put_contents("$this->testBasePath/$hash/movie.mp4", '0123456789');
        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'movie.mp4']);
        $request = $this->controller->getRequest();
        $request->setServer(['HTTP_RANGE' => 'bytes=2-5']);
        $response = $this->serve();
        $headers = $response->getHeaders();
        $this->assertSame(206, $response->getStatusCode());
        $this->assertSame('2345', $this->body);
        $this->assertSame('bytes 2-5/10', $headers->get('Content-Range')->getFieldValue());
        $this->assertSame('4', $headers->get('Content-Length')->getFieldValue());
        $this->assertSame('*', $headers->get('Access-Control-Allow-Origin')->getFieldValue());
        $this->assertNull($headers->get('Access-Control-Allow-Credentials'));
        $tag = $headers->get('ETag')->getFieldValue();
        $request->setServer(['HTTP_IF_NONE_MATCH' => 'W/' . $tag, 'HTTP_RANGE' => 'bytes=1-2']);
        $this->assertSame(304, $this->serve()->getStatusCode());
        $this->assertSame('', $this->body);
        $request->setServer(['HTTP_IF_RANGE' => '"different"', 'HTTP_RANGE' => 'bytes=1-2']);
        $this->assertSame(200, $this->serve()->getStatusCode());
        $this->assertSame('0123456789', $this->body);
        $request->setServer(['HTTP_IF_RANGE' => $tag, 'HTTP_RANGE' => 'bytes=10-']);
        $response = $this->serve();
        $this->assertSame(416, $response->getStatusCode());
        $this->assertSame('bytes */10', $response->getHeaders()->get('Content-Range')->getFieldValue());
        $this->assertSame('', $this->body);
        $request->setMethod('HEAD');
        $this->assertSame('10', $this->serve()->getHeaders()->get('Content-Length')->getFieldValue());
        $this->assertSame('', $this->body);
        $request->setMethod('POST');
        $this->assertSame(405, $this->serve()->getStatusCode());
    }

    public function testContainmentUsesTheWholeDirectoryAndNamesStayDistinct(): void
    {
        $hash = str_repeat('a', 40);
        $dir = "$this->testBasePath/$hash";
        mkdir($dir);
        mkdir($dir . '-other');
        file_put_contents($dir . '-other/outside', 'sibling');
        symlink($dir . '-other/outside', "$dir/link");
        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'link']);
        $this->assertSame(404, $this->serve()->getStatusCode());
        file_put_contents("$dir/a+b.mjs", 'plus');
        file_put_contents("$dir/a b.mjs", 'space');
        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'a+b.mjs']);
        $response = $this->serve();
        $this->assertSame('plus', $this->body);
        $this->assertSame('application/javascript', $response->getHeaders()->get('Content-Type')->getFieldValue());
        $this->controller->setRouteParams(['hash' => $hash, 'file' => 'a%20b.mjs']);
        $this->assertSame(404, $this->serve()->getStatusCode());

        if (DIRECTORY_SEPARATOR === '/') {
            file_put_contents("$dir/what?.txt", 'legacy');
            $this->controller->setRouteParams(['hash' => $hash, 'file' => rawurldecode('what%3F.txt')]);
            $this->assertSame(200, $this->serve()->getStatusCode());
            $this->assertSame('legacy', $this->body);
            $this->controller->setRouteParams(['hash' => $hash, 'file' => 'what%3F.txt']);
            $this->assertSame(404, $this->serve()->getStatusCode());
        }
    }

    public function testWindowsSegmentsRejectDeviceNamesAndAliases(): void
    {
        foreach (['NUL', 'con.txt', 'AUX', 'prn', 'LPT².mp3', 'com9', 'a.', 'a ', 'a:b', 'a?', 'a*'] as $name) {
            $this->assertFalse($this->callProtectedMethod($this->controller, 'isWindowsFilename', [$name]), $name);
        }
        foreach (['prueba 1.txt', 'com10', 'concierto.ogg', 'áéíóú+1.mjs'] as $name) {
            $this->assertTrue($this->callProtectedMethod($this->controller, 'isWindowsFilename', [$name]), $name);
        }
    }

    public function testPackageRootRedirectsAndAnExistingBridgeIsPreserved(): void
    {
        $hash = str_repeat('d', 40);
        mkdir("$this->testBasePath/$hash");
        $html = '<head><script src="libs/exe-external-media-child.min.js"></script></head>';
        file_put_contents("$this->testBasePath/$hash/index.html", $html);
        $uri = $this->controller->getRequest()->getUri();
        $uri->setPath("/scope/exelearning/content/$hash");
        $this->controller->setRouteParams(['hash' => $hash]);
        $redirect = $this->serve();
        $this->assertSame(302, $redirect->getStatusCode());
        $this->assertSame("$hash/index.html", $redirect->getHeaders()->get('Location')->getFieldValue());
        $uri->setPath("/scope/exelearning/content/$hash/index.html");
        $response = $this->serve();
        $this->assertSame($html, $this->body);
        $csp = $response->getHeaders()->get('Content-Security-Policy')->getFieldValue();
        $this->assertStringContainsString('sandbox allow-scripts', $csp);
    }

    public function testMediaValidatorsAreScopedToThePublishedHash(): void
    {
        $old = sha1('prior');
        $new = sha1('after');
        foreach ([$old => 'prior', $new => 'after'] as $hash => $content) {
            mkdir("$this->testBasePath/$hash");
            file_put_contents("$this->testBasePath/$hash/track.ogg", $content);
        }
        $this->controller->setRouteParams(['hash' => $old, 'file' => 'track.ogg']);
        $tag = $this->serve()->getHeaders()->get('ETag')->getFieldValue();
        $this->assertSame('prior', $this->body);
        $this->controller->getRequest()->setServer(['HTTP_IF_NONE_MATCH' => $tag]);
        $this->controller->setRouteParams(['hash' => $new, 'file' => 'track.ogg']);
        $response = $this->serve();
        $this->assertSame(200, $response->getStatusCode());
        $this->assertNotSame($tag, $response->getHeaders()->get('ETag')->getFieldValue());
        $this->assertSame('after', $this->body);
    }
}
