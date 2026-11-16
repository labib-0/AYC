"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useRouter, usePathname } from "next/navigation";
import { X, ChevronDown, Check, Search, MapPin } from "lucide-react";
import { usePreferences } from "@/lib/PreferencesContext";
import { ISO_COUNTRIES, findCountry, getCountryFlag, searchCountries } from "@/lib/data/countries";
import { useAuth } from "@/lib/AuthContext";

interface LocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSignIn?: () => void;
}

export default function LocationModal({
  isOpen,
  onClose,
  onOpenSignIn,
}: LocationModalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { preferences, updateLocation } = usePreferences();

  const [isCountryDropdownOpen, setIsCountryDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [isMounted, setIsMounted] = useState(false);

  const [dropdownCoords, setDropdownCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpward: boolean;
  } | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const dropdownPortalRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionsListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Sync and reset dropdown state when modal opens
  useEffect(() => {
    if (isOpen) {
      setIsCountryDropdownOpen(false);
      setCountrySearch("");
      setHighlightedIndex(0);
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
      setIsCountryDropdownOpen(false);
      setDropdownCoords(null);
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Selected or detected country resolution (defaults cleanly to Bangladesh BD)
  const currentCode = preferences.countryCode ? preferences.countryCode.toUpperCase() : "BD";
  const matchedCountry = findCountry(currentCode);
  const currentName = matchedCountry
    ? matchedCountry.name
    : preferences.country && preferences.country !== "Select your country"
    ? preferences.country
    : "Bangladesh";
  const currentFlag = currentCode
    ? preferences.flag && preferences.flag !== "🌐"
      ? preferences.flag
      : getCountryFlag(currentCode)
    : "🇧🇩";

  // Filter countries using robust multi-attribute search (name, code, alpha3, dial)
  const filteredCountries = useMemo(() => {
    return searchCountries(countrySearch, ISO_COUNTRIES);
  }, [countrySearch]);

  // Reset highlight to index 0 whenever search query changes
  useEffect(() => {
    setHighlightedIndex(0);
  }, [countrySearch]);

  // Dynamic collision-resistant positioning calculation
  const updateDropdownPosition = useCallback(() => {
    if (!triggerButtonRef.current) return;
    const rect = triggerButtonRef.current.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    // Prefer opening downward unless space below is tight (<240px) and space above is greater
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.min(320, Math.max(160, availableSpace));

    // Keep dropdown inside viewport horizontally with 12px safe margin
    const padding = 12;
    const width = Math.min(rect.width, vw - padding * 2);
    const left = Math.max(padding, Math.min(rect.left, vw - width - padding));

    setDropdownCoords({
      left,
      width,
      maxHeight,
      openUpward,
      ...(openUpward
        ? { bottom: vh - rect.top + 6 }
        : { top: rect.bottom + 6 }),
    });
  }, []);

  // Update position on open, scroll, or resize
  useEffect(() => {
    if (isCountryDropdownOpen) {
      updateDropdownPosition();
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);

      const handleScrollOrResize = () => {
        updateDropdownPosition();
      };

      window.addEventListener("resize", handleScrollOrResize);
      window.addEventListener("scroll", handleScrollOrResize, true);

      return () => {
        clearTimeout(timer);
        window.removeEventListener("resize", handleScrollOrResize);
        window.removeEventListener("scroll", handleScrollOrResize, true);
      };
    } else {
      setDropdownCoords(null);
    }
  }, [isCountryDropdownOpen, updateDropdownPosition]);

  // Outside click listener for portaled dropdown
  useEffect(() => {
    if (!isCountryDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerButtonRef.current?.contains(target) ||
        dropdownPortalRef.current?.contains(target)
      ) {
        return;
      }
      setIsCountryDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isCountryDropdownOpen]);

  // Keyboard navigation inside dropdown
  const handleDropdownKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = prev < filteredCountries.length - 1 ? prev + 1 : 0;
        scrollOptionIntoView(next);
        return next;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = prev > 0 ? prev - 1 : filteredCountries.length - 1;
        scrollOptionIntoView(next);
        return next;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredCountries[highlightedIndex]) {
        handleCountrySelect(filteredCountries[highlightedIndex].code);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setIsCountryDropdownOpen(false);
      triggerButtonRef.current?.focus();
    }
  };

  const scrollOptionIntoView = (index: number) => {
    if (!optionsListRef.current) return;
    const option = optionsListRef.current.children[index] as HTMLElement;
    if (option) {
      option.scrollIntoView({ block: "nearest" });
    }
  };

  // Handle escape key on modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        if (isCountryDropdownOpen) {
          setIsCountryDropdownOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isCountryDropdownOpen, onClose]);

  if (!isOpen) return null;

  const handleCountrySelect = (code: string) => {
    updateLocation(code);
    setIsCountryDropdownOpen(false);
    setCountrySearch("");
    triggerButtonRef.current?.focus();
  };

  const handleSignInClick = () => {
    onClose();
    if (user) {
      router.push("/dashboard/addresses");
    } else if (onOpenSignIn) {
      onOpenSignIn();
    } else {
      const returnUrl = pathname || "/";
      router.push(`/login?returnUrl=${encodeURIComponent(returnUrl)}`);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-ink/60 backdrop-blur-sm z-[200] transition-opacity duration-300 animate-in fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container */}
      <div
        className="fixed inset-0 z-[210] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        onClick={onClose}
      >
        <div
          ref={modalRef}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 w-full max-w-[420px] rounded-2xl shadow-2xl overflow-hidden flex flex-col my-auto transition-all transform animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="location-modal-title"
        >
          {/* Header */}
          <div className="flex items-start justify-between px-6 pt-6 pb-2">
            <div>
              <h2
                id="location-modal-title"
                className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight"
              >
                Specify Your Location
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Shipping options and fees vary based on your location
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 -mr-2 -mt-1 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              aria-label="Close modal"
            >
              <X size={20} strokeWidth={2} />
            </button>
          </div>

          {/* Modal Content */}
          <div className="p-6 pt-3 flex flex-col gap-4">
            {/* Country Selector Trigger */}
            <div className="relative">
              <label
                htmlFor="country-selector-trigger"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Ship to Country / Region
              </label>

              <button
                ref={triggerButtonRef}
                type="button"
                id="country-selector-trigger"
                onClick={() => setIsCountryDropdownOpen((prev) => !prev)}
                className="w-full min-h-[50px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-900 dark:text-white text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
                aria-expanded={isCountryDropdownOpen}
                aria-haspopup="listbox"
                aria-controls="country-selector-listbox"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xl leading-none shrink-0" role="img" aria-label={`${currentName} flag`}>
                    {currentFlag}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {currentName}
                  </span>
                  {currentCode && (
                    <span className="text-xs text-slate-400 font-mono shrink-0">
                      ({currentCode})
                    </span>
                  )}
                </div>
                <ChevronDown
                  size={16}
                  className={`text-slate-400 shrink-0 ml-2 transition-transform duration-200 ${
                    isCountryDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>

            {/* Prominent Action: SIGN IN TO ADD ADDRESS */}
            <button
              type="button"
              id="location-modal-signin-btn"
              onClick={handleSignInClick}
              className="w-full min-h-[48px] bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-bold py-3.5 px-4 rounded-xl text-xs sm:text-sm uppercase tracking-wider shadow-md hover:shadow-lg transition-all press-feedback flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
            >
              <MapPin size={16} />
              <span>Sign in to add address</span>
            </button>
          </div>
        </div>
      </div>

      {/* Portaled Dropdown Menu: Attached to document.body to prevent clipping by modal overflow */}
      {isMounted &&
        isCountryDropdownOpen &&
        dropdownCoords &&
        createPortal(
          <div
            ref={dropdownPortalRef}
            id="country-selector-dropdown-portal"
            style={{
              position: "fixed",
              left: `${dropdownCoords.left}px`,
              width: `${dropdownCoords.width}px`,
              maxHeight: `${dropdownCoords.maxHeight}px`,
              ...(dropdownCoords.openUpward
                ? { bottom: `${dropdownCoords.bottom}px` }
                : { top: `${dropdownCoords.top}px` }),
              zIndex: 300,
            }}
            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150 ring-1 ring-black/5 dark:ring-white/10"
            role="dialog"
            aria-label="Select Country"
            onKeyDown={handleDropdownKeyDown}
          >
            {/* Search Input Bar (Sticky / Pinned at top) */}
            <div className="p-2.5 border-b border-slate-100 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-850 backdrop-blur-xs shrink-0 flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  ref={searchInputRef}
                  id="country-search-input"
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country, code (IN, IND), dial (+91)..."
                  className="w-full pl-8 pr-7 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
                  aria-autocomplete="list"
                  aria-controls="country-selector-listbox"
                  autoComplete="off"
                />
                {countrySearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setCountrySearch("");
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <span className="text-[10px] text-slate-400 font-mono shrink-0 px-1">
                {filteredCountries.length}
              </span>
            </div>

            {/* Scrollable Options List */}
            <div
              ref={optionsListRef}
              id="country-selector-listbox"
              role="listbox"
              tabIndex={-1}
              className="overflow-y-auto overscroll-contain p-1.5 flex flex-col gap-1 focus:outline-none flex-1"
            >
              {filteredCountries.length > 0 ? (
                filteredCountries.map((c, index) => {
                  const isSelected = currentCode === c.code;
                  const isHighlighted = highlightedIndex === index;
                  const flag = getCountryFlag(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      role="option"
                      id={`country-opt-${c.code.toLowerCase()}`}
                      aria-selected={isSelected}
                      onClick={() => handleCountrySelect(c.code)}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors text-left cursor-pointer ${
                        isSelected
                          ? "bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-semibold border border-amber-200/60 dark:border-amber-700/50"
                          : isHighlighted
                          ? "bg-slate-100 dark:bg-slate-700/80 text-slate-900 dark:text-white"
                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-base leading-none shrink-0" role="img" aria-label={c.name}>
                          {flag}
                        </span>
                        <span className="truncate">{c.name}</span>
                        <span className="text-[11px] text-slate-400 font-mono shrink-0">
                          ({c.code})
                        </span>
                        {c.alpha3 && (
                          <span className="text-[10px] text-slate-400/80 font-mono shrink-0 hidden sm:inline">
                            {c.alpha3}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400/80 font-mono shrink-0 ml-auto pl-2">
                          {c.dial}
                        </span>
                      </div>
                      {isSelected && (
                        <Check size={14} className="text-amber-600 dark:text-amber-400 shrink-0 ml-2" />
                      )}
                    </button>
                  );
                })
              ) : (
                <div className="py-6 text-center text-xs text-slate-400">
                  No countries matching &ldquo;{countrySearch}&rdquo;
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
