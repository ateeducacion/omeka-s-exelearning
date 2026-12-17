<?php
declare(strict_types=1);

namespace ExeLearning\Controller;

use ExeLearning\Service\EditPermission;
use ExeLearning\Service\ElpFileService;
use ExeLearning\Service\PreviewSnapshotStore;
use Laminas\Mvc\Controller\AbstractActionController;
use Laminas\View\Model\JsonModel;

class PreviewSessionController extends AbstractActionController
{
    use CsrfValidationTrait;

    public function __construct(private PreviewSnapshotStore $store)
    {
    }

    protected function csrfTokenIsValid(string $token): bool
    {
        return PreviewCsrf::validator()->isValid($token);
    }

    public function manageAction(): JsonModel
    {
        $request = $this->getRequest();
        $this->getResponse()->getHeaders()->addHeaderLine('Cache-Control', 'no-store');
        $id = $this->params('previewId');
        if ($request->getMethod() !== ($id === null ? 'POST' : 'DELETE')) {
            return $this->error(405, 'Method not allowed');
        }
        $user = $this->identity();
        if (!$user) {
            return $this->error(401, 'Unauthorized');
        }
        if (!$this->validateCsrf($request)) {
            return $this->error(403, 'Invalid or missing CSRF token');
        }
        $mediaId = (int) $this->params('id');
        try {
            $media = $this->api()->read('media', $mediaId)->getContent();
        } catch (\Exception $e) {
            return $this->error(404, 'Media not found.');
        }
        if (!ElpFileService::isExeLearningMedia($media) || !EditPermission::userCanEdit($media, $user)) {
            return $this->error(403, 'Forbidden');
        }

        return $this->update($id, (int) $user->getId(), $mediaId);
    }

    private function update(?string $id, int $owner, int $mediaId): JsonModel
    {
        $request = $this->getRequest();
        if ($id !== null) {
            $result = $this->store->deleteOwned($id, $owner, $mediaId);
        } else {
            $file = $request->getFiles('snapshot');
            $id = $request->getPost('previewId');
            if (($file['error'] ?? null) !== UPLOAD_ERR_OK || !is_string($file['tmp_name'] ?? null)
                || $file['tmp_name'] === '' || ($id !== null && !is_string($id))
            ) {
                return $this->error(400, 'Invalid snapshot upload');
            }
            $result = $this->store->replace($owner, $mediaId, $file['tmp_name'], $id);
        }
        if (isset($result['error'])) {
            return $this->error($result['status'], $result['error']);
        }
        return new JsonModel(['success' => true] + ($result ?? []));
    }

    private function error(int $status, string $message): JsonModel
    {
        $this->getResponse()->setStatusCode($status);
        return new JsonModel(['success' => false, 'error' => $message]);
    }
}
