"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { 
  adminCouponService, 
  CouponAdminBindingRecord 
} from "@/services/admin/coupon.service";
import { 
  Plus, 
  Search, 
  RefreshCw, 
  Trash2, 
  Tag, 
  UserCheck, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Loader2,
  Crown,
  Shield,
  AlertCircle
} from "lucide-react";
import CouponBindModal from "./CouponBindModal";

export interface CouponAdminBindingsSectionProps {
  showToast: (message: string, type: "success" | "error") => void;
}

export default function CouponAdminBindingsSection({
  showToast,
}: CouponAdminBindingsSectionProps) {
  const [bindings, setBindings] = useState<CouponAdminBindingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isBindModalOpen, setIsBindModalOpen] = useState(false);

  // Unbinding and Owner transition state
  const [unbindingId, setUnbindingId] = useState<number | null>(null);
  const [confirmUnbindId, setConfirmUnbindId] = useState<number | null>(null);
  const [settingOwnerId, setSettingOwnerId] = useState<number | null>(null);

  const loadBindings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminCouponService.getBindings();
      setBindings(data);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Failed to load coupon bindings.";
      setLoadError(msg);
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadBindings();
  }, [loadBindings]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const data = await adminCouponService.getBindings();
      setBindings(data);
      setLoadError(null);
      showToast("Coupon bindings refreshed.", "success");
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Failed to refresh bindings.";
      setLoadError(msg);
      showToast(msg, "error");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSetCommissionOwner = async (couponId: number, adminUserId: number | null, bindingId: number) => {
    setSettingOwnerId(bindingId);
    try {
      await adminCouponService.setCommissionOwner(couponId, adminUserId);
      showToast(
        adminUserId ? "Commission owner updated successfully." : "Commission owner cleared successfully.",
        "success"
      );
      await loadBindings();
    } catch (err: unknown) {
      showToast((err as Error)?.message || "Failed to update commission owner.", "error");
    } finally {
      setSettingOwnerId(null);
    }
  };

  const handleUnbind = async (binding: CouponAdminBindingRecord) => {
    const isOwner = Boolean(
      binding.is_commission_owner ||
      (binding.coupon && Number(binding.coupon.commission_owner_user_id) === Number(binding.admin_user_id))
    );

    if (isOwner) {
      showToast(
        "Cannot unbind administrator because they are the designated Commission Owner. Please reassign or clear the Commission Owner first.",
        "error"
      );
      setConfirmUnbindId(null);
      return;
    }

    setUnbindingId(binding.id);
    try {
      await adminCouponService.unbindAdmin(binding.id);
      setBindings((prev) => prev.filter((b) => b.id !== binding.id));
      setConfirmUnbindId(null);
      showToast("Administrator unbound from coupon successfully.", "success");
    } catch (err: unknown) {
      showToast((err as Error)?.message || "Failed to unbind coupon.", "error");
    } finally {
      setUnbindingId(null);
    }
  };

  // Filter bindings by search query
  const filteredBindings = useMemo(() => {
    if (!search.trim()) return bindings;
    const q = search.toLowerCase().trim();
    return bindings.filter((b) => {
      const couponCode = b.coupon?.code?.toLowerCase() || "";
      const adminName = (b.adminUser?.name || b.admin_user?.name || "").toLowerCase();
      const adminEmail = (b.adminUser?.email || b.admin_user?.email || "").toLowerCase();
      return couponCode.includes(q) || adminName.includes(q) || adminEmail.includes(q);
    });
  }, [bindings, search]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-4">
      {/* Error State Banner with Retry */}
      {loadError && (
        <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium min-w-0">
            <AlertCircle size={16} className="shrink-0" />
            <span className="truncate">{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadBindings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/20 hover:bg-destructive/30 text-destructive text-xs font-semibold cursor-pointer transition-colors shrink-0"
            id="btn-retry-bindings"
          >
            <RefreshCw size={12} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Section Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-card border border-border rounded-xl shadow-2xs min-w-0 w-full">
        <div className="relative w-full sm:max-w-sm min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by admin name, email or coupon code..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary font-sans"
            id="input-search-bindings"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsBindModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] text-xs font-bold uppercase tracking-wider rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
            id="btn-open-bind-modal"
          >
            <Plus size={14} />
            <span>Bind Coupon</span>
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 min-h-[36px] min-w-[36px] rounded-lg border border-border bg-card hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer inline-flex items-center justify-center disabled:opacity-50"
            title="Refresh bindings"
          >
            <RefreshCw size={14} className={isRefreshing ? "animate-spin text-primary" : ""} />
          </button>
        </div>
      </div>

      {/* Bindings Table & Mobile Cards */}
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-2xs min-w-0 w-full">
        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto subtle-scrollbar w-full min-w-0">
          <table className="w-full text-left border-collapse text-xs min-w-[640px]">
            <thead>
              <tr className="border-b border-border/80 bg-secondary/30 text-muted-foreground font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-2.5 px-4">Administrator</th>
                <th className="py-2.5 px-4">Coupon</th>
                <th className="py-2.5 px-4">Ownership Status</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Bound At</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin text-primary" />
                      <span>Loading coupon bindings...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredBindings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <div className="max-w-sm mx-auto flex flex-col items-center">
                      <div className="p-3 rounded-2xl bg-secondary/50 text-muted-foreground mb-2">
                        <Tag size={24} />
                      </div>
                      <p className="font-semibold text-foreground text-xs">No Coupon Bindings Found</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {search ? "No bindings match your search query." : "Bind a coupon to an administrator to grant scoped sales attribution."}
                      </p>
                      {!search && (
                        <button
                          type="button"
                          onClick={() => setIsBindModalOpen(true)}
                          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-medium text-xs hover:opacity-90 transition-opacity"
                        >
                          <Plus size={13} />
                          <span>Create First Binding</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredBindings.map((binding) => {
                  const admin = binding.adminUser || binding.admin_user;
                  const coupon = binding.coupon;
                  const isUnbinding = unbindingId === binding.id;
                  const isConfirming = confirmUnbindId === binding.id;
                  const isSettingOwner = settingOwnerId === binding.id;

                  const isOwner = Boolean(
                    binding.is_commission_owner ||
                    (coupon && Number(coupon.commission_owner_user_id) === Number(binding.admin_user_id))
                  );

                  // Determine coupon status badge
                  const isActive = coupon?.is_active ?? true;
                  const isExpired = coupon?.expires_at ? new Date(coupon.expires_at) < new Date() : false;

                  return (
                    <tr 
                      key={binding.id}
                      className="hover:bg-secondary/20 transition-colors group"
                    >
                      {/* Admin Column */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
                            <UserCheck size={14} />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-foreground truncate">
                              {admin?.name || `Admin #${binding.admin_user_id}`}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {admin?.email || "—"}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Coupon Column */}
                      <td className="py-3 px-4">
                        {coupon ? (
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-foreground">
                              {coupon.code}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary text-secondary-foreground font-medium">
                              {coupon.discount_type === "percentage" 
                                ? `${coupon.discount_value}% OFF`
                                : `$${Number(coupon.discount_value).toFixed(2)} OFF`}
                            </span>
                            {coupon.min_spend && (
                              <span className="text-[10px] text-muted-foreground hidden sm:inline">
                                (min: ${coupon.min_spend})
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground font-mono">
                            Coupon #{binding.coupon_id}
                          </span>
                        )}
                      </td>

                      {/* Ownership Status Column */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {isOwner ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                              <Crown size={11} className="shrink-0" />
                              <span>Commission Owner</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-secondary text-muted-foreground border border-border/60">
                              <Shield size={10} className="shrink-0" />
                              <span>Bound Admin</span>
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleSetCommissionOwner(binding.coupon_id, isOwner ? null : binding.admin_user_id, binding.id)}
                            disabled={isSettingOwner}
                            className="text-[10px] font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
                            title={isOwner ? "Clear commission ownership from this administrator" : "Designate this administrator as authoritative commission owner"}
                          >
                            {isSettingOwner ? (
                              <Loader2 size={10} className="animate-spin inline" />
                            ) : isOwner ? (
                              "Clear Owner"
                            ) : (
                              "Make Owner"
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Status Column */}
                      <td className="py-3 px-4">
                        {isExpired ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                            <Clock size={11} />
                            <span>Expired</span>
                          </span>
                        ) : isActive ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            <CheckCircle2 size={11} />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border border-zinc-500/20">
                            <XCircle size={11} />
                            <span>Inactive</span>
                          </span>
                        )}
                      </td>

                      {/* Bound At Column */}
                      <td className="py-3 px-4 text-muted-foreground">
                        {formatDate(binding.created_at)}
                      </td>

                      {/* Actions Column */}
                      <td className="py-3 px-4 text-right">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <span className="text-[10px] text-destructive font-medium hidden sm:inline">Confirm?</span>
                            <button
                              type="button"
                              onClick={() => handleUnbind(binding)}
                              disabled={isUnbinding}
                              className="px-2.5 py-1.5 min-h-[36px] text-[11px] font-bold rounded-md bg-destructive text-destructive-foreground hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center cursor-pointer"
                              id={`btn-confirm-unbind-${binding.id}`}
                            >
                              {isUnbinding ? <Loader2 size={12} className="animate-spin" /> : "Unbind"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmUnbindId(null)}
                              disabled={isUnbinding}
                              className="px-2.5 py-1.5 min-h-[36px] text-[11px] rounded-md border border-border text-muted-foreground hover:bg-secondary transition-colors inline-flex items-center justify-center cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (isOwner) {
                                showToast(
                                  "Cannot unbind administrator because they are the designated Commission Owner. Please reassign or clear the Commission Owner first.",
                                  "error"
                                );
                                return;
                              }
                              setConfirmUnbindId(binding.id);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 border border-transparent hover:border-destructive/20 transition-all cursor-pointer"
                            title={isOwner ? "Cannot unbind Commission Owner directly" : "Unbind administrator from this coupon"}
                            id={`btn-unbind-${binding.id}`}
                          >
                            <Trash2 size={13} />
                            <span className="hidden sm:inline">Unbind</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Card View */}
        {loading ? (
          <div className="md:hidden p-4 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 bg-secondary/50 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filteredBindings.length === 0 ? (
          <div className="md:hidden p-8 text-center">
            <div className="p-3 rounded-2xl bg-secondary/50 text-muted-foreground mb-2 inline-block">
              <Tag size={24} />
            </div>
            <p className="font-semibold text-foreground text-xs">No Coupon Bindings Found</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {search ? "No bindings match your search query." : "Bind a coupon to an administrator to grant scoped sales attribution."}
            </p>
            {!search && (
              <button
                type="button"
                onClick={() => setIsBindModalOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-medium text-xs hover:opacity-90 transition-opacity"
              >
                <Plus size={13} />
                <span>Create First Binding</span>
              </button>
            )}
          </div>
        ) : (
          <div className="md:hidden divide-y divide-border/60" data-testid="coupon-bindings-mobile-cards">
            {filteredBindings.map((binding) => {
              const admin = binding.adminUser || binding.admin_user;
              const coupon = binding.coupon;
              const isUnbinding = unbindingId === binding.id;
              const isConfirming = confirmUnbindId === binding.id;
              const isSettingOwner = settingOwnerId === binding.id;
              const isActive = coupon?.is_active ?? true;
              const isExpired = coupon?.expires_at ? new Date(coupon.expires_at) < new Date() : false;

              const isOwner = Boolean(
                binding.is_commission_owner ||
                (coupon && Number(coupon.commission_owner_user_id) === Number(binding.admin_user_id))
              );

              return (
                <div key={binding.id} className="p-4 space-y-3" data-testid={`binding-card-${binding.id}`}>
                  {/* Header: Admin Info & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
                        <UserCheck size={14} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-foreground text-xs truncate">
                          {admin?.name || `Admin #${binding.admin_user_id}`}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate font-mono">
                          {admin?.email || "—"}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isExpired ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                          <Clock size={11} />
                          <span>Expired</span>
                        </span>
                      ) : isActive ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          <CheckCircle2 size={11} />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border border-zinc-500/20">
                          <XCircle size={11} />
                          <span>Inactive</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Ownership & Coupon Info Box */}
                  <div className="p-2.5 rounded-xl bg-secondary/30 border border-border/60 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-foreground truncate">
                          {coupon?.code || `Coupon #${binding.coupon_id}`}
                        </span>
                        {coupon && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary text-secondary-foreground font-medium shrink-0">
                            {coupon.discount_type === "percentage"
                              ? `${coupon.discount_value}% OFF`
                              : `$${Number(coupon.discount_value).toFixed(2)} OFF`}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                        {formatDate(binding.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-border/40 text-[11px]">
                      <div>
                        {isOwner ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                            <Crown size={10} />
                            <span>Commission Owner</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-secondary text-muted-foreground border border-border/60">
                            Bound Admin
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSetCommissionOwner(binding.coupon_id, isOwner ? null : binding.admin_user_id, binding.id)}
                        disabled={isSettingOwner}
                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {isSettingOwner ? "Updating..." : isOwner ? "Clear Owner" : "Make Owner"}
                      </button>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/40">
                    {isConfirming ? (
                      <div className="inline-flex items-center gap-2 w-full justify-end">
                        <span className="text-[11px] text-destructive font-semibold">Confirm removal?</span>
                        <button
                          type="button"
                          onClick={() => handleUnbind(binding)}
                          disabled={isUnbinding}
                          className="px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg bg-destructive text-destructive-foreground hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center cursor-pointer"
                          id={`btn-confirm-unbind-mobile-${binding.id}`}
                        >
                          {isUnbinding ? <Loader2 size={12} className="animate-spin" /> : "Unbind"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUnbindId(null)}
                          disabled={isUnbinding}
                          className="px-3 py-1.5 min-h-[36px] text-xs rounded-lg border border-border text-muted-foreground hover:bg-secondary transition-colors inline-flex items-center justify-center cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (isOwner) {
                            showToast(
                              "Cannot unbind administrator because they are the designated Commission Owner. Please reassign or clear the Commission Owner first.",
                              "error"
                            );
                            return;
                          }
                          setConfirmUnbindId(binding.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 border border-border/60 hover:border-destructive/20 transition-all cursor-pointer"
                        id={`btn-unbind-mobile-${binding.id}`}
                      >
                        <Trash2 size={13} />
                        <span>Unbind Administrator</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bind Modal */}
      <CouponBindModal
        isOpen={isBindModalOpen}
        onClose={() => setIsBindModalOpen(false)}
        onBindSuccess={loadBindings}
        showToast={showToast}
      />
    </div>
  );
}
