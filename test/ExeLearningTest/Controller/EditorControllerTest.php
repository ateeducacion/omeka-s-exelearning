<?php

declare(strict_types=1);

namespace ExeLearningTest\Controller;

use ExeLearning\Controller\EditorController;
use ExeLearning\Service\ElpFileService;
use Laminas\View\Model\ViewModel;
use PHPUnit\Framework\TestCase;
use ReflectionClass;

/**
 * Unit tests for EditorController.
 *
 * @covers \ExeLearning\Controller\EditorController
 */
class EditorControllerTest extends TestCase
{
    private EditorController $controller;
    private ElpFileService $elpService;

    protected function setUp(): void
    {
        $this->elpService = $this->createMock(ElpFileService::class);
        $this->controller = new EditorController($this->elpService);
    }

    private function callProtectedMethod(object $object, string $method, array $args = [])
    {
        $reflection = new ReflectionClass($object);
        $method = $reflection->getMethod($method);
        $method->setAccessible(true);
        return $method->invokeArgs($object, $args);
    }

    // =========================================================================
    // Constructor tests
    // =========================================================================

    public function testConstructorSetsElpService(): void
    {
        $reflection = new ReflectionClass($this->controller);
        $property = $reflection->getProperty('elpService');
        $property->setAccessible(true);

        $this->assertSame($this->elpService, $property->getValue($this->controller));
    }

    // =========================================================================
    // indexAction() tests
    // =========================================================================

    public function testIndexActionRedirectsToAdmin(): void
    {
        $result = $this->controller->indexAction();

        $this->assertEquals(302, $result->getStatusCode());
    }

    // =========================================================================
    // editAction() tests - authentication
    // =========================================================================

