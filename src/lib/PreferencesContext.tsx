"use client";

import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { ISO_COUNTRIES, findCountry, getCountryFlag } from "./data/countries";
import { ADMIN_API_BASE_PATH, isAdminRoutePath } from "@/config/site-urls";

function getGeolocationDetectUrl(): string {
  if (typeof window !== "undefined" && isAdminRoutePath(window.location.pathname)) {
    return `${ADMIN_API_BASE_PATH}/geolocation/detect`;
  }
  return "/api/v1/geolocation/detect";
}

export interface CountryInfo {
  code: string;
  name: string;
  flag: string;
  postalCodePlaceholder?: string;
  postalCodeRequired?: boolean;
}

/**
 * Authoritative complete country list populated from ISO_COUNTRIES.
 */
export const SUPPORTED_COUNTRIES: CountryInfo[] = ISO_COUNTRIES.map((c) => ({
  code: c.code,
  name: c.name,
  flag: getCountryFlag(c.code),
}));

export interface UserPreferences {
  country: string;
  countryCode: string;
  flag: string;
  postalCode: string;
  currency: "USD";
  currencySymbol: "$";
  lastUpdated: number;
  isManual?: boolean;
}

export const PREFERENCES_STORAGE_KEY = "ayaan_user_preferences";
export const PREFERENCES_UPDATED_EVENT = "ayaan:preferences_updated";
const STORAGE_KEY = PREFERENCES_STORAGE_KEY;

export function hasManualCountrySelectionInStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(
      parsed &&
        parsed.isManual === true &&
        /^[A-Z]{2}$/i.test(String(parsed.countryCode || "").trim())
    );
  } catch {
    return false;
  }
}

export function resolveSafeGeolocationUpdate(
  current: UserPreferences,
  detected: UserPreferences,
  storageHasManual: boolean
): UserPreferences {
  if (storageHasManual || current.isManual) {
    return current;
  }
  return detected;
}

export function readStoredHeaderCountryCode(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const code = parsed?.countryCode ? String(parsed.countryCode).trim().toUpperCase() : "";
    return /^[A-Z]{2}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function writeStoredHeaderCountryCode(countryCode?: string | null, postalCode?: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    let existing: Partial<UserPreferences> = {};
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          existing = parsed;
        }
      } catch {
        existing = {};
      }
    }

    const clean = countryCode ? String(countryCode).trim().toUpperCase() : "";
    const resolvedPostal = postalCode !== undefined ? postalCode.trim() : (existing.postalCode || "");

    if (/^[A-Z]{2}$/.test(clean)) {
      const item = findCountry(clean);
      const updated: UserPreferences = {
        ...NEUTRAL_PREFERENCES,
        ...existing,
        country: item ? item.name : clean,
        countryCode: item ? item.code : clean,
        flag: getCountryFlag(item ? item.code : clean),
        postalCode: resolvedPostal,
        currency: "USD",
        currencySymbol: "$",
        isManual: true,
        lastUpdated: Date.now(),
      };
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent(PREFERENCES_UPDATED_EVENT, { detail: updated }));
    } else {
      const cleared: UserPreferences = {
        ...NEUTRAL_PREFERENCES,
        postalCode: resolvedPostal,
        isManual: true,
        lastUpdated: Date.now(),
      };
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(cleared));
      window.dispatchEvent(new CustomEvent(PREFERENCES_UPDATED_EVENT, { detail: cleared }));
    }
  } catch {
    // ignore storage access errors
  }
}

export const NEUTRAL_PREFERENCES: UserPreferences = {
  country: "Select your country",
  countryCode: "",
  flag: "🌐",
  postalCode: "",
  currency: "USD",
  currencySymbol: "$",
  lastUpdated: 0,
  isManual: false,
};

