<?php
declare(strict_types=1);

namespace ExeLearning\Controller;

use ExeLearning\Service\ElpFileService;
use ExeLearning\Service\PreviewSnapshotStore;
use ExeLearningOmeka\ContentDelivery\AssetResponse;
use ExeLearningOmeka\ContentDelivery\PreviewArchive;
use Laminas\View\Model\ViewModel;
use Laminas\Mvc\Controller\AbstractActionController;
use Laminas\Http\PhpEnvironment\Response as HttpResponse;

require_once dirname(__DIR__, 2) . '/lib/content-delivery/AssetResponse.php';
require_once dirname(__DIR__, 2) . '/lib/content-delivery/PreviewArchive.php';

/** Serve package files without granting author code the Omeka origin. */
class ContentController extends AbstractActionController
{
    /**
     * Remote origins whose scripts package HTML may load: the players and
     * export helpers that eXeLearning's own iDevices pull in at runtime (the
     * YouTube IFrame API, the Vimeo player API, the EducaMadrid Mediateca
     * player, and html2canvas/jspdf from jsDelivr). Every other script must
     * ship inside the package.
     */
    private const SCRIPT_ORIGINS = [
        'https://www.youtube.com',
        'https://www.youtube-nocookie.com',
        'https://youtu.be',
        'https://s.ytimg.com',
        'https://player.vimeo.com',
        'https://mediateca.educa.madrid.org',
        'https://cdn.jsdelivr.net',
    ];

    /** @var string */
    protected $basePath;

    /** @var array MIME types for common file extensions */
    protected $mimeTypes = [
        'html' => 'text/html',
        'htm' => 'text/html',
        'css' => 'text/css',
        'js' => 'application/javascript',
        'mjs' => 'application/javascript',
        'wasm' => 'application/wasm',
        'vtt' => 'text/vtt',
        'xhtml' => 'application/xhtml+xml',
        'webmanifest' => 'application/manifest+json',
        'avif' => 'image/avif',
        'wav' => 'audio/wav',
        'm4a' => 'audio/mp4',
        'm4v' => 'video/mp4',
        'otf' => 'font/otf',
        'json' => 'application/json',
        'xml' => 'application/xml',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'gif' => 'image/gif',
        'svg' => 'image/svg+xml',
        'webp' => 'image/webp',
        'ico' => 'image/x-icon',
        'woff' => 'font/woff',
        'woff2' => 'font/woff2',
        'ttf' => 'font/ttf',
        'eot' => 'application/vnd.ms-fontobject',
        'mp3' => 'audio/mpeg',
        'mp4' => 'video/mp4',
        'webm' => 'video/webm',
        'ogg' => 'audio/ogg',
        'ogv' => 'video/ogg',
        'pdf' => 'application/pdf',
        'zip' => 'application/zip',
        'txt' => 'text/plain',
    ];

    public function __construct(string $basePath, private PreviewSnapshotStore $previews)
    {
        $this->basePath = $basePath;
    }

    /** The new tab needs a trusted player host, separate from the package document. */
    public function viewerAction(): ViewModel|HttpResponse
    {
        $hash = (string) $this->params('hash');
        if (!preg_match('/\A[a-f0-9]{40}\z/', $hash) || !is_file("$this->basePath/$hash/index.html")) {
            return $this->notFound();
        }
        $view = new ViewModel([
            'hash' => $hash,
            'teacher' => $this->params()->fromQuery('exe-teacher') === '1',
        ]);
        $view->setTemplate('exelearning/viewer');
        $view->setTerminal(true);
        return $view;
    }

    public function serveAction(): HttpResponse
    {
        $hash = (string) $this->params('hash');
        if (!preg_match('/\A[a-f0-9]{40}\z/i', $hash) || is_link("$this->basePath/$hash")) {
            return $this->notFound('Invalid content identifier');
        }
        return $this->serve("$this->basePath/$hash", $hash, false);
    }

    public function previewAction(): HttpResponse
    {
        $id = (string) $this->params('previewId');
        $root = $this->previews->contentDir($id);
        return $root ? $this->serve($root, $id, true) : $this->notFound();
    }

