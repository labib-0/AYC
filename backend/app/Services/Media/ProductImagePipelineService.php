<?php

namespace App\Services\Media;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Image;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * ProductImagePipelineService
 *
 * Server-side image processing pipeline using Laravel 13's native Image facade
 * and Intervention Image integration.
 *
 * Preferred processing pipeline:
 *   $image = Image::fromUpload($uploadedFile)
 *       ->orient()
 *       ->toWebp()
 *       ->quality(82);
 *
 * Then store the resulting WebP through Laravel's existing filesystem/storage layer.
 *
 * Requirements:
 * - Max original upload: 20 MB per image.
 * - Accept all image formats supported by the installed driver (JPEG, PNG, WebP, GIF, BMP, AVIF).
 * - Animated GIF policy: flatten to first frame -> static WebP.
 * - Normalize EXIF orientation.
 * - Preserve alpha transparency.
 * - Preserve aspect ratio without blind cropping or upscaling.
 * - Safely constrain excessively large pixel dimensions to prevent memory exhaustion while preserving high resolution.
 * - Canonical output is always WebP.
 * - Safe error handling for corrupted, unsupported, or storage failures.
 */
class ProductImagePipelineService
{
    // -------------------------------------------------------------------------
    // Constants
    // -------------------------------------------------------------------------

    /** Maximum original file the Admin may upload (20 MB). */
    public const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

    /** Preferred explicit WebP quality target. */
    public const DEFAULT_WEBP_QUALITY = 82;

    /** Maximum output long-edge in pixels — safely constrains extreme dimensions without downscaling standard high-res photos. */
    public const MAX_LONG_EDGE = 2560;

    /** Maximum allowed total megapixels to prevent memory exhaustion before decoding. */
    public const MAX_MEGAPIXELS = 40;

    /** WebP quality steps (starts at 85 and steps down to 72). */
    public const WEBP_QUALITY_STEPS = [85, 80, 75, 72];

    /** Target max WebP output size before quality is stepped down if needed. */
    public const TARGET_WEBP_BYTES = 500 * 1024;

