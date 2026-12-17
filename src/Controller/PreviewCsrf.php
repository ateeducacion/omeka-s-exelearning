<?php
declare(strict_types=1);

namespace ExeLearning\Controller;

use Laminas\Validator\Csrf;

/** The editor can stay open longer than the default five-minute form namespace. */
final class PreviewCsrf
{
    public static function validator(): Csrf
    {
        return new Csrf(['name' => 'exelearning_preview', 'timeout' => null]);
    }
}
