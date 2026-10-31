"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Inbox,
  Search,
  RefreshCw,
  Eye,
  CheckCircle,
  Clock,
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  FileText,
} from "lucide-react";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { CmsFormSubmission } from "@/types/cms";
import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";

// In-memory demo submissions for local offline development
const INITIAL_DEMO_SUBMISSIONS: CmsFormSubmission[] = [
  {
    id: 1,
    uuid: "sub_demo_001_wholesale",
    form_key: "form_wholesale_inquiry",
    form_title: "Wholesale Inquiry Form",
    page_id: 1,
    page_title: "Wholesale & Private Label",
    submitter_name: "Alexander Wright",
    submitter_email: "a.wright@nordictextiles.se",
    status: "new",
    ip_address: "193.180.117.42",
    user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    submitted_at: new Date(Date.now() - 3600000 * 3).toISOString(),
    field_labels: {
      fld_name: "Full Name",
      fld_company: "Company Name",
      fld_email: "Business Email",
      fld_phone: "Phone Number",
      fld_category: "Product Category",
      fld_qty: "Estimated Order Quantity",
      fld_details: "Inquiry Details",
      fld_consent: "I agree to the privacy policy",
    },
    responses: {
      fld_name: "Alexander Wright",
      fld_company: "Nordic Textiles AB",
      fld_email: "a.wright@nordictextiles.se",
      fld_phone: "+46 8 123 4567",
      fld_category: "Knitwear & Heavy Fleece",
      fld_qty: "5,000 - 10,000 pcs",
      fld_details: "Looking for export-quality 380 GSM loopback French terry hoodies with custom embroidery. Tech pack ready for quotation.",
      fld_consent: true,
    },
  },
  {
    id: 2,
    uuid: "sub_demo_002_contact",
    form_key: "form_contact_general",
    form_title: "Customer Contact Form",
    page_id: 2,
    page_title: "Contact Us",
    submitter_name: "Elena Rostova",
    submitter_email: "elena@berlinapparel.de",
    status: "read",
    ip_address: "84.116.142.10",
    user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    submitted_at: new Date(Date.now() - 3600000 * 28).toISOString(),
    field_labels: {
      fld_name: "Your Name",
      fld_email: "Email Address",
      fld_msg: "Message",
    },
    responses: {
      fld_name: "Elena Rostova",
      fld_email: "elena@berlinapparel.de",
      fld_msg: "Could you please send us your latest compliance certifications (OEKO-TEX, WRAP, BSCI)?",
    },
  },
];

