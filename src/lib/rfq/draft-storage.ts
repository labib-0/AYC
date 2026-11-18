/**
 * AYAAN CLOTHING — Guest RFQ Draft Persistence via IndexedDB
 *
 * Persists the entire pending RFQ draft (buyer info, catalogue items, variants,
 * custom garments, specifications, and actual File/Blob image objects) across
 * authentication redirects (email/password login, Google OAuth, page refreshes).
 *
 * Unlike sessionStorage (limited to ~5MB string data and easily cleared on cross-origin redirects),
 * IndexedDB provides durable structured storage supporting binary File and Blob instances.
 */

export interface RfqDraftImage {
  id: string;
  filename: string;
  originalFilename?: string;
  mimeType: string;
  size: number;
  displayOrder: number;
  file?: File | Blob;
  previewUrl?: string;
  url?: string;
  path?: string;
}

export interface RfqDraftItem {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  brand?: string;
  sku?: string;
  image: string;
  catalogImage?: string;
  catalog_image?: string;
  category?: string;
  audience?: string;
  selectedColor?: string;
  selectedSize?: string;
  assortedSizesNotes?: string;
  assortedColorsNotes?: string;
  quantity: number;
  moq: number;
  unitPrice?: number;
  targetPrice?: number;
  buyerNotes?: string;
  referenceImages: RfqDraftImage[];
}

export interface RfqDraftData {
  savedAt: number;
  buyerInfo: {
    buyerName: string;
    buyerEmail: string;
    buyerPhone: string;
    companyName: string;
    businessType: string;
    taxNumber: string;
    destinationCountry: string;
    destinationCity: string;
    shippingPort: string;
    targetDeliveryDate: string;
    requestTitle: string;
    generalNotes: string;
  };
  items: RfqDraftItem[];
  customGarmentDraft?: {
    name: string;
    quantity: number;
    targetPrice: string;
    images: RfqDraftImage[];
  };
}

const DB_NAME = "AyaanRfqDraftDB";
const DB_VERSION = 1;
const STORE_NAME = "rfq_drafts";
const DRAFT_KEY = "active_guest_draft";
const DRAFT_FLAG_KEY = "ayaan_has_rfq_draft";
const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Open or upgrade the Ayaan RFQ Draft IndexedDB instance.
 */
function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };

      request.onsuccess = (event: Event) => {
        resolve((event.target as IDBOpenDBRequest).result);
      };

      request.onerror = (err) => {
        console.warn("IndexedDB open failed for RFQ draft:", err);
        resolve(null);
      };
    } catch (e) {
      console.warn("IndexedDB initialization threw error:", e);
      resolve(null);
    }
  });
}

/**
 * Save the entire pending RFQ draft (including raw File/Blob instances).
 */
export async function saveRfqDraft(draft: RfqDraftData): Promise<boolean> {
  try {
    const db = await openDatabase();
    if (!db) {
      // Fallback: write text portion to sessionStorage
      if (typeof window !== "undefined") {
        sessionStorage.setItem("ayaan_rfq_form_draft", JSON.stringify(draft.buyerInfo));
        sessionStorage.setItem(DRAFT_FLAG_KEY, "session_fallback");
      }
      return false;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);

        const record = {
          key: DRAFT_KEY,
          ...draft,
          savedAt: draft.savedAt || Date.now(),
        };

        const req = store.put(record);

        req.onsuccess = () => {
          if (typeof window !== "undefined") {
            sessionStorage.setItem(DRAFT_FLAG_KEY, "true");
            // Also keep lightweight buyer info in sessionStorage for instant form restore
            sessionStorage.setItem("ayaan_rfq_form_draft", JSON.stringify(draft.buyerInfo));
          }
          resolve(true);
        };

        req.onerror = (err) => {
          console.warn("Failed to put RFQ draft record to IndexedDB:", err);
          resolve(false);
        };

        tx.oncomplete = () => {
          db.close();
        };
      } catch (err) {
        console.warn("Transaction error in saveRfqDraft:", err);
        resolve(false);
      }
    });
  } catch (err) {
    console.warn("saveRfqDraft failed:", err);
    return false;
  }
}

/**
 * Load the active RFQ draft. Returns null if none exists or if expired.
 */
export async function loadRfqDraft(): Promise<RfqDraftData | null> {
  try {
    const db = await openDatabase();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(DRAFT_KEY);

        req.onsuccess = () => {
          const result = req.result;
          if (!result) {
            resolve(null);
            return;
          }

          // Check expiry (7 days)
          if (result.savedAt && Date.now() - result.savedAt > DRAFT_MAX_AGE_MS) {
            clearRfqDraft();
            resolve(null);
            return;
          }

          resolve({
            savedAt: result.savedAt,
            buyerInfo: result.buyerInfo,
            items: result.items || [],
            customGarmentDraft: result.customGarmentDraft,
          });
        };

        req.onerror = () => {
          resolve(null);
        };

        tx.oncomplete = () => {
          db.close();
        };
      } catch (err) {
        console.warn("loadRfqDraft transaction error:", err);
        resolve(null);
      }
    });
  } catch (err) {
    console.warn("loadRfqDraft failed:", err);
    return null;
  }
}

/**
 * Clear the draft from IndexedDB and sessionStorage.
 * Call this only after the backend confirms successful 201 Created.
 */
export async function clearRfqDraft(): Promise<boolean> {
  try {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(DRAFT_FLAG_KEY);
      sessionStorage.removeItem("ayaan_rfq_form_draft");
      sessionStorage.removeItem("ayaan_intended_destination");
      sessionStorage.removeItem("ayaan_login_notice");
    }

    const db = await openDatabase();
    if (!db) return true;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(DRAFT_KEY);

        req.onsuccess = () => {
          resolve(true);
        };

        req.onerror = () => {
          resolve(false);
        };

        tx.oncomplete = () => {
          db.close();
        };
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Check whether an active draft exists in IndexedDB or sessionStorage.
 */
export async function hasRfqDraft(): Promise<boolean> {
  if (typeof window !== "undefined") {
    if (sessionStorage.getItem(DRAFT_FLAG_KEY)) return true;
  }
  const draft = await loadRfqDraft();
  return draft !== null;
}
