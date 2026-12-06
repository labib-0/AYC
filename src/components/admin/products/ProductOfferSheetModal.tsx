"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { B2BProductInput } from "@/types/b2b";
import { apiClient } from "@/services/api-client";
import {
  FileText,
  Download,
  ExternalLink,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
  Printer,
  CheckCircle2,
} from "lucide-react";

interface ProductOfferSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: B2BProductInput | null;
}

export default function ProductOfferSheetModal({
  isOpen,
  onClose,
  product,
}: ProductOfferSheetModalProps) {
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string>("Loading Offer Sheet...");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState<string>("");
  const [isCacheHit, setIsCacheHit] = useState<boolean>(false);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [isStale, setIsStale] = useState<boolean>(false);
  const [previewState, setPreviewState] = useState<"idle" | "rendering" | "ready" | "blocked">("idle");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const fetchOfferSheetRef = useRef<((force?: boolean, pollAttempt?: number) => Promise<void>) | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);
  const pdfUrlRef = useRef<string | null>(null);
  const previewBlockedRef = useRef<boolean>(false);

  const revokePdfUrl = useCallback(() => {
    if (pdfUrlRef.current) {
      URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = null;
    }
    setPdfUrl(null);
  }, []);

  // Clear timers, requests, and object URLs on unmount
  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      abortControllerRef.current?.abort();
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
      }
      if (pdfUrlRef.current) {
        URL.revokeObjectURL(pdfUrlRef.current);
        pdfUrlRef.current = null;
      }
    };
  }, []);

  // Close on ESC
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Monitor CSP frame-src/object-src blocks against blob: iframe previews
  useEffect(() => {
    if (!isOpen || !pdfUrl) return;
    const handleCspViolation = (e: SecurityPolicyViolationEvent) => {
      const directive = e.effectiveDirective || e.violatedDirective || "";
      const blockedUri = e.blockedURI || "";
      const targetsFrameOrObject =
        directive.startsWith("frame-src") || directive.startsWith("object-src");
      const targetsBlob =
        blockedUri === "blob" ||
        blockedUri.startsWith("blob:") ||
        blockedUri === "";
      if (targetsFrameOrObject && targetsBlob) {
        previewBlockedRef.current = true;
        setPreviewState("blocked");
        setPreviewError(
          `Browser security policy (${directive}) blocked inline embedding of this PDF.`
        );
      }
    };
    window.addEventListener("securitypolicyviolation", handleCspViolation, true);
    return () => window.removeEventListener("securitypolicyviolation", handleCspViolation, true);
  }, [isOpen, pdfUrl]);

  // Fetch Offer Sheet PDF binary directly
  const fetchPdfBinary = useCallback(
    async (
      forceRegenerate: boolean = false,
      requestId: number = requestSeqRef.current,
      signal?: AbortSignal
    ) => {
      if (!product?.id) return;

      setIsCacheHit(false);
      const baseUrl = apiClient.getBaseUrl();
      const token = apiClient.getToken();
      const headers: Record<string, string> = {
        Accept: "application/pdf",
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const forceParam = forceRegenerate ? "&force=1" : "";
      const endpoint = `${baseUrl}/products/${product.id}/offer-sheet?format=pdf${forceParam}`;
      const res = await fetch(endpoint, { headers, signal });

      if (signal?.aborted || requestSeqRef.current !== requestId) return;

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(
          errData?.message || `Failed to generate Offer Sheet (HTTP ${res.status})`
        );
      }

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/pdf")) {
        const errJson = await res.json().catch(() => null);
        throw new Error(
          errJson?.message || "Expected PDF binary from document service but received non-PDF response."
        );
      }

      const rawBlob = await res.blob();
      if (signal?.aborted || requestSeqRef.current !== requestId) return;

      if (rawBlob.size === 0) {
        throw new Error("Received empty PDF document from server.");
      }

      const pdfSignature = await rawBlob.slice(0, 5).text();
      if (signal?.aborted || requestSeqRef.current !== requestId) return;
      if (pdfSignature !== "%PDF-") {
        throw new Error("Received malformed PDF data from document service.");
      }

      const blob =
        rawBlob.type === "application/pdf"
          ? rawBlob
          : new Blob([rawBlob], { type: "application/pdf" });

      const cacheHeader = res.headers.get("x-pdf-cache") || "";
      setIsCacheHit(cacheHeader === "HIT");

      // Extract authoritative filename from Content-Disposition header if available
      const disposition = res.headers.get("content-disposition") || "";
      const filenameMatch = disposition.match(/filename\*?=['"]?(?:UTF-\d['"]*)?([^;\r\n"']*)['"]?/i);
      let resolvedFilename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1]) : "";

      if (!resolvedFilename) {
        const cleanSku = (product.sku || product.name || `product_${product.id}`)
          .replace(/[^a-zA-Z0-9_-]/g, "_")
          .slice(0, 35);
        resolvedFilename = `Offer-Sheet-${cleanSku}.pdf`;
      }

      revokePdfUrl();

      const objectUrl = URL.createObjectURL(blob);
      if (signal?.aborted || requestSeqRef.current !== requestId) {
        URL.revokeObjectURL(objectUrl);
        return;
      }

      previewBlockedRef.current = false;
      pdfUrlRef.current = objectUrl;
      setPreviewError(null);
      setPreviewState("rendering");
      setPdfBlob(blob);
      setPdfUrl(objectUrl);
      setFilename(resolvedFilename);
      setLoading(false);
      setIsProcessing(false);
    },
    [product, revokePdfUrl]
  );

  // Coordinated fetch checking status first to handle processing and error states gracefully
  const fetchOfferSheet = useCallback(
    async (forceRegenerate: boolean = false, pollAttempt: number = 0) => {
      if (!product?.id) return;

      const MAX_PROCESSING_POLLS = 2;

      const requestId = ++requestSeqRef.current;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
      }

      previewBlockedRef.current = false;
      setPreviewError(null);
      setPreviewState("idle");
      setLoading(true);
      setError(null);
      setIsProcessing(false);
      setIsCacheHit(false);
      setStatusMessage(forceRegenerate ? "Generating latest Offer Sheet..." : "Checking Offer Sheet status...");

      try {
        const baseUrl = apiClient.getBaseUrl();
        const token = apiClient.getToken();
        const headers: Record<string, string> = {
          Accept: "application/json",
        };
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        // If forced, immediately proceed to PDF generation
        if (forceRegenerate) {
          await fetchPdfBinary(true, requestId, controller.signal);
          return;
        }

        // Fast status check
        const statusRes = await fetch(
          `${baseUrl}/products/${product.id}/offer-sheet?status_only=1`,
          { headers, signal: controller.signal }
        );
        if (controller.signal.aborted || requestSeqRef.current !== requestId) return;

        if (statusRes.ok) {
          const statusJson = await statusRes.json();
          if (controller.signal.aborted || requestSeqRef.current !== requestId) return;

          const info = statusJson?.data;
          setGeneratedAt(info?.generated_at || null);
          setIsStale(Boolean(info?.is_stale));

          if (info?.is_processing && pollAttempt < MAX_PROCESSING_POLLS) {
            setIsProcessing(true);
            setStatusMessage("Generating latest Offer Sheet in background...");
            // Poll briefly before falling back to direct on-demand PDF generation
            pollTimerRef.current = setTimeout(() => {
              if (requestSeqRef.current === requestId) {
                fetchOfferSheetRef.current?.(false, pollAttempt + 1);
              }
            }, 1500);
            return;
          }

          if (info?.is_processing) {
            setIsProcessing(true);
            setStatusMessage("Finalizing Offer Sheet directly...");
            await fetchPdfBinary(false, requestId, controller.signal);
            return;
          }

          if (info?.status === "failed") {
            setError(info.error_message || "Offer Sheet generation failed previously. Click Retry to generate.");
            setLoading(false);
            return;
          }
        }

        // Not processing; fetch and render PDF directly
        setStatusMessage("Retrieving Offer Sheet...");
        await fetchPdfBinary(false, requestId, controller.signal);
      } catch (err: any) {
        if (err?.name === "AbortError" || controller.signal.aborted || requestSeqRef.current !== requestId) {
          return;
        }
        console.error("[AYC] Offer Sheet fetch error:", err);
        setIsCacheHit(false);
        setError(err?.message || "Failed to load product Offer Sheet.");
        setLoading(false);
        setIsProcessing(false);
      }
    },
    [product, fetchPdfBinary]
  );

  useEffect(() => {
    fetchOfferSheetRef.current = fetchOfferSheet;
  }, [fetchOfferSheet]);

  useEffect(() => {
    setIsCacheHit(false);
    setPreviewError(null);
    setPreviewState("idle");
    if (!isOpen || !product?.id) {
      requestSeqRef.current += 1;
      abortControllerRef.current?.abort();
      setPdfBlob(null);
      setGeneratedAt(null);
      setIsStale(false);
      setError(null);
      revokePdfUrl();
      return;
    }

    setPdfBlob(null);
    revokePdfUrl();
    fetchOfferSheet(false);

    return () => {
      requestSeqRef.current += 1;
      abortControllerRef.current?.abort();
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
      }
      revokePdfUrl();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Avoid infinite re-fetch loop on internal pdfUrl/callback state mutation
  }, [isOpen, product?.id]);

  const handleIframeLoad = useCallback(() => {
    const requestId = requestSeqRef.current;
    setTimeout(() => {
      if (requestSeqRef.current !== requestId || previewBlockedRef.current) return;
      const iframe = iframeRef.current;
      if (!iframe || !iframe.isConnected) return;

      const rect = iframe.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setPreviewState("blocked");
        setPreviewError("PDF preview frame rendered with zero dimensions.");
        return;
      }

      try {
        const doc = iframe.contentDocument;
        if (doc && doc.contentType && doc.contentType.includes("text/html")) {
          const hasPdfPlugin = Boolean(
            doc.querySelector('embed[type*="pdf"], object[type*="pdf"]')
          );
          const bodyText = doc.body?.innerText || "";
          if (!hasPdfPlugin && /blocked|refused|contact the site owner/i.test(bodyText)) {
            previewBlockedRef.current = true;
            setPreviewState("blocked");
            setPreviewError("Browser refused inline display of this PDF frame.");
            return;
          }
        }
      } catch {
        // Cross-process PDF viewer restricts contentDocument access when loaded cleanly.
      }

      if (!previewBlockedRef.current) {
        setPreviewState("ready");
      }
    }, 80);
  }, []);

  const handleIframeError = useCallback(() => {
    previewBlockedRef.current = true;
    setPreviewState("blocked");
    setPreviewError("Embedded PDF preview failed to load in this browser frame.");
  }, []);

  if (!isOpen || !product) return null;

  const handleDownload = () => {
    if (!pdfBlob) return;
    const downloadUrl = URL.createObjectURL(pdfBlob);
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = filename || `AYC_Offer_Sheet_${product.sku || product.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  };

  const handleOpenNewTab = () => {
    const activeBlobUrl = pdfUrlRef.current || pdfUrl;
    if (activeBlobUrl) {
      window.open(activeBlobUrl, "_blank");
    } else {
      const baseUrl = apiClient.getBaseUrl();
      window.open(`${baseUrl}/products/${product.id}/offer-sheet`, "_blank", "noopener,noreferrer");
    }
  };

  const handlePrint = () => {
    if (!previewError && iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
      } catch {
        handleOpenNewTab();
      }
    } else {
      handleOpenNewTab();
    }
  };

  const brandName =
    typeof product.brand === "string"
      ? product.brand
      : (product.brand as any)?.name || "";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offer-sheet-modal-title"
    >
      {/* Click outside backdrop dismiss */}
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />

      {/* Modal Card */}
      <div className="relative w-full max-w-5xl h-[92vh] max-h-[900px] bg-card border border-border/80 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden z-10 animate-in zoom-in-95 duration-200">
        {/* Top Header */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3 border-b border-border/70 bg-secondary/30 shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1 order-1">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3
                  id="offer-sheet-modal-title"
                  className="text-sm sm:text-base font-bold font-sans text-foreground truncate max-w-full sm:max-w-lg"
                >
                  Offer Sheet
                </h3>
                {product.sku && (
                  <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-secondary text-foreground/80 border border-border/60">
                    {product.sku}
                  </span>
                )}
                {product.status === "published" ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 uppercase tracking-wider">
                    Published
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 uppercase tracking-wider">
                    Draft
                  </span>
                )}
                {isCacheHit && !loading && !error && pdfBlob && !previewError && previewState === "ready" && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                    <CheckCircle2 size={10} /> Fast Persisted View
                  </span>
                )}
                {isStale && !loading && !previewError && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    Reconciled Latest
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground truncate max-w-full sm:max-w-lg mt-0.5">
                {product.name}
                {brandName ? ` • ${brandName}` : ""}
                {generatedAt ? ` • Generated ${new Date(generatedAt).toLocaleString()}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-secondary/80 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0 order-2 sm:order-3 self-start sm:self-center"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>

          {/* Action buttons */}
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto order-3 sm:order-2">
            {pdfBlob && !loading && (
              <>
                <button
                  type="button"
                  onClick={() => fetchOfferSheet(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-border/70 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer shadow-2xs"
                  title="Regenerate latest Offer Sheet from saved product data"
                >
                  <RefreshCw size={13} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-border/70 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer shadow-2xs"
                  title="Print Offer Sheet"
                >
                  <Printer size={13} />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewTab}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-border/70 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer shadow-2xs"
                  title="Open in new window"
                >
                  <ExternalLink size={13} />
                  <span>New Tab</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold transition-all hover:opacity-90 active:scale-[0.98] cursor-pointer shadow-xs"
                  title="Download Offer Sheet PDF"
                >
                  <Download size={13} />
                  <span>Download PDF</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Modal Body / PDF Canvas */}
        <div className="flex-1 bg-muted/40 relative overflow-hidden flex flex-col">
          {loading && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-card/85 backdrop-blur-xs gap-3">
              <Loader2 size={32} className="animate-spin text-primary" />
              <div className="text-center px-4">
                <p className="text-sm font-semibold text-foreground">
                  {statusMessage}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isProcessing
                    ? "Product data was updated. Assembling new 4:5 gallery and verified pricing tiers..."
                    : "Retrieving canonical vector layout and verified product specifications"}
                </p>
              </div>
            </div>
          )}

          {error ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center mb-3">
                <AlertCircle size={24} />
              </div>
              <h4 className="text-sm font-bold text-foreground">
                Unable to Load Offer Sheet
              </h4>
              <p className="text-xs text-muted-foreground mt-1 mb-4">
                {error}
              </p>
              <div className="flex items-center flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fetchOfferSheet(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-all cursor-pointer"
                >
                  <RefreshCw size={13} />
                  Retry Generation
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewTab}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border/80 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer"
                >
                  <ExternalLink size={13} />
                  Open Direct Link
                </button>
              </div>
            </div>
          ) : previewError ? (
            <div
              role="alert"
              className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
                <AlertCircle size={24} />
              </div>
              <h4 className="text-sm font-bold text-foreground">
                Inline PDF Preview Blocked
              </h4>
              <p className="text-xs text-muted-foreground mt-1 mb-4">
                {previewError} The verified Offer Sheet PDF is ready for download or opening in a dedicated tab.
              </p>
              <div className="flex items-center flex-wrap justify-center gap-2">
                {pdfBlob && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-all cursor-pointer"
                  >
                    <Download size={13} />
                    Download PDF
                  </button>
                )}
                {pdfBlob && (
                  <button
                    type="button"
                    onClick={handleOpenNewTab}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border/80 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer"
                  >
                    <ExternalLink size={13} />
                    Open in New Tab
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fetchOfferSheet(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border/80 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer"
                >
                  <RefreshCw size={13} />
                  Retry Preview
                </button>
              </div>
            </div>
          ) : (
            pdfUrl && (
              <iframe
                ref={iframeRef}
                src={`${pdfUrl}#view=FitH`}
                onLoad={handleIframeLoad}
                onError={handleIframeError}
                className="w-full h-full border-0 bg-white"
                title={`Offer Sheet for ${product.name}`}
              />
            )
          )}
        </div>
      </div>
    </div>
  );
}
