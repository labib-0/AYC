import { UserAddress } from "@/types/api";
import { apiClient } from "@/services/api-client";

export const ADDR_STORAGE_KEY = "ayaan_customer_addresses_v1";

export interface AddressFormData {
  label: string;
  name: string;
  contact_name?: string;
  company_name?: string;
  email: string;
  phone: string;
  address_line_1: string;
  address_line_2?: string;
  city: string;
  state?: string;
  postal_code: string;
  country_code: string;
  country?: string;
  is_default: boolean;
}

import { ISO_COUNTRIES, getFullCountryName } from "@/lib/data/countries";

export const COUNTRIES = ISO_COUNTRIES;
export const getCountryName = getFullCountryName;

export const COUNTRIES_REQUIRING_POSTAL = [
  "US",
  "CA",
  "GB",
  "DE",
  "FR",
  "IT",
  "ES",
  "NL",
  "AU",
  "JP",
  "BR",
  "MX",
  "IN",
];

export const COUNTRIES_REQUIRING_STATE = ["US", "CA", "AU", "IN", "BR", "MX"];

export interface AddressValidationResult {
  isValid: boolean;
  missingFields: string[];
  fieldErrors: Record<string, string>;
}

/**
 * Validates whether an address has all required fields according to international shipping rules.
 */
export function validateAddressFields(addr: {
  name?: string;
  contact_name?: string;
  company_name?: string;
  email?: string;
  phone?: string;
  address_line_1?: string;
  address_line_2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country_code?: string;
}): AddressValidationResult {
  const missingFields: string[] = [];
  const fieldErrors: Record<string, string> = {};

  const name = (addr.name || addr.contact_name || "").trim();
  if (name.length < 2) {
    missingFields.push("Contact Name");
    fieldErrors.name = "Contact person name is required (min 2 characters).";
  }

  // Company Name is optional. Validate only if provided.
  const company = (addr.company_name || "").trim();
  if (company && company.length < 2) {
    fieldErrors.company_name = "Company name must be at least 2 characters if provided.";
  }

  const email = (addr.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    missingFields.push("Valid Email");
    fieldErrors.email = "Please enter a valid email address.";
  }

  const phone = (addr.phone || "").trim();
  if (!phone) {
    missingFields.push("Phone");
    fieldErrors.phone = "Phone number is required for carrier delivery contact.";
  } else if (!/^\+?[0-9\s\-().]{7,25}$/.test(phone)) {
    missingFields.push("Valid Phone");
    fieldErrors.phone = "Enter a valid international phone number.";
  }

  const line1 = (addr.address_line_1 || "").trim();
  if (line1.length < 3) {
    missingFields.push("Street Address");
    fieldErrors.address_line_1 = "Street address (Address Line 1) is required.";
  }

  const city = (addr.city || "").trim();
  if (city.length < 2) {
    missingFields.push("City");
    fieldErrors.city = "City is required (min 2 characters).";
  }

  const countryCode = (addr.country_code || "").trim().toUpperCase();
  if (!countryCode) {
    missingFields.push("Country");
    fieldErrors.country_code = "Destination country is required.";
  }

  const postal = (addr.postal_code || "").trim();
  const requiresPostal = COUNTRIES_REQUIRING_POSTAL.includes(countryCode);
  if (requiresPostal && !postal) {
    missingFields.push("Postal Code");
    fieldErrors.postal_code = `Postal / ZIP code is required for ${getCountryName(countryCode)}.`;
  } else if (postal && postal.length < 2) {
    missingFields.push("Valid Postal Code");
    fieldErrors.postal_code = "Postal code must be at least 2 characters.";
  }

  const state = (addr.state || "").trim();
  const requiresState = COUNTRIES_REQUIRING_STATE.includes(countryCode);
  if (requiresState && !state) {
    missingFields.push("State / Province");
    fieldErrors.state = `State / Province is required for ${getCountryName(countryCode)}.`;
  }

  return {
    isValid: missingFields.length === 0,
    missingFields,
    fieldErrors,
  };
}

