"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Edit2, Trash2, Power, Layers, MoreHorizontal, ArrowUpDown } from "lucide-react";
import { CategoryModel } from "@/services/category.service";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { TableDragHandle, TableMoveControls } from "@/components/admin/ordered-list";

interface CategoryRowProps {
  category: CategoryModel;
  onEdit: (category: CategoryModel) => void;
  onToggleStatus: (category: CategoryModel) => void;
  onDelete: (category: CategoryModel) => void;
  onSort?: (category: CategoryModel, currentPosition: number) => void;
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

export default function CategoryRow({
  category,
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
}: CategoryRowProps) {
  const { can } = useAdminAuth();
  const [imgError, setImgError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const canReorder = can("category.edit") || can("category.manage") || can("category.reorder");
  const rawImage = category.image_url || category.image;
  const hasImage = Boolean(rawImage && !imgError);

  const isActive = category.is_active !== false;
  const productCount = category.products_count ?? 0;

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

  // Calculate authoritative 1-based sequence position
  const displaySortOrder = position !== undefined && position > 0
    ? position
    : hasDuplicateSortOrders
    ? globalIndex + 1
    : category.sort_order && category.sort_order > 0
    ? category.sort_order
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
              itemTitle={category.name}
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
                  itemTitle={category.name}
                />
              </span>
            )}
          </div>
        ) : null}
      </td>

      {/* 1. Dedicated Serial No. Column (Position in complete manual catalog order) */}
      <td className="px-2 py-3 w-[70px] text-center align-middle" style={{ width: "70px" }}>
        <span
          data-testid={`category-serial-${category.id}`}
          className="text-xs font-mono font-bold tabular-nums text-foreground/80 bg-secondary/50 px-2 py-0.5 rounded border border-border/40 inline-block min-w-[28px]"
          title={`Serial No. ${displaySerial} in manual catalog order`}
        >
          {displaySerial}
        </span>
      </td>

      {/* 2. Image Column */}
      <td className="py-3 px-4 w-24">
        <div className="w-16 h-12 rounded-xl bg-card border border-border/80 flex items-center justify-center p-1 overflow-hidden shadow-2xs group-hover:border-foreground/20 transition-colors">
          {hasImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={rawImage}
              alt={`${category.name} category`}
              className="w-full h-full object-cover rounded-lg"
              loading="lazy"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex items-center justify-center text-muted-foreground/40">
              <Layers size={16} strokeWidth={1.5} />
            </div>
          )}
        </div>
      </td>

      {/* 3. Category Column */}
      <td className="py-3 px-4 min-w-[160px]">
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-foreground">
              {category.name}
            </span>
            {Boolean(category.is_featured_on_landing) && (
              <span
                className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300 border border-orange-200 dark:border-orange-900/40 shrink-0"
                title="Featured in storefront Hot Sale section"
              >
                Hot Sale
              </span>
            )}
          </div>
          {category.description && (
            <span className="text-[11px] text-muted-foreground line-clamp-1 max-w-[280px]">
              {category.description}
            </span>
          )}
        </div>
      </td>

      {/* 4. Slug Column */}
      <td className="py-3 px-4 font-mono text-xs text-muted-foreground truncate max-w-[140px]">
        {category.slug}
      </td>

      {/* 5. Products Column */}
      <td className="py-3 px-4">
        <span
          className={`inline-flex items-center justify-center min-w-[28px] px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
            productCount > 0
              ? "bg-secondary text-foreground font-bold"
              : "bg-muted/50 text-muted-foreground"
          }`}
          title={`${productCount} associated ${productCount === 1 ? "product" : "products"}`}
          aria-label={`${productCount} associated ${productCount === 1 ? "product" : "products"}`}
        >
          {productCount}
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
          {can("category.edit") && (
            <button
              type="button"
              onClick={() => onEdit(category)}
              className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
              title="Edit category details"
              aria-label={`Edit ${category.name}`}
            >
              <Edit2 size={13} />
            </button>
          )}

          {/* Status Toggle Button */}
          {(can("category.activate") || can("category.deactivate") || can("category.edit")) && (
            <button
              type="button"
              onClick={() => onToggleStatus(category)}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                isActive
                  ? "border-border bg-card text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
              }`}
              title={isActive ? "Deactivate category" : "Activate category"}
              aria-label={isActive ? `Deactivate ${category.name}` : `Activate ${category.name}`}
            >
              <Power size={13} />
            </button>
          )}

          {/* Delete Button */}
          {can("category.delete") && (
            <button
              type="button"
              onClick={() => onDelete(category)}
              className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 hover:border-red-500/30 transition-colors cursor-pointer"
              title="Delete category"
              aria-label={`Delete ${category.name}`}
            >
              <Trash2 size={13} />
            </button>
          )}

          {/* Three-Dot Row Action Menu Trigger */}
          <div className="relative inline-block text-left">
            <button
              ref={buttonRef}
              type="button"
              id={`btn-category-actions-${category.id}`}
              data-testid={`btn-category-actions-${category.id}`}
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-1.5 rounded-lg border border-border/60 bg-card hover:bg-secondary flex items-center justify-center text-muted-foreground hover:text-foreground transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shadow-2xs"
              aria-label={`Actions for ${category.name}`}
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
                aria-label={`Actions for ${category.name}`}
                style={menuStyle}
                data-testid={`menu-category-actions-${category.id}`}
                className="rounded-xl border border-border/80 bg-card p-1 shadow-xl text-left animate-in fade-in zoom-in-95 duration-100"
              >
                {can("category.edit") && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid={`btn-menu-edit-category-${category.id}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit(category);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors w-full text-left cursor-pointer"
                  >
                    <Edit2 size={13} />
                    Edit Category
                  </button>
                )}

                {can("category.edit") && onSort && (
                  <button
                    type="button"
                    role="menuitem"
                    id={`btn-sort-category-${category.id}`}
                    data-testid={`btn-sort-category-${category.id}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onSort(category, displaySerial);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors w-full text-left cursor-pointer"
                    title={`Sort position for ${category.name}`}
                  >
                    <ArrowUpDown size={13} className="text-primary" />
                    Sort
                  </button>
                )}

                {(can("category.activate") || can("category.deactivate") || can("category.edit")) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleStatus(category);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors w-full text-left cursor-pointer"
                  >
                    <Power size={13} />
                    {isActive ? "Deactivate Category" : "Activate Category"}
                  </button>
                )}

                {can("category.delete") && (
                  <>
                    <div className="h-px bg-border/60 my-1" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(category);
                      }}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors w-full text-left cursor-pointer"
                    >
                      <Trash2 size={13} />
                      Delete Category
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
