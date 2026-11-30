/**
 * Client-side image upload preparation utilities for cross-device compatibility
 * (specifically iPhone/iOS HEIC/HEIF container detection and browser-native conversion).
 */

const HEIF_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

const HEIC_MIME_TYPES = new Set([
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
]);

function readFourCC(view: Uint8Array, offset: number): string {
  if (offset + 4 > view.length) return "";
  return String.fromCharCode(
    view[offset],
    view[offset + 1],
    view[offset + 2],
    view[offset + 3]
  );
}

/**
 * Inspects a File's MIME type, filename extension, and leading ISO-BMFF `ftyp`
 * box header to determine whether it contains HEIC/HEIF media (even if renamed to `.jpg`).
 */
export async function isHeicOrHeifFile(file: File): Promise<boolean> {
  const mime = (file.type || "").toLowerCase().trim();
  if (HEIC_MIME_TYPES.has(mime)) return true;

  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (ext === "heic" || ext === "heif") return true;

  if (typeof file.slice !== "function" || file.size < 16) {
    return false;
  }

  try {
    const headerBuffer = await file.slice(0, 64).arrayBuffer();
    const bytes = new Uint8Array(headerBuffer);
    if (readFourCC(bytes, 4) !== "ftyp") {
      return false;
    }

    const majorBrand = readFourCC(bytes, 8).toLowerCase();
    // AVIF uses `mif1` as a compatible ISO-BMFF brand; never treat AVIF as HEIC/HEIF
    if (majorBrand === "avif" || majorBrand === "avis") {
      return false;
    }

    const boxSize =
      ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
    const scanEnd = Math.min(bytes.length, boxSize >= 16 ? boxSize : bytes.length);
    let foundHeifBrand = HEIF_BRANDS.has(majorBrand);
    for (let offset = 16; offset + 4 <= scanEnd; offset += 4) {
      const compat = readFourCC(bytes, offset).toLowerCase();
      if (compat === "avif" || compat === "avis") {
        return false;
      }
      if (HEIF_BRANDS.has(compat)) {
        foundHeifBrand = true;
      }
    }
    return foundHeifBrand;
  } catch {
    return false;
  }

  return false;
}

async function decodeToCanvasSource(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      } catch {
        // Fall through to HTMLImageElement decoder
      }
    }
  }

  if (typeof Image === "undefined" || typeof URL === "undefined") {
    throw new Error("Browser image decoder is unavailable.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Browser failed to decode image."));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Validates and prepares an uploaded image file before sending it to the backend.
 * Rejects empty files and converts browser-decodable HEIC/HEIF photos (e.g. on iOS/Safari)
 * into clean oriented JPEGs up to 2560px; throws an actionable error if the browser cannot
 * decode HEIC/HEIF natively.
 */
export async function prepareImageFileForUpload(file: File, maxDimension = 2560): Promise<File> {
  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be uploaded.`);
  }

  const isHeic = await isHeicOrHeifFile(file);
  if (!isHeic) {
    return file;
  }

  let decoded: { source: CanvasImageSource; width: number; height: number; cleanup: () => void } | null = null;
  try {
    decoded = await decodeToCanvasSource(file);
    const { source, width, height } = decoded;
    if (width <= 0 || height <= 0) {
      throw new Error("Decoded image dimensions are invalid.");
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable.");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/jpeg", 0.92)
    );
    if (!blob || blob.size <= 0) {
      throw new Error("Failed to encode converted JPEG.");
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "product-image";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    throw new Error(
      `"${file.name}" uses Apple HEIC/HEIF encoding which this browser cannot convert directly. Please export it as JPG, PNG, or WebP (or upload directly from Safari/iPhone).`
    );
  } finally {
    decoded?.cleanup();
  }
}
