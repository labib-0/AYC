"use client";

import React, { useState } from "react";
import { FormSectionData } from "@/types/cms";
import { CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";

interface FormSectionProps {
  data: FormSectionData;
  pageId?: number | string;
}

export default function FormSection({ data, pageId }: FormSectionProps) {
  const [values, setValues] = useState<Record<string, any>>({});
  const [honeypot, setHoneypot] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
  });

  const safeData: FormSectionData = data || {
    formKey: "",
    fields: [],
    submitButtonText: "Submit",
    successMessage: "Thank you! Your response has been submitted successfully.",
  };

  const fields = Array.isArray(safeData.fields) ? safeData.fields : [];

  // Guard: Empty forms do not render broken forms on storefront
  if (fields.length === 0 || !safeData.formKey) {
    return null;
  }

  const maxWidthClass = safeData.layoutWidth === "compact" ? "max-w-xl" : "max-w-3xl";

  const handleFieldChange = (fieldId: string, val: any) => {
    setValues((prev) => ({ ...prev, [fieldId]: val }));
    if (fieldErrors[fieldId]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[fieldId];
        return next;
      });
    }
    if (errorMessage) setErrorMessage(null);
  };

  const validateClientSide = (): boolean => {
    const errors: Record<string, string> = {};

    for (const field of fields) {
      const val = values[field.id];
      const isPresent =
        val !== undefined &&
        val !== null &&
        val !== "" &&
        !(Array.isArray(val) && val.length === 0) &&
        !(field.type === "checkbox" && !val);

      if (field.required && !isPresent) {
        errors[field.id] = `${field.label || "This field"} is required.`;
        continue;
      }

      if (isPresent) {
        if (field.type === "email" && typeof val === "string") {
          const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          if (!emailPattern.test(val.trim())) {
            errors[field.id] = "Please enter a valid email address.";
          }
        }

        if (field.type === "phone" && typeof val === "string") {
          const cleanPhone = val.trim();
          if (cleanPhone.length < 7 || cleanPhone.length > 25) {
            errors[field.id] = "Please enter a valid telephone number.";
          }
        }

        if (field.type === "short_text" && typeof val === "string" && val.length > 255) {
          errors[field.id] = "Value cannot exceed 255 characters.";
        }

        if (field.type === "paragraph" && typeof val === "string" && val.length > 10000) {
          errors[field.id] = "Value cannot exceed 10000 characters.";
        }
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    // Honeypot check: Bots filling hidden field are silently stopped
    if (honeypot) {
      setIsSubmitted(true);
      return;
    }

    if (!validateClientSide()) {
      setErrorMessage("Please correct the highlighted fields before submitting.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      if (isFrontendOnly()) {
        // Mock success in frontend-only development mode
        await new Promise((resolve) => setTimeout(resolve, 600));
        setIsSubmitted(true);
      } else {
        const payload = {
          responses: values,
          _ayc_hp_email: honeypot,
          page_id: pageId,
          idempotency_key: idempotencyKey,
        };

        const res = await apiClient.post<any>(
          `/public/forms/${encodeURIComponent(safeData.formKey)}/submissions`,
          payload,
          {
            headers: {
              "X-Idempotency-Key": idempotencyKey,
            },
          }
        );

        if (res && res.success !== false) {
          setIsSubmitted(true);
        } else {
          setErrorMessage(res?.message || "Unable to submit response. Please try again.");
        }
      }
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.message ||
        "An unexpected error occurred while submitting. Please try again.";
      setErrorMessage(serverMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
      <div className={`mx-auto ${maxWidthClass}`}>
        <div className="bg-card text-card-foreground rounded-2xl border border-border/80 shadow-sm p-6 sm:p-10">
          {/* Form Title & Description */}
          {(safeData.title || safeData.description) && (
            <div className="mb-8 border-b border-border/60 pb-6">
              {safeData.title && (
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                  {safeData.title}
                </h2>
              )}
              {safeData.description && (
                <p className="text-sm sm:text-base text-muted-foreground mt-2 leading-relaxed">
                  {safeData.description}
                </p>
              )}
            </div>
          )}

          {isSubmitted ? (
            /* Success Card */
            <div className="py-8 px-4 text-center space-y-4">
              <div className="w-14 h-14 bg-emerald-100 dark:bg-emerald-950/40 rounded-full flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-foreground">Submission Received</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                {safeData.successMessage || "Thank you! Your response has been submitted successfully."}
              </p>
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setIsSubmitted(false);
                    setValues({});
                    setFieldErrors({});
                    setIdempotencyKey(
                      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                        ? crypto.randomUUID()
                        : `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`
                    );
                  }}
                  className="inline-flex items-center px-4 py-2 text-xs font-semibold text-foreground bg-secondary hover:bg-secondary/80 rounded-lg transition-colors cursor-pointer"
                >
                  Submit Another Response
                </button>
              </div>
            </div>
          ) : (
            /* Form Fields */
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {/* Global Error Banner */}
              {errorMessage && (
                <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl flex items-start gap-3 text-xs text-red-700 dark:text-red-400">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <div className="leading-relaxed">{errorMessage}</div>
                </div>
              )}

              {/* Honeypot field (hidden from humans, catches bots) */}
              <div style={{ display: "none" }} aria-hidden="true">
                <label htmlFor="_ayc_hp_email">Do not fill this field</label>
                <input
                  id="_ayc_hp_email"
                  type="text"
                  name="_ayc_hp_email"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {/* Render Configured Fields */}
              {fields.map((field, idx) => {
                const val = values[field.id];
                const hasError = !!fieldErrors[field.id];

                return (
                  <div key={field.id || idx} className="space-y-1.5">
                    <label className="block text-xs sm:text-sm font-semibold text-foreground">
                      {field.label}
                      {field.required && <span className="text-red-500 ml-1 font-bold">*</span>}
                    </label>

                    {field.description && (
                      <p className="text-xs text-muted-foreground leading-normal">
                        {field.description}
                      </p>
                    )}

                    {/* Short Text */}
                    {field.type === "short_text" && (
                      <input
                        type="text"
                        value={val || ""}
                        placeholder={field.placeholder || ""}
                        onChange={(e) => handleFieldChange(field.id, e.target.value)}
                        className={`w-full px-3.5 py-2.5 text-sm bg-background text-foreground border rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-foreground/20 ${
                          hasError ? "border-red-500 focus:border-red-500" : "border-input"
                        }`}
                      />
                    )}

                    {/* Email */}
                    {field.type === "email" && (
                      <input
                        type="email"
                        value={val || ""}
                        placeholder={field.placeholder || "name@example.com"}
                        onChange={(e) => handleFieldChange(field.id, e.target.value)}
                        className={`w-full px-3.5 py-2.5 text-sm bg-background text-foreground border rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-foreground/20 ${
                          hasError ? "border-red-500 focus:border-red-500" : "border-input"
                        }`}
                      />
                    )}

                    {/* Phone */}
                    {field.type === "phone" && (
                      <input
                        type="tel"
                        value={val || ""}
                        placeholder={field.placeholder || "+1 (555) 000-0000"}
                        onChange={(e) => handleFieldChange(field.id, e.target.value)}
                        className={`w-full px-3.5 py-2.5 text-sm bg-background text-foreground border rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-foreground/20 ${
                          hasError ? "border-red-500 focus:border-red-500" : "border-input"
                        }`}
                      />
                    )}

                    {/* Long Answer / Paragraph */}
                    {field.type === "paragraph" && (
                      <textarea
                        rows={4}
                        value={val || ""}
                        placeholder={field.placeholder || "Please describe your inquiry..."}
                        onChange={(e) => handleFieldChange(field.id, e.target.value)}
                        className={`w-full px-3.5 py-2.5 text-sm bg-background text-foreground border rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-foreground/20 resize-y ${
                          hasError ? "border-red-500 focus:border-red-500" : "border-input"
                        }`}
                      />
                    )}

                    {/* Dropdown */}
                    {field.type === "dropdown" && (
                      <select
                        value={val || ""}
                        onChange={(e) => handleFieldChange(field.id, e.target.value)}
                        className={`w-full px-3.5 py-2.5 text-sm bg-background text-foreground border rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-foreground/20 ${
                          hasError ? "border-red-500 focus:border-red-500" : "border-input"
                        }`}
                      >
                        <option value="">-- Select an option --</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt.id} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}

                    {/* Single Choice (Radio) */}
                    {field.type === "single_choice" && (
                      <div className="space-y-2.5 pt-1">
                        {(field.options || []).map((opt) => (
                          <label
                            key={opt.id}
                            className="flex items-center gap-3 cursor-pointer text-sm text-foreground select-none"
                          >
                            <input
                              type="radio"
                              name={`field_${field.id}`}
                              value={opt.value}
                              checked={val === opt.value}
                              onChange={() => handleFieldChange(field.id, opt.value)}
                              className="h-4 w-4 text-foreground border-input focus:ring-foreground"
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {/* Multiple Choice (Checkboxes) */}
                    {field.type === "multiple_choice" && (
                      <div className="space-y-2.5 pt-1">
                        {(field.options || []).map((opt) => {
                          const currentArr = Array.isArray(val) ? val : [];
                          const isChecked = currentArr.includes(opt.value);
                          return (
                            <label
                              key={opt.id}
                              className="flex items-center gap-3 cursor-pointer text-sm text-foreground select-none"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    handleFieldChange(field.id, [...currentArr, opt.value]);
                                  } else {
                                    handleFieldChange(
                                      field.id,
                                      currentArr.filter((x: string) => x !== opt.value)
                                    );
                                  }
                                }}
                                className="h-4 w-4 rounded text-foreground border-input focus:ring-foreground"
                              />
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* Checkbox (Single Boolean Consent/Agreement) */}
                    {field.type === "checkbox" && (
                      <label className="flex items-start gap-3 cursor-pointer text-sm text-foreground select-none pt-1">
                        <input
                          type="checkbox"
                          checked={!!val}
                          onChange={(e) => handleFieldChange(field.id, e.target.checked)}
                          className="h-4 w-4 mt-0.5 rounded text-foreground border-input focus:ring-foreground"
                        />
                        <span className="leading-snug">{field.label}</span>
                      </label>
                    )}

                    {/* Field Error Message */}
                    {hasError && (
                      <p className="text-xs text-red-500 font-medium pt-0.5">
                        {fieldErrors[field.id]}
                      </p>
                    )}
                  </div>
                );
              })}

              {/* Submit Button */}
              <div className="pt-4">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3 text-sm font-bold text-white bg-black hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-sm transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>{safeData.submitButtonText || "Submit"}</span>
                  )}
                </button>
              </div>

              {/* Privacy Notice */}
              {safeData.privacyNotice && (
                <p className="text-xs text-muted-foreground pt-3 border-t border-border/40 leading-relaxed">
                  {safeData.privacyNotice}
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