/**
 * Normalizes an address label/entity: lowercase, trim, collapse multiple whitespace.
 */
export function normalizeAddressLabel(value?: string | null): string {
  if (!value) return "";
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Detects whether an address with the same entity name/label already exists for the customer.
 * Comparison is case-insensitive and whitespace-trimmed.
 */
export function findDuplicateLabel(
  addresses: UserAddress[],
  label?: string | null,
  excludeId?: string | number
): UserAddress | null {
  const norm = normalizeAddressLabel(label);
  if (!norm) return null;
  for (const addr of addresses) {
    if (excludeId && String(addr.id) === String(excludeId)) {
      continue;
    }
    if (normalizeAddressLabel(addr.label) === norm) {
      return addr;
    }
  }
  return null;
}

/**
 * Normalizes an address string for comparison: lowercase, trim, collapse multiple whitespace, strip trailing punctuation.
 */
export function normalizeAddressField(value?: string | null): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[ .,]+$/, "");
}

/**
 * Normalizes a postal code: lowercase, strip all spaces, hyphens, and punctuation.
 */
export function normalizePostalCode(value?: string | null): string {
  if (!value) return "";
  return value.toLowerCase().replace(/[^a-z0-9]/gi, "");
}

/**
 * Detects whether a matching physical shipping destination already exists for the customer.
 */
export function findDuplicateAddress(
  addresses: UserAddress[],
  formData: AddressFormData,
  excludeId?: string | number
): UserAddress | null {
  const normLine1 = normalizeAddressField(formData.address_line_1);
  const normLine2 = normalizeAddressField(formData.address_line_2);
  const normCity = normalizeAddressField(formData.city);
  const normPostal = normalizePostalCode(formData.postal_code);
  const normCountry = (formData.country_code || "").trim().toUpperCase();

  for (const addr of addresses) {
    if (excludeId && String(addr.id) === String(excludeId)) {
      continue;
    }
    const existingLine1 = normalizeAddressField(addr.address_line_1);
    const existingLine2 = normalizeAddressField(addr.address_line_2);
    const existingCity = normalizeAddressField(addr.city);
    const existingPostal = normalizePostalCode(addr.postal_code);
    const existingCountry = (addr.country_code || "").trim().toUpperCase();

    if (
      normLine1 === existingLine1 &&
      normCity === existingCity &&
      normPostal === existingPostal &&
      normCountry === existingCountry &&
      normLine2 === existingLine2
    ) {
      return addr;
    }
  }

  return null;
}

