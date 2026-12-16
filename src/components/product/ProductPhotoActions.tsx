"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Download } from "lucide-react";

const SHARE_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/avif": "avif",
};

async function getPhotoFile(url: string, name: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, credentials: "same-origin" });
  if (!response.ok) throw new Error("Photo unavailable");
  const blob = await response.blob();
  const type = blob.type.toLowerCase();
  const extension = SHARE_MIME_TYPES[type];
  if (!extension || !blob.size) throw new Error("Unsupported photo format");
  return new File([blob], `${name}.${extension}`, { type });
}

export default function ProductPhotoActions({
  images, currentImage, productName, inLightbox = false,
}: {
  images: string[];
  currentImage: number;
  productName: string;
  inLightbox?: boolean;
}) {
  const prefix = productName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product";
  const selected = images[currentImage] ?? images[0];
  const fallbackId = useId();
  const controller = useRef<AbortController | null>(null);
  const filesRef = useRef<File[] | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [showFallback, setShowFallback] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => () => controller.current?.abort(), []);

  async function openShare(files: File[]) {
    try {
      if (!navigator.canShare?.({ files })) {
        setShowFallback(true);
        setStatus("This browser cannot share all photos together. Open or save them individually below.");
        return;
      }
      await navigator.share({ files });
      setStatus("");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setStatus("");
      } else {
        setShowFallback(true);
        setStatus("Could not open sharing. Try again or open the individual photos below.");
      }
    }
  }

  function downloadPreparedFiles(files: File[]) {
    for (const file of files) {
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
    setStatus("Downloads requested. Allow multiple downloads if prompted, then check Downloads or Files.");
  }

  async function saveAll(preferDownload = false) {
    if (controller.current || !images.length) return;
    setStatus("");
    const useDownload = preferDownload || !navigator.share || !navigator.canShare;
    setShowFallback(useDownload);
    const cached = filesRef.current;
    if (cached) {
      if (useDownload) downloadPreparedFiles(cached);
      else await openShare(cached);
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setPreparing(true);
    setStatus("Preparing photos…");
    try {
      const files: File[] = [];
      for (let i = 0; i < images.length; i += 4) {
        files.push(...await Promise.all(images.slice(i, i + 4).map((url, j) =>
          getPhotoFile(url, `${prefix}-${i + j + 1}`, request.signal)
        )));
      }
      filesRef.current = files;
      if (useDownload) {
        if (navigator.userActivation?.isActive) downloadPreparedFiles(files);
        else setStatus("Photos are ready. Tap Download All as Files, then allow multiple downloads if prompted.");
      } else if (navigator.userActivation?.isActive) {
        await openShare(files);
      } else {
        setStatus("Photos are ready. Tap Save All Photos again, then choose Save Images on iPhone.");
      }
    } catch {
      if (!request.signal.aborted) {
        setShowFallback(true);
        setStatus("Not all photos could be prepared. Open or save them individually below.");
      }
    } finally {
      controller.current = null;
      if (!request.signal.aborted) setPreparing(false);
    }
  }

  const buttonClass = inLightbox
    ? "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"
    : "pdp-utility-btn";
  if (!selected) return null;
  return (
    <div className={inLightbox ? "w-full max-w-5xl shrink-0 px-1 pb-1 text-white" : "px-1 py-2"}>
      <div className={inLightbox ? "flex flex-wrap justify-end gap-2" : "pdp-utility-row flex flex-wrap gap-2"}>
        {!inLightbox && (
          <a className={buttonClass} href={selected} download>
            <Download size={14} aria-hidden="true" /> Download Photo
          </a>
        )}
        <button type="button" className={buttonClass} disabled={preparing}
          aria-controls={showFallback ? fallbackId : undefined} onClick={() => void saveAll()}>
          <Download size={14} aria-hidden="true" /> Save All Photos ({images.length})
        </button>
        <button type="button" className={buttonClass} disabled={preparing}
          onClick={() => void saveAll(true)}>
          Download All as Files
        </button>
      </div>
      <p className="mt-1 text-xs" role="status">
        {status || (!inLightbox ? "On iPhone, choose Save Images in the share menu to add photos to Photos." : "")}
      </p>
      {showFallback && !preparing && (
        <ul id={fallbackId} className="mt-2 flex max-h-24 flex-wrap gap-3 overflow-y-auto text-xs">
          {images.map((url, i) => (
            <li key={url}>
              <a href={url} download className="underline">Download photo {i + 1}</a>
              {" · "}
              <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                Open
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
