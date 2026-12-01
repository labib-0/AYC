"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { adminRoute } from "@/config/site-urls";
import { 
  rbacService, 
  RbacRole, 
  CreateRoleInput, 
  UpdateRoleInput 
} from "@/services/admin/rbac.service";
import {
  RolesHeader,
  RolesToolbar,
  RolesTable,
  RoleFormModal,
  RolePermissionsModal,
  RoleDetailModal,
  RoleDeleteDialog,
} from "@/components/admin/roles";
import { AdminPagination } from "@/components/admin/common";
import { DEFAULT_ADMIN_PAGE_SIZE, AdminPageSize } from "@/types/admin-listing";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";

function RolesContent() {
  const [roles, setRoles] = useState<RbacRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Pagination & Page Size (Default: 5)
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState<AdminPageSize>(DEFAULT_ADMIN_PAGE_SIZE);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RbacRole | null>(null);

  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);
  const [configuringRole, setConfiguringRole] = useState<RbacRole | null>(null);

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailRole, setDetailRole] = useState<RbacRole | null>(null);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deletingRole, setDeletingRole] = useState<RbacRole | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error") => {
    setToasts((prev) => [...prev, { id: Date.now().toString(), message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadRoles = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const data = await rbacService.getRoles(true);
      setRoles(data);
    } catch (err: any) {
      showToast(err?.message || "Failed to load roles.", "error");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadRoles(true);
    showToast("RBAC roles refreshed.", "success");
  };

  // Filtered roles
  const filteredRoles = useMemo(() => {
    return roles.filter((role) => {
      if (typeFilter === "system" && !role.is_system) return false;
      if (typeFilter === "custom" && role.is_system) return false;
      if (statusFilter === "active" && !role.is_active) return false;
      if (statusFilter === "inactive" && role.is_active) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = role.name.toLowerCase().includes(q);
        const matchesSlug = role.slug.toLowerCase().includes(q);
        const matchesDesc = Boolean(role.description && role.description.toLowerCase().includes(q));
        return matchesName || matchesSlug || matchesDesc;
      }
      return true;
    });
  }, [roles, typeFilter, statusFilter, searchQuery]);

  // Reset to page 1 when search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, typeFilter, statusFilter]);

  const isAll = perPage === "all";
  const numericPerPage = isAll ? Math.max(1, filteredRoles.length) : Number(perPage) || 5;
  const totalPages = isAll ? 1 : Math.max(1, Math.ceil(filteredRoles.length / numericPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedRoles = useMemo(() => {
    if (isAll) return filteredRoles;
    const start = (currentPage - 1) * numericPerPage;
    return filteredRoles.slice(start, start + numericPerPage);
  }, [filteredRoles, currentPage, numericPerPage, isAll]);

  // Statistics
  const stats = useMemo(() => {
    const total = roles.length;
    const system = roles.filter((r) => r.is_system).length;
    const custom = roles.filter((r) => !r.is_system).length;
    const active = roles.filter((r) => r.is_active).length;
    return { total, system, custom, active };
  }, [roles]);

  // Actions
  const handleOpenCreate = () => {
    setEditingRole(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (role: RbacRole) => {
    setEditingRole(role);
    setIsFormModalOpen(true);
  };

  const handleOpenManagePermissions = (role: RbacRole) => {
    setConfiguringRole(role);
    setIsPermissionsModalOpen(true);
  };

  const handleOpenViewDetails = (role: RbacRole) => {
    setDetailRole(role);
    setIsDetailModalOpen(true);
  };

  const handleOpenDelete = (role: RbacRole) => {
    setDeletingRole(role);
    setIsDeleteDialogOpen(true);
  };

  const handleSaveRole = async (data: CreateRoleInput | UpdateRoleInput) => {
    if (editingRole) {
      await rbacService.updateRole(editingRole.id, data as UpdateRoleInput);
      showToast(`Role '${data.name || editingRole.name}' updated successfully.`, "success");
    } else {
      await rbacService.createRole(data as CreateRoleInput);
      showToast(`Custom role '${data.name}' created successfully.`, "success");
    }
    await loadRoles(true);
  };

  const handleSavePermissions = async (roleId: number | string, permissionSlugs: string[]) => {
    await rbacService.syncRolePermissions(roleId, permissionSlugs);
    showToast(`Role permissions updated successfully (${permissionSlugs.length} permissions).`, "success");
    await loadRoles(true);
  };

  const handleConfirmDelete = async (roleId: number | string) => {
    await rbacService.deleteRole(roleId);
    showToast("Role deleted successfully.", "success");
    await loadRoles(true);
  };

  return (
    <div className="space-y-6 w-full max-w-full pb-16">
      {/* Header */}
      <RolesHeader
        stats={stats}
        onCreateRole={handleOpenCreate}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Roles & Permissions Integrated Sub-Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border/80 pb-3 overflow-x-auto no-scrollbar">
        <Link
          href={adminRoute("/roles")}
          className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-foreground text-background shadow-xs"
          id="tab-subnav-roles"
        >
          RBAC Roles ({roles.length})
        </Link>
        <Link
          href={adminRoute("/permissions")}
          className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
          id="tab-subnav-permissions"
        >
          Permissions Matrix
        </Link>
      </div>

      {/* Toolbar */}
      <RolesToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        totalResults={filteredRoles.length}
        perPage={perPage}
        onPerPageChange={(newSize) => {
          setPerPage(newSize);
          setCurrentPage(1);
        }}
      />

      {/* Roles Table */}
      {loading ? (
        <div className="rounded-xl border border-border/80 bg-card p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <span className="text-xs font-mono">Loading RBAC roles...</span>
        </div>
      ) : (
        <>
          <RolesTable
            roles={paginatedRoles}
            onEdit={handleOpenEdit}
            onManagePermissions={handleOpenManagePermissions}
            onViewDetails={handleOpenViewDetails}
            onDelete={handleOpenDelete}
          />
          <AdminPagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredRoles.length}
            perPage={perPage}
            onPageChange={setCurrentPage}
            onPerPageChange={(newSize) => {
              setPerPage(newSize);
              setCurrentPage(1);
            }}
            itemName="roles"
            idPrefix="roles-pagination"
          />
        </>
      )}

      {/* Modals */}
      <RoleFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        role={editingRole}
        onSave={handleSaveRole}
      />

      <RolePermissionsModal
        isOpen={isPermissionsModalOpen}
        onClose={() => setIsPermissionsModalOpen(false)}
        role={configuringRole}
        onSavePermissions={handleSavePermissions}
      />

      <RoleDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        role={detailRole}
        onManagePermissions={handleOpenManagePermissions}
      />

      <RoleDeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        role={deletingRole}
        onConfirmDelete={handleConfirmDelete}
      />

      {/* Toast notifications */}
      <ProductToast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function RolesPage() {
  return (
    <AdminPageGate permission="role.view" moduleName="Roles & Permissions">
      <RolesContent />
    </AdminPageGate>
  );
}
