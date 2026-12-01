<?php

namespace App\Support;

class MediaUrlNormalizer
{
    /**
     * Rewrite retired `/ayc/storage/` prefixes (relative or HTTP/HTTPS origin)
     * to canonical `/storage/` so legacy persisted database paths remain valid.
     */
    public static function stripRetiredAdminStoragePrefix(?string $url): ?string
    {
        if ($url === null || $url === '') {
            return $url;
        }

        return preg_replace(
            '#^((?:https?://[^/]+)?)?/ayc/storage/#i',
            '$1/storage/',
            $url
        );
    }
}
