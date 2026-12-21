"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Code2,
  CheckCircle2,
  AlertCircle,
  Save,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Info,
  FileCode2,
  Terminal,
} from "lucide-react";
import { homepageService } from "@/services/homepage.service";
import { marketingService } from "@/services/marketing.service";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import { ApiError } from "@/services/api-client";

interface GoogleTagsManagerProps {
  initialHeadCode?: string | null;
  initialBodyCode?: string | null;
  initialBodyEndCode?: string | null;
  onSaveSuccess?: (headCode: string | null, bodyCode: string | null, bodyEndCode?: string | null) => void;
  showToast: (message: string, type: "success" | "error") => void;
  disabled?: boolean;
}

const MAX_SNIPPET_BYTES = 65536; // 64 KB limit

export function GoogleTagsManager({
  initialHeadCode,
  initialBodyCode,
  initialBodyEndCode,
  onSaveSuccess,
  showToast,
  disabled = false,
}: GoogleTagsManagerProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const canEditTags = isSuperAdmin || can(ADMIN_PERMISSIONS.SETTINGS_EDIT);
  const effectiveDisabled = disabled || !canEditTags;

  // Saved server state
  const [savedHeadCode, setSavedHeadCode] = useState<string>(initialHeadCode || "");
  const [savedBodyCode, setSavedBodyCode] = useState<string>(initialBodyCode || "");
  const [savedBodyEndCode, setSavedBodyEndCode] = useState<string>(initialBodyEndCode || "");

  // Working draft state
  const [headCode, setHeadCode] = useState<string>(initialHeadCode || "");
  const [bodyCode, setBodyCode] = useState<string>(initialBodyCode || "");
  const [bodyEndCode, setBodyEndCode] = useState<string>(initialBodyEndCode || "");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"head" | "body" | "body_end">("head");
  const hasLoadedOnceRef = useRef<boolean>(false);
  const initialSnapshotRef = useRef({
    head: initialHeadCode || "",
    body: initialBodyCode || "",
    bodyEnd: initialBodyEndCode || "",
  });

  // Load initial tags from API once on mount
  useEffect(() => {
    let mounted = true;
    const fetchTags = async () => {
      try {
        setIsLoading(true);
        let res: { head_code: string | null; body_code: string | null; body_end_code?: string | null };
        try {
          res = await marketingService.getGoogleTags();
        } catch {
          res = await homepageService.getGoogleTags();
        }
        if (!mounted) return;
        const loadedHead = res.head_code || "";
        const loadedBody = res.body_code || "";
        const loadedBodyEnd = res.body_end_code || "";
        const prevInitial = initialSnapshotRef.current;
        setSavedHeadCode(loadedHead);
        setSavedBodyCode(loadedBody);
        setSavedBodyEndCode(loadedBodyEnd);
        setHeadCode((prev) => (prev === prevInitial.head || prev === "" ? loadedHead : prev));
        setBodyCode((prev) => (prev === prevInitial.body || prev === "" ? loadedBody : prev));
        setBodyEndCode((prev) => (prev === prevInitial.bodyEnd || prev === "" ? loadedBodyEnd : prev));
        hasLoadedOnceRef.current = true;
      } catch {
        if (!mounted) return;
        const h = initialSnapshotRef.current.head;
        const b = initialSnapshotRef.current.body;
        const be = initialSnapshotRef.current.bodyEnd;
        setSavedHeadCode(h);
        setSavedBodyCode(b);
        setSavedBodyEndCode(be);
        setHeadCode((prev) => (prev === "" ? h : prev));
        setBodyCode((prev) => (prev === "" ? b : prev));
        setBodyEndCode((prev) => (prev === "" ? be : prev));
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    fetchTags();

    return () => {
      mounted = false;
    };
  }, []);

  // Keep latest initial props synced if API has not resolved yet
  useEffect(() => {
    if (hasLoadedOnceRef.current) return;
    const h = initialHeadCode || "";
    const b = initialBodyCode || "";
    const be = initialBodyEndCode || "";
    const prevInitial = initialSnapshotRef.current;
    initialSnapshotRef.current = { head: h, body: b, bodyEnd: be };
    setSavedHeadCode(h);
    setSavedBodyCode(b);
    setSavedBodyEndCode(be);
    setHeadCode((prev) => (prev === prevInitial.head ? h : prev));
    setBodyCode((prev) => (prev === prevInitial.body ? b : prev));
    setBodyEndCode((prev) => (prev === prevInitial.bodyEnd ? be : prev));
  }, [initialHeadCode, initialBodyCode, initialBodyEndCode]);

  // Byte size calculations
  const headBytes = useMemo(() => new Blob([headCode]).size, [headCode]);
  const bodyBytes = useMemo(() => new Blob([bodyCode]).size, [bodyCode]);
  const bodyEndBytes = useMemo(() => new Blob([bodyEndCode]).size, [bodyEndCode]);

  const isHeadOversized = headBytes > MAX_SNIPPET_BYTES;
  const isBodyOversized = bodyBytes > MAX_SNIPPET_BYTES;
  const isBodyEndOversized = bodyEndBytes > MAX_SNIPPET_BYTES;
  const hasOversizedField = isHeadOversized || isBodyOversized || isBodyEndOversized;

  // Dirty detection
  const isHeadDirty = headCode !== savedHeadCode;
  const isBodyDirty = bodyCode !== savedBodyCode;
  const isBodyEndDirty = bodyEndCode !== savedBodyEndCode;
  const isDirty = isHeadDirty || isBodyDirty || isBodyEndDirty;

  // Configured detection
  const isHeadConfigured = savedHeadCode.trim().length > 0;
  const isBodyConfigured = savedBodyCode.trim().length > 0;
  const isBodyEndConfigured = savedBodyEndCode.trim().length > 0;
  const isAnyConfigured = isHeadConfigured || isBodyConfigured || isBodyEndConfigured;

  // Reset to last saved server state
  const handleReset = (scope: "all" | "head" | "body" | "body_end" = "all") => {
    if (scope === "head") {
      setHeadCode(savedHeadCode);
      showToast("Unsaved Head Code changes reverted.", "success");
    } else if (scope === "body") {
      setBodyCode(savedBodyCode);
      showToast("Unsaved Body Code changes reverted.", "success");
    } else if (scope === "body_end") {
      setBodyEndCode(savedBodyEndCode);
      showToast("Unsaved Footer Script changes reverted.", "success");
    } else {
      setHeadCode(savedHeadCode);
      setBodyCode(savedBodyCode);
      setBodyEndCode(savedBodyEndCode);
      showToast("Unsaved changes reset to last saved state.", "success");
    }
  };

  // Helper to extract diagnostic message from error
  const extractErrorMessage = (err: unknown, fallback: string): string => {
    if (err instanceof ApiError) {
      if (err.errors) {
        const detailMsgs = Object.values(err.errors).flat().join(" ");
        if (detailMsgs) return detailMsgs;
      }
      return err.message || fallback;
    }
    if (err instanceof Error) {
      return err.message || fallback;
    }
    return fallback;
  };

  // Clear single snippet
  const handleClearSnippet = async (scope: "head" | "body" | "body_end") => {
    const label =
      scope === "head"
        ? "Head Code"
        : scope === "body"
        ? "Body Code"
        : "Before </body> Script";
    if (!window.confirm(`Are you sure you want to remove the ${label} snippet?`)) {
      return;
    }

    setIsSaving(true);
    try {
      const payload =
        scope === "head"
          ? { head_code: null }
          : scope === "body"
          ? { body_code: null }
          : { body_end_code: null };
      let res: { head_code: string | null; body_code: string | null; body_end_code?: string | null };
      try {
        res = await marketingService.updateGoogleTags(payload);
      } catch {
        res = await homepageService.updateGoogleTags(payload);
      }
      if (scope === "head") {
        const newHead = res.head_code || "";
        setSavedHeadCode(newHead);
        setHeadCode(newHead);
      } else if (scope === "body") {
        const newBody = res.body_code || "";
        setSavedBodyCode(newBody);
        setBodyCode(newBody);
      } else {
        const newBodyEnd = res.body_end_code || "";
        setSavedBodyEndCode(newBodyEnd);
        setBodyEndCode(newBodyEnd);
      }

      if (onSaveSuccess) {
        onSaveSuccess(res.head_code, res.body_code, res.body_end_code ?? null);
      }
      showToast(`${label} snippet removed successfully.`, "success");
    } catch (err: unknown) {
      showToast(extractErrorMessage(err, `Failed to remove ${label} snippet.`), "error");
    } finally {
      setIsSaving(false);
    }
  };

  // Clear all snippets
  const handleClearAll = async () => {
    if (!window.confirm("Are you sure you want to remove all website tracking and footer scripts? This will immediately disable them on the public storefront.")) {
      return;
    }

    setIsSaving(true);
    try {
      try {
        await marketingService.updateGoogleTags({ head_code: null, body_code: null, body_end_code: null });
      } catch {
        await homepageService.updateGoogleTags({ head_code: null, body_code: null, body_end_code: null });
      }
      setSavedHeadCode("");
      setSavedBodyCode("");
      setSavedBodyEndCode("");
      setHeadCode("");
      setBodyCode("");
      setBodyEndCode("");
      if (onSaveSuccess) {
        onSaveSuccess(null, null, null);
      }
      showToast("Tracking and footer scripts removed successfully.", "success");
    } catch (err: unknown) {
      showToast(extractErrorMessage(err, "Failed to remove tracking snippets."), "error");
    } finally {
      setIsSaving(false);
    }
  };

  // Save changes
  const handleSave = async (scope: "all" | "head" | "body" | "body_end" = "all") => {
    if (scope === "head" && isHeadOversized) {
      showToast("Head Code exceeds the maximum permitted size of 64 KB.", "error");
      return;
    }
    if (scope === "body" && isBodyOversized) {
      showToast("Body Code exceeds the maximum permitted size of 64 KB.", "error");
      return;
    }
    if (scope === "body_end" && isBodyEndOversized) {
      showToast("Before </body> Script exceeds the maximum permitted size of 64 KB.", "error");
      return;
    }
    if (scope === "all" && hasOversizedField) {
      showToast("One or more snippets exceed the maximum permitted size of 64 KB.", "error");
      return;
    }

    setIsSaving(true);
    try {
      let payload: { head_code?: string | null; body_code?: string | null; body_end_code?: string | null } = {};

      if (scope === "head") {
        payload = { head_code: headCode.trim() ? headCode : null };
      } else if (scope === "body") {
        payload = { body_code: bodyCode.trim() ? bodyCode : null };
      } else if (scope === "body_end") {
        payload = { body_end_code: bodyEndCode.trim() ? bodyEndCode : null };
      } else {
        if (isHeadDirty) {
          payload.head_code = headCode.trim() ? headCode : null;
        }
        if (isBodyDirty) {
          payload.body_code = bodyCode.trim() ? bodyCode : null;
        }
        if (isBodyEndDirty) {
          payload.body_end_code = bodyEndCode.trim() ? bodyEndCode : null;
        }
        if (Object.keys(payload).length === 0) {
          payload = {
            head_code: headCode.trim() ? headCode : null,
            body_code: bodyCode.trim() ? bodyCode : null,
            body_end_code: bodyEndCode.trim() ? bodyEndCode : null,
          };
        }
      }

      let res: { head_code: string | null; body_code: string | null; body_end_code?: string | null };
      try {
        res = await marketingService.updateGoogleTags(payload);
      } catch {
        res = await homepageService.updateGoogleTags(payload);
      }
      const newHead = res.head_code || "";
      const newBody = res.body_code || "";
      const newBodyEnd = res.body_end_code || "";

      setSavedHeadCode(newHead);
      setSavedBodyCode(newBody);
      setSavedBodyEndCode(newBodyEnd);
      setHeadCode(newHead);
      setBodyCode(newBody);
      setBodyEndCode(newBodyEnd);

      if (onSaveSuccess) {
        onSaveSuccess(res.head_code, res.body_code, res.body_end_code ?? null);
      }
      showToast("Tracking and footer scripts saved successfully.", "success");
    } catch (err: unknown) {
      showToast(extractErrorMessage(err, "Failed to save tracking snippets."), "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="bg-card rounded-2xl border border-border/80 p-4 sm:p-6 shadow-2xs space-y-5">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <Code2 size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center items-start gap-1.5 sm:gap-2">
                <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground truncate">
                  Google Tags &amp; Tracking
                </h2>
                <div data-testid="google-tags-badges">
                  <div className="flex flex-col sm:flex-row sm:items-center items-start gap-1 sm:gap-1.5">
                  {isHeadConfigured ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 w-fit shrink-0">
                      <CheckCircle2 size={10} />
                      Head: Configured
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium bg-muted text-muted-foreground border border-border w-fit shrink-0">
                      Head: Empty
                    </span>
                  )}
                  {isBodyConfigured ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 w-fit shrink-0">
                      <CheckCircle2 size={10} />
                      Body: Configured
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium bg-muted text-muted-foreground border border-border w-fit shrink-0">
                      Body: Empty
                    </span>
                  )}
                  {isBodyEndConfigured ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 w-fit shrink-0">
                      <CheckCircle2 size={10} />
                      Before &lt;/body&gt;: Configured
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium bg-muted text-muted-foreground border border-border w-fit shrink-0">
                      Before &lt;/body&gt;: Empty
                    </span>
                  )}
                </div>
              </div>
            </div>
              <p className="text-xs text-muted-foreground mt-1 sm:mt-0.5">
                Configure Google tag (gtag.js), Google Analytics 4, Google Tag Manager, and custom before &lt;/body&gt; scripts on every storefront page without editing source code.
              </p>
            </div>
          </div>

          {/* Action Buttons - Mobile Responsive Stacking (Issue #29 & Issue #43) */}
          <div
            data-testid="google-tags-actions"
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0 self-stretch sm:self-auto"
          >
            {isDirty && (
              <button
                type="button"
                data-testid="btn-reset-tags"
                onClick={() => handleReset("all")}
                disabled={isSaving || effectiveDisabled}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 w-full sm:w-auto"
                title="Cancel and revert unsaved changes"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}

            {isAnyConfigured && !isDirty && (
              <button
                type="button"
                data-testid="btn-clear-tags"
                onClick={handleClearAll}
                disabled={isSaving || effectiveDisabled}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card text-muted-foreground hover:text-red-600 hover:border-red-500/30 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 w-full sm:w-auto"
                title="Clear both tracking snippets"
              >
                <Trash2 size={13} />
                <span>Clear All</span>
              </button>
            )}

            <button
              type="button"
              data-testid="btn-save-tags"
              onClick={() => handleSave("all")}
              disabled={isSaving || !isDirty || hasOversizedField || effectiveDisabled}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer w-full sm:w-auto ${
                isDirty && !hasOversizedField && !effectiveDisabled
                  ? "bg-primary text-primary-foreground shadow-xs hover:opacity-95"
                  : "bg-secondary text-muted-foreground opacity-60 cursor-not-allowed"
              }`}
            >
              {isSaving ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={13} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Security & Isolation Notice */}
        <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-3.5 flex items-start gap-3">
          <div className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
            <ShieldAlert size={16} />
          </div>
          <div className="text-xs space-y-1">
            <p className="font-semibold text-amber-900 dark:text-amber-300">
              Privileged Storefront Executable Configuration
            </p>
            <p className="text-muted-foreground leading-relaxed">
              Tracking snippets configured here are injected directly into the public storefront HTML document.
              To preserve administrative security, scripts are strictly isolated and <strong>never executed</strong> inside the admin control panel.
              Only authorized super-administrators and administrators with settings.edit permission can modify tracking scripts.
            </p>
            {!canEditTags && (
              <p className="text-amber-700 dark:text-amber-400 font-semibold pt-1">
                You are currently in View-Only mode because your account does not hold the settings.edit permission.
              </p>
            )}
          </div>
        </div>

        {/* Editor Tab Navigation */}
        <div
          data-testid="google-tags-tabs"
          className="flex flex-col sm:flex-row border-b border-border/70 gap-1.5 sm:gap-2 sm:space-x-0"
        >
          <button
            type="button"
            data-testid="tab-head-code"
            onClick={() => setActiveTab("head")}
            className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-all flex items-center justify-center sm:justify-start gap-2 cursor-pointer w-full sm:w-auto ${
              activeTab === "head"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Terminal size={14} />
            <span>Head Code (&lt;head&gt;)</span>
            {headCode.trim() && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
          <button
            type="button"
            data-testid="tab-body-code"
            onClick={() => setActiveTab("body")}
            className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-all flex items-center justify-center sm:justify-start gap-2 cursor-pointer w-full sm:w-auto ${
              activeTab === "body"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileCode2 size={14} />
            <span>Body Code (&lt;body&gt;)</span>
            {bodyCode.trim() && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
          <button
            type="button"
            data-testid="tab-body-end-code"
            onClick={() => setActiveTab("body_end")}
            className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-all flex items-center justify-center sm:justify-start gap-2 cursor-pointer w-full sm:w-auto ${
              activeTab === "body_end"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Code2 size={14} />
            <span>Before &lt;/body&gt; Script</span>
            {bodyEndCode.trim() && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
        </div>

        {/* Field 1: Head Code Editor */}
        {activeTab === "head" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label
                  htmlFor="google-tag-head-code"
                  className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                >
                  <span>Head Code</span>
                  <span className="text-2xs font-normal text-muted-foreground">(&lt;head&gt;)</span>
                </label>
                <p className="text-2xs text-muted-foreground mt-0.5">
                  Paste Google tag, Google Analytics, Google Tag Manager, or other approved tracking code intended for the HTML &lt;head&gt; section.
                </p>
              </div>
              <div className="text-right">
                <span
                  className={`text-2xs font-mono font-medium ${
                    isHeadOversized ? "text-red-500 font-bold" : "text-muted-foreground"
                  }`}
                >
                  {headBytes.toLocaleString()} / {MAX_SNIPPET_BYTES.toLocaleString()} bytes
                </span>
              </div>
            </div>

            <div className="relative rounded-xl border border-border/80 bg-zinc-950 dark:bg-zinc-950/80 overflow-hidden focus-within:border-primary/80 transition-colors">
              <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 text-2xs text-zinc-400 font-mono flex items-center justify-between">
                <span>HTML / JavaScript</span>
                <span>{headCode.split("\n").length} lines</span>
              </div>
              <textarea
                id="google-tag-head-code"
                rows={9}
                value={headCode}
                onChange={(e) => setHeadCode(e.target.value)}
                disabled={isLoading || isSaving || effectiveDisabled}
                placeholder={`<!-- Google tag (gtag.js) -->\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>\n<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('js', new Date());\n  gtag('config', 'G-XXXXXXXXXX');\n</script>`}
                className="w-full p-3 bg-transparent text-emerald-400 dark:text-emerald-400 font-mono text-xs leading-relaxed focus:outline-none resize-y selection:bg-emerald-500/30 selection:text-white"
                spellCheck={false}
              />
            </div>
            {isHeadOversized && (
              <p className="text-2xs text-red-500 flex items-center gap-1">
                <AlertCircle size={12} />
                Snippet exceeds 64 KB limit ({headBytes} bytes). Please trim unnecessary whitespace or comments.
              </p>
            )}

            {/* Tab-level Action Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleSave("head")}
                  disabled={isSaving || !isHeadDirty || isHeadOversized || effectiveDisabled}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer w-full sm:w-auto ${
                    isHeadDirty && !isHeadOversized && !effectiveDisabled
                      ? "bg-primary text-primary-foreground shadow-xs hover:opacity-95"
                      : "bg-secondary text-muted-foreground opacity-60 cursor-not-allowed"
                  }`}
                >
                  <Save size={12} />
                  <span>Save Head Code</span>
                </button>
                {isHeadDirty && (
                  <button
                    type="button"
                    onClick={() => handleReset("head")}
                    disabled={isSaving || effectiveDisabled}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground text-xs font-medium transition-all cursor-pointer w-full sm:w-auto"
                  >
                    <RotateCcw size={12} />
                    <span>Revert</span>
                  </button>
                )}
              </div>
              {savedHeadCode.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => handleClearSnippet("head")}
                  disabled={isSaving || effectiveDisabled}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-muted-foreground hover:text-red-600 hover:bg-red-500/10 transition-all cursor-pointer w-full sm:w-auto self-stretch sm:self-auto"
                >
                  <Trash2 size={12} />
                  <span>Clear Head Code</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Field 2: Body Code Editor */}
        {activeTab === "body" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label
                  htmlFor="google-tag-body-code"
                  className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                >
                  <span>Body Code</span>
                  <span className="text-2xs font-normal text-muted-foreground">(&lt;body&gt;)</span>
                </label>
                <p className="text-2xs text-muted-foreground mt-0.5">
                  Paste tracking or Google Tag Manager fallback code intended immediately after the opening &lt;body&gt; tag.
                </p>
              </div>
              <div className="text-right">
                <span
                  className={`text-2xs font-mono font-medium ${
                    isBodyOversized ? "text-red-500 font-bold" : "text-muted-foreground"
                  }`}
                >
                  {bodyBytes.toLocaleString()} / {MAX_SNIPPET_BYTES.toLocaleString()} bytes
                </span>
              </div>
            </div>

            <div className="relative rounded-xl border border-border/80 bg-zinc-950 dark:bg-zinc-950/80 overflow-hidden focus-within:border-primary/80 transition-colors">
              <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 text-2xs text-zinc-400 font-mono flex items-center justify-between">
                <span>HTML / Fallback</span>
                <span>{bodyCode.split("\n").length} lines</span>
              </div>
              <textarea
                id="google-tag-body-code"
                rows={7}
                value={bodyCode}
                onChange={(e) => setBodyCode(e.target.value)}
                disabled={isLoading || isSaving || effectiveDisabled}
                placeholder={`<!-- Google Tag Manager (noscript) -->\n<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-XXXXXXX"\nheight="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>\n<!-- End Google Tag Manager (noscript) -->`}
                className="w-full p-3 bg-transparent text-emerald-400 dark:text-emerald-400 font-mono text-xs leading-relaxed focus:outline-none resize-y selection:bg-emerald-500/30 selection:text-white"
                spellCheck={false}
              />
            </div>
            {isBodyOversized && (
              <p className="text-2xs text-red-500 flex items-center gap-1">
                <AlertCircle size={12} />
                Snippet exceeds 64 KB limit ({bodyBytes} bytes). Please trim unnecessary whitespace or comments.
              </p>
            )}

            {/* Tab-level Action Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleSave("body")}
                  disabled={isSaving || !isBodyDirty || isBodyOversized || effectiveDisabled}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer w-full sm:w-auto ${
                    isBodyDirty && !isBodyOversized && !effectiveDisabled
                      ? "bg-primary text-primary-foreground shadow-xs hover:opacity-95"
                      : "bg-secondary text-muted-foreground opacity-60 cursor-not-allowed"
                  }`}
                >
                  <Save size={12} />
                  <span>Save Body Code</span>
                </button>
                {isBodyDirty && (
                  <button
                    type="button"
                    onClick={() => handleReset("body")}
                    disabled={isSaving || effectiveDisabled}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground text-xs font-medium transition-all cursor-pointer w-full sm:w-auto"
                  >
                    <RotateCcw size={12} />
                    <span>Revert</span>
                  </button>
                )}
              </div>
              {savedBodyCode.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => handleClearSnippet("body")}
                  disabled={isSaving || effectiveDisabled}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-muted-foreground hover:text-red-600 hover:bg-red-500/10 transition-all cursor-pointer w-full sm:w-auto self-stretch sm:self-auto"
                >
                  <Trash2 size={12} />
                  <span>Clear Body Code</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Field 3: Before </body> Script Editor */}
        {activeTab === "body_end" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label
                  htmlFor="google-tag-body-end-code"
                  className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                >
                  <span>Before &lt;/body&gt; Script</span>
                  <span className="text-2xs font-normal text-muted-foreground">(Every Website Page)</span>
                </label>
                <p className="text-2xs text-muted-foreground mt-0.5">
                  Paste live chat widgets, custom analytics, or JavaScript snippets injected immediately before the closing &lt;/body&gt; tag across all storefront pages.
                </p>
              </div>
              <div className="text-right">
                <span
                  className={`text-2xs font-mono font-medium ${
                    isBodyEndOversized ? "text-red-500 font-bold" : "text-muted-foreground"
                  }`}
                >
                  {bodyEndBytes.toLocaleString()} / {MAX_SNIPPET_BYTES.toLocaleString()} bytes
                </span>
              </div>
            </div>

            <div className="relative rounded-xl border border-border/80 bg-zinc-950 dark:bg-zinc-950/80 overflow-hidden focus-within:border-primary/80 transition-colors">
              <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 text-2xs text-zinc-400 font-mono flex items-center justify-between">
                <span>HTML / JavaScript</span>
                <span>{bodyEndCode.split("\n").length} lines</span>
              </div>
              <textarea
                id="google-tag-body-end-code"
                rows={9}
                value={bodyEndCode}
                onChange={(e) => setBodyEndCode(e.target.value)}
                disabled={isLoading || isSaving || effectiveDisabled}
                placeholder={`<!-- Example: Live Chat or Custom Widget Script before </body> -->\n<script>\n  // Custom script loaded before </body> on every website page\n</script>`}
                className="w-full p-3 bg-transparent text-emerald-400 dark:text-emerald-400 font-mono text-xs leading-relaxed focus:outline-none resize-y selection:bg-emerald-500/30 selection:text-white"
                spellCheck={false}
              />
            </div>
            {isBodyEndOversized && (
              <p className="text-2xs text-red-500 flex items-center gap-1">
                <AlertCircle size={12} />
                Snippet exceeds 64 KB limit ({bodyEndBytes} bytes). Please trim unnecessary whitespace or comments.
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  data-testid="btn-save-body-end-script"
                  onClick={() => handleSave("body_end")}
                  disabled={isSaving || !isBodyEndDirty || isBodyEndOversized || effectiveDisabled}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer w-full sm:w-auto ${
                    isBodyEndDirty && !isBodyEndOversized && !effectiveDisabled
                      ? "bg-primary text-primary-foreground shadow-xs hover:opacity-95"
                      : "bg-secondary text-muted-foreground opacity-60 cursor-not-allowed"
                  }`}
                >
                  <Save size={12} />
                  <span>Save Before &lt;/body&gt; Script</span>
                </button>
                {isBodyEndDirty && (
                  <button
                    type="button"
                    onClick={() => handleReset("body_end")}
                    disabled={isSaving || effectiveDisabled}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground text-xs font-medium transition-all cursor-pointer w-full sm:w-auto"
                  >
                    <RotateCcw size={12} />
                    <span>Revert</span>
                  </button>
                )}
              </div>
              {savedBodyEndCode.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => handleClearSnippet("body_end")}
                  disabled={isSaving || effectiveDisabled}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-muted-foreground hover:text-red-600 hover:bg-red-500/10 transition-all cursor-pointer w-full sm:w-auto self-stretch sm:self-auto"
                >
                  <Trash2 size={12} />
                  <span>Clear Footer Script</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Integration Instructions */}
        <div className="p-3 bg-muted/40 rounded-xl border border-border/60 text-2xs text-muted-foreground space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Info size={13} className="text-sky-500" />
            <span>Usage &amp; Deployment Guidelines</span>
          </div>
          <ul className="list-disc list-inside space-y-0.5 text-muted-foreground">
            <li>Paste complete snippets including &lt;script&gt; or &lt;noscript&gt; tags (raw JavaScript without wrappers is also supported for Head and Before &lt;/body&gt; slots).</li>
            <li>Changes take effect immediately on the public storefront without requiring server restarts or rebuilds.</li>
            <li>All three script slots are completely independent; saving one preserves the others unchanged.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

export default GoogleTagsManager;