function generateId(): string {
  return `addr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// In-memory store for server-side or fallback
const memoryStore: Record<string, UserAddress[]> = {};

function readLocal(userId: string): UserAddress[] {
  if (typeof window === "undefined") {
    return memoryStore[userId] || [];
  }
  try {
    const raw = localStorage.getItem(ADDR_STORAGE_KEY);
    const all: Record<string, UserAddress[]> = raw ? JSON.parse(raw) : {};
    return all[userId] || [];
  } catch {
    return memoryStore[userId] || [];
  }
}

function writeLocal(userId: string, addresses: UserAddress[]): void {
  memoryStore[userId] = addresses;
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(ADDR_STORAGE_KEY);
    const all: Record<string, UserAddress[]> = raw ? JSON.parse(raw) : {};
    all[userId] = addresses;
    localStorage.setItem(ADDR_STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent("ayaan:addresses-updated", { detail: { userId, addresses } }));
  } catch {
    // ignore quota
  }
}

export class AddressService {
  /**
   * Load addresses for a given user
   */
  async getAddresses(userId: string | number): Promise<UserAddress[]> {
    const uId = String(userId || "guest");
    let list = readLocal(uId);

    // If authenticated customer (not guest), attempt to load latest addresses from backend API
    if (uId !== "guest" && typeof window !== "undefined") {
      try {
        const response: any = await apiClient.get<any>("/addresses");
        const apiData = Array.isArray(response?.data) ? response.data : Array.isArray(response) ? response : null;
        if (apiData && apiData.length > 0) {
          const mapped: UserAddress[] = apiData.map((a: any) => ({
            id: String(a.id),
            user_id: uId,
            label: a.label || "Delivery Address",
            name: a.name || a.contact_name || "",
            contact_name: a.contact_name || a.name || "",
            company_name: a.company_name || "",
            email: a.email || "",
            phone: a.phone || "",
            address_line_1: a.address_line_1 || "",
            address_line_2: a.address_line_2 || "",
            city: a.city || "",
            state: a.state || "",
            postal_code: a.postal_code || "",
            country_code: (a.country_code || "").toUpperCase(),
            country: a.country || getCountryName(a.country_code),
            is_default: Boolean(a.is_default),
            created_at: a.created_at,
            updated_at: a.updated_at,
          }));
          writeLocal(uId, mapped);
          return mapped;
        }
      } catch {
        // Fallback to local
      }
    }

    // If user is a seeded test user and has no addresses yet, seed initial realistic address
    if (list.length === 0 && (uId === "102" || uId === "buyer@ayaanclothing.com")) {
      const seeded: UserAddress = {
        id: "addr_seed_102",
        user_id: uId,
        label: "Headquarters / Main Warehouse",
        name: "Marcus Vance",
        contact_name: "Marcus Vance",
        company_name: "Vance & Co Retail Ltd",
        email: "buyer@ayaanclothing.com",
        phone: "+44 20 7946 0912",
        address_line_1: "12 Oxford Street",
        address_line_2: "Suite 400",
        city: "London",
        state: "Greater London",
        postal_code: "W1D 1BS",
        country_code: "GB",
        country: "United Kingdom",
        is_default: true,
        created_at: new Date().toISOString(),
      };
      list = [seeded];
      writeLocal(uId, list);
    } else if (list.length === 0 && (uId === "101" || uId === "testuser@example.com")) {
      const seeded: UserAddress = {
        id: "addr_seed_101",
        user_id: uId,
        label: "Main Store & Receiving",
        name: "Sarah Jenkins",
        contact_name: "Sarah Jenkins",
        company_name: "Jenkins Apparel Boutique",
        email: "testuser@example.com",
        phone: "+1 555 0199",
        address_line_1: "742 Evergreen Terrace",
        address_line_2: "Building B",
        city: "Springfield",
        state: "OR",
        postal_code: "97477",
        country_code: "US",
        country: "United States",
        is_default: true,
        created_at: new Date().toISOString(),
      };
      list = [seeded];
      writeLocal(uId, list);
    }

    return list;
  }

  /**
   * Get single address by ID
   */
  async getAddressById(userId: string | number, addressId: string | number): Promise<UserAddress | null> {
    const list = await this.getAddresses(userId);
    return list.find((a) => String(a.id) === String(addressId)) || null;
  }

  /**
   * Get default address for user
   */
  async getDefaultAddress(userId: string | number): Promise<UserAddress | null> {
    const list = await this.getAddresses(userId);
    return list.find((a) => a.is_default) || list[0] || null;
  }

  /**
   * Save (create or update) address
   */
  async saveAddress(
    userId: string | number,
    formData: AddressFormData,
    addressId?: string | number
  ): Promise<UserAddress> {
    const uId = String(userId || "guest");
    const current = await this.getAddresses(uId);

    const countryName = formData.country || getCountryName(formData.country_code);
    const contactName = formData.name.trim();

    let targetId = addressId ? String(addressId) : "";
    const isEditing = Boolean(targetId);

    // 1. Customer-scoped duplicate address entity/label check
    const duplicateLabel = findDuplicateLabel(current, formData.label, targetId);
    if (duplicateLabel) {
      const labelName = formData.label?.trim() || "Main Address";
      const err: any = new Error(
        `You already have an address with the entity name "${labelName}". Please edit your existing address or choose a different name.`
      );
      err.code = "DUPLICATE_ADDRESS_ENTITY";
      err.existingAddress = duplicateLabel;
      err.data = { existing_address: duplicateLabel, error_code: "DUPLICATE_ADDRESS_ENTITY", field: "label" };
      throw err;
    }

    // 2. Duplicate physical address check for the customer
    const duplicate = findDuplicateAddress(current, formData, targetId);
    if (duplicate) {
      const err: any = new Error("This shipping address already exists in your address book.");
      err.code = "DUPLICATE_ADDRESS";
      err.existingAddress = duplicate;
      err.data = { existing_address: duplicate, error_code: "DUPLICATE_ADDRESS" };
      throw err;
    }

    // 3. If authenticated customer, persist to backend PostgreSQL API
    let apiSavedItem: UserAddress | null = null;
    if (uId !== "guest" && typeof window !== "undefined") {
      try {
        const apiPayload = {
          type: "shipping",
          label: formData.label?.trim() || "Main Address",
          name: contactName,
          company_name: formData.company_name?.trim() || null,
          email: formData.email?.trim() || null,
          phone: formData.phone?.trim() || null,
          address_line_1: formData.address_line_1?.trim() || "",
          address_line_2: formData.address_line_2?.trim() || null,
          city: formData.city?.trim() || "",
          state: formData.state?.trim() || null,
          postal_code: formData.postal_code?.trim() || "",
          country_code: (formData.country_code || "").toUpperCase(),
          is_default: Boolean(formData.is_default || current.length === 0),
        };

        let res: any;
        if (isEditing && /^\d+$/.test(targetId)) {
          res = await apiClient.put<any>(`/addresses/${targetId}`, apiPayload);
        } else {
          res = await apiClient.post<any>("/addresses", apiPayload);
        }

        const savedData = res?.data || res;
        if (savedData && savedData.id) {
          apiSavedItem = {
            id: String(savedData.id),
            user_id: uId,
            label: savedData.label || formData.label,
            name: savedData.name || contactName,
            contact_name: savedData.name || contactName,
            company_name: savedData.company_name || "",
            email: savedData.email || "",
            phone: savedData.phone || "",
            address_line_1: savedData.address_line_1,
            address_line_2: savedData.address_line_2 || "",
            city: savedData.city,
            state: savedData.state || "",
            postal_code: savedData.postal_code,
            country_code: (savedData.country_code || "").toUpperCase(),
            country: countryName,
            is_default: Boolean(savedData.is_default),
            created_at: savedData.created_at || new Date().toISOString(),
            updated_at: savedData.updated_at || new Date().toISOString(),
          };
          targetId = String(savedData.id);
        }
      } catch (apiErr: any) {
        if (apiErr?.status === 422 || apiErr?.isValidationError) {
          throw apiErr;
        }
      }
    }

    let savedItem: UserAddress;

    if (apiSavedItem) {
      savedItem = apiSavedItem;
    } else if (isEditing) {
      const existing = current.find((a) => String(a.id) === targetId);
      savedItem = {
        ...(existing || {}),
        id: targetId,
        user_id: uId,
        label: formData.label?.trim() || "Delivery Address",
        name: contactName,
        contact_name: contactName,
        company_name: formData.company_name?.trim() || "",
        email: formData.email?.trim() || "",
        phone: formData.phone?.trim() || "",
        address_line_1: formData.address_line_1?.trim() || "",
        address_line_2: formData.address_line_2?.trim() || "",
        city: formData.city?.trim() || "",
        state: formData.state?.trim() || "",
        postal_code: formData.postal_code?.trim() || "",
        country_code: (formData.country_code || "").toUpperCase(),
        country: countryName,
        is_default: Boolean(formData.is_default),
        updated_at: new Date().toISOString(),
      };
    } else {
      targetId = generateId();
      // If it's the very first address, automatically make it default
      const willBeDefault = formData.is_default || current.length === 0;

      savedItem = {
        id: targetId,
        user_id: uId,
        label: formData.label?.trim() || "Main Address",
        name: contactName,
        contact_name: contactName,
        company_name: formData.company_name?.trim() || "",
        email: formData.email?.trim() || "",
        phone: formData.phone?.trim() || "",
        address_line_1: formData.address_line_1?.trim() || "",
        address_line_2: formData.address_line_2?.trim() || "",
        city: formData.city?.trim() || "",
        state: formData.state?.trim() || "",
        postal_code: formData.postal_code?.trim() || "",
        country_code: (formData.country_code || "").toUpperCase(),
        country: countryName,
        is_default: willBeDefault,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    let nextList: UserAddress[];

    if (isEditing) {
      nextList = current.map((a) => (String(a.id) === targetId ? savedItem : a));
    } else {
      nextList = [...current, savedItem];
    }

    // Enforce SINGLE DEFAULT rule:
    // If the saved item is default, all other addresses must have is_default = false
    if (savedItem.is_default) {
      nextList = nextList.map((a) => ({
        ...a,
        is_default: String(a.id) === targetId,
      }));
    } else {
      // If the item is NOT default, ensure at least one address remains default if multiple exist
      const hasDefault = nextList.some((a) => a.is_default);
      if (!hasDefault && nextList.length > 0) {
        nextList[0] = { ...nextList[0], is_default: true };
        if (String(savedItem.id) === String(nextList[0].id)) {
          savedItem.is_default = true;
        }
      }
    }

    writeLocal(uId, nextList);
    return savedItem;
  }

  /**
   * Set an address as the default address
   */
  async setDefaultAddress(userId: string | number, addressId: string | number): Promise<UserAddress[]> {
    const uId = String(userId || "guest");
    const current = await this.getAddresses(uId);
    const targetStr = String(addressId);

    const nextList = current.map((a) => ({
      ...a,
      is_default: String(a.id) === targetStr,
    }));

    if (uId !== "guest" && typeof window !== "undefined" && /^\d+$/.test(targetStr)) {
      try {
        await apiClient.put(`/addresses/${targetStr}`, { is_default: true });
      } catch {
        // Fallback to local
      }
    }

    writeLocal(uId, nextList);
    return nextList;
  }

  /**
   * Delete an address
   */
  async deleteAddress(
    userId: string | number,
    addressId: string | number
  ): Promise<{ success: boolean; addresses: UserAddress[]; promotedDefaultId?: string | number }> {
    const uId = String(userId || "guest");
    const current = await this.getAddresses(uId);
    const targetStr = String(addressId);

    const target = current.find((a) => String(a.id) === targetStr);
    if (!target) {
      return { success: false, addresses: current };
    }

    let nextList = current.filter((a) => String(a.id) !== targetStr);
    let promotedDefaultId: string | number | undefined;

    // If we deleted the default address and other addresses exist, promote the first one to default
    if (target.is_default && nextList.length > 0) {
      nextList = nextList.map((a, idx) => ({
        ...a,
        is_default: idx === 0,
      }));
      promotedDefaultId = nextList[0].id;
    }

    // If authenticated customer and numeric database ID, delete from backend PostgreSQL API
    if (uId !== "guest" && typeof window !== "undefined" && /^\d+$/.test(targetStr)) {
      try {
        await apiClient.delete(`/addresses/${targetStr}`);
      } catch {
        // Fallback to local deletion
      }
    }

    writeLocal(uId, nextList);
    return { success: true, addresses: nextList, promotedDefaultId };
  }
}

export const addressService = new AddressService();
