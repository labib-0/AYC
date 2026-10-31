"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Edit2, Trash2, Power, ExternalLink, Tag, MoreHorizontal, ArrowUpDown } from "lucide-react";
import { BrandModel } from "@/services/brand.service";
import { getBrandLogoUrl } from "@/lib/brand-logos";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { TableDragHandle, TableMoveControls } from "@/components/admin/ordered-list";

interface BrandRowProps {
  brand: BrandModel;
  onEdit: (brand: BrandModel) => void;
  onToggleStatus: (brand: BrandModel) => void;
  onDelete: (brand: BrandModel) => void;
  onSort?: (brand: BrandModel, currentPosition: number) => void;
  position?: number;
  globalIndex?: number;
  localIndex?: number;
  hasDuplicateSortOrders?: boolean;
  showReorderControls?: boolean;
  isReorderDisabled?: boolean;
  disabledReason?: string;
  onPointerDown?: (e: React.PointerEvent, globalIndex: number, localIndex: number) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  isFirst?: boolean;
  isLast?: boolean;
  rowVisualClass?: string;
}

export default function BrandRow({
  brand,
  onEdit,
  onToggleStatus,
  onDelete,
  onSort,
  position,
  globalIndex = 0,
  localIndex = 0,
  hasDuplicateSortOrders = false,
  showReorderControls = false,
  isReorderDisabled = false,
  disabledReason = "Reordering is disabled while search or filters are active.",
  onPointerDown,
  onMoveUp,
  onMoveDown,
  isFirst = false,
  isLast = false,
  rowVisualClass = "",
}: BrandRowProps) {
  const { can } = useAdminAuth();
  const [imgError, setImgError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const canReorder = can("brand.edit") || can("brand.manage") || can("brand.reorder");

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current || typeof window === "undefined") return;
    const triggerRect = buttonRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (triggerRect.bottom < 0 || triggerRect.top > viewportHeight) {
      setMenuOpen(false);
      return;
    }

    const GAP = 4;
    const PADDING = 8;
    const MENU_WIDTH = 180;
    const menuEl = menuRef.current;
    const estimatedHeight = menuEl && menuEl.offsetHeight > 0 ? menuEl.offsetHeight : 160;

    const spaceBelow = viewportHeight - triggerRect.bottom - GAP - PADDING;
    const spaceAbove = triggerRect.top - GAP - PADDING;

    const shouldOpenUp = spaceBelow < Math.min(estimatedHeight, 160) && spaceAbove > spaceBelow;

    let top: number | undefined;
    let bottom: number | undefined;

    if (shouldOpenUp) {
      bottom = Math.round(viewportHeight - triggerRect.top + GAP);
    } else {
      top = Math.round(triggerRect.bottom + GAP);
    }

    let right: number | undefined = Math.round(viewportWidth - triggerRect.right);
    let left: number | undefined;

    if (triggerRect.right - MENU_WIDTH < PADDING) {
      left = Math.max(PADDING, Math.round(triggerRect.left));
      right = undefined;
    } else if (right < PADDING) {
      right = PADDING;
    }

    const style: React.CSSProperties = {
      position: "fixed",
      width: `${MENU_WIDTH}px`,
      zIndex: 9999,
    };

    if (top !== undefined) style.top = `${top}px`;
    if (bottom !== undefined) style.bottom = `${bottom}px`;
    if (right !== undefined) style.right = `${right}px`;
    if (left !== undefined) style.left = `${left}px`;

    setMenuStyle(style);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    updatePosition();
    const handleScroll = () => updatePosition();
    const handleResize = () => updatePosition();
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [menuOpen, updatePosition]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current && buttonRef.current.contains(target)) return;
      if (menuRef.current && menuRef.current.contains(target)) return;
      setMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  // Resolve logo using explicit brand logo, falling back to brand logo dictionary
  const rawLogo = brand.logo_url || brand.logo;
  const cleanRawLogo = rawLogo && !rawLogo.includes("generic.png") && !rawLogo.includes("placeholder") ? rawLogo : null;
  const resolvedLogo = getBrandLogoUrl(brand.name, cleanRawLogo) || cleanRawLogo || "";
  const hasLogo = Boolean(resolvedLogo && !imgError);

  const isActive = brand.is_active !== false;
  const productCount = brand.products_count ?? 0;

  // Calculate authoritative 1-based sequence position
  const displaySortOrder = position !== undefined && position > 0
    ? position
    : hasDuplicateSortOrders
    ? globalIndex + 1
    : brand.sort_order && brand.sort_order > 0
    ? brand.sort_order
    : globalIndex + 1;
  const displaySerial = displaySortOrder;

  return (
    <tr
      data-ordered-row={showReorderControls ? "" : undefined}
      data-global-index={globalIndex}
      data-index={localIndex}
      className={`border-b border-border/60 hover:bg-secondary/30 transition-colors group ${showReorderControls ? rowVisualClass : ""}`}
    >
      {/* 0. Reorder Drag Handle Column */}
      <td className="py-3 px-2 w-10 text-center">
        {showReorderControls && canReorder ? (
          <div className="flex items-center justify-center gap-0.5">
            <TableDragHandle
              globalIndex={globalIndex}
              localIndex={localIndex}
              itemTitle={brand.name}
              disabled={isReorderDisabled}
              disabledReason={disabledReason}
              onPointerDown={onPointerDown || (() => {})}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
            />
            {onMoveUp && onMoveDown && (
              <span className="hidden">
                <TableMoveControls
                  globalIndex={globalIndex}
                  isFirst={isFirst}
                  isLast={isLast}
                  disabled={isReorderDisabled}
                  disabledReason={disabledReason}
                  onMoveUp={onMoveUp}
                  onMoveDown={onMoveDown}
                  itemTitle={brand.name}
                />
              </span>
            )}
          </div>
        ) : null}
      </td>

      {/* 1. Dedicated Serial No. Column (Position in complete manual catalog order) */}
      <td className="px-2 py-3 w-[70px] text-center align-middle" style={{ width: "70px" }}>
        <span
          data-testid={`brand-serial-${brand.id}`}
          className="text-xs font-mono font-bold tabular-nums text-foreground/80 bg-secondary/50 px-2 py-0.5 rounded border border-border/40 inline-block min-w-[28px]"
          title={`Serial No. ${displaySerial} in manual catalog order`}
        >
          {displaySerial}
        </span>
      </td>

      {/* 2. Logo Column */}
      <td className="py-3 px-4 w-28">
        <div className="w-20 h-11 rounded-xl bg-card border border-border/80 flex items-center justify-center p-1.5 overflow-hidden shadow-2xs group-hover:border-foreground/20 transition-colors">
          {hasLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolvedLogo}
              alt={`${brand.name} logo`}
              className="max-h-full max-w-full object-contain"
              loading="lazy"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex items-center justify-center text-muted-foreground/40">
              <Tag size={16} strokeWidth={1.5} />
            </div>
          )}
        </div>
      </td>

      {/* 3. Brand Column */}
      <td className="py-3 px-4 min-w-[160px]">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-foreground">
            {brand.name}
          </span>
          {Boolean(brand.is_featured_on_landing) && (
            <span
              className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-900/40 shrink-0"
              title="Featured on storefront Shop By Brand section"
            >
              Shop By Brand
            </span>
          )}
          {brand.website && (
            <a
              href={brand.website}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground/60 hover:text-foreground transition-colors"
              title={`Visit ${brand.website}`}
              aria-label={`Official website for ${brand.name}`}
            >
              <ExternalLink size={11} />
            </a>
          )}
        </div>
      </td>

      {/* 4. Slug Column */}
      <td className="py-3 px-4 font-mono text-xs text-muted-foreground truncate max-w-[140px]">
        {brand.slug}
      </td>

      {/* 5. Products Column */}
      <td className="py-3 px-4">
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
            productCount > 0
              ? "bg-secondary text-foreground font-bold"
              : "bg-muted/50 text-muted-foreground"
          }`}
        >
          {productCount} {productCount === 1 ? "product" : "products"}
        </span>
      </td>

      {/* 6. Status Column */}
      <td className="py-3 px-4">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
            isActive
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
              : "bg-muted text-muted-foreground border border-border"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isActive ? "bg-emerald-500" : "bg-muted-foreground"
            }`}
          />
          <span>{isActive ? "Active" : "Inactive"}</span>
        </span>
      </td>

      {/* 7. Actions Column */}
      <td className="py-3 px-4 text-right">
        <div className="flex items-center justify-end gap-1.5">
          {/* Edit Button */}
          {can("brand.edit") && (
            <button
              type="button"
              onClick={() => onEdit(brand)}
              className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
              title="Edit brand details"
              aria-label={`Edit ${brand.name}`}
            >
              <Edit2 size={13} />
            </button>
          )}

          {/* Status Toggle Button */}
          {(can("brand.activate") || can("brand.deactivate") || can("brand.edit")) && (
            <button
              type="button"
              onClick={() => onToggleStatus(brand)}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                isActive
                  ? "border-border bg-card text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
              }`}
              title={isActive ? "Deactivate brand" : "Activate brand"}
              aria-label={isActive ? `Deactivate ${brand.name}` : `Activate ${brand.name}`}
            >
              <Power size={13} />
            </button>
          )}

          {/* Delete Button */}
          {can("brand.delete") && (
            <button
              type="button"
              onClick={() => onDelete(brand)}
              className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 hover:border-red-500/30 transition-colors cursor-pointer"
              title="Delete brand"
              aria-label={`Delete ${brand.name}`}
            >
              <Trash2 size={13} />
            </button>
          )}

          {/* Three-Dot Row Action Menu Trigger */}
          <div className="relative inline-block text-left">
            <button
              ref={buttonRef}
              type="button"
              id={`btn-brand-actions-${brand.id}`}
              data-testid={`btn-brand-actions-${brand.id}`}
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-1.5 rounded-lg border border-border/60 bg-card hover:bg-secondary flex items-center justify-center text-muted-foreground hover:text-foreground transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shadow-2xs"
              aria-label={`Actions for ${brand.name}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="More actions"
            >
              <MoreHorizontal size={14} />
            </button>

            {menuOpen && mounted && typeof document !== "undefined" && createPortal(
              <div
                ref={menuRef}
                role="menu"
                aria-label={`Actions for ${brand.name}`}
                style={menuStyle}
                data-testid={`menu-brand-actions-${brand.id}`}
                className="rounded-xl border border-border/80 bg-card p-1 shadow-xl text-left animate-in fade-in zoom-in-95 duration-100"
              >
                {can("brand.edit") && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid={`btn-menu-edit-brand-${brand.id}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit(brand);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors w-full text-left cursor-pointer"
                  >
                    <Edit2 size={13} />
                    Edit Brand
                  </button>
                )}

                {can("brand.edit") && onSort && (
                  <button
                    type="button"
                    role="menuitem"
                    id={`btn-sort-brand-${brand.id}`}
                    data-testid={`btn-sort-brand-${brand.id}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onSort(brand, displaySerial);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors w-full text-left cursor-pointer"
                    title={`Sort position for ${brand.name}`}
                  >
                    <ArrowUpDown size={13} className="text-primary" />
                    Sort
                  </button>
                )}

                {(can("brand.activate") || can("brand.deactivate") || can("brand.edit")) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleStatus(brand);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors w-full text-left cursor-pointer"
                  >
                    <Power size={13} />
                    {isActive ? "Deactivate Brand" : "Activate Brand"}
                  </button>
                )}

                {can("brand.delete") && (
                  <>
                    <div className="h-px bg-border/60 my-1" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(brand);
                      }}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors w-full text-left cursor-pointer"
                    >
                      <Trash2 size={13} />
                      Delete Brand
                    </button>
                  </>
                )}
              </div>,
              document.body
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}
