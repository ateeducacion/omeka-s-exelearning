<?php
declare(strict_types=1);

namespace ExeLearning\Service;

use ZipArchive;

/**
 * Safe ZIP extraction shared by the .elpx and style-package pipelines.
 *
 * Replaces blind ZipArchive::extractTo() — which is not a guaranteed security
 * boundary across libzip builds — with an entry-by-entry extractor that:
 *  - rejects zip-slip entries (traversal, absolute, backslash, drive, NUL, stream-wrapper),
 *  - confines every write inside the destination directory,
 *  - caps the folders it creates, and
 *  - caps the entry count and the *actual* decompressed byte count to defuse
 *    zip bombs (the cap is enforced on bytes written, not the central
 *    directory's declared sizes, which an attacker controls).
 */
final class ZipSafety
{
    /** Maximum number of entries permitted in one archive, and of folders created for them. */
    public const DEFAULT_MAX_FILES = 50000;

    /** Maximum total uncompressed bytes permitted (1 GiB). */
    public const DEFAULT_MAX_TOTAL_BYTES = 1073741824;

    /** Read chunk size while streaming entries out of the archive. */
    private const CHUNK = 8192;

    /**
     * Whether a ZIP entry name is unsafe to extract.
     */
    public static function isUnsafeEntry(string $name): bool
    {
        if ($name === '') {
            return true;
        }
        if (strpos($name, '\\') !== false) {
            return true;
        }
        if (strpos($name, '/') === 0) {
            return true;
        }
        // A Windows drive, and a NUL byte, where some systems cut the name.
        if (preg_match('#^[a-zA-Z]:|\x00#', $name)) {
            return true;
        }
        if (preg_match('#^[a-zA-Z][a-zA-Z0-9+.-]*://#', $name)) {
            return true;
        }
        if (preg_match('#(^|/)\.\.(/|$)#', $name)) {
            return true;
        }
        return false;
    }