    private function serve(string $root, string $id, bool $draft): HttpResponse
    {
        $request = $this->getRequest();
        if (!in_array($request->getMethod(), ['GET', 'HEAD'], true)) {
            return $this->notFound()->setStatusCode(405);
        }
        $file = $this->sanitizePath((string) $this->params('file'));
        if ($file === null || ($draft && !PreviewArchive::safePath($file, DIRECTORY_SEPARATOR === '/'))) {
            return $this->notFound('Invalid file path');
        }
        $path = $this->resolveFile($root, $file);
        if ($path === null) {
            return $this->notFound('File not found');
        }

        $response = new HttpResponse();
        $headers = $response->getHeaders();
        $uri = $request->getUri();
        if (str_ends_with((string) $uri->getPath(), "/$id")) {
            $headers->addHeaderLine('Location', "$id/index.html");
            $headers->addHeaderLine('Cache-Control', 'no-store');
            return $response->setStatusCode(302);
        }

        $mime = $this->mimeTypes[strtolower(pathinfo($file, PATHINFO_EXTENSION))] ?? 'application/octet-stream';
        $headers->addHeaderLine('Content-Type', $mime);
        $this->addSecurityHeaders($headers, $mime, $id);
        $html = $mime === 'text/html';
        $cache = $draft ? 'private, no-cache' : 'public, max-age=3600';
        $headers->addHeaderLine('Cache-Control', $html || $this->isActiveDocumentType($mime) ? 'no-store' : $cache);

        return $this->sendFile($response, $path, $file, basename($root), $html);
    }

    private function resolveFile(string $root, string $file): ?string
    {
        $dir = realpath($root);
        $path = realpath("$root/$file");
        if (!$dir || !$path || !str_starts_with($path, $dir . DIRECTORY_SEPARATOR)
            || !is_file($path) || !is_readable($path)
        ) {
            return null;
        }
        return $path;
    }

    private function sendFile(
        HttpResponse $response,
        string $path,
        string $file,
        string $revision,
        bool $html
    ): HttpResponse {
        $request = $this->getRequest();
        $headers = $response->getHeaders();
        $size = filesize($path);
        if ($size === false) {
            return $this->notFound();
        }
        $head = $request->getMethod() === 'HEAD';
        $prefix = '';
        if ($html) {
            // Insert the bridge before author scripts. Only inspect the start even for very large documents.
            $intro = @file_get_contents($path, false, null, 0, 8192);
            if ($intro === false) {
                return $this->notFound();
            }
            $prefix = $this->withChild($intro, $file);
            $plan = ['offset' => strlen($intro), 'length' => $size - strlen($intro)];
            $headers->addHeaderLine('Content-Length', (string) (strlen($prefix) + $plan['length']));
        } else {
            // Both the published hash and each draft revision are immutable.
            $plan = AssetResponse::plan(
                $size,
                hash('sha256', $revision . '/' . $file),
                $request->getServer('HTTP_RANGE'),
                $request->getServer('HTTP_IF_NONE_MATCH'),
                $request->getServer('HTTP_IF_RANGE'),
                $head
            );
            $response->setStatusCode($plan['status']);
            foreach ($plan['headers'] as $name => $value) {
                $headers->addHeaderLine($name, $value);
            }
        }

        return $this->sendBody($response, $path, $plan, $head, $prefix);
    }