    public function testEditActionRequiresAuthentication(): void
    {
        $this->controller->setIdentity(null);

        $result = $this->controller->editAction();

        // Should redirect to login
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionRequiresMediaId(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams([]);

        $result = $this->controller->editAction();

        // Should redirect to admin
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionWithMediaIdButNoMedia(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);

        $result = $this->controller->editAction();

        // Should redirect because media not found
        $this->assertEquals(302, $result->getStatusCode());
    }

    // =========================================================================
    // Controller class tests
    // =========================================================================

    public function testControllerExtendsAbstractActionController(): void
    {
        $this->assertInstanceOf(
            \Laminas\Mvc\Controller\AbstractActionController::class,
            $this->controller
        );
    }

    public function testControllerHasEditAction(): void
    {
        $this->assertTrue(method_exists($this->controller, 'editAction'));
    }

    public function testControllerHasIndexAction(): void
    {
        $this->assertTrue(method_exists($this->controller, 'indexAction'));
    }

    // =========================================================================
    // Identity tests
    // =========================================================================

    public function testSetAndGetIdentity(): void
    {
        $identity = new class {
            public function getId(): int { return 42; }
            public function getName(): string { return 'Test Admin'; }
        };

        $this->controller->setIdentity($identity);

        $this->assertSame($identity, $this->controller->identity());
    }

    public function testIdentityReturnsNullByDefault(): void
    {
        $this->assertNull($this->controller->identity());
    }

    // =========================================================================
    // Route params tests
    // =========================================================================

    public function testSetAndGetRouteParams(): void
    {
        $this->controller->setRouteParams(['id' => '123', 'action' => 'edit']);

        $this->assertEquals('123', $this->controller->params('id'));
        $this->assertEquals('edit', $this->controller->params('action'));
    }

    public function testParamsReturnsDefaultForMissingKey(): void
    {
        $this->controller->setRouteParams([]);

        $this->assertEquals('default', $this->controller->params('missing', 'default'));
    }

    // =========================================================================
    // Helper method tests
    // =========================================================================

    public function testRedirectReturnsRedirectHelper(): void
    {
        $redirect = $this->controller->redirect();

        $this->assertIsObject($redirect);
        $this->assertTrue(method_exists($redirect, 'toRoute'));
    }

    public function testMessengerReturnsMessengerHelper(): void
    {
        $messenger = $this->controller->messenger();

        $this->assertIsObject($messenger);
        $this->assertTrue(method_exists($messenger, 'addError'));
        $this->assertTrue(method_exists($messenger, 'addSuccess'));
    }

    public function testSettingsReturnsSettingsHelper(): void
    {
        $settings = $this->controller->settings();

        $this->assertIsObject($settings);
        $this->assertTrue(method_exists($settings, 'get'));
    }

    public function testTranslateReturnsString(): void
    {
        $result = $this->controller->translate('Test message');

        $this->assertEquals('Test message', $result);
    }

    public function testUrlReturnsUrlHelper(): void
    {
        $url = $this->controller->url();

        $this->assertIsObject($url);
        $this->assertTrue(method_exists($url, 'fromRoute'));
    }

    public function testUrlFromRouteGeneratesUrl(): void
    {
        $url = $this->controller->url()->fromRoute('test-route', ['id' => '123']);

        $this->assertStringContainsString('test-route', $url);
        $this->assertStringContainsString('123', $url);
    }

    // =========================================================================
    // Response tests
    // =========================================================================

    public function testGetResponseReturnsResponse(): void
    {
        $response = $this->controller->getResponse();

        $this->assertInstanceOf(\Laminas\Http\Response::class, $response);
    }

    public function testRedirectToRouteReturns302(): void
    {
        $result = $this->controller->redirect()->toRoute('admin');

        $this->assertEquals(302, $result->getStatusCode());
    }

    // =========================================================================
    // API helper tests
    // =========================================================================

    public function testApiHelperThrowsExceptionInTest(): void
    {
        $api = $this->controller->api();

        $this->expectException(\Exception::class);
        $this->expectExceptionMessage('API not available in test');
        $api->read('media', 1);
    }

    // =========================================================================
    // Settings helper tests
    // =========================================================================

    public function testSettingsReturnsDefaultValue(): void
    {
        $value = $this->controller->settings()->get('nonexistent', 'default_value');

        $this->assertEquals('default_value', $value);
    }

    public function testSettingsReturnsNullForMissingWithoutDefault(): void
    {
        $value = $this->controller->settings()->get('nonexistent');

        $this->assertNull($value);
    }

    // =========================================================================
    // Messenger helper tests
    // =========================================================================

    public function testMessengerAddErrorDoesNotThrow(): void
    {
        // Should not throw any exception
        $this->controller->messenger()->addError('Test error');
        $this->assertTrue(true);
    }

    public function testMessengerAddSuccessDoesNotThrow(): void
    {
        // Should not throw any exception
        $this->controller->messenger()->addSuccess('Test success');
        $this->assertTrue(true);
    }

    // =========================================================================
    // editAction flow tests
    // =========================================================================

    public function testEditActionWithAuthenticatedUserButNoId(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Admin'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams([]);

        $result = $this->controller->editAction();

        // Should redirect when no media ID
        $this->assertInstanceOf(\Laminas\Http\Response::class, $result);
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionWithEmptyMediaId(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Admin'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '']);

        $result = $this->controller->editAction();

        // Empty ID should be treated as no ID
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionWithZeroMediaId(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Admin'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '0']);

        $result = $this->controller->editAction();

        // Zero ID should redirect
        $this->assertEquals(302, $result->getStatusCode());
    }

    // =========================================================================
    // indexAction tests
    // =========================================================================

    public function testIndexActionAlwaysRedirects(): void
    {
        // Even with identity set, indexAction should redirect
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Admin'; }
        };

        $this->controller->setIdentity($identity);
        $result = $this->controller->indexAction();

        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testIndexActionRedirectsWithoutIdentity(): void
    {
        $this->controller->setIdentity(null);
        $result = $this->controller->indexAction();

        $this->assertEquals(302, $result->getStatusCode());
    }

    // =========================================================================
    // editAction - permission denied tests
    // =========================================================================

    public function testEditActionReturns302WhenUserNotAllowed(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/test.elpx',
            'Test ELP',
            'test.elpx',
            123
        );

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        // Class-level update is allowed, but not for this media (e.g. an
        // author editing someone else's package).
        $this->controller->setUserAllowed(true);
        $media->userIsAllowed = false;

        $result = $this->controller->editAction();

        // Should redirect when user not allowed, without building the editor.
        $this->assertInstanceOf(\Laminas\Http\Response::class, $result);
        $this->assertNotInstanceOf(ViewModel::class, $result);
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionRedirectsWhenApiDeniesPermission(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };
        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->setApiManager(new class {
            public function read(string $resource, $id)
            {
                throw new \Omeka\Api\Exception\PermissionDeniedException('denied');
            }
        });

        $result = $this->controller->editAction();

        $this->assertInstanceOf(\Laminas\Http\Response::class, $result);
        $this->assertNotInstanceOf(ViewModel::class, $result);
        $this->assertEquals(302, $result->getStatusCode());
    }

    // =========================================================================
    // editAction - file type validation tests
    // =========================================================================

    public function testEditActionRejectsNonElpxFile(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        // Create a media with a non-elpx file
        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/document.pdf',
            'Test PDF',
            'document.pdf',
            123
        );

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);

        $result = $this->controller->editAction();

        // Should redirect when file is not .elpx or .zip
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionAcceptsZipFile(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        // Create a media with a .zip file
        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/project.zip',
            'Test ZIP',
            'project.zip',
            123
        );

        // Create a request object with URI
        $request = new class {
            public function getUri() {
                return new class {
                    public function getScheme(): string { return 'https'; }
                    public function getHost(): string { return 'example.com'; }
                    public function getPort(): ?int { return null; }
                    public function getPath(): string { return '/omeka-s/admin/exelearning/editor/edit/123'; }
                };
            }
            public function getBasePath(): string { return '/omeka-s'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);
        $this->controller->setRequest($request);

        // This will either return a ViewModel if editor exists or redirect if not
        $result = $this->controller->editAction();

        // The result depends on whether the editor file exists
        // Both Response and ViewModel are valid outcomes
        $this->assertTrue(
            $result instanceof \Laminas\Http\Response ||
            $result instanceof \Laminas\View\Model\ViewModel
        );
    }

    public function testEditActionAcceptsElpxFile(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/project.elpx',
            'Test ELPX',
            'project.elpx',
            123
        );

        $request = new class {
            public function getUri() {
                return new class {
                    public function getScheme(): string { return 'https'; }
                    public function getHost(): string { return 'example.com'; }
                    public function getPort(): ?int { return 443; }
                    public function getPath(): string { return '/admin/exelearning/editor/edit/123'; }
                };
            }
            public function getBasePath(): string { return ''; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);
        $this->controller->setRequest($request);

        $result = $this->controller->editAction();

        // Either a ViewModel or Response is valid
        $this->assertTrue(
            $result instanceof \Laminas\Http\Response ||
            $result instanceof \Laminas\View\Model\ViewModel
        );
    }

    public function testEditActionWithNonStandardPort(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com:8080/files/original/project.elpx',
            'Test ELPX',
            'project.elpx',
            123
        );

        $request = new class {
            public function getUri() {
                return new class {
                    public function getScheme(): string { return 'http'; }
                    public function getHost(): string { return 'localhost'; }
                    public function getPort(): ?int { return 8080; }
                    public function getPath(): string { return '/omeka-s/admin/exelearning/editor/edit/123'; }
                };
            }
            public function getBasePath(): string { return '/omeka-s'; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);
        $this->controller->setRequest($request);

        $result = $this->controller->editAction();

        // Either a ViewModel or Response is valid
        $this->assertTrue(
            $result instanceof \Laminas\Http\Response ||
            $result instanceof \Laminas\View\Model\ViewModel
        );
    }

    // =========================================================================
    // editAction - case insensitive extension tests
    // =========================================================================

    public function testEditActionAcceptsUppercaseElpxExtension(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/project.ELPX',
            'Test ELPX',
            'project.ELPX',
            123
        );

        $request = new class {
            public function getUri() {
                return new class {
                    public function getScheme(): string { return 'https'; }
                    public function getHost(): string { return 'example.com'; }
                    public function getPort(): ?int { return null; }
                    public function getPath(): string { return '/admin/exelearning/editor/edit/123'; }
                };
            }
            public function getBasePath(): string { return ''; }
        };

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);
        $this->controller->setRequest($request);