export interface PreferencesContextType {
  preferences: UserPreferences;
  isLoaded: boolean;
  updateLocation: (countryCode: string, postalCode?: string) => void;
  clearLocation: () => void;
  updateAllPreferences: (newPrefs: Partial<UserPreferences>) => void;
}

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<UserPreferences>(() => ({
    ...NEUTRAL_PREFERENCES,
  }));
  const [isLoaded, setIsLoaded] = useState(false);
  const manualSelectionVersionRef = useRef(0);

  useEffect(() => {
    let isMounted = true;

    // Proactively clean up legacy language cookie if present
    if (typeof document !== "undefined" && document.cookie.includes("ayaan_locale")) {
      document.cookie = "ayaan_locale=; path=/; max-age=0; SameSite=Lax";
    }

    async function initializePreferences() {
      const initVersion = manualSelectionVersionRef.current;
      let savedPrefs: UserPreferences | null = null;
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === "object") {
            savedPrefs = {
              ...NEUTRAL_PREFERENCES,
              ...parsed,
              currency: "USD",
              currencySymbol: "$",
            };
            // Clean legacy language field if present
            if (savedPrefs && "language" in (savedPrefs as any)) {
              delete (savedPrefs as any).language;
            }
          }
        }
      } catch {
        // ignore localStorage errors
      }

      // If customer has saved preferences in localStorage, load them immediately!
      if (savedPrefs) {
        if (isMounted) {
          setPreferences((prev) => (prev.isManual && !savedPrefs?.isManual ? prev : savedPrefs));
        }
        if (savedPrefs.isManual) {
          if (isMounted) {
            setIsLoaded(true);
          }
          return;
        }
      }

      // Query authoritative Laravel IP-based geolocation endpoint
      try {
        const res = await fetch(getGeolocationDetectUrl());
        if (res.ok) {
          const data = await res.json();
          if (
            manualSelectionVersionRef.current !== initVersion ||
            hasManualCountrySelectionInStorage()
          ) {
            return;
          }
          if (data && data.success && data.detected && data.country_code) {
            const countryCode = String(data.country_code).toUpperCase();
            const item = findCountry(countryCode);
            const countryName = data.country_name || (item ? item.name : countryCode);
            const flag = getCountryFlag(countryCode);

            const detectedPrefs: UserPreferences = {
              ...(savedPrefs || NEUTRAL_PREFERENCES),
              country: countryName,
              countryCode: countryCode,
              flag: flag,
              isManual: false,
              lastUpdated: Date.now(),
            };

            if (isMounted) {
              setPreferences((prev) => {
                const next = resolveSafeGeolocationUpdate(
                  prev,
                  detectedPrefs,
                  hasManualCountrySelectionInStorage()
                );
                if (next === detectedPrefs) {
                  try {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(detectedPrefs));
                  } catch {}
                }
                return next;
              });
            }
            return;
          }
        }
      } catch (err) {
        console.warn("[Preferences] Geolocation detection fetch error:", err);
      }

      // Fallback: If detection returned false or errored, keep savedPrefs if present, else fallback
      if (
        isMounted &&
        manualSelectionVersionRef.current === initVersion &&
        !hasManualCountrySelectionInStorage()
      ) {
        if (savedPrefs) {
          setPreferences((prev) => (prev.isManual ? prev : savedPrefs));
        } else {
          setPreferences((prev) => (prev.isManual ? prev : NEUTRAL_PREFERENCES));
        }
        setIsLoaded(true);
      }
    }

    initializePreferences().finally(() => {
      if (isMounted) {
        setIsLoaded(true);
      }
    });

    const syncFromStorage = () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) {
          setPreferences({ ...NEUTRAL_PREFERENCES });
          return;
        }
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          setPreferences({
            ...NEUTRAL_PREFERENCES,
            ...parsed,
            currency: "USD",
            currencySymbol: "$",
          });
        }
      } catch {
        // ignore storage errors
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === STORAGE_KEY) {
        manualSelectionVersionRef.current += 1;
        syncFromStorage();
      }
    };

    const handleCustomUpdate = (event: Event) => {
      manualSelectionVersionRef.current += 1;
      const detail = (event as CustomEvent<UserPreferences>)?.detail;
      if (detail && typeof detail === "object") {
        setPreferences({
          ...NEUTRAL_PREFERENCES,
          ...detail,
          currency: "USD",
          currencySymbol: "$",
        });
      } else {
        syncFromStorage();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(PREFERENCES_UPDATED_EVENT, handleCustomUpdate);

    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(PREFERENCES_UPDATED_EVENT, handleCustomUpdate);
    };
  }, []);

  const updateLocation = (countryCode: string, postalCode?: string) => {
    manualSelectionVersionRef.current += 1;
    const item = findCountry(countryCode);
    const code = item ? item.code : (countryCode ? countryCode.toUpperCase() : "");
    const name = item ? item.name : (countryCode || "Select Country");
    const flag = code ? getCountryFlag(code) : "🌐";

    setPreferences((prev) => {
      const updated: UserPreferences = {
        ...prev,
        country: name,
        countryCode: code,
        flag: flag,
        postalCode: postalCode !== undefined ? postalCode.trim() : prev.postalCode,
        isManual: true, // Mark as user-selected preference to protect against IP override
        currency: "USD",
        currencySymbol: "$",
        lastUpdated: Date.now(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const clearLocation = () => {
    manualSelectionVersionRef.current += 1;
    const clearVersion = manualSelectionVersionRef.current;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
    setPreferences(NEUTRAL_PREFERENCES);

    // Re-detect country via IP
    fetch(getGeolocationDetectUrl())
      .then((res) => res.json())
      .then((data) => {
        if (
          manualSelectionVersionRef.current !== clearVersion ||
          hasManualCountrySelectionInStorage()
        ) {
          return;
        }
        if (data && data.success && data.detected && data.country_code) {
          const code = String(data.country_code).toUpperCase();
          const item = findCountry(code);
          const name = data.country_name || (item ? item.name : code);
          const flag = getCountryFlag(code);
          setPreferences((prev) => {
            const detectedPrefs: UserPreferences = {
              ...NEUTRAL_PREFERENCES,
              country: name,
              countryCode: code,
              flag: flag,
              isManual: false,
              lastUpdated: Date.now(),
            };
            const next = resolveSafeGeolocationUpdate(
              prev,
              detectedPrefs,
              hasManualCountrySelectionInStorage()
            );
            if (next === detectedPrefs) {
              try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(detectedPrefs));
              } catch {}
            }
            return next;
          });
        }
      })
      .catch(() => {});
  };

  const updateAllPreferences = (newPrefs: Partial<UserPreferences>) => {
    if (newPrefs.isManual || newPrefs.countryCode !== undefined) {
      manualSelectionVersionRef.current += 1;
    }
    setPreferences((prev) => {
      const updated: UserPreferences = {
        ...prev,
        ...newPrefs,
        currency: "USD",
        currencySymbol: "$",
        lastUpdated: Date.now(),
      };
      if ("language" in updated) {
        delete (updated as any).language;
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        isLoaded,
        updateLocation,
        clearLocation,
        updateAllPreferences,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error("usePreferences must be used within a PreferencesProvider");
  }
  return context;
}

export function useOptionalPreferences(): PreferencesContextType | undefined {
  return useContext(PreferencesContext);
}