    // Laminas' stream sender uses fpassthru() and cannot stop at the end of a requested range.
    private function sendBody(HttpResponse $response, string $path, array $plan, bool $head, string $prefix): HttpResponse
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        if (!headers_sent()) {
            header_remove('Set-Cookie');
        }
        if ($head || !$plan['length']) {
            return $response->setContent($head ? '' : $prefix);
        }
        // PHP can buffer an entire memory-mapped file in one write, even with output_buffering=4096.
        if (PHP_SAPI !== 'cli') {
            while (($buffer = ob_get_status()) && ($buffer['flags'] & PHP_OUTPUT_HANDLER_REMOVABLE)) {
                ob_end_clean();
            }
        }
        $response->sendHeaders();
        echo $prefix;
        if (!AssetResponse::stream($path, $plan)) {
            error_log('ExeLearning: asset stream interrupted.');
        }
        return $response;
    }

    private function withChild(string $intro, string $file): string
    {
        // Relative URLs retain the installation and Playground scope even when PHP cannot see it.
        if (str_contains($intro, 'exe-external-media-child.min.js')) {
            return $intro;
        }
        $base = str_repeat('../', 3 + substr_count($file, '/'));
        $child = '<script src="' . $base .
            'modules/ExeLearning/asset/js/exe_external_media/exe-external-media-child.min.js"></script>';
        $offset = 0;
        if (preg_match('/<head\b[^>]*>/i', $intro, $match, PREG_OFFSET_CAPTURE)
            || preg_match('/<!doctype\b[^>]*>/i', $intro, $match, PREG_OFFSET_CAPTURE)
        ) {
            $offset = $match[0][1] + strlen($match[0][0]);
        }
        return substr_replace($intro, $child, $offset, 0);
    }

    protected function addSecurityHeaders($headers, string $mimeType, string $id = ''): void
    {
        $headers->addHeaderLine('X-Frame-Options', 'SAMEORIGIN');
        $headers->addHeaderLine('X-Content-Type-Options', 'nosniff');
        $headers->addHeaderLine('Referrer-Policy', 'no-referrer');
        // Only these session-independent files may be read from an opaque origin.
        $headers->addHeaderLine('Access-Control-Allow-Origin', '*');

        if ($mimeType === 'text/html') {
            $headers->addHeaderLine('Content-Security-Policy', implode('; ', [
                'sandbox ' . ElpFileService::SANDBOX,
                "default-src 'self'",
                "object-src 'none'",
                "script-src 'self' 'unsafe-inline' 'unsafe-eval' " . implode(' ', self::SCRIPT_ORIGINS),
                "worker-src 'self' blob:",
                "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: blob: https:",
                "media-src 'self' data: blob: https:",
                "font-src 'self' data:",
                "connect-src 'self'" . $this->packageSource($id),
                // The trusted viewer frames the provider after a click. Block the parser's earlier request.
                "frame-src 'self'",
                "frame-ancestors 'self'",
                "form-action 'none'",
                "base-uri 'self'",
            ]));
            $headers->addHeaderLine(
                'Permissions-Policy',
                'geolocation=(), microphone=(), camera=(), payment=()'
            );
        } elseif ($this->isActiveDocumentType($mimeType)) {
            // SVG/XML can carry inline <script> and are served same-origin from
            // an attacker-controlled .elpx. A bitmap loaded via <img> ignores
            // these directives, but a victim navigating directly to the file
            // (or framing it) would otherwise execute its scripts in the Omeka
            // origin. Neutralize with a script-free, sandboxed CSP.
            $headers->addHeaderLine('Content-Security-Policy', implode('; ', [
                "default-src 'none'",
                "style-src 'unsafe-inline'",
                "img-src 'self' data:",
                "script-src 'none'",
                "frame-ancestors 'self'",
                'sandbox',
            ]));
        }
    }

    /** WebKit needs the explicit package directory to fetch data from an opaque document. */
    private function packageSource(string $id): string
    {
        $uri = $this->getRequest()->getUri();
        $port = $uri->getPort();
        $origin = $uri->getScheme() . '://' . $uri->getHost() . ($port ? ':' . $port : '');
        $pattern = '#\A((?:/[\w.~-]+)*/exelearning/(?:content|preview)/' . preg_quote($id, '#') . '/)#';
        if ($id === '' || !preg_match('#\Ahttps?://[a-z0-9.-]+(?::\d+)?\z#i', $origin)
            || !preg_match($pattern, (string) $uri->getPath(), $matches)
        ) {
            return '';
        }
        return ' ' . $origin . $matches[1];
    }

    /**
     * Whether a served MIME type can execute script when treated as a
     * top-level document or framed (e.g. SVG, XML), and therefore needs a
     * script-free, sandboxed CSP even though it is not HTML.
     *
     * @param string $mimeType
     * @return bool
     */
    protected function isActiveDocumentType(string $mimeType): bool
    {
        return strpos($mimeType, 'svg') !== false
            || strpos($mimeType, 'xml') !== false;
    }

    /**
     * Sanitize file path to prevent directory traversal.
     *
     * @param string $path
     * @return string|null Sanitized path or null if invalid
     */
    protected function sanitizePath(string $path): ?string
    {
        // Laminas Regex routes already rawurldecode once. A second decode aliases distinct package files.
        if (str_contains($path, '\\') || preg_match('/[\x00-\x1f\x7f]/', $path)) {
            return null;
        }
        $parts = explode('/', $path);
        $safeParts = [];

        foreach ($parts as $part) {
            if ($part === '' || $part === '.') {
                continue;
            }
            if ($part === '..' || (DIRECTORY_SEPARATOR === '\\' && !PreviewArchive::safePath($part))) {
                // Reject any attempt to go up directories
                return null;
            }
            $safeParts[] = $part;
        }

        if (empty($safeParts)) {
            return 'index.html';
        }

        return implode('/', $safeParts);
    }

    /**
     * Return a 404 response.
     *
     * @param string $message
     * @return HttpResponse
     */
    protected function notFound(string $message = 'Not found'): HttpResponse
    {
        $response = new HttpResponse();
        $response->setStatusCode(404);
        $response->getHeaders()->addHeaderLine('Content-Type', 'text/plain');
        $response->getHeaders()->addHeaderLine('Cache-Control', 'no-store');
        $this->addSecurityHeaders($response->getHeaders(), 'text/plain');
        $response->setContent($message);
        return $response;
    }
}