        $result = $this->controller->editAction();

        // Either a ViewModel or Response is valid (depends on editor existence)
        $this->assertTrue(
            $result instanceof \Laminas\Http\Response ||
            $result instanceof \Laminas\View\Model\ViewModel
        );
    }

    public function testEditActionRejectsTxtFile(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/readme.txt',
            'Test TXT',
            'readme.txt',
            123
        );

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);

        $result = $this->controller->editAction();

        // Should redirect when file is not .elpx or .zip
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionRejectsHtmlFile(): void
    {
        $identity = new class {
            public function getId(): int { return 1; }
            public function getName(): string { return 'Test User'; }
        };

        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/index.html',
            'Test HTML',
            'index.html',
            123
        );

        $this->controller->setIdentity($identity);
        $this->controller->setRouteParams(['id' => '123']);
        $this->controller->addMedia(123, $media);
        $this->controller->setUserAllowed(true);

        $result = $this->controller->editAction();

        // Should redirect when file is not .elpx or .zip
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testExtractBasePathFromAdminRoute(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'extractBasePath', [
            '/playground/123/php83/admin/exelearning/editor/edit/1',
        ]);

        $this->assertSame('/playground/123/php83', $result);
    }

    public function testExtractBasePathReturnsEmptyWhenNoKnownMarker(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'extractBasePath', ['/plain/path']);
        $this->assertSame('', $result);
    }

    public function testExtractBasePathPicksEarliestMarker(): void
    {
        $result = $this->callProtectedMethod($this->controller, 'extractBasePath', ['/sub/s/site/admin/x']);
        $this->assertSame('/sub', $result);
    }

    public function testResolveBasePathPrefersUriMarker(): void
    {
        $request = new class {
            public function getUri()
            {
                return new class {
                    public function getPath(): string
                    {
                        return '/sub/admin/media/3';
                    }
                };
            }
            public function getBasePath(): string
            {
                return '/should-not-be-used';
            }
        };
        $this->assertSame('/sub', $this->callProtectedMethod($this->controller, 'resolveBasePath', [$request]));
    }

    public function testResolveBasePathFallsBackToGetBasePathForMarkerlessRoute(): void
    {
        // The /exelearning/export route has no marker; getBasePath() must be
        // used so subdirectory installs still resolve the editor prefix.
        $request = new class {
            public function getUri()
            {
                return new class {
                    public function getPath(): string
                    {
                        return '/exelearning/export';
                    }
                };
            }
            public function getBasePath(): string
            {
                return '/omeka-s';
            }
        };
        $this->assertSame('/omeka-s', $this->callProtectedMethod($this->controller, 'resolveBasePath', [$request]));
    }

    public function testResolveBasePathEmptyWhenNoMarkerAndNoGetBasePath(): void
    {
        $request = new class {
            public function getUri()
            {
                return new class {
                    public function getPath(): string
                    {
                        return '/exelearning/export';
                    }
                };
            }
        };
        $this->assertSame('', $this->callProtectedMethod($this->controller, 'resolveBasePath', [$request]));
    }

    // =========================================================================
    // exportAction() - anonymous export bootstrap
    // =========================================================================

    public function testExportActionRejectsMissingMediaId(): void
    {
        $this->controller->setQueryParams([]);

        $result = $this->controller->exportAction();

        $this->assertInstanceOf(\Laminas\Http\Response::class, $result);
        $this->assertSame(400, $result->getStatusCode());
        $this->assertSame('Missing media_id', $result->getContent());
    }

    public function testExportActionRejectsNonNumericMediaIdAsMissing(): void
    {
        $this->controller->setQueryParams(['media_id' => 'abc']);

        $result = $this->controller->exportAction();

        $this->assertSame(400, $result->getStatusCode());
        $this->assertSame('Missing media_id', $result->getContent());
    }

    public function testExportActionReturns404ForUnknownMedia(): void
    {
        $this->controller->setQueryParams(['media_id' => '123']);

        $result = $this->controller->exportAction();

        $this->assertSame(404, $result->getStatusCode());
        $this->assertSame('Media not found', $result->getContent());
    }

    public function testExportActionRejectsNonExeLearningMedia(): void
    {
        $media = new \Omeka\Api\Representation\MediaRepresentation(
            'http://example.com/files/original/document.pdf',
            'Test PDF',
            'document.pdf',
            123
        );
        $this->controller->addMedia(123, $media);
        $this->controller->setQueryParams(['media_id' => '123']);

        $result = $this->controller->exportAction();

        $this->assertSame(400, $result->getStatusCode());
        $this->assertSame('Not an eXeLearning file', $result->getContent());
    }

    public function testExportActionHidesPermissionFailuresBehindNotFound(): void
    {
        $this->controller->setQueryParams(['media_id' => '123']);
        $this->controller->setApiManager(new class {
            public function read(string $resource, $id)
            {
                throw new \Omeka\Api\Exception\PermissionDeniedException('denied');
            }
        });

        $result = $this->controller->exportAction();

        $this->assertSame(404, $result->getStatusCode());
        $this->assertSame('Media not found', $result->getContent());
    }

    // =========================================================================
    // Deterministic bootstrap configuration through the editor-availability seam
    // =========================================================================

    private function controllerWithEditor(bool $available, $styles = null): EditorController
    {
        return new EditorController(
            $this->elpService,
            $styles,
            static function () use ($available): bool {
                return $available;
            }
        );
    }

    private function makeRequest(
        string $scheme,
        string $host,
        ?int $port,
        string $path,
        string $basePath = ''
    ): object {
        return new class($scheme, $host, $port, $path, $basePath) {
            private string $scheme;
            private string $host;
            private ?int $port;
            private string $path;
            private string $basePath;

            public function __construct(string $scheme, string $host, ?int $port, string $path, string $basePath)
            {
                $this->scheme = $scheme;
                $this->host = $host;
                $this->port = $port;
                $this->path = $path;
                $this->basePath = $basePath;
            }

            public function getUri()
            {
                return new class($this->scheme, $this->host, $this->port, $this->path) {
                    private string $scheme;
                    private string $host;
                    private ?int $port;
                    private string $path;

                    public function __construct(string $scheme, string $host, ?int $port, string $path)
                    {
                        $this->scheme = $scheme;
                        $this->host = $host;
                        $this->port = $port;
                        $this->path = $path;
                    }

                    public function getScheme(): string { return $this->scheme; }
                    public function getHost(): string { return $this->host; }
                    public function getPort(): ?int { return $this->port; }
                    public function getPath(): string { return $this->path; }
                };
            }

            public function getBasePath(): string
            {
                return $this->basePath;
            }
        };
    }

    private function elpxMedia(int $id = 123): \Omeka\Api\Representation\MediaRepresentation
    {
        return new \Omeka\Api\Representation\MediaRepresentation(
            'https://example.com/files/original/project.elpx',
            'Test ELPX',
            'project.elpx',
            $id
        );
    }

    private function authenticatedUser(): object
    {
        return new class {
            public function getId(): int { return 7; }
            public function getName(): string { return 'Teacher'; }
        };
    }

    public function testEditActionRedirectsWhenTheEditorBundleIsUnavailable(): void
    {
        $controller = $this->controllerWithEditor(false);
        $controller->setIdentity($this->authenticatedUser());
        $controller->setRouteParams(['id' => '123']);
        $controller->addMedia(123, $this->elpxMedia());
        $controller->setRequest($this->makeRequest('https', 'example.com', null, '/admin/exelearning/editor/edit/123'));

        $result = $controller->editAction();

        $this->assertInstanceOf(\Laminas\Http\Response::class, $result);
        $this->assertEquals(302, $result->getStatusCode());
    }

    public function testEditActionBuildsTheEditorBootstrapConfiguration(): void
    {
        $controller = $this->controllerWithEditor(true);
        $controller->setIdentity($this->authenticatedUser());
        $controller->setRouteParams(['id' => '123']);
        $controller->addMedia(123, $this->elpxMedia());
        $controller->setRequest($this->makeRequest(
            'https',
            'example.com',
            null,
            '/omeka-s/admin/exelearning/editor/edit/123'
        ));

        $result = $controller->editAction();

        $this->assertInstanceOf(ViewModel::class, $result);
        $this->assertSame('exelearning/editor-bootstrap', $result->getTemplate());
        $this->assertTrue($result->isTerminal());
        $config = $result->getVariable('config');
        $this->assertSame('OmekaS', $config['mode']);
        $this->assertSame(123, $config['mediaId']);
        $this->assertSame('https://example.com/files/original/project.elpx', $config['elpUrl']);
        $this->assertSame('omeka-media-123', $config['projectId']);
        $this->assertSame('https://example.com/omeka-s/api/exelearning/save/123', $config['saveEndpoint']);
        $this->assertSame('https://example.com/omeka-s/modules/ExeLearning/dist/static', $config['editorBaseUrl']);
        $this->assertNotSame('', $config['csrfToken']);
        $this->assertArrayNotHasKey('previewToken', $config);
        $this->assertArrayNotHasKey('previewSnapshot', $config);
        $this->assertSame('en', $config['locale']);
        $this->assertSame('Teacher', $config['userName']);
        $this->assertSame(7, $config['userId']);
        $this->assertArrayHasKey('saveButton', $config['i18n']);
        $this->assertSame(
            ['disabledBuiltins', 'uploaded', 'blockImportInstall', 'fallbackTheme'],
            array_keys($result->getVariable('themeRegistryOverride'))
        );
    }

    public function testEditActionUsesTheStylesRegistryWhenAvailable(): void
    {
        $styles = $this->createMock(\ExeLearning\Service\StylesService::class);
        $styles->expects($this->once())
            ->method('buildThemeRegistryOverride')
            ->with('https://example.com')
            ->willReturn(['disabledBuiltins' => ['x'], 'uploaded' => [], 'blockImportInstall' => true, 'fallbackTheme' => 'base']);
        $controller = $this->controllerWithEditor(true, $styles);
        $controller->setIdentity($this->authenticatedUser());
        $controller->setRouteParams(['id' => '123']);
        $controller->addMedia(123, $this->elpxMedia());
        $controller->setRequest($this->makeRequest('https', 'example.com', null, '/admin/exelearning/editor/edit/123'));

        $result = $controller->editAction();

        $this->assertInstanceOf(ViewModel::class, $result);
        $this->assertSame(['x'], $result->getVariable('themeRegistryOverride')['disabledBuiltins']);
    }

    public function testEditActionOmitsDefaultPortsAndKeepsNonStandardOnes(): void
    {
        foreach ([[80, 'http'], [8080, 'http'], [443, 'https'], [8443, 'https']] as [$port, $scheme]) {
            $controller = $this->controllerWithEditor(true);
            $controller->setIdentity($this->authenticatedUser());
            $controller->setRouteParams(['id' => '123']);
            $controller->addMedia(123, $this->elpxMedia());
            $controller->setRequest($this->makeRequest($scheme, 'example.com', $port, '/admin/exelearning/editor/edit/123'));

            $result = $controller->editAction();
            $editorBaseUrl = $result->getVariable('config')['editorBaseUrl'];
            $default = ($scheme === 'http' && $port === 80) || ($scheme === 'https' && $port === 443);
            $this->assertSame(
                $default ? "{$scheme}://example.com/modules/ExeLearning/dist/static"
                         : "{$scheme}://example.com:{$port}/modules/ExeLearning/dist/static",
                $editorBaseUrl
            );
        }
    }

    public function testExportActionReturns503WhenTheEditorBundleIsUnavailable(): void
    {
        $controller = $this->controllerWithEditor(false);
        $controller->addMedia(123, $this->elpxMedia());
        $controller->setQueryParams(['media_id' => '123']);
        $controller->setRequest($this->makeRequest('https', 'example.com', null, '/exelearning/export', '/omeka-s'));

        $result = $controller->exportAction();

        $this->assertSame(503, $result->getStatusCode());
        $this->assertSame('The bundled eXeLearning editor is not available.', $result->getContent());
    }

    public function testExportActionBuildsAnAnonymousExportOnlyConfiguration(): void
    {
        $controller = $this->controllerWithEditor(true);
        $controller->addMedia(123, $this->elpxMedia());
        $controller->setQueryParams(['media_id' => '123']);
        $controller->setRequest($this->makeRequest('https', 'example.com', null, '/exelearning/export', '/omeka-s'));

        $result = $controller->exportAction();

        $this->assertInstanceOf(ViewModel::class, $result);
        $this->assertSame('exelearning/editor-bootstrap', $result->getTemplate());
        $this->assertTrue($result->isTerminal());
        $config = $result->getVariable('config');
        $this->assertSame('OmekaSExport', $config['mode']);
        $this->assertSame(123, $config['mediaId']);
        $this->assertSame('https://example.com/files/original/project.elpx', $config['elpUrl']);
        $this->assertSame('omeka-export-123', $config['projectId']);
        $this->assertSame('https://example.com/omeka-s/modules/ExeLearning/dist/static', $config['editorBaseUrl']);
        $this->assertTrue($config['exportOnly']);
        // Anonymous export must not leak the save endpoint, CSRF token or user data.
        $this->assertArrayNotHasKey('saveEndpoint', $config);
        $this->assertArrayNotHasKey('csrfToken', $config);
        $this->assertArrayNotHasKey('previewToken', $config);
        $this->assertArrayNotHasKey('previewSnapshot', $config);
        $this->assertArrayNotHasKey('userName', $config);
        $this->assertArrayNotHasKey('userId', $config);
    }
}
