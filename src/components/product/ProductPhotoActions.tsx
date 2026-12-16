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
  images, currentImage, productName,
}: {
  images: string[];
  currentImage: number;
  productName: string;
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

  async function saveAll() {
    if (controller.current || !images.length) return;
    setShowFallback(false);
    setStatus("");
    if (!navigator.share || !navigator.canShare) {
      setShowFallback(true);
      setStatus("This browser does not support saving photos together. Open or save them individually below.");
      return;
    }
    const cached = filesRef.current;
    if (cached) {
      await openShare(cached);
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
      if (navigator.userActivation?.isActive) {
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

  if (!selected) return null;
  return (
    <div className="px-1 py-2">
      <div className="pdp-utility-row flex flex-wrap gap-2">
        <a className="pdp-utility-btn" href={selected} download>
          <Download size={14} aria-hidden="true" /> Download Photo
        </a>
        <button type="button" className="pdp-utility-btn" disabled={preparing}
          aria-controls={showFallback ? fallbackId : undefined} onClick={saveAll}>
          <Download size={14} aria-hidden="true" /> Save All Photos ({images.length})
        </button>
      </div>
      <p className="mt-1 text-xs" role="status">
        {status || "On iPhone, choose Save Images in the share menu to add photos to Photos."}
      </p>
      {showFallback && (
        <ul id={fallbackId} className="mt-2 flex flex-wrap gap-3 text-xs">
          {images.map((url, i) => (
            <li key={url}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">
              Open photo {i + 1}
            </a></li>
          ))}
        </ul>
      )}
    </div>
  );
}
