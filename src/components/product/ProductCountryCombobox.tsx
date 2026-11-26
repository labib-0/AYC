"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe, Search, X } from "lucide-react";
import {
  CountryItem,
  ISO_COUNTRIES,
  findCountry,
  getCountryFlag,
  searchCountries,
} from "@/lib/data/countries";

export interface ProductCountryComboboxProps {
  id?: string;
  value: string;
  onChange: (countryCode: string) => void;
  placeholder?: string;
  countries?: CountryItem[];
  disabled?: boolean;
  className?: string;
}

export default function ProductCountryCombobox({
  id = "pdp-shipping-country",
  value,
  onChange,
  placeholder = "Select destination country",
  countries = ISO_COUNTRIES,
  disabled = false,
  className = "",
}: ProductCountryComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const normalizedValue = value ? value.trim().toUpperCase() : "";
  const selectedCountry = useMemo(() => {
    if (!normalizedValue) return undefined;
    return countries.find((c) => c.code.toUpperCase() === normalizedValue) ?? findCountry(normalizedValue);
  }, [countries, normalizedValue]);

  const filteredCountries = useMemo(
    () => searchCountries(searchQuery, countries),
    [searchQuery, countries]
  );

  // Focus search input and highlight currently selected country when opening
  useEffect(() => {
    if (!isOpen) return;

    const selectedIdx = normalizedValue
      ? filteredCountries.findIndex((c) => c.code.toUpperCase() === normalizedValue)
      : -1;
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);

    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset highlight when search results change
  useEffect(() => {
    if (!isOpen) return;
    if (filteredCountries.length === 0) {
      setHighlightedIndex(-1);
      return;
    }
    const exactSelectedIdx = normalizedValue
      ? filteredCountries.findIndex((c) => c.code.toUpperCase() === normalizedValue)
      : -1;
    setHighlightedIndex(exactSelectedIdx >= 0 && !searchQuery.trim() ? exactSelectedIdx : 0);
  }, [filteredCountries, isOpen, normalizedValue, searchQuery]);

  // Keep keyboard-highlighted option visible within the scrollable listbox
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !listRef.current) return;
    const optionEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    optionEl?.scrollIntoView?.({ block: "nearest" });
  }, [highlightedIndex, isOpen]);

  // Close when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchQuery("");
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [isOpen]);

  const closeDropdown = (returnFocus = false) => {
    setIsOpen(false);
    setSearchQuery("");
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  };

  const handleSelectCountry = (country: CountryItem) => {
    onChange(country.code);
    closeDropdown(true);
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setIsOpen(true);
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      closeDropdown(true);
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      setSearchQuery(event.key);
      setIsOpen(true);
    }
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredCountries.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredCountries.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredCountries.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? filteredCountries.length - 1 : prev - 1));
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredCountries.length) {
        handleSelectCountry(filteredCountries[highlightedIndex]);
      } else if (filteredCountries.length === 1) {
        handleSelectCountry(filteredCountries[0]);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeDropdown(true);
    } else if (event.key === "Tab") {
      closeDropdown(false);
    }
  };

  const activeOptionId =
    isOpen && highlightedIndex >= 0 && filteredCountries[highlightedIndex]
      ? `${listboxId}-option-${filteredCountries[highlightedIndex].code}`
      : undefined;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        data-testid="pdp-shipping-country-select"
        onClick={() => {
          if (disabled) return;
          if (isOpen) {
            closeDropdown(false);
          } else {
            setIsOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-left text-xs sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-primary/25 ${
          isOpen
            ? "border-primary/70 ring-2 ring-primary/15"
            : "border-border/85 hover:border-border"
        } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedCountry ? (
            <>
              <span className="shrink-0 text-sm leading-none" aria-hidden="true">
                {getCountryFlag(selectedCountry.code)}
              </span>
              <span className="truncate font-medium text-foreground">
                {selectedCountry.name} ({selectedCountry.code})
              </span>
            </>
          ) : (
            <>
              <Globe size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate text-muted-foreground">{placeholder}</span>
            </>
          )}
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`shrink-0 text-muted-foreground transition-transform duration-150 ${
            isOpen ? "rotate-180 text-primary" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-lg border border-border/90 bg-background shadow-xl"
          data-testid="pdp-shipping-country-dropdown"
        >
          <div className="border-b border-border/60 bg-secondary/20 p-2">
            <div className="relative flex items-center">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 text-muted-foreground"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search country, ISO code (e.g. LB, UK, USA)..."
                aria-label="Search destination country"
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                data-testid="pdp-shipping-country-search"
                className="w-full rounded-md border border-border/80 bg-background py-1.5 pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear country search"
                  className="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Destination countries"
            className="max-h-60 overflow-y-auto py-1"
          >
            {filteredCountries.length === 0 ? (
              <div
                data-testid="pdp-shipping-country-empty"
                className="px-3 py-4 text-center text-xs text-muted-foreground"
              >
                No countries found
              </div>
            ) : (
              filteredCountries.map((country, idx) => {
                const isSelected = country.code.toUpperCase() === normalizedValue;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={country.code}
                    id={`${listboxId}-option-${country.code}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-country-code={country.code}
                    data-testid={`pdp-shipping-country-option-${country.code}`}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelectCountry(country)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? "bg-primary/10 font-semibold text-primary"
                        : isHighlighted
                        ? "bg-secondary/60 text-foreground"
                        : "text-foreground/90 hover:bg-secondary/40"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-sm leading-none" aria-hidden="true">
                        {getCountryFlag(country.code)}
                      </span>
                      <span className="truncate">{country.name}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        ({country.code})
                      </span>
                    </span>
                    {isSelected && (
                      <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