    /**
     * Whether an archive entry is forbidden even if its path is otherwise safe.
     *
     * Server configuration files and PHP-capable extensions must never be
     * extracted from user-controlled archives because they can become executable
     * on some Apache/PHP deployments when direct access is possible. This is a
     * defense-in-depth deny-list on top of isUnsafeEntry(); a single forbidden
     * entry rejects the whole archive.
     *
     * Trailing dots and whitespace are stripped first because some Windows/IIS
     * stacks ignore them (so "shell.php." or "shell.php " can still execute).
     * PHP-capable extensions are rejected in any position of the name (e.g.
     * "shell.php.txt"), since Apache mod_mime with AddHandler executes a file
     * whenever ".php" appears among its extensions; the remaining
     * server-executable extensions are only matched as the final extension to
     * avoid false positives on legitimate assets such as "pl.png" or "py.svg".
     */
    public static function isForbiddenEntry(string $name): bool
    {
        // Normalize separators and reduce to the basename for comparison.
        $normalized = str_replace('\\', '/', $name);
        $slash = strrpos($normalized, '/');
        $basename = $slash === false ? $normalized : substr($normalized, $slash + 1);
        // Strip trailing dots/whitespace that some servers ignore, and the suffix
        // that on Windows names the file itself: "shell.php::$DATA" is shell.php.
        $stripped = rtrim(strtolower($basename), " \t\n\r\0\x0B.");
        $stripped = rtrim(preg_replace('/::\$data$/', '', $stripped), " \t\n\r\0\x0B.:");

        // Server-configuration files that must never be extracted.
        $forbiddenBasenames = [
            '.htaccess',
            '.htpasswd',
            '.user.ini',
            'php.ini',
            'php5.ini',
            'php7.ini',
            'php8.ini',
            'web.config',
        ];
        if (in_array($stripped, $forbiddenBasenames, true)) {
            return true;
        }

        // PHP-capable extensions are dangerous in any position of the name.
        $phpFamily = [
            'php', 'php3', 'php4', 'php5', 'php6', 'php7', 'php8', 'pht', 'phtm', 'phtml', 'phps', 'phpt',
            'phar', 'shtml',
        ];
        // The first part is the name itself: a page titled "PHP" is html/php.html.
        foreach (array_slice(explode('.', $stripped), 1) as $part) {
            if (in_array(trim($part), $phpFamily, true)) {
                return true;
            }
        }

        // Other server-executable extensions are matched as the final extension only.
        $finalExtensions = array_merge(
            $phpFamily,
            [
                'cgi', 'fcgi', 'pl', 'py', 'asp', 'aspx', 'ashx', 'asmx', 'asa', 'cshtml', 'vbhtml', 'svc',
                'jsp', 'jspx', 'shtm', 'stm',
            ]
        );
        $dot = strrpos($stripped, '.');
        if ($dot !== false) {
            $extension = substr($stripped, $dot + 1);
            if (in_array($extension, $finalExtensions, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Open a ZIP file and extract it safely into $destDir.
     *
     * @throws \RuntimeException on an unreadable archive or any unsafe entry.
     */
    public static function extractFile(
        string $zipPath,
        string $destDir,
        int $maxFiles = self::DEFAULT_MAX_FILES,
        int $maxTotalBytes = self::DEFAULT_MAX_TOTAL_BYTES,
        string $stripPrefix = ''
    ): void {
        $zip = new ZipArchive();
        if ($zip->open($zipPath) !== true) {
            throw new \RuntimeException('Could not open the archive for extraction.');
        }
        try {
            self::extract($zip, $destDir, $maxFiles, $maxTotalBytes, $stripPrefix);
        } finally {
            $zip->close();
        }
    }

    /**
     * Extract an already-open archive safely into $destDir.
     *
     * With $stripPrefix (e.g. "theme/"), only entries under that folder are
     * written, relative to it; every entry is still validated.
     *
     * @throws \RuntimeException
     */
    public static function extract(
        ZipArchive $zip,
        string $destDir,
        int $maxFiles = self::DEFAULT_MAX_FILES,
        int $maxTotalBytes = self::DEFAULT_MAX_TOTAL_BYTES,
        string $stripPrefix = ''
    ): void {
        if ($zip->numFiles > $maxFiles) {
            throw new \RuntimeException('Archive contains too many entries.');
        }

        $destReal = rtrim(str_replace('\\', '/', $destDir), '/');
        if (!is_dir($destReal) && !@mkdir($destReal, 0755, true) && !is_dir($destReal)) {
            throw new \RuntimeException('Could not create the extraction directory.');
        }

        // First pass: validate every entry before writing anything, so a forbidden
        // or unsafe entry rejects the whole archive atomically (no partial extraction).
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i);
            if ($stat === false) {
                throw new \RuntimeException('Archive contains an unreadable entry.');
            }
            $name = (string) $stat['name'];
            if (self::isUnsafeEntry($name)) {
                throw new \RuntimeException('Refused unsafe archive entry: ' . $name);
            }
            if (self::isForbiddenEntry($name)) {
                throw new \RuntimeException('Refused forbidden archive entry: ' . $name);
            }

            $target = $destReal . '/' . ltrim(str_replace('\\', '/', $name), '/');
            if ($target !== $destReal && strpos($target, $destReal . '/') !== 0) {
                throw new \RuntimeException('Refused path traversal in archive entry: ' . $name);
            }
        }

        // Second pass: every entry has been validated, now write them to disk. The
        // zip-bomb byte cap stays here because it must be measured on the real
        // decompressed bytes, not the attacker-controlled declared sizes.
        $totalBytes = 0;
        $folders = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i);
            if ($stat === false) {
                continue;
            }
            $name = (string) $stat['name'];
            $relative = $name;
            if ($stripPrefix !== '') {
                if (strpos($name, $stripPrefix) !== 0 || $name === $stripPrefix) {
                    continue;
                }
                $relative = substr($name, strlen($stripPrefix));
            }
            $target = $destReal . '/' . ltrim(str_replace('\\', '/', $relative), '/');

            if (substr($name, -1) === '/') {
                self::ensureDir($target, $folders, $maxFiles);
                continue;
            }

            self::ensureDir(dirname($target), $folders, $maxFiles);
            $totalBytes = self::writeEntry($zip, $name, $target, $totalBytes, $maxTotalBytes);
        }
    }

    /**
     * Stream one entry out of the archive, enforcing the byte cap on the data
     * actually written.
     *
     * @throws \RuntimeException
     */
    private static function writeEntry(
        ZipArchive $zip,
        string $name,
        string $target,
        int $totalBytes,
        int $maxTotalBytes
    ): int {
        $in = $zip->getStream($name);
        if ($in === false) {
            throw new \RuntimeException('Could not read an archive entry.');
        }
        $out = @fopen($target, 'wb');
        if ($out === false) {
            fclose($in);
            throw new \RuntimeException('Could not write an extracted file.');
        }
        try {
            while (!feof($in)) {
                $chunk = fread($in, self::CHUNK);
                if ($chunk === false) {
                    break;
                }
                $totalBytes += strlen($chunk);
                if ($totalBytes > $maxTotalBytes) {
                    throw new \RuntimeException('Archive exceeds the maximum allowed uncompressed size.');
                }
                if ($chunk !== '' && fwrite($out, $chunk) === false) {
                    throw new \RuntimeException('Could not write an extracted file.');
                }
            }
        } catch (\RuntimeException $e) {
            fclose($in);
            fclose($out);
            @unlink($target);
            throw $e;
        }
        fclose($in);
        fclose($out);
        return $totalBytes;
    }

    /**
     * Create a folder and its missing parents, adding each one to $folders.
     *
     * @throws \RuntimeException
     */
    private static function ensureDir(string $dir, int &$folders, int $maxFolders): void
    {
        for ($path = $dir; !is_dir($path); $path = dirname($path)) {
            if (++$folders > $maxFolders) {
                throw new \RuntimeException('Archive contains too many folders.');
            }
        }
        if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
            throw new \RuntimeException('Could not create a directory from the archive.');
        }
    }
}
