"use client";

import React, { useState, useRef } from "react";
import {
  Upload,
  RefreshCw,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  FileImage,
  Info,
  Maximize2,
} from "lucide-react";

interface OgImageUploaderProps {
  imageUrl: string;
  filename?: string | null;
  dimensions?: { width: number; height: number } | null;
  filesize?: number | null;
  isDefault?: boolean;
  isOverridden?: boolean;
  sourceBadgeText?: string;
  sourceBadgeType?: "default" | "inherited" | "custom";
  title?: string;
  subtitle?: string;
  explanationBanner?: React.ReactNode;
  onUpload: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
  disabled?: boolean;
  removeButtonLabel?: string;
  testIdPrefix?: string;
  showToast?: (type: "success" | "error", message: string) => void;
}

export function OgImageUploader({
  imageUrl,
  filename,
  dimensions,
  filesize,
  isDefault = false,
  isOverridden = false,
  sourceBadgeText,
  sourceBadgeType = "default",
  title = "DEFAULT OPEN GRAPH IMAGE",
  subtitle = "Image displayed when this URL is shared across Facebook, LinkedIn, WhatsApp, and social networks.",
  explanationBanner,
  onUpload,
  onRemove,
  disabled = false,
  removeButtonLabel = "Remove Image",
  testIdPrefix = "og-image",
  showToast,
}: OgImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [imgError, setImgError] = useState(false);

  const displayFilename = filename || (imageUrl.includes("og-image.jpg") ? "og-image.jpg" : imageUrl.split("/").pop() || "og-image.jpg");
  const displayDimensions = dimensions
    ? `${dimensions.width} × ${dimensions.height} px`
    : imageUrl.includes("og-image.jpg")
    ? "1200 × 630 px"
    : "1200 × 630 px (Recommended)";

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return null;
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate client-side format
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      showToast?.("error", "Invalid file format. Please upload a JPG, PNG, or WebP image.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    // Validate size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      showToast?.("error", "The image file exceeds the maximum 10 MB limit.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploading(true);
    setImgError(false);
    try {
      await onUpload(file);
      showToast?.("success", "Open Graph image uploaded successfully.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to upload image.";
      showToast?.("error", msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      await onRemove();
      setImgError(false);
      showToast?.("success", "Image updated successfully.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update image.";
      showToast?.("error", msg);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="space-y-4 p-5 rounded-2xl bg-secondary/20 border border-border" data-testid={`${testIdPrefix}-card`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              {title}
            </h3>
            {sourceBadgeText && (
              <span
                data-testid={`${testIdPrefix}-source-badge`}
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase ${
                  sourceBadgeType === "custom"
                    ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                    : sourceBadgeType === "inherited"
                    ? "bg-amber-500/15 text-amber-500 border border-amber-500/30"
                    : "bg-muted text-muted-foreground border border-border"
                }`}
              >
                {sourceBadgeText}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono font-medium text-muted-foreground px-2 py-1 rounded-md bg-secondary/50 border border-border">
            1200 × 630 px (Recommended)
          </span>
        </div>
      </div>

      {explanationBanner && <div className="text-xs">{explanationBanner}</div>}

      {/* Main Preview and Details Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Preview Frame with 1200x630 Aspect Ratio */}
        <div className="lg:col-span-7">
          <div
            className="relative w-full aspect-[1200/630] rounded-xl overflow-hidden border border-border bg-slate-950 flex items-center justify-center shadow-inner group"
            data-testid={`${testIdPrefix}-preview-box`}
          >
            {imgError ? (
              <div className="text-center p-6 space-y-2">
                <AlertCircle size={28} className="mx-auto text-amber-500/80" />
                <p className="text-xs font-medium text-muted-foreground">
                  Default Open Graph Preview (/og-image.jpg)
                </p>
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={imageUrl}
                alt="Open Graph Preview"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.01]"
                data-testid={`${testIdPrefix}-preview-img`}
              />
            )}

            {/* Uploading overlay */}
            {uploading && (
              <div className="absolute inset-0 bg-background/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-foreground">
                <RefreshCw size={24} className="animate-spin text-amber-500" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Uploading Image...
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Metadata Details & Action Buttons */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2.5 p-4 rounded-xl bg-card border border-border">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-medium">Filename</span>
              <span
                data-testid={`${testIdPrefix}-filename`}
                className="font-mono text-foreground font-semibold truncate max-w-[200px]"
                title={displayFilename}
              >
                {displayFilename}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-medium">Dimensions</span>
              <span
                data-testid={`${testIdPrefix}-dimensions`}
                className="font-mono text-foreground font-semibold"
              >
                {displayDimensions}
              </span>
            </div>

            {filesize && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">File Size</span>
                <span className="font-mono text-foreground font-semibold">
                  {formatFileSize(filesize)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-medium">Status</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold text-[11px]">
                <CheckCircle2 size={13} />
                <span>{isDefault ? "Application Default" : isOverridden ? "Custom Override" : "Configured"}</span>
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
              data-testid={`${testIdPrefix}-file-input`}
              disabled={disabled || uploading || removing}
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid={`${testIdPrefix}-upload-btn`}
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || uploading || removing}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
              >
                {uploading ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : isDefault || !isOverridden ? (
                  <Upload size={14} />
                ) : (
                  <RefreshCw size={14} />
                )}
                <span>
                  {uploading
                    ? "Uploading..."
                    : isDefault
                    ? "Upload New Image"
                    : isOverridden
                    ? "Replace Override"
                    : "Replace Image"}
                </span>
              </button>

              {(!isDefault || isOverridden) && (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-remove-btn`}
                  onClick={handleRemove}
                  disabled={disabled || uploading || removing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-destructive/40 text-destructive hover:bg-destructive/10 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                >
                  {removing ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                  <span>{removing ? "Removing..." : removeButtonLabel}</span>
                </button>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed pt-1">
              Supports <strong className="text-foreground">JPG, PNG, WebP</strong> up to 10 MB. Recommended ratio is 1.91:1 (1200×630px).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
