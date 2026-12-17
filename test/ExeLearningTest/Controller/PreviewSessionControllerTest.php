<?php
declare(strict_types=1);

namespace ExeLearningTest\Controller;

use ExeLearning\Controller\PreviewCsrf;
use ExeLearning\Controller\PreviewSessionController;
use ExeLearning\Service\PreviewSnapshotStore;
use Laminas\Http\Headers;
use Laminas\Http\Response;
use Omeka\Api\Representation\MediaRepresentation;
use PHPUnit\Framework\TestCase;

class PreviewSessionControllerTest extends TestCase
{
    private PreviewSessionController $controller;
    private object $request;
    private object $user;
    private string $dir;
    private MediaRepresentation $media;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir() . '/exe-preview-' . bin2hex(random_bytes(6));
        $this->controller = new class (new PreviewSnapshotStore($this->dir)) extends PreviewSessionController {
            protected function csrfTokenIsValid(string $token): bool
            {
                return $token === 'valid';
            }
        };
        $this->request = new class {
            public string $method = 'POST';
            public ?string $token = 'valid';
            public ?array $upload = null;
            public mixed $id = null;

            public function getMethod(): string
            {
                return $this->method;
            }

            public function getPost(string $name)
            {
                return $name === 'previewId' ? $this->id : null;
            }

            public function getHeaders(): Headers
            {
                $headers = new Headers();
                if ($this->token) {
                    $headers->addHeaderLine('X-CSRF-Token', $this->token);
                }
                return $headers;
            }

            public function getFiles(string $name): ?array
            {
                return $name === 'snapshot' ? $this->upload : null;
            }
        };
        $this->user = new class {
            public int $id = 5;

            public function getId(): int
            {
                return $this->id;
            }
        };
        $this->controller->setRequest($this->request);
        $this->controller->setIdentity($this->user);
        $this->media = new MediaRepresentation('course.elpx', 'Course', 'course.elpx', 17);
        $this->controller->addMedia(17, $this->media);
        $this->controller->addMedia(18, new MediaRepresentation('notes.txt', 'Notes', 'notes.txt', 18));
        $this->controller->addMedia(19, new MediaRepresentation('other.elpx', 'Other', 'other.elpx', 19));
    }

    private function manage(int $status, int $media = 17, ?string $id = null): array
    {
        $this->controller->setRouteParams(['id' => $media, 'previewId' => $id]);
        $this->controller->setResponse($response = new Response());
        $data = $this->controller->manageAction()->getVariables();
        $this->assertSame($status, $response->getStatusCode());
        $this->assertSame($status === 200, $data['success']);
        $this->assertSame('no-store', $response->getHeaders()->get('Cache-Control')->getFieldValue());
        return $data;
    }

    public function testSessionTokenUsesItsOwnNamespace(): void
    {
        $validator = PreviewCsrf::validator();
        $this->assertSame('exelearning_preview', $validator->getName());
        $this->assertNull($validator->getTimeout());
        $this->assertTrue($validator->isValid($validator->getHash()));
        $this->assertFalse($validator->isValid('unrelated'));
    }

    public function testRefusesWrongMethodMissingIdentityInvalidTokenAndDeniedMedia(): void
    {
        $id = '11111111-2222-4333-a444-555555555555';
        $this->manage(405, 17, $id);
        $this->request->method = 'DELETE';
        $this->manage(405);
        $this->request->method = 'GET';
        $this->manage(405, 17, $id);
        $this->request->method = 'POST';
        $this->controller->setIdentity(null);
        $this->manage(401);
        $this->controller->setIdentity($this->user);
        $this->request->token = null;
        $this->manage(403);
        $this->request->token = 'wrong';
        $this->manage(403);
        $this->request->token = 'valid';
        $this->manage(404, 999);
        $this->manage(403, 18);
        $this->media->userIsAllowed = false;
        $this->manage(403);
        $this->media->userIsAllowed = true;
        $this->manage(400);
        $this->request->upload = ['error' => UPLOAD_ERR_PARTIAL, 'tmp_name' => 'partial'];
        $this->manage(400);
        $this->request->upload = ['error' => UPLOAD_ERR_OK, 'tmp_name' => ['bad']];
        $this->manage(400);
        $this->assertDirectoryDoesNotExist($this->dir);
    }

    public function testOnlyTheSameEditorAndMediaMayReplaceOrRevoke(): void
    {
        $sample = tempnam(sys_get_temp_dir(), 'preview');
        $zip = new \ZipArchive();
        $zip->open($sample, \ZipArchive::OVERWRITE);
        $zip->addFromString('index.html', '<p>Draft</p>');
        $zip->close();
        try {
            $this->request->upload = ['error' => UPLOAD_ERR_OK, 'tmp_name' => $sample];
            $id = $this->manage(200)['previewId'];
            $this->request->id = [$id];
            $this->manage(400);
            $this->request->id = $id;
            $this->user->id = 42;
            $this->manage(403);
            $this->user->id = 5;
            $this->manage(403, 19);
            $this->assertSame($id, $this->manage(200)['previewId']);
            $this->request->method = 'DELETE';
            $this->request->token = null;
            $this->manage(403, 17, $id);
            $this->request->token = 'valid';
            $this->manage(403, 19, $id);
            $this->media->userIsAllowed = false;
            $this->manage(403, 17, $id);
            $this->media->userIsAllowed = true;
            $this->manage(200, 17, $id);
            $this->manage(404, 17, $id);
            $this->assertDirectoryDoesNotExist("$this->dir/$id");
            rmdir($this->dir);
        } finally {
            unlink($sample);
        }
    }
}
