"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";

const SHARE_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/avif": "avif",
};

const EXTENSION_MIME_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  avif: "image/avif",
};

const SEQUENTIAL_DOWNLOAD_DELAY_MS = 180;

export function buildPhotoFilePrefix(productName: string): string {
  return (
    productName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "product"
  );
}

export function inferPhotoExtension(url: string, mimeType?: string | null): string {
  const cleanMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (cleanMime && SHARE_MIME_TYPES[cleanMime]) {
    return SHARE_MIME_TYPES[cleanMime];
  }
  try {
    const pathname = new URL(url, "https://ayaanclothing.com").pathname.toLowerCase();
    const match = pathname.match(/\.([a-z0-9]{2,5})$/);
    if (match && EXTENSION_MIME_TYPES[match[1]]) {
      return match[1] === "jpeg" ? "jpg" : match[1];
    }
  } catch {
    // Fallback to default jpg
  }
  return "jpg";
}

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function triggerAnchorDownload(href: string, filename: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchPhotoBlob(
  url: string,
  name: string,
  signal: AbortSignal
): Promise<{ blob: Blob; filename: string; file: File }> {
  const response = await fetch(url, { signal, credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const blob = await response.blob();
  if (!blob.size) {
    throw new Error("Empty photo response");
  }
  const ext = inferPhotoExtension(url, blob.type);
  const type =
    blob.type && blob.type !== "application/octet-stream"
      ? blob.type
      : EXTENSION_MIME_TYPES[ext] || "image/jpeg";
  const filename = `${name}.${ext}`;
  return {
    blob,
    filename,
    file: new File([blob], filename, { type }),
  };
}

export default function ProductPhotoActions({
  images,
  currentImage,
  productName,
  inLightbox = false,
}: {
  images: string[];
  currentImage: number;
  productName: string;
  inLightbox?: boolean;
}) {
  const prefix = buildPhotoFilePrefix(productName);
  const activeIndex =
    currentImage >= 0 && currentImage < images.length ? currentImage : 0;
  const selected = images[activeIndex] ?? images[0];
  const controllerRef = useRef<AbortController | null>(null);
  const cachedIosFilesRef = useRef<File[] | null>(null);
  const statusClearTimerRef = useRef<number | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      if (statusClearTimerRef.current !== null) {
        window.clearTimeout(statusClearTimerRef.current);
      }
    };
  }, []);

  const scheduleStatusClear = (delayMs = 4500) => {
    if (statusClearTimerRef.current !== null) {
      window.clearTimeout(statusClearTimerRef.current);
    }
    statusClearTimerRef.current = window.setTimeout(() => {
      setStatus("");
      statusClearTimerRef.current = null;
    }, delayMs);
  };

  async function shareAllOnIos(files: File[]) {
    try {
      if (!navigator.canShare?.({ files })) {
        return false;
      }
      await navigator.share({ files });
      setStatus("");
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setStatus("");
        return true;
      }
      return false;
    }
  }

  async function handleDownloadAll() {
    if (controllerRef.current || !images.length) return;
    if (statusClearTimerRef.current !== null) {
      window.clearTimeout(statusClearTimerRef.current);
      statusClearTimerRef.current = null;
    }

    const canAttemptIosShare =
      isIosDevice() &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function";

    // Fast path for repeat tap on iOS after files were prepared
    if (canAttemptIosShare && cachedIosFilesRef.current) {
      const shared = await shareAllOnIos(cachedIosFilesRef.current);
      if (shared) return;
    }

    const request = new AbortController();
    controllerRef.current = request;
    setDownloadingAll(true);

    try {
      if (canAttemptIosShare) {
        setStatus(`Preparing ${images.length} photos…`);
        const prepared: File[] = [];
        for (let i = 0; i < images.length; i += 4) {
          const batch = await Promise.all(
            images
              .slice(i, i + 4)
              .map((url, offset) =>
                fetchPhotoBlob(url, `${prefix}-${i + offset + 1}`, request.signal)
              )
          );
          prepared.push(...batch.map((entry) => entry.file));
        }
        cachedIosFilesRef.current = prepared;

        if (navigator.userActivation?.isActive) {
          const shared = await shareAllOnIos(prepared);
          if (shared) return;
        } else {
          setStatus("Photos ready — tap Download All again to save to Photos.");
          return;
        }
      }

      // Desktop & Android sequential download path (triggers 1 -> N with bounded stagger)
      let successCount = 0;
      let failedCount = 0;

      for (let i = 0; i < images.length; i++) {
        if (request.signal.aborted) break;
        const url = images[i];
        const baseFilename = `${prefix}-${i + 1}`;
        setStatus(`Downloading ${i + 1} / ${images.length}…`);

        try {
          const { blob, filename } = await fetchPhotoBlob(
            url,
            baseFilename,
            request.signal
          );
          const blobUrl = URL.createObjectURL(blob);
          triggerAnchorDownload(blobUrl, filename);
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
          successCount++;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            throw err;
          }
          // Fallback to direct link download if blob fetch was blocked (e.g. non-CORS CDN)
          try {
            const fallbackFilename = `${baseFilename}.${inferPhotoExtension(url)}`;
            triggerAnchorDownload(url, fallbackFilename);
            successCount++;
          } catch {
            failedCount++;
          }
        }

        if (i < images.length - 1 && !request.signal.aborted) {
          await sleepWithAbort(SEQUENTIAL_DOWNLOAD_DELAY_MS, request.signal);
        }
      }

      if (!request.signal.aborted) {
        if (failedCount === 0 && successCount > 0) {
          setStatus(`Downloaded ${successCount} ${successCount === 1 ? "photo" : "photos"}.`);
          scheduleStatusClear(4500);
        } else if (successCount > 0) {
          setStatus(`Downloaded ${successCount} of ${images.length} photos.`);
        } else {
          setStatus("Could not download photos. Please try Download This instead.");
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError") && !request.signal.aborted) {
        setStatus("Could not download all photos. Please try again.");
      }
    } finally {
      controllerRef.current = null;
      if (!request.signal.aborted) {
        setDownloadingAll(false);
      }
    }
  }

  if (!selected) return null;

  const selectedFilename = `${prefix}-${activeIndex + 1}.${inferPhotoExtension(selected)}`;
  const hasMultipleImages = images.length > 1;
  const buttonClass = inLightbox
    ? "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 cursor-pointer"
    : "pdp-photo-action-btn cursor-pointer disabled:opacity-60";

  return (
    <div className={inLightbox ? "w-full max-w-5xl shrink-0 px-1 pb-1 text-white" : "w-full mt-2.5"}>
      <div
        className={
          inLightbox
            ? "flex flex-wrap justify-end gap-2"
            : `pdp-photo-actions-row ${hasMultipleImages ? "has-two" : ""}`.trim()
        }
      >
        <a
          className={buttonClass}
          href={selected}
          download={selectedFilename}
          data-testid="pdp-download-this"
        >
          <Download size={14} aria-hidden="true" />
          <span>Download This</span>
        </a>
        {hasMultipleImages && (
          <button
            type="button"
            className={buttonClass}
            disabled={downloadingAll}
            data-testid="pdp-download-all"
            onClick={() => void handleDownloadAll()}
          >
            <Download size={14} aria-hidden="true" />
            <span>
              {downloadingAll ? "Downloading…" : `Download All (${images.length})`}
            </span>
          </button>
        )}
      </div>
      {status && (
        <p
          className={`mt-1.5 text-xs ${inLightbox ? "text-white/80 text-right" : "text-center text-muted-foreground"}`}
          role="status"
        >
          {status}
        </p>
      )}
    </div>
  );
}