    /**
     * MIME types accepted at the application layer.
     */
    public const DECLARED_MIMES = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/bmp',
        'image/x-bmp',
        'image/avif',
        'image/svg+xml',
        'image/svg',
    ];

    // -------------------------------------------------------------------------
    // Public API
    // -------------------------------------------------------------------------

    /**
     * Process, optimize, convert to WebP, and store a product image.
     *
     * @param  UploadedFile $file
     * @param  string       $folder  Subfolder on the public disk ('products', 'brands', etc.)
     * @param  array<string, mixed> $context Optional audit context (e.g. ['product_id' => 123])
     * @return array{url:string,path:string,key:string,name:string,size:int,mime:string,width:int,height:int}
     *
     * @throws \InvalidArgumentException  Validation failure (user-safe message)
     * @throws \RuntimeException          Processing/storage failure (safe message)
     */
    public function processAndStore(UploadedFile $file, string $folder = 'products', array $context = []): array
    {
        $adminId = auth('sanctum')->id() ?? auth()->id();
        $originalName = $file->getClientOriginalName();
        $fileSize = (int) $file->getSize();

        // ── Step 1: PHP upload status ────────────────────────────────────────
        if (!$file->isValid()) {
            $errorMsg = $this->describeUploadError($file->getError());
            Log::warning('Image upload rejected at PHP transport level', [
                'admin_id'      => $adminId,
                'filename'      => $originalName,
                'error_code'    => $file->getError(),
                'stage'         => 'php_transport',
                'context'       => $context,
            ]);
            throw new \InvalidArgumentException($errorMsg);
        }

        // ── Step 2: File size (20 MB hard limit) ────────────────────────────
        if ($fileSize > self::MAX_UPLOAD_BYTES) {
            $mb = round($fileSize / (1024 * 1024), 1);
            Log::warning('Image exceeds 20 MB size limit', [
                'admin_id'   => $adminId,
                'filename'   => $originalName,
                'file_size'  => $fileSize,
                'stage'      => 'size_validation',
                'context'    => $context,
            ]);
            throw new \InvalidArgumentException(
                "Image exceeds the 20 MB upload limit ({$mb} MB received). Please select a smaller file."
            );
        }

        // ── Step 3: Derive MIME from actual file content, not client claim ──
        $realPath = $file->getRealPath();
        if (!$realPath || !file_exists($realPath)) {
            Log::error('Uploaded temporary file unreadable', [
                'admin_id' => $adminId,
                'filename' => $originalName,
                'stage'    => 'file_read',
            ]);
            throw new \RuntimeException('Temporary uploaded file could not be read.');
        }

        $detectedMime = $this->detectMime($realPath, $file);

        // Explicitly catch iPhone/macOS HEIC/HEIF containers (even when renamed `.jpg`)
        if ($this->isIsoBmffHeifContainer($realPath) || in_array(strtolower($file->getClientOriginalExtension()), ['heic', 'heif'], true)) {
            Log::warning('HEIC/HEIF image rejected — unsupported by server GD decoder', [
                'admin_id'      => $adminId,
                'filename'      => $originalName,
                'detected_mime' => $detectedMime,
                'stage'         => 'heif_guard',
            ]);
            throw new \InvalidArgumentException(
                'Apple HEIC/HEIF photos cannot be decoded directly by the server. Please convert to JPG, PNG, or WebP, or upload from Safari/iPhone.'
            );
        }

        $isSvg = in_array($detectedMime, ['image/svg+xml', 'image/svg'], true)
            || strtolower($file->getClientOriginalExtension()) === 'svg';

        if ($isSvg) {
            return $this->processAndStoreSvg($file, $folder, $context);
        }

        if (!in_array($detectedMime, self::DECLARED_MIMES, true)) {
            Log::warning('Unsupported MIME type uploaded', [
                'admin_id'      => $adminId,
                'filename'      => $originalName,
                'detected_mime' => $detectedMime,
                'stage'         => 'mime_validation',
            ]);
            throw new \InvalidArgumentException(
                'This image format is not supported by the server. ' .
                'Supported formats: JPG, PNG, WebP, GIF, BMP, AVIF.'
            );
        }

        if (!$this->isDriverSupported($detectedMime)) {
            Log::warning('Image format unsupported by active driver', [
                'admin_id'      => $adminId,
                'filename'      => $originalName,
                'detected_mime' => $detectedMime,
                'stage'         => 'driver_support_check',
            ]);
            throw new \InvalidArgumentException(
                'This image format is not supported by the server.'
            );
        }

        // ── Step 4: Early Header Dimension & Memory Safety Check ────────────
        $imageSizeInfo = @getimagesize($realPath);
        if ($imageSizeInfo !== false) {
            $headerW = (int) ($imageSizeInfo[0] ?? 0);
            $headerH = (int) ($imageSizeInfo[1] ?? 0);
            if ($headerW > 0 && $headerH > 0) {
                $megapixels = ($headerW * $headerH) / 1_000_000;
                if ($megapixels > self::MAX_MEGAPIXELS) {
                    Log::warning('Image dimensions exceed megapixel memory limit', [
                        'admin_id'   => $adminId,
                        'filename'   => $originalName,
                        'dimensions' => "{$headerW}x{$headerH}",
                        'megapixels' => round($megapixels, 1),
                        'stage'      => 'dimension_safety',
                    ]);
                    throw new \InvalidArgumentException(
                        'Image dimensions are excessively large. Please upload an image with lower pixel dimensions.'
                    );
                }
            }
        }

        // ── Step 5: Laravel 13 Image Facade Processing Pipeline ─────────────
        try {
            // Preferred flow: Image::fromUpload -> orient -> scaleDown if excessively large -> toWebp(82)
            $imageInstance = Image::fromUpload($file)
                ->orient();

            $origW = $imageInstance->width();
            $origH = $imageInstance->height();

            if ($origW < 10 || $origH < 10) {
                throw new \InvalidArgumentException(
                    'Image dimensions are too small to be a valid product photo.'
                );
            }

            // Safely constrain excessively large pixel dimensions (without upscaling or blind cropping)
            if ($origW > self::MAX_LONG_EDGE || $origH > self::MAX_LONG_EDGE) {
                $imageInstance = $imageInstance->scale(
                    width: self::MAX_LONG_EDGE,
                    height: self::MAX_LONG_EDGE
                );
            }

            $baseImage = $imageInstance;
            $finalW = $baseImage->width();
            $finalH = $baseImage->height();

            // Convert to canonical WebP with quality 82 from clean un-encoded bitmap
            $encoded = $baseImage->toWebp()->quality(self::DEFAULT_WEBP_QUALITY);
            $webpBytes = $encoded->toBytes();

            // Quality stepping: if output exceeds TARGET_WEBP_BYTES (500 KB), step down quality safely
            if (strlen($webpBytes) > self::TARGET_WEBP_BYTES) {
                foreach (self::WEBP_QUALITY_STEPS as $stepQuality) {
                    if ($stepQuality < self::DEFAULT_WEBP_QUALITY) {
                        $candidate = $baseImage->toWebp()->quality($stepQuality);
                        $candidateBytes = $candidate->toBytes();
                        if (strlen($candidateBytes) < strlen($webpBytes)) {
                            $webpBytes = $candidateBytes;
                            if (strlen($webpBytes) <= self::TARGET_WEBP_BYTES) {
                                break;
                            }
                        }
                    }
                }
            }

            // Proportional dimension step-down for very dense high-res captures that remain > 500 KB
            if (strlen($webpBytes) > self::TARGET_WEBP_BYTES) {
                foreach ([1920, 1600] as $stepEdge) {
                    if ($baseImage->width() > $stepEdge || $baseImage->height() > $stepEdge) {
                        $scaled = $baseImage->scale(width: $stepEdge, height: $stepEdge);
                        $candidate = $scaled->toWebp()->quality(75);
                        $candidateBytes = $candidate->toBytes();
                        if (strlen($candidateBytes) < strlen($webpBytes)) {
                            $webpBytes = $candidateBytes;
                            $finalW = $scaled->width();
                            $finalH = $scaled->height();
                            if (strlen($webpBytes) <= self::TARGET_WEBP_BYTES) {
                                break;
                            }
                        }
                    }
                }
            }

            $finalSize = strlen($webpBytes);
        } catch (\InvalidArgumentException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('Image decoding or WebP conversion failed', [
                'admin_id'          => $adminId,
                'filename'          => $originalName,
                'detected_mime'     => $detectedMime,
                'input_size'        => $fileSize,
                'detected_dims'     => isset($origW, $origH) ? "{$origW}x{$origH}" : ($imageSizeInfo ? "{$imageSizeInfo[0]}x{$imageSizeInfo[1]}" : 'unknown'),
                'stage'             => 'image_processing',
                'exception_class'   => get_class($e),
                'exception_message' => $e->getMessage(),
                'context'           => $context,
            ]);

            throw new \RuntimeException(
                'The image could not be processed. The file may be corrupted or unreadable.',
                0,
                $e
            );
        }

        // ── Step 6: Persist to public disk via Laravel storage architecture ──
        $filename     = Str::random(24) . '.webp';
        $relativePath = "{$folder}/{$filename}";

        try {
            $stored = Storage::disk('public')->put($relativePath, $webpBytes);
            if (!$stored || !Storage::disk('public')->exists($relativePath)) {
                throw new \RuntimeException(
                    'The image could not be saved. Please verify server storage permissions.'
                );
            }
        } catch (\RuntimeException $e) {
            Log::error('Storage persistence failed', [
                'admin_id'      => $adminId,
                'relative_path' => $relativePath,
                'stage'         => 'storage_persistence',
                'message'       => $e->getMessage(),
            ]);
            throw $e;
        } catch (Throwable $e) {
            Log::error('Storage persistence unexpected error', [
                'admin_id'          => $adminId,
                'relative_path'     => $relativePath,
                'stage'             => 'storage_persistence',
                'exception_class'   => get_class($e),
                'exception_message' => $e->getMessage(),
            ]);
            throw new \RuntimeException(
                'The image could not be saved. Please verify server storage permissions.',
                0,
                $e
            );
        }

        // ── Step 7: Return canonical public URL and metadata ────────────────
        $canonicalUrl = $this->generateCanonicalPublicUrl($relativePath);

        Log::info('Image processed and stored successfully as WebP', [
            'admin_id'    => $adminId,
            'original'    => $originalName,
            'stored_path' => $relativePath,
            'input_size'  => $fileSize,
            'output_size' => $finalSize,
            'dimensions'  => "{$finalW}x{$finalH}",
            'mime'        => 'image/webp',
            'context'     => $context,
        ]);

        return [
            'url'    => $canonicalUrl,
            'path'   => $relativePath,
            'key'    => $relativePath,
            'folder' => $folder,
            'name'   => pathinfo($originalName, PATHINFO_FILENAME) . '.webp',
            'size'   => $finalSize,
            'mime'   => 'image/webp',
            'width'  => $finalW,
            'height' => $finalH,
        ];
    }

    // -------------------------------------------------------------------------
    // Format support helpers (runtime check, not assumed)
    // -------------------------------------------------------------------------

    /**
     * Return MIME types actually supported by the current server driver.
     *
     * @return list<string>
     */
    public function gdSupportedMimes(): array
    {
        $supported = [];

        if (function_exists('imagecreatefromjpeg')) {
            $supported[] = 'image/jpeg';
            $supported[] = 'image/jpg';
        }
        if (function_exists('imagecreatefrompng')) {
            $supported[] = 'image/png';
        }
        if (function_exists('imagecreatefromwebp')) {
            $supported[] = 'image/webp';
        }
        if (function_exists('imagecreatefromgif')) {
            $supported[] = 'image/gif';
        }
        if (function_exists('imagecreatefrombmp')) {
            $supported[] = 'image/bmp';
            $supported[] = 'image/x-bmp';
        }
        if (function_exists('imagecreatefromavif')) {
            $supported[] = 'image/avif';
        }

        // GD does NOT support TIFF, HEIC, HEIF natively
        return array_values(array_unique($supported));
    }

    /**
     * Whether the active driver can decode the given MIME type.
     */
    public function isDriverSupported(string $mime): bool
    {
        if (extension_loaded('imagick')) {
            return in_array($mime, self::DECLARED_MIMES, true);
        }

        return $this->isGdSupported($mime);
    }

    /**
     * Backward-compatible check for GD driver support.
     */
    public function isGdSupported(string $mime): bool
    {
        return in_array($mime, $this->gdSupportedMimes(), true);
    }

    // -------------------------------------------------------------------------
    // Decoding and Processing Helpers
    // -------------------------------------------------------------------------

    /**
     * Decode image from file path into a GD resource when needed.
     * Animated GIFs: first frame only (flatten to static).
     */
    public function decodeImage(string $path, string $mime): \GdImage|false
    {
        return match ($mime) {
            'image/jpeg', 'image/jpg'  => @imagecreatefromjpeg($path),
            'image/png'                => @imagecreatefrompng($path),
            'image/webp'               => @imagecreatefromwebp($path),
            'image/gif'                => @imagecreatefromgif($path),
            'image/bmp', 'image/x-bmp' => @imagecreatefrombmp($path),
            'image/avif'               => function_exists('imagecreatefromavif')
                ? @imagecreatefromavif($path)
                : false,
            default                    => false,
        };
    }

    /**
     * Save GD image as optimized WebP (with alpha transparency preservation).
     */
    public function saveOptimizedWebP(\GdImage $image, string $targetPath, string $sourceMime): void
    {
        $hasTransparency = in_array($sourceMime, ['image/png', 'image/webp', 'image/avif'], true);

        if ($hasTransparency) {
            imagealphablending($image, false);
            imagesavealpha($image, true);
            imagecolorallocatealpha($image, 0, 0, 0, 127);
        }

        foreach (self::WEBP_QUALITY_STEPS as $q) {
            imagewebp($image, $targetPath, $q);
            $size = (int) filesize($targetPath);

            if ($size <= self::TARGET_WEBP_BYTES || $q === end(self::WEBP_QUALITY_STEPS)) {
                break;
            }
        }
    }

    /**
     * Helper for EXIF orientation inspection using exif_read_data / imagerotate when needed.
     */
    public function autoOrientExif(\GdImage $image, string $path): \GdImage
    {
        if (!function_exists('exif_read_data')) {
            return $image;
        }

        $exif = @exif_read_data($path);
        if (!$exif || empty($exif['Orientation'])) {
            return $image;
        }

        $deg = match ((int) $exif['Orientation']) {
            3 => 180,
            6 => 270,
            8 => 90,
            default => 0,
        };

        if ($deg !== 0) {
            $rotated = imagerotate($image, $deg, 0);
            if ($rotated !== false) {
                imagedestroy($image);
                return $rotated;
            }
        }

        return $image;
    }

    // -------------------------------------------------------------------------
    // URL and Error Helpers
    // -------------------------------------------------------------------------

    /**
     * Generate canonical public URL matching production architecture.
     */
    public function generateCanonicalPublicUrl(string $relativePath): string
    {
        $cleanPath = ltrim($relativePath, '/');

        if (app()->environment('production')) {
            return "https://ayaanclothing.com/storage/{$cleanPath}";
        }

        $appUrl = rtrim(config('app.url', 'http://127.0.0.1:8000'), '/');

        if (str_contains($appUrl, 'admin.ayaanclothing.com') || str_contains($appUrl, 'api.ayaanclothing.com')) {
            return "https://ayaanclothing.com/storage/{$cleanPath}";
        }

        return "{$appUrl}/storage/{$cleanPath}";
    }

    /**
     * Detect actual MIME type using finfo first, then Laravel's detection.
     */
    private function detectMime(string $realPath, UploadedFile $file): string
    {
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo) {
                $detected = (string) finfo_file($finfo, $realPath);
                finfo_close($finfo);
                if ($detected && str_starts_with($detected, 'image/')) {
                    return strtolower($detected);
                }
            }
        }

        $mime = strtolower((string) ($file->getMimeType() ?: $file->getClientMimeType()));
        return $mime;
    }

    /**
     * Detect ISO-BMFF HEIF/HEIC `ftyp` signatures regardless of file extension or client MIME.
     */
    private function isIsoBmffHeifContainer(string $realPath): bool
    {
        $handle = @fopen($realPath, 'rb');
        if (!$handle) {
            return false;
        }
        try {
            $header = @fread($handle, 64);
        } finally {
            @fclose($handle);
        }

        if (!is_string($header) || strlen($header) < 16 || substr($header, 4, 4) !== 'ftyp') {
            return false;
        }

        $heifBrands = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];
        $majorBrand = strtolower(substr($header, 8, 4));
        // AVIF is ISO-BMFF and commonly lists `mif1` as a secondary compatible brand — never reject AVIF as HEIC
        if (in_array($majorBrand, ['avif', 'avis'], true)) {
            return false;
        }

        $len = strlen($header);
        $hasHeifBrand = in_array($majorBrand, $heifBrands, true);
        for ($offset = 16; $offset + 4 <= $len; $offset += 4) {
            $brand = strtolower(substr($header, $offset, 4));
            if (in_array($brand, ['avif', 'avis'], true)) {
                return false;
            }
            if (in_array($brand, $heifBrands, true)) {
                $hasHeifBrand = true;
            }
        }

        return $hasHeifBrand;
    }

    /**
     * Translate PHP upload error code to a user-facing message.
     */
    private function describeUploadError(int $errorCode): string
    {
        return match ($errorCode) {
            UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE =>
                'Image exceeds the 20 MB upload limit. Please select a smaller file.',
            UPLOAD_ERR_PARTIAL =>
                'The image was only partially uploaded. Please check your network and try again.',
            UPLOAD_ERR_NO_FILE =>
                'No image file was received.',
            UPLOAD_ERR_CANT_WRITE =>
                'The image could not be saved. Please check server permissions.',
            default =>
                'The file failed to upload. Please verify the file and try again.',
        };
    }

    /**
     * Safely validate, sanitize, and store an SVG vector image directly.
     *
     * @param  UploadedFile $file
     * @param  string       $folder  Subfolder on the public disk ('brands', 'categories', etc.)
     * @param  array<string, mixed> $context Optional audit context
     * @return array{url:string,path:string,key:string,name:string,size:int,mime:string,width:int,height:int}
     *
     * @throws \InvalidArgumentException Validation or safety failure
     */
    public function processAndStoreSvg(UploadedFile $file, string $folder = 'brands', array $context = []): array
    {
        $adminId = auth('sanctum')->id() ?? auth()->id();
        $originalName = $file->getClientOriginalName();
        $realPath = $file->getRealPath();

        $content = @file_get_contents($realPath);
        if ($content === false || empty(trim($content))) {
            throw new \InvalidArgumentException('Uploaded SVG file is empty or unreadable.');
        }

        // Basic SVG structure verification
        if (!str_contains($content, '<svg') || !str_contains($content, '</svg>')) {
            throw new \InvalidArgumentException('Uploaded file is not a valid SVG document.');
        }

        // Security sanitization: reject scripts, external entities, or active executable vectors
        $disallowed = [
            '/<script[\s>]/i',
            '/<\/script>/i',
            '/javascript\s*:/i',
            '/onload\s*=/i',
            '/onerror\s*=/i',
            '/onclick\s*=/i',
            '/<iframe[\s>]/i',
            '/<embed[\s>]/i',
            '/<object[\s>]/i',
            '/<!ENTITY/i',
        ];

        foreach ($disallowed as $pattern) {
            if (preg_match($pattern, $content)) {
                Log::warning('SVG upload rejected: unsafe content detected', [
                    'admin_id' => $adminId,
                    'filename' => $originalName,
                    'pattern'  => $pattern,
                ]);
                throw new \InvalidArgumentException('SVG contains disallowed script or active content.');
            }
        }

        $filename = Str::random(24) . '.svg';
        $relativePath = "{$folder}/{$filename}";

        Storage::disk('public')->put($relativePath, $content);
        $canonicalUrl = $this->generateCanonicalPublicUrl($relativePath);

        Log::info('SVG processed and stored successfully', [
            'admin_id'    => $adminId,
            'original'    => $originalName,
            'stored_path' => $relativePath,
            'size'        => strlen($content),
            'mime'        => 'image/svg+xml',
            'context'     => $context,
        ]);

        return [
            'url'    => $canonicalUrl,
            'path'   => $relativePath,
            'key'    => $relativePath,
            'name'   => $filename,
            'size'   => strlen($content),
            'mime'   => 'image/svg+xml',
            'width'  => 0,
            'height' => 0,
        ];
    }
}