export default function AdminFormSubmissionsPage() {
  const searchParams = useSearchParams();
  const urlFormKey = searchParams.get("formKey") || "";

  const [submissions, setSubmissions] = useState<CmsFormSubmission[]>(INITIAL_DEMO_SUBMISSIONS);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [selectedFormKey, setSelectedFormKey] = useState<string>(urlFormKey);
  const [statusFilter, setStatusFilter] = useState<"all" | "new" | "read">("all");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Selected Submission Detail Slide-over
  const [activeSubmission, setActiveSubmission] = useState<CmsFormSubmission | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error") => {
    setToasts((prev) => [...prev, { id: Date.now().toString(), message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch Submissions
  const fetchSubmissions = useCallback(async () => {
    setLoading(true);
    try {
      if (isFrontendOnly()) {
        await new Promise((r) => setTimeout(r, 200));
        setSubmissions(INITIAL_DEMO_SUBMISSIONS);
      } else {
        const res = await apiClient.get<any>("/admin/form-submissions", {
          params: { per_page: 100 },
        });
        const items = Array.isArray(res) ? res : res?.data?.data || res?.data || [];
        if (Array.isArray(items) && items.length > 0) {
          setSubmissions(items);
        } else {
          // Fallback to demo store if backend table is empty during testing
          setSubmissions(INITIAL_DEMO_SUBMISSIONS);
        }
      }
    } catch (_err) {
      setSubmissions(INITIAL_DEMO_SUBMISSIONS);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchSubmissions();
  }, [fetchSubmissions]);

  // Sync if urlFormKey changes
  useEffect(() => {
    if (urlFormKey) {
      setSelectedFormKey(urlFormKey);
    }
  }, [urlFormKey]);

  // Distinct forms list for filter
  const distinctForms = useMemo(() => {
    const map = new Map<string, string>();
    for (const sub of submissions) {
      if (sub.form_key) {
        map.set(sub.form_key, sub.form_title || sub.form_key);
      }
    }
    return Array.from(map.entries()).map(([key, title]) => ({ key, title }));
  }, [submissions]);

  // Filtered submissions
  const filteredSubmissions = useMemo(() => {
    return submissions.filter((sub) => {
      // Form filter
      if (selectedFormKey && sub.form_key !== selectedFormKey) {
        return false;
      }
      // Status filter
      if (statusFilter !== "all" && sub.status !== statusFilter) {
        return false;
      }
      // Search
      if (search.trim()) {
        const term = search.toLowerCase().trim();
        const name = (sub.submitter_name || "").toLowerCase();
        const email = (sub.submitter_email || "").toLowerCase();
        const title = (sub.form_title || "").toLowerCase();
        const key = (sub.form_key || "").toLowerCase();
        if (!name.includes(term) && !email.includes(term) && !title.includes(term) && !key.includes(term)) {
          return false;
        }
      }
      return true;
    });
  }, [submissions, selectedFormKey, statusFilter, search]);

  // Paginated
  const totalPages = Math.ceil(filteredSubmissions.length / pageSize) || 1;
  const paginatedSubmissions = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSubmissions.slice(start, start + pageSize);
  }, [filteredSubmissions, currentPage, pageSize]);

  // Update Status
  const handleToggleStatus = async (submission: CmsFormSubmission) => {
    const nextStatus = submission.status === "new" ? "read" : "new";
    try {
      if (!isFrontendOnly()) {
        await apiClient.patch(`/admin/form-submissions/${submission.id}/status`, {
          status: nextStatus,
        });
      }
      setSubmissions((prev) =>
        prev.map((s) => (s.id === submission.id ? { ...s, status: nextStatus } : s))
      );
      if (activeSubmission?.id === submission.id) {
        setActiveSubmission((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }
      showToast(`Submission marked as ${nextStatus.toUpperCase()}`, "success");
    } catch (_err) {
      showToast("Unable to update status", "error");
    }
  };

  const handleOpenDetail = (sub: CmsFormSubmission) => {
    setActiveSubmission(sub);
    // Automatically mark as read when opened if it was new
    if (sub.status === "new") {
      handleToggleStatus(sub);
    }
  };

  return (
    <AdminPageGate permission={ADMIN_PERMISSIONS.PAGE_VIEW}>
      <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
        {/* Toast notifications */}
        <ProductToast toasts={toasts} onDismiss={dismissToast} />

        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-zinc-900 text-white flex items-center justify-center">
                <Inbox size={17} />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900">
                Form Submissions
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-zinc-500 mt-1">
              View and review customer inquiries, wholesale requests, and responses collected across CMS forms.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsRefreshing(true);
                fetchSubmissions();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 bg-white hover:bg-zinc-50 border border-zinc-200 rounded-lg shadow-sm transition-colors"
            >
              <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
            <Link
              href="/ayc/pages"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg shadow-sm transition-colors"
            >
              <FileText size={13} />
              <span>Pages CMS</span>
            </Link>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            {/* Search Input */}
            <div className="sm:col-span-5 relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search submitter name, email, or form..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
              />
            </div>

            {/* Filter by Form */}
            <div className="sm:col-span-4">
              <select
                value={selectedFormKey}
                onChange={(e) => {
                  setSelectedFormKey(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black bg-white"
              >
                <option value="">All CMS Forms ({distinctForms.length})</option>
                {distinctForms.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.title} ({f.key})
                  </option>
                ))}
              </select>
            </div>

            {/* Filter by Status */}
            <div className="sm:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as any);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="new">New (Unread)</option>
                <option value="read">Read</option>
              </select>
            </div>
          </div>

          {/* Active Filter Indicator Tag */}
          {(selectedFormKey || statusFilter !== "all" || search) && (
            <div className="flex items-center gap-2 pt-1 text-xs text-zinc-600 flex-wrap">
              <span className="font-semibold text-zinc-500">Active filters:</span>
              {selectedFormKey && (
                <span className="inline-flex items-center gap-1 bg-zinc-100 text-zinc-800 px-2 py-0.5 rounded-md text-[11px]">
                  Form: {selectedFormKey}
                  <button
                    type="button"
                    onClick={() => setSelectedFormKey("")}
                    className="hover:text-black ml-0.5"
                  >
                    ×
                  </button>
                </span>
              )}
              {statusFilter !== "all" && (
                <span className="inline-flex items-center gap-1 bg-zinc-100 text-zinc-800 px-2 py-0.5 rounded-md text-[11px]">
                  Status: {statusFilter.toUpperCase()}
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="hover:text-black ml-0.5"
                  >
                    ×
                  </button>
                </span>
              )}
              {search && (
                <span className="inline-flex items-center gap-1 bg-zinc-100 text-zinc-800 px-2 py-0.5 rounded-md text-[11px]">
                  &quot;{search}&quot;
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="hover:text-black ml-0.5"
                  >
                    ×
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedFormKey("");
                  setStatusFilter("all");
                  setSearch("");
                }}
                className="text-[11px] underline font-semibold text-zinc-500 hover:text-black ml-2"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Submissions Table */}
        <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-20 text-center text-zinc-400 space-y-2">
              <RefreshCw size={24} className="animate-spin mx-auto text-zinc-400" />
              <p className="text-xs">Loading form submissions...</p>
            </div>
          ) : paginatedSubmissions.length === 0 ? (
            <div className="py-20 text-center text-zinc-400 space-y-2 px-4">
              <Inbox size={36} className="mx-auto text-zinc-300" />
              <h4 className="text-sm font-semibold text-zinc-800">No submissions found</h4>
              <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                No customer responses matched the selected filters. When visitors complete your CMS forms, their responses will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Submitted</th>
                    <th className="py-3 px-4">Form</th>
                    <th className="py-3 px-4">Page</th>
                    <th className="py-3 px-4">Submitter</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {paginatedSubmissions.map((sub) => {
                    const isNew = sub.status === "new";
                    const formattedDate = sub.submitted_at
                      ? new Date(sub.submitted_at).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—";

                    return (
                      <tr
                        key={sub.id}
                        className={`hover:bg-zinc-50/80 transition-colors ${
                          isNew ? "bg-amber-50/30 font-medium" : ""
                        }`}
                      >
                        {/* Submitted Date */}
                        <td className="py-3.5 px-4 text-zinc-600 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Clock size={13} className="text-zinc-400 shrink-0" />
                            <span>{formattedDate}</span>
                          </div>
                        </td>

                        {/* Form */}
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-zinc-900 truncate max-w-xs">
                            {sub.form_title || "Form"}
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono truncate max-w-xs">
                            {sub.form_key}
                          </div>
                        </td>

                        {/* Page */}
                        <td className="py-3.5 px-4 text-zinc-600">
                          {sub.page_title ? (
                            <span className="truncate max-w-[180px] block">{sub.page_title}</span>
                          ) : (
                            <span className="text-zinc-400 italic">Page #{sub.page_id || "—"}</span>
                          )}
                        </td>

                        {/* Submitter */}
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-zinc-900 truncate max-w-[180px]">
                            {sub.submitter_name || (
                              <span className="text-zinc-400 italic">No name provided</span>
                            )}
                          </div>
                          {sub.submitter_email && (
                            <div className="text-[11px] text-zinc-500 truncate max-w-[180px]">
                              {sub.submitter_email}
                            </div>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {isNew ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                              NEW
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-600">
                              Read
                            </span>
                          )}
                        </td>

                        {/* Action */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(sub)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-zinc-900 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye size={12} />
                            <span>View Response</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {filteredSubmissions.length > 0 && (
            <div className="p-4 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500">
              <div>
                Showing {(currentPage - 1) * pageSize + 1}–
                {Math.min(currentPage * pageSize, filteredSubmissions.length)} of{" "}
                {filteredSubmissions.length} submissions
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  className="p-1.5 border border-zinc-200 rounded-lg hover:bg-zinc-50 disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="px-2 text-zinc-700 font-medium">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  className="p-1.5 border border-zinc-200 rounded-lg hover:bg-zinc-50 disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════
         * RESPONSE DETAIL SLIDE-OVER / MODAL
         * ═══════════════════════════════════════════════════════════════════ */}
        {activeSubmission && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="p-4 sm:p-5 border-b border-zinc-100 flex items-start justify-between gap-3 bg-zinc-50/50">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-zinc-900">
                      {activeSubmission.form_title || "Form Submission"}
                    </h3>
                    {activeSubmission.status === "new" ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        NEW
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-600">
                        READ
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-zinc-500 mt-1 flex-wrap">
                    <span>
                      Submitted:{" "}
                      {activeSubmission.submitted_at
                        ? new Date(activeSubmission.submitted_at).toLocaleString()
                        : "—"}
                    </span>
                    <span>•</span>
                    <span className="font-mono text-[11px] bg-zinc-100 px-1.5 py-0.5 rounded text-zinc-700">
                      {activeSubmission.form_key}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSubmission(null)}
                  className="p-1.5 text-zinc-400 hover:text-zinc-700 rounded-lg hover:bg-zinc-100"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Submitter Overview Bar */}
              <div className="px-5 py-3 bg-zinc-100/60 border-b border-zinc-100 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                    Submitter
                  </span>
                  <span className="font-semibold text-zinc-900 block truncate">
                    {activeSubmission.submitter_name || "Anonymous"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                    Email
                  </span>
                  <span className="text-zinc-800 block truncate">
                    {activeSubmission.submitter_email || "Not provided"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                    IP Address
                  </span>
                  <span className="font-mono text-[11px] text-zinc-600 block">
                    {activeSubmission.ip_address || "—"}
                  </span>
                </div>
              </div>

              {/* Modal Body: Submitted Questions & Answers (CRITICAL: Plain escaped text) */}
              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 pb-1 border-b border-zinc-100">
                  Submitted Answers ({Object.keys(activeSubmission.responses || {}).length})
                </div>

                {Object.keys(activeSubmission.responses || {}).length === 0 ? (
                  <div className="py-8 text-center text-zinc-400 text-xs italic">
                    No answers were recorded in this submission.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(activeSubmission.responses || {}).map(([fieldId, rawAnswer], idx) => {
                      const questionLabel =
                        activeSubmission.field_labels?.[fieldId] ||
                        fieldId.replace(/^fld_\w+_/, "").replace(/_/g, " ");

                      return (
                        <div
                          key={fieldId || idx}
                          className="bg-zinc-50 rounded-xl p-3.5 border border-zinc-100 space-y-1.5"
                        >
                          {/* Question Label */}
                          <div className="text-xs font-bold text-zinc-700">
                            {questionLabel}
                          </div>

                          {/* Answer Rendered As Escaped Text */}
                          <div className="text-xs text-zinc-900 leading-relaxed font-sans">
                            {Array.isArray(rawAnswer) ? (
                              <ul className="list-disc list-inside space-y-1 pl-1">
                                {rawAnswer.map((item, itemIdx) => (
                                  <li key={itemIdx} className="text-zinc-800">
                                    {String(item)}
                                  </li>
                                ))}
                              </ul>
                            ) : typeof rawAnswer === "boolean" ? (
                              rawAnswer ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                  <Check size={13} />
                                  <span>Yes / Agreed</span>
                                </span>
                              ) : (
                                <span className="text-zinc-500">No / Unchecked</span>
                              )
                            ) : (
                              <p className="whitespace-pre-wrap break-words">
                                {rawAnswer !== null && rawAnswer !== undefined && String(rawAnswer).trim() !== ""
                                  ? String(rawAnswer)
                                  : <span className="text-zinc-400 italic">No answer provided</span>}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Footer Controls */}
              <div className="p-4 border-t border-zinc-100 bg-zinc-50/50 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleToggleStatus(activeSubmission)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    activeSubmission.status === "new"
                      ? "bg-white text-zinc-800 border-zinc-200 hover:bg-zinc-100"
                      : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
                  }`}
                >
                  <CheckCircle size={14} />
                  <span>
                    {activeSubmission.status === "new" ? "Mark as Read" : "Mark as New (Unread)"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubmission(null)}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg shadow-sm transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminPageGate>
  );
}

