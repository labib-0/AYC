"use client";

import React from "react";
import { Star } from "lucide-react";
import { UserAddress } from "@/types/api";
import { findDuplicateLabel } from "@/lib/services/address.service";

interface AddressSettingsSectionProps {
  label: string;
  isDefault: boolean;
  saveToBook: boolean;
  hideDefaultCheckbox?: boolean;
  showSaveToBookCheckbox?: boolean;
  existingAddresses?: UserAddress[];
  editAddressId?: string | number;
  onLabelChange: (val: string) => void;
  onLabelBlur: () => void;
  onDefaultChange: (val: boolean) => void;
  onSaveToBookChange: (val: boolean) => void;
  isError: (field: string) => boolean;
  errors: Record<string, string>;
  disabled?: boolean;
}

const PRESET_LABELS = ["Office", "Warehouse", "Store", "Main Address", "Distribution Center"];

export default function AddressSettingsSection({
  label,
  isDefault,
  saveToBook,
  hideDefaultCheckbox = false,
  showSaveToBookCheckbox = false,
  existingAddresses = [],
  editAddressId,
  onLabelChange,
  onLabelBlur,
  onDefaultChange,
  onSaveToBookChange,
  isError,
  errors,
  disabled = false,
}: AddressSettingsSectionProps) {
  const isPresetInUse = (preset: string) => {
    if (!existingAddresses || existingAddresses.length === 0) return false;
    return Boolean(findDuplicateLabel(existingAddresses, preset, editAddressId));
  };
  return (
    <div className="space-y-2.5">
      <div className="pb-1 border-b border-slate-100 dark:border-white/10">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          Address Label &amp; Settings
        </h4>
      </div>

      <div className="space-y-2.5">
        {/* Label Input with Preset Chips */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Address Label <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            disabled={disabled}
            value={label}
            onChange={(e) => onLabelChange(e.target.value)}
            onBlur={onLabelBlur}
            placeholder="Enter address label (e.g. Office, Warehouse)"
            className={`w-full px-3 py-2 text-sm rounded-xl border bg-slate-50/50 dark:bg-white/[0.03] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none transition-all ${
              isError("label")
                ? "border-red-500 focus:ring-2 focus:ring-red-400/40"
                : "border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30"
            }`}
          />
          {isError("label") && (
            <p
              className="text-[11px] text-red-600 dark:text-red-400 font-medium"
              data-testid="address-label-error"
            >
              {errors.label}
            </p>
          )}

          {/* Quick preset chips */}
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            <span className="text-[11px] text-slate-400 mr-0.5">Presets:</span>
            {PRESET_LABELS.map((p) => {
              const inUse = isPresetInUse(p);
              const isSelected = label.trim().toLowerCase() === p.toLowerCase();
              return (
                <button
                  key={p}
                  type="button"
                  disabled={disabled}
                  onClick={() => onLabelChange(p)}
                  title={inUse ? `"${p}" is already saved in your address book` : `Select "${p}"`}
                  data-testid={`preset-chip-${p.toLowerCase().replace(/\s+/g, "-")}`}
                  className={`px-2.5 py-1 text-xs rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    isSelected
                      ? inUse
                        ? "bg-red-500 text-white border-red-500 font-bold shadow-xs"
                        : "bg-amber-500 text-slate-900 border-amber-500 font-bold shadow-xs"
                      : inUse
                      ? "border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 bg-red-50/50 dark:bg-red-950/20 hover:bg-red-100/60"
                      : "border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                  }`}
                >
                  <span>{p}</span>
                  {inUse && (
                    <span className={`text-[10px] px-1 py-0.2 rounded font-medium ${
                      isSelected ? "bg-white/20 text-white" : "bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300"
                    }`}>
                      In Use
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Default Address Checkbox */}
        {!hideDefaultCheckbox && (
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-50/60 dark:hover:bg-white/[0.02] cursor-pointer transition-colors">
            <input
              type="checkbox"
              disabled={disabled}
              checked={isDefault}
              onChange={(e) => onDefaultChange(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-amber-500 focus:ring-amber-400 cursor-pointer"
            />
            <div className="text-xs">
              <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Star
                  size={12}
                  className={isDefault ? "text-amber-500 fill-amber-500" : "text-slate-400"}
                />
                Set as default shipping address
              </span>
              <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                Preselected automatically for new commercial orders.
              </p>
            </div>
          </label>
        )}

        {/* Checkout optional checkbox: Save to Address Book */}
        {showSaveToBookCheckbox && (
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800/30 bg-amber-50/30 dark:bg-amber-950/10 cursor-pointer transition-colors">
            <input
              type="checkbox"
              disabled={disabled}
              checked={saveToBook}
              onChange={(e) => onSaveToBookChange(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-amber-500 focus:ring-amber-400 cursor-pointer"
            />
            <div className="text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                Save this address to Address Book
              </span>
              <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                Reuse this shipping destination for future orders without retyping.
              </p>
            </div>
          </label>
        )}
      </div>
    </div>
  );
}
