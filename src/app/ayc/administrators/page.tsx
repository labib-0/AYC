"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { 
  adminUserService, 
  AdminUserRecord, 
  CreateAdminUserInput, 
  UpdateAdminUserInput 
} from "@/services/admin/admin-user.service";
import { rbacService, RbacRole } from "@/services/admin/rbac.service";
import {
  AdminHeader,
  AdminToolbar,
  AdminTable,
  AdminFormModal,
  AdminPermissionsModal,
  AdminResetPasswordModal,
  AdminDeleteDialog,
  AdminRoleAssignModal,
  AdminImpersonateDialog,
} from "@/components/admin/administrators";
import { AdminPagination } from "@/components/admin/common";
import { DEFAULT_ADMIN_PAGE_SIZE, AdminPageSize } from "@/types/admin-listing";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";

function AdministratorsContent() {
  const { adminUser: currentUser, isSuperAdmin: isCurrentUserSuperAdmin } = useAdminAuth();

  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [availableRoles, setAvailableRoles] = useState<RbacRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [togglingId, setTogglingId] = useState<string | number | null>(null);

  // Pagination & Page Size (Default: 5)
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState<AdminPageSize>(DEFAULT_ADMIN_PAGE_SIZE);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminUserRecord | null>(null);

  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);
  const [inspectingAdmin, setInspectingAdmin] = useState<AdminUserRecord | null>(null);

  const [isRoleAssignModalOpen, setIsRoleAssignModalOpen] = useState(false);
  const [roleAssignAdmin, setRoleAssignAdmin] = useState<AdminUserRecord | null>(null);

  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [resetPasswordAdmin, setResetPasswordAdmin] = useState<AdminUserRecord | null>(null);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deletingAdmin, setDeletingAdmin] = useState<AdminUserRecord | null>(null);

  const [isImpersonateDialogOpen, setIsImpersonateDialogOpen] = useState(false);
  const [impersonateAdmin, setImpersonateAdmin] = useState<AdminUserRecord | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error") => {
    setToasts((prev) => [...prev, { id: Date.now().toString(), message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const [adminList, rolesList] = await Promise.all([
        adminUserService.getAdministrators(),
        rbacService.getRoles(true),
      ]);
      setAdmins(adminList);
      setAvailableRoles(rolesList);
    } catch (err: any) {
      showToast(err?.message || "Failed to load administrators directory.", "error");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadData(true);
    showToast("Administrator accounts refreshed.", "success");
  };

  // Filtered List
  const filteredAdmins = useMemo(() => {
    return admins.filter((a) => {
      if (statusFilter !== "ALL" && a.status !== statusFilter) {
        return false;
      }
      if (roleFilter !== "ALL") {
        if (!a.roles || !a.roles.some((r) => r.slug === roleFilter)) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = a.name.toLowerCase().includes(q);
        const matchesEmail = a.email.toLowerCase().includes(q);
        const matchesPhone = Boolean(a.phone && a.phone.toLowerCase().includes(q));
        return matchesName || matchesEmail || matchesPhone;
      }
      return true;
    });
  }, [admins, statusFilter, roleFilter, searchQuery]);

  // Reset to page 1 when search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, roleFilter]);

  const isAll = perPage === "all";
  const numericPerPage = isAll ? Math.max(1, filteredAdmins.length) : Number(perPage) || 5;
  const totalPages = isAll ? 1 : Math.max(1, Math.ceil(filteredAdmins.length / numericPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedAdmins = useMemo(() => {
    if (isAll) return filteredAdmins;
    const start = (currentPage - 1) * numericPerPage;
    return filteredAdmins.slice(start, start + numericPerPage);
  }, [filteredAdmins, currentPage, numericPerPage, isAll]);

  // Statistics
  const stats = useMemo(() => {
    const total = admins.length;
    const active = admins.filter((a) => a.status === "active").length;
    const inactive = admins.filter((a) => a.status === "inactive").length;
    const superAdmins = admins.filter((a) => a.is_super_admin).length;
    return { total, active, inactive, superAdmins };
  }, [admins]);

  // Actions
  const handleOpenCreate = () => {
    setEditingAdmin(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (admin: AdminUserRecord) => {
    setEditingAdmin(admin);
    setIsFormModalOpen(true);
  };

  const handleOpenAssignRoles = (admin: AdminUserRecord) => {
    setRoleAssignAdmin(admin);
    setIsRoleAssignModalOpen(true);
  };

  const handleOpenInspectPermissions = (admin: AdminUserRecord) => {
    setInspectingAdmin(admin);
    setIsPermissionsModalOpen(true);
  };

  const handleOpenResetPassword = (admin: AdminUserRecord) => {
    setResetPasswordAdmin(admin);
    setIsResetPasswordModalOpen(true);
  };

  const handleOpenDelete = (admin: AdminUserRecord) => {
    setDeletingAdmin(admin);
    setIsDeleteDialogOpen(true);
  };

  const handleOpenImpersonate = (admin: AdminUserRecord) => {
    setImpersonateAdmin(admin);
    setIsImpersonateDialogOpen(true);
  };

  const handleSaveAdmin = async (payload: CreateAdminUserInput | UpdateAdminUserInput) => {
    if (editingAdmin) {
      await adminUserService.updateAdminUser(editingAdmin.id, payload as UpdateAdminUserInput);
      showToast(`Administrator '${payload.name || editingAdmin.name}' updated successfully.`, "success");
    } else {
      await adminUserService.createAdminUser(payload as CreateAdminUserInput);
      showToast(`Administrator '${payload.name}' created successfully.`, "success");
    }
    await loadData(true);
  };

  const handleSaveRoleAssignments = async (adminId: number | string, roleSlugs: string[]) => {
    await adminUserService.updateAdminUser(adminId, { role_slugs: roleSlugs });
    showToast("Role assignments updated successfully.", "success");
    await loadData(true);
  };

  const handleToggleStatus = async (admin: AdminUserRecord) => {
    setTogglingId(admin.id);
    const nextStatus = admin.status === "active" ? "inactive" : "active";
    try {
      await adminUserService.toggleStatus(admin.id, nextStatus);
      showToast(`Administrator '${admin.name}' ${nextStatus} successfully.`, "success");
      await loadData(true);
    } catch (err: any) {
      showToast(err?.message || "Failed to update account status.", "error");
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmSetPassword = async (
    adminId: number | string,
    payload: {
      password: string;
      password_confirmation: string;
      force_password_change?: boolean;
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => {
    await adminUserService.setPassword(adminId, payload);
    showToast("Password updated successfully. Active sessions revoked.", "success");
    await loadData(true);
  };

  const handleConfirmSendResetLink = async (
    adminId: number | string,
    payload: {
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => {
    await adminUserService.sendResetLink(adminId, payload);
    showToast("Password reset link dispatched successfully.", "success");
    await loadData(true);
  };

  const handleResendInvitation = async (admin: AdminUserRecord) => {
    try {
      await adminUserService.resendInvitation(admin.id);
      showToast(`Onboarding invitation resent to ${admin.email}.`, "success");
      await loadData(true);
    } catch (err: any) {
      showToast(err?.message || "Failed to resend onboarding invitation.", "error");
    }
  };

  const handleConfirmDelete = async (adminId: number | string) => {
    await adminUserService.deleteAdminUser(adminId);
    showToast("Administrator account removed successfully.", "success");
    await loadData(true);
  };

  return (
    <div className="space-y-6 w-full max-w-full pb-16">
      {/* Header with stats */}
      <AdminHeader
        stats={stats}
        onAddAdmin={handleOpenCreate}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Toolbar / Search / Filter */}
      <AdminToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        roleFilter={roleFilter}
        onRoleFilterChange={setRoleFilter}
        availableRoles={availableRoles}
        totalResults={filteredAdmins.length}
        perPage={perPage}
        onPerPageChange={(newSize) => {
          setPerPage(newSize);
          setCurrentPage(1);
        }}
      />

      {/* Administrators Table */}
      {loading ? (
        <div className="rounded-xl border border-border/80 bg-card p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <span className="text-xs font-mono">Loading administrator accounts...</span>
        </div>
      ) : (
        <>
          <AdminTable
            admins={paginatedAdmins}
            currentUserId={currentUser?.id}
            isCurrentUserSuperAdmin={isCurrentUserSuperAdmin}
            onEdit={handleOpenEdit}
            onAssignRoles={handleOpenAssignRoles}
            onInspectPermissions={handleOpenInspectPermissions}
            onResetPassword={handleOpenResetPassword}
            onResendInvitation={handleResendInvitation}
            onImpersonate={handleOpenImpersonate}
            onToggleStatus={handleToggleStatus}
            onDelete={handleOpenDelete}
            togglingId={togglingId}
          />
          <AdminPagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredAdmins.length}
            perPage={perPage}
            onPageChange={setCurrentPage}
            onPerPageChange={(newSize) => {
              setPerPage(newSize);
              setCurrentPage(1);
            }}
            itemName="administrator accounts"
            idPrefix="admin-users-pagination"
          />
        </>
      )}

      {/* Modals */}
      <AdminFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        admin={editingAdmin}
        availableRoles={availableRoles}
        currentUserId={currentUser?.id}
        isCurrentUserSuperAdmin={isCurrentUserSuperAdmin}
        onSave={handleSaveAdmin}
      />

      <AdminRoleAssignModal
        isOpen={isRoleAssignModalOpen}
        onClose={() => setIsRoleAssignModalOpen(false)}
        admin={roleAssignAdmin}
        availableRoles={availableRoles}
        onSaveRoles={handleSaveRoleAssignments}
      />

      <AdminPermissionsModal
        isOpen={isPermissionsModalOpen}
        onClose={() => setIsPermissionsModalOpen(false)}
        admin={inspectingAdmin}
      />

      <AdminResetPasswordModal
        isOpen={isResetPasswordModalOpen}
        onClose={() => setIsResetPasswordModalOpen(false)}
        accountType="admin"
        admin={resetPasswordAdmin}
        onSetPassword={handleConfirmSetPassword}
        onSendResetLink={handleConfirmSendResetLink}
        onResendInvitation={resetPasswordAdmin ? () => handleResendInvitation(resetPasswordAdmin) : undefined}
      />

      <AdminDeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        admin={deletingAdmin}
        onConfirmDelete={handleConfirmDelete}
      />

      <AdminImpersonateDialog
        isOpen={isImpersonateDialogOpen}
        onClose={() => setIsImpersonateDialogOpen(false)}
        admin={impersonateAdmin}
        onSuccess={() => {
          showToast("Successfully switched into administrator context.", "success");
        }}
      />

      {/* Toast notifications */}
      <ProductToast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function AdministratorsPage() {
  return (
    <AdminPageGate permission="admin.view" moduleName="Administrator Accounts">
      <AdministratorsContent />
    </AdminPageGate>
  );
}
