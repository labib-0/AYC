"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { adminRoute } from "@/config/site-urls";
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
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { CmsFormSubmission } from "@/types/cms";
import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";

// In-memory demo submissions strictly for local frontend-only offline development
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
      fld_details:
        "Looking for export-quality 380 GSM loopback French terry hoodies with custom embroidery. Tech pack ready for quotation.",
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
    submitted_at: new Date(Date.now() - 3600000 * 28).toISOString(),
    field_labels: {
      fld_name: "Your Name",
      fld_email: "Email Address",
      fld_msg: "Message",
    },
    responses: {
      fld_name: "Elena Rostova",
      fld_email: "elena@berlinapparel.de",
      fld_msg:
        "Could you please send us your latest compliance certifications (OEKO-TEX, WRAP, BSCI)?",
    },
  },
];

interface FormOptionItem {
  form_key: string;
  form_title: string;
  count: number;
  new_count?: number;
  read_count?: number;
}

interface AggregateCounts {
  total: number;
  new: number;
  read: number;
}

export default function AdminFormSubmissionsPage() {
  const searchParams = useSearchParams();
  const urlFormKey = searchParams.get("formKey") || "";

  // Data states
  const [submissions, setSubmissions] = useState<CmsFormSubmission[]>(() =>
    isFrontendOnly() ? INITIAL_DEMO_SUBMISSIONS : []
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Server-side forms list and aggregate counts
  const [formsList, setFormsList] = useState<FormOptionItem[]>([]);
  const [aggregateCounts, setAggregateCounts] = useState<AggregateCounts>({
    total: 0,
    new: 0,
    read: 0,
  });

  // Filter States
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [selectedFormKey, setSelectedFormKey] = useState<string>(urlFormKey);
  const [statusFilter, setStatusFilter] = useState<"all" | "new" | "read">("all");

  // Server-side Pagination States
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [fromCount, setFromCount] = useState<number>(0);
  const [toCount, setToCount] = useState<number>(0);

  // Detail Modal States (Data Minimization: On-demand detail retrieval)
  const [activeSubmission, setActiveSubmission] = useState<CmsFormSubmission | null>(null);
  const [activeDetail, setActiveDetail] = useState<CmsFormSubmission | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Debounce search input (350ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  // Sync urlFormKey when query param updates
  useEffect(() => {
    if (urlFormKey) {
      setSelectedFormKey(urlFormKey);
    }
  }, [urlFormKey]);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, selectedFormKey, statusFilter]);

  const showToast = useCallback((message: string, type: "success" | "error") => {
    setToasts((prev) => [...prev, { id: Date.now().toString(), message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch distinct forms and counts
  const fetchFormsAndCounts = useCallback(async () => {
    if (isFrontendOnly()) {
      const demoForms: FormOptionItem[] = [
        {
          form_key: "form_wholesale_inquiry",
          form_title: "Wholesale Inquiry Form",
          count: 1,
          new_count: 1,
          read_count: 0,
        },
        {
          form_key: "form_contact_general",
          form_title: "Customer Contact Form",
          count: 1,
          new_count: 0,
          read_count: 1,
        },
      ];
      setFormsList(demoForms);
      setAggregateCounts({
        total: INITIAL_DEMO_SUBMISSIONS.length,
        new: INITIAL_DEMO_SUBMISSIONS.filter((s) => s.status === "new").length,
        read: INITIAL_DEMO_SUBMISSIONS.filter((s) => s.status === "read").length,
      });
      return;
    }

    try {
      const res = await apiClient.get<any>("/admin/form-submissions/forms");
      const data = res?.data !== undefined ? res.data : res;
      if (data?.forms && Array.isArray(data.forms)) {
        setFormsList(data.forms);
      }
      if (data?.counts) {
        setAggregateCounts({
          total: Number(data.counts.total) || 0,
          new: Number(data.counts.new) || 0,
          read: Number(data.counts.read) || 0,
        });
      }
    } catch (_err) {
      // Non-blocking: form filter will remain available with empty list if endpoint fails
    }
  }, []);

  // Fetch paginated submissions from backend
  const fetchSubmissions = useCallback(
    async (pageToLoad: number = currentPage) => {
      setLoading(true);
      setFetchError(null);

      try {
        if (isFrontendOnly()) {
          await new Promise((r) => setTimeout(r, 150));
          let filtered = [...INITIAL_DEMO_SUBMISSIONS];

          if (selectedFormKey) {
            filtered = filtered.filter((s) => s.form_key === selectedFormKey);
          }
          if (statusFilter !== "all") {
            filtered = filtered.filter((s) => s.status === statusFilter);
          }
          if (debouncedSearch.trim()) {
            const term = debouncedSearch.toLowerCase().trim();
            filtered = filtered.filter((s) => {
              const name = (s.submitter_name || "").toLowerCase();
              const email = (s.submitter_email || "").toLowerCase();
              const title = (s.form_title || "").toLowerCase();
              return name.includes(term) || email.includes(term) || title.includes(term);
            });
          }

          const total = filtered.length;
          const pages = Math.ceil(total / pageSize) || 1;
          const start = (pageToLoad - 1) * pageSize;
          const sliced = filtered.slice(start, start + pageSize);

          setSubmissions(sliced);
          setTotalCount(total);
          setTotalPages(pages);
          setFromCount(total > 0 ? start + 1 : 0);
          setToCount(Math.min(start + pageSize, total));
        } else {
          const res = await apiClient.get<any>("/admin/form-submissions", {
            params: {
              page: pageToLoad,
              per_page: pageSize,
              form_key: selectedFormKey || undefined,
              status: statusFilter === "all" ? undefined : statusFilter,
              search: debouncedSearch.trim() || undefined,
            },
          });

          const raw = res?.data !== undefined ? res.data : res;
          const items: CmsFormSubmission[] = Array.isArray(raw?.data)
            ? raw.data
            : Array.isArray(raw)
            ? raw
            : [];

          setSubmissions(items);
          const total = typeof raw?.total === "number" ? raw.total : items.length;
          const lastPage = typeof raw?.last_page === "number" ? raw.last_page : 1;
          const from = typeof raw?.from === "number" ? raw.from : items.length > 0 ? 1 : 0;
          const to = typeof raw?.to === "number" ? raw.to : items.length;

          setTotalCount(total);
          setTotalPages(lastPage);
          setFromCount(from);
          setToCount(to);
        }
      } catch (err: any) {
        // Critical: Do NOT fallback to demo submissions on API error in production!
        setSubmissions([]);
        setTotalCount(0);
        setTotalPages(1);
        setFromCount(0);
        setToCount(0);
        setFetchError(
          err?.message ||
            "Unable to load form submissions. Please check your network connection and retry."
        );
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [currentPage, debouncedSearch, selectedFormKey, statusFilter, pageSize]
  );

  // Trigger submissions fetch whenever page, search, formKey, or statusFilter changes
  useEffect(() => {
    fetchSubmissions(currentPage);
  }, [fetchSubmissions, currentPage]);

  // Initial load of forms and counts
  useEffect(() => {
    fetchFormsAndCounts();
  }, [fetchFormsAndCounts]);

  // Explicit Status Toggle (No silent mutation upon simply opening modal)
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
      if (activeDetail?.id === submission.id) {
        setActiveDetail((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }

      // Update aggregate counts locally
      setAggregateCounts((prev) => ({
        ...prev,
        new: nextStatus === "read" ? Math.max(0, prev.new - 1) : prev.new + 1,
        read: nextStatus === "read" ? prev.read + 1 : Math.max(0, prev.read - 1),
      }));

      showToast(`Submission marked as ${nextStatus.toUpperCase()}`, "success");
    } catch (_err) {
      showToast("Unable to update submission status", "error");
    }
  };

  // Open detail modal with on-demand retrieval for minimized responses
  const handleOpenDetail = async (sub: CmsFormSubmission) => {
    setActiveSubmission(sub);
    setActiveDetail(null);
    setDetailError(null);

    // If responses are already populated (e.g. frontend-only mode), show immediately
    if (sub.responses && Object.keys(sub.responses).length > 0) {
      setActiveDetail(sub);
      return;
    }

    // On-demand fetch from backend
    setDetailLoading(true);
    try {
      const res = await apiClient.get<any>(`/admin/form-submissions/${sub.id}`);
      const fullDetail = res?.data !== undefined ? res.data : res;
      setActiveDetail(fullDetail);
    } catch (err: any) {
      setDetailError(err?.message || "Failed to load complete response details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCloseDetail = () => {
    setActiveSubmission(null);
    setActiveDetail(null);
    setDetailLoading(false);
    setDetailError(null);
  };

  // Has any active filter
  const hasActiveFilters = Boolean(selectedFormKey || statusFilter !== "all" || search);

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
                fetchSubmissions(currentPage);
                fetchFormsAndCounts();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 bg-white hover:bg-zinc-50 border border-zinc-200 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
            <Link
              href={adminRoute("/pages")}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg shadow-sm transition-colors"
            >
              <FileText size={13} />
              <span>Pages CMS</span>
            </Link>
          </div>
        </div>

        {/* Aggregate Status Quick Filter Tabs */}
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              statusFilter === "all"
                ? "bg-zinc-900 text-white"
                : "bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50"
            }`}
          >
            All Submissions ({aggregateCounts.total})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("new")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              statusFilter === "new"
                ? "bg-amber-500 text-white font-semibold"
                : "bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            New / Unread ({aggregateCounts.new})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("read")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              statusFilter === "read"
                ? "bg-zinc-900 text-white"
                : "bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50"
            }`}
          >
            Read ({aggregateCounts.read})
          </button>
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
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search submitter name, email, or form..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
              />
            </div>

            {/* Filter by Form */}
            <div className="sm:col-span-4">
              <select
                value={selectedFormKey}
                onChange={(e) => setSelectedFormKey(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black bg-white"
              >
                <option value="">All CMS Forms ({formsList.length})</option>
                {formsList.map((f) => (
                  <option key={f.form_key} value={f.form_key}>
                    {f.form_title || f.form_key} ({f.count})
                  </option>
                ))}
              </select>
            </div>

            {/* Filter by Status */}
            <div className="sm:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black bg-white"
              >
                <option value="all">All Statuses ({aggregateCounts.total})</option>
                <option value="new">New (Unread) ({aggregateCounts.new})</option>
                <option value="read">Read ({aggregateCounts.read})</option>
              </select>
            </div>
          </div>

          {/* Active Filter Indicator Tag */}
          {hasActiveFilters && (
            <div className="flex items-center gap-2 pt-1 text-xs text-zinc-600 flex-wrap">
              <span className="font-semibold text-zinc-500">Active filters:</span>
              {selectedFormKey && (
                <span className="inline-flex items-center gap-1 bg-zinc-100 text-zinc-800 px-2 py-0.5 rounded-md text-[11px]">
                  Form: {selectedFormKey}
                  <button
                    type="button"
                    onClick={() => setSelectedFormKey("")}
                    className="hover:text-black ml-0.5 cursor-pointer"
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
                    className="hover:text-black ml-0.5 cursor-pointer"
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
                    className="hover:text-black ml-0.5 cursor-pointer"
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
                className="text-[11px] underline font-semibold text-zinc-500 hover:text-black ml-2 cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* API Error Banner with Retry */}
        {fetchError && !loading && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-3 text-rose-800 text-xs">
            <div className="flex items-center gap-2.5">
              <AlertCircle size={18} className="text-rose-600 shrink-0" />
              <div>
                <p className="font-semibold">{fetchError}</p>
                <p className="text-[11px] text-rose-600 mt-0.5">
                  Submissions could not be loaded from the server.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchSubmissions(currentPage)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors shrink-0 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Submissions Table */}
        <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-20 text-center text-zinc-400 space-y-2">
              <RefreshCw size={24} className="animate-spin mx-auto text-zinc-400" />
              <p className="text-xs">Loading form submissions...</p>
            </div>
          ) : submissions.length === 0 ? (
            <div className="py-20 text-center text-zinc-400 space-y-3 px-4">
              <Inbox size={40} className="mx-auto text-zinc-300" />
              {hasActiveFilters ? (
                <>
                  <h4 className="text-sm font-semibold text-zinc-800">No submissions found</h4>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    No customer responses matched the selected filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFormKey("");
                      setStatusFilter("all");
                      setSearch("");
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Clear Filters
                  </button>
                </>
              ) : (
                <>
                  <h4 className="text-sm font-semibold text-zinc-800">No form submissions yet</h4>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    Customer responses submitted through published CMS forms will appear here.
                  </p>
                  <div className="pt-2 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fetchSubmissions(1)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      <span>Refresh</span>
                    </button>
                    <Link
                      href={adminRoute("/pages")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg transition-colors"
                    >
                      <FileText size={12} />
                      <span>View CMS Pages</span>
                    </Link>
                  </div>
                </>
              )}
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
                  {submissions.map((sub) => {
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

                    const pageTitle =
                      sub.page?.title || sub.page_title || (sub.page_id ? `Page #${sub.page_id}` : "—");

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
                          {sub.page_id ? (
                            <Link
                              href={adminRoute(`/pages/${sub.page_id}`)}
                              className="text-zinc-800 hover:text-black hover:underline truncate max-w-[180px] block"
                            >
                              {pageTitle}
                            </Link>
                          ) : (
                            <span className="text-zinc-400 italic">Unassigned</span>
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

                        {/* Status (Clickable Quick Toggle) */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(sub)}
                            title={`Click to mark as ${isNew ? "Read" : "New"}`}
                            className="group inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isNew ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 group-hover:bg-amber-200 transition-colors">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                                NEW
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-600 group-hover:bg-zinc-200 transition-colors">
                                Read
                              </span>
                            )}
                          </button>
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

          {/* Server-Side Pagination Footer */}
          {!loading && submissions.length > 0 && (
            <div className="p-4 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500 flex-wrap gap-2">
              <div>
                Showing {fromCount}–{toCount} of {totalCount} submissions
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  className="p-1.5 border border-zinc-200 rounded-lg hover:bg-zinc-50 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
                  title="Previous Page"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="px-2 text-zinc-700 font-medium">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  className="p-1.5 border border-zinc-200 rounded-lg hover:bg-zinc-50 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
                  title="Next Page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════
         * RESPONSE DETAIL MODAL (Data Minimization: Full Q&A Loaded On-Demand)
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
                  onClick={handleCloseDetail}
                  className="p-1.5 text-zinc-400 hover:text-zinc-700 rounded-lg hover:bg-zinc-100 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Submitter Summary Bar (Data minimization: IP address and User Agent omitted) */}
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
                    Page
                  </span>
                  <span className="text-zinc-700 block truncate">
                    {activeSubmission.page?.title ||
                      activeSubmission.page_title ||
                      (activeSubmission.page_id ? `Page #${activeSubmission.page_id}` : "—")}
                  </span>
                </div>
              </div>

              {/* Modal Body: Loading / Error / Q&A responses */}
              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
                {detailLoading ? (
                  <div className="py-12 text-center text-zinc-400 space-y-2">
                    <RefreshCw size={22} className="animate-spin mx-auto text-zinc-400" />
                    <p className="text-xs">Loading response details...</p>
                  </div>
                ) : detailError ? (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle size={16} className="text-rose-600 shrink-0" />
                      <span>{detailError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(activeSubmission)}
                      className="px-2.5 py-1 bg-rose-600 text-white rounded text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 pb-1 border-b border-zinc-100">
                      Submitted Answers (
                      {Object.keys(activeDetail?.responses || activeSubmission.responses || {}).length})
                    </div>

                    {Object.keys(activeDetail?.responses || activeSubmission.responses || {}).length ===
                    0 ? (
                      <div className="py-8 text-center text-zinc-400 text-xs italic">
                        No answers were recorded in this submission.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {Object.entries(
                          activeDetail?.responses || activeSubmission.responses || {}
                        ).map(([fieldId, rawAnswer], idx) => {
                          const questionLabel =
                            activeDetail?.field_labels?.[fieldId] ||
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

                              {/* Answer Rendered As Escaped Plain Text */}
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
                                    {rawAnswer !== null &&
                                    rawAnswer !== undefined &&
                                    String(rawAnswer).trim() !== "" ? (
                                      String(rawAnswer)
                                    ) : (
                                      <span className="text-zinc-400 italic">
                                        No answer provided
                                      </span>
                                    )}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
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
                    {activeSubmission.status === "new"
                      ? "Mark as Read"
                      : "Mark as New (Unread)"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCloseDetail}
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
