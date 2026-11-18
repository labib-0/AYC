"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRfq } from "@/lib/RfqContext";
import { useAuth } from "@/lib/AuthContext";
import { createRfq } from "@/lib/services/rfq";
import { securityService } from "@/services/security.service";
import HoneypotField from "@/components/common/HoneypotField";
import { 
  FileText, 
  Trash2, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowRight, 
  Building2, 
  Globe2, 
  Package, 
  Sparkles,
  MessageCircle,
  Plus,
  X,
  Upload,
  Eye,
  RotateCcw,
  ImageIcon,
  Download,
  RefreshCw
} from "lucide-react";
import { RfqReferenceImage } from "@/types/b2b";
import BUSINESS_PROFILE, { getWhatsAppUrl } from "@/config/business-profile";
import { saveRfqDraft, loadRfqDraft, clearRfqDraft } from "@/lib/rfq/draft-storage";

const COUNTRIES = [
  "United Arab Emirates",
  "Saudi Arabia",
  "United Kingdom",
  "United States",
  "Germany",
  "France",
  "Canada",
  "Australia",
  "Qatar",
  "Kuwait",
  "Bangladesh",
  "Italy",
  "Spain",
  "Netherlands",
];

export function getDhakaDateString(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    const d = new Date(date.getTime() + 6 * 3600 * 1000);
    return d.toISOString().split("T")[0];
  }
}

export function isValidFutureCalendarDate(dateStr: string): { valid: boolean; reason?: string } {
  if (!dateStr || !dateStr.trim()) return { valid: true };
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { valid: false, reason: "The target delivery date must be a real future calendar date (YYYY-MM-DD)." };
  }
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  if (month < 1 || month > 12) {
    return { valid: false, reason: "The target delivery date must be a real future calendar date (YYYY-MM-DD)." };
  }

  // Real Gregorian days in month calculation (handles leap year)
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth) {
    return { valid: false, reason: "The target delivery date must be a real future calendar date (YYYY-MM-DD)." };
  }

  // Strict Asia/Dhaka day comparison
  const todayDhaka = getDhakaDateString(new Date());
  if (dateStr < todayDhaka) {
    return { valid: false, reason: "The target delivery date must be a real future calendar date (YYYY-MM-DD)." };
  }

  return { valid: true };
}

export default function RfqPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const {
    rfqItems,
    addToRfq,
    removeFromRfq,
    updateRfqItemQuantity,
    updateRfqItemImage,
    addRfqItemReferenceImages,
    removeRfqItemReferenceImage,
    replaceRfqItemReferenceImage,
    setRfqItemReferenceImages,
    restoreRfqItems,
    clearRfq,
  } = useRfq();

  // Reference image upload, preview & error state
  const [previewImage, setPreviewImage] = useState<{ src: string; title: string; isCustom: boolean } | null>(null);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<{ itemId: string; index: number } | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const fileInputRefs = useRef<{ [itemId: string]: HTMLInputElement | null }>({});
  const replaceInputRefs = useRef<{ [itemId: string]: HTMLInputElement | null }>({});

  const handleImageUpload = async (
    itemId: string,
    fileList: FileList | File[] | null,
    replaceIndex?: number
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    const MAX_SIZE = 5 * 1024 * 1024;
    const validMimes = ["image/jpeg", "image/png", "image/webp"];

    // Validate size and format
    for (const f of files) {
      if (f.size > MAX_SIZE) {
        setImageUploadError("Reference image exceeds 5MB limit. Please upload an image under 5MB.");
        return;
      }
      if (!validMimes.includes(f.type)) {
        setImageUploadError("Unsupported image format. Please upload a PNG, JPG, or WebP image.");
        return;
      }
    }

    const currentItem = rfqItems.find((it) => it.id === itemId);
    const existingRefImages = currentItem?.referenceImages || [];

    if (replaceIndex === undefined) {
      if (existingRefImages.length >= 8) {
        setImageUploadError("Maximum 8 reference images per product line item reached.");
        return;
      }
    }

    setImageUploadError(null);

    // Limit files to remaining capacity
    const slotsAvailable = replaceIndex !== undefined ? 1 : Math.max(0, 8 - existingRefImages.length);
    const filesToUpload = files.slice(0, slotsAvailable);
    if (files.length > slotsAvailable && replaceIndex === undefined) {
      setImageUploadError(`Only ${slotsAvailable} image(s) could be added. Maximum 8 images per product.`);
    }

    if (filesToUpload.length === 0) return;

    let processedImages: RfqReferenceImage[] = [];

    // If authenticated customer, upload to backend directly for durable storage
    if (user) {
      try {
        const formData = new FormData();
        filesToUpload.forEach((file) => {
          formData.append("images[]", file);
        });
        const res = await fetch("/api/v1/rfq/upload-image", {
          method: "POST",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
          },
          body: formData,
        });

        if (res.ok) {
          const json = await res.json();
          const serverImages = json.data?.images;
          if (Array.isArray(serverImages) && serverImages.length > 0) {
            processedImages = serverImages.map((sImg: any, idx: number) => ({
              id: `ref_${Date.now()}_${idx}`,
              url: sImg.url,
              path: sImg.path,
              filename: sImg.filename,
              originalFilename: sImg.originalFilename || sImg.filename,
              mimeType: sImg.mimeType,
              size: sImg.size,
              displayOrder: (existingRefImages.length || 0) + idx,
            }));
          }
        }
      } catch (err) {
        console.warn("Direct image upload failed, falling back to local preview:", err);
      }
    }

    // Fallback: local FileReader data URL
    if (processedImages.length === 0) {
      const readers = filesToUpload.map(
        (file, idx) =>
          new Promise<RfqReferenceImage>((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
              resolve({
                id: `ref_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                url: e.target?.result as string,
                filename: file.name,
                originalFilename: file.name,
                mimeType: file.type,
                size: file.size,
                displayOrder: (existingRefImages.length || 0) + idx,
                rawFile: file,
                file: file,
              });
            };
            reader.readAsDataURL(file);
          })
      );
      processedImages = await Promise.all(readers);
    }

    if (processedImages.length > 0) {
      if (replaceIndex !== undefined && replaceIndex >= 0) {
        replaceRfqItemReferenceImage(itemId, replaceIndex, processedImages[0]);
      } else {
        addRfqItemReferenceImages(itemId, processedImages);
      }
    }
  };

  const handleDragOver = (e: React.DragEvent, itemId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverItemId(itemId);
  };

  const handleDragLeave = (e: React.DragEvent, itemId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragOverItemId === itemId) {
      setDragOverItemId(null);
    }
  };

  const handleDrop = async (e: React.DragEvent, itemId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverItemId(null);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleImageUpload(itemId, e.dataTransfer.files);
    }
  };

  // Form State
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [businessType, setBusinessType] = useState("Wholesale Distributor");
  const [website] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  const [destinationCountry, setDestinationCountry] = useState("United States");
  const [destinationCity, setDestinationCity] = useState("");
  const [shippingPort, setShippingPort] = useState("");
  const [targetDeliveryDate, setTargetDeliveryDate] = useState("");
  const [dateError, setDateError] = useState("");
  const [requestTitle, setRequestTitle] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);

  useEffect(() => {
    securityService.getFormToken("rfq-create").then(setFormToken);
  }, []);

  // Custom Item Specification State
  const [customItemName, setCustomItemName] = useState("");
  const [customItemQty, setCustomItemQty] = useState<number>(100);
  const [customItemTargetPrice, setCustomItemTargetPrice] = useState<string>("");
  const [showCustomModal, setShowCustomModal] = useState<boolean>(false);
  // Custom garment modal reference images
  const [customItemImages, setCustomItemImages] = useState<RfqReferenceImage[]>([]);
  const [customImageUploadError, setCustomImageUploadError] = useState<string | null>(null);
  const customImageInputRef = useRef<HTMLInputElement | null>(null);

  // Restore full draft from IndexedDB on initial mount
  useEffect(() => {
    let isMounted = true;
    async function restoreDraft() {
      try {
        const draft = await loadRfqDraft();
        if (!isMounted || !draft) return;

        if (draft.buyerInfo) {
          if (draft.buyerInfo.buyerName) setBuyerName(draft.buyerInfo.buyerName);
          if (draft.buyerInfo.buyerEmail) setBuyerEmail(draft.buyerInfo.buyerEmail);
          if (draft.buyerInfo.buyerPhone) setBuyerPhone(draft.buyerInfo.buyerPhone);
          if (draft.buyerInfo.companyName) setCompanyName(draft.buyerInfo.companyName);
          if (draft.buyerInfo.businessType) setBusinessType(draft.buyerInfo.businessType);
          if (draft.buyerInfo.taxNumber) setTaxNumber(draft.buyerInfo.taxNumber);
          if (draft.buyerInfo.destinationCountry) setDestinationCountry(draft.buyerInfo.destinationCountry);
          if (draft.buyerInfo.destinationCity) setDestinationCity(draft.buyerInfo.destinationCity);
          if (draft.buyerInfo.shippingPort) setShippingPort(draft.buyerInfo.shippingPort);
          if (draft.buyerInfo.targetDeliveryDate) setTargetDeliveryDate(draft.buyerInfo.targetDeliveryDate);
          if (draft.buyerInfo.requestTitle) setRequestTitle(draft.buyerInfo.requestTitle);
          if (draft.buyerInfo.generalNotes) setGeneralNotes(draft.buyerInfo.generalNotes);
        }

        if (draft.customGarmentDraft) {
          if (draft.customGarmentDraft.name) setCustomItemName(draft.customGarmentDraft.name);
          if (draft.customGarmentDraft.quantity) setCustomItemQty(draft.customGarmentDraft.quantity);
          if (draft.customGarmentDraft.targetPrice) setCustomItemTargetPrice(draft.customGarmentDraft.targetPrice);
          if (draft.customGarmentDraft.images && draft.customGarmentDraft.images.length > 0) {
            setCustomItemImages(
              draft.customGarmentDraft.images.map((img) => ({
                ...img,
                rawFile: img.file as File,
                file: img.file,
                url: img.previewUrl || (img.file ? URL.createObjectURL(img.file) : img.url || ""),
              }))
            );
          }
        }

        if (draft.items && draft.items.length > 0 && rfqItems.length === 0) {
          restoreRfqItems(
            draft.items.map((item) => ({
              ...item,
              brand: item.brand || "Ayaan",
              sku: item.sku || `SKU-${Date.now().toString(36).toUpperCase()}`,
              referenceImages: (item.referenceImages || []).map((img) => ({
                ...img,
                rawFile: img.file as File,
                file: img.file,
                url: img.previewUrl || (img.file ? URL.createObjectURL(img.file) : img.url || ""),
              })),
            }))
          );
        }
      } catch (err) {
        console.warn("Failed to restore RFQ draft from IndexedDB:", err);
      }
    }
    restoreDraft();
    return () => {
      isMounted = false;
    };
  }, []);

  // Automatically prefill customer profile when signed in
  useEffect(() => {
    if (user) {
      // Restore any guest-draft form values saved before login redirect
      if (typeof window !== "undefined") {
        const draftRaw = sessionStorage.getItem("ayaan_rfq_form_draft");
        if (draftRaw) {
          try {
            const draft = JSON.parse(draftRaw);
            if (draft.buyerName && !buyerName) setBuyerName(draft.buyerName);
            if (draft.buyerEmail && !buyerEmail) setBuyerEmail(draft.buyerEmail);
            if (draft.buyerPhone && !buyerPhone) setBuyerPhone(draft.buyerPhone);
            if (draft.companyName && !companyName) setCompanyName(draft.companyName);
            if (draft.businessType) setBusinessType(draft.businessType);
            if (draft.taxNumber && !taxNumber) setTaxNumber(draft.taxNumber);
            if (draft.destinationCountry) setDestinationCountry(draft.destinationCountry);
            if (draft.destinationCity && !destinationCity) setDestinationCity(draft.destinationCity);
            if (draft.shippingPort && !shippingPort) setShippingPort(draft.shippingPort);
            if (draft.targetDeliveryDate && !targetDeliveryDate) setTargetDeliveryDate(draft.targetDeliveryDate);
            if (draft.requestTitle && !requestTitle) setRequestTitle(draft.requestTitle);
            if (draft.generalNotes && !generalNotes) setGeneralNotes(draft.generalNotes);
          } catch {
            // Ignore corrupt draft
          }
          sessionStorage.removeItem("ayaan_rfq_form_draft");
        }
      }
      // Then prefill from profile for any still-empty fields
      if (user.name && !buyerName) setBuyerName(user.name);
      if (user.email && !buyerEmail) setBuyerEmail(user.email);
      if (user.phone && !buyerPhone) setBuyerPhone(user.phone);
      if (user.company_name && !companyName) setCompanyName(user.company_name);
      if (user.tax_id && !taxNumber) setTaxNumber(user.tax_id);
    }
  }, [user]);

  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRfqNumber, setSubmittedRfqNumber] = useState<string | null>(null);
  const [submittedRfqId, setSubmittedRfqId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  // Handle image uploads for the custom garment modal
  const handleCustomItemImageUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const MAX_SIZE = 5 * 1024 * 1024;
    const validMimes = ["image/jpeg", "image/png", "image/webp"];

    for (const f of files) {
      if (f.size > MAX_SIZE) {
        setCustomImageUploadError("Reference image exceeds 5MB limit.");
        return;
      }
      if (!validMimes.includes(f.type)) {
        setCustomImageUploadError("Unsupported format. Use PNG, JPG, or WebP.");
        return;
      }
    }

    const slotsAvailable = Math.max(0, 8 - customItemImages.length);
    const filesToProcess = files.slice(0, slotsAvailable);
    if (filesToProcess.length === 0) {
      setCustomImageUploadError("Maximum 8 reference images reached.");
      return;
    }
    setCustomImageUploadError(null);

    let newImages: RfqReferenceImage[] = [];

    // If authenticated, upload to backend for durable storage
    if (user) {
      try {
        const formData = new FormData();
        filesToProcess.forEach((file) => formData.append("images[]", file));
        const res = await fetch("/api/v1/rfq/upload-image", {
          method: "POST",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
          },
          body: formData,
        });
        if (res.ok) {
          const json = await res.json();
          const serverImages = json.data?.images;
          if (Array.isArray(serverImages) && serverImages.length > 0) {
            newImages = serverImages.map((sImg: any, idx: number) => ({
              id: `custom_ref_${Date.now()}_${idx}`,
              url: sImg.url,
              path: sImg.path,
              filename: sImg.filename,
              originalFilename: sImg.originalFilename || sImg.filename,
              mimeType: sImg.mimeType,
              size: sImg.size,
              displayOrder: customItemImages.length + idx,
            }));
          }
        }
      } catch {
        // Fall through to local preview
      }
    }

    // Fallback: local FileReader data URL preview
    if (newImages.length === 0) {
      const readers = filesToProcess.map(
        (file, idx) =>
          new Promise<RfqReferenceImage>((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
              resolve({
                id: `custom_ref_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                url: e.target?.result as string,
                filename: file.name,
                originalFilename: file.name,
                mimeType: file.type,
                size: file.size,
                displayOrder: customItemImages.length + idx,
                rawFile: file,
                file: file,
              });
            };
            reader.readAsDataURL(file);
          })
      );
      newImages = await Promise.all(readers);
    }

    setCustomItemImages((prev) => [...prev, ...newImages].slice(0, 8));
  };

  const handleAddCustomProduct = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!customItemName.trim()) return;

    const itemId = `custom_${Date.now()}`;
    addToRfq(
      {
        id: itemId,
        name: customItemName.trim(),
        slug: "custom-garment-order",
        brand: "Custom OEM/ODM",
        sku: `OEM-${Date.now().toString(36).toUpperCase()}`,
        moq: 50,
        wholesalePrice: customItemTargetPrice ? parseFloat(customItemTargetPrice) : 0,
      } as any,
      Math.max(50, customItemQty || 100),
      {
        targetPrice: customItemTargetPrice ? parseFloat(customItemTargetPrice) : undefined,
        buyerNotes: "Custom buyer apparel manufacturing specification",
        initialReferenceImages: customItemImages.length > 0 ? [...customItemImages] : undefined,
      } as any
    );

    setCustomItemName("");
    setCustomItemQty(100);
    setCustomItemTargetPrice("");
    setCustomItemImages([]);
    setCustomImageUploadError(null);
    setShowCustomModal(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    // Synchronous submission lock to prevent duplicate RFQ creation
    if (isSubmittingRef.current || isSubmitting) {
      return;
    }
    isSubmittingRef.current = true;

    if (!user) {
      isSubmittingRef.current = false;
      // Persist full draft (form fields, catalogue items, and binary images) to IndexedDB
      await saveRfqDraft({
        savedAt: Date.now(),
        buyerInfo: {
          buyerName,
          buyerEmail,
          buyerPhone,
          companyName,
          businessType,
          taxNumber,
          destinationCountry,
          destinationCity,
          shippingPort,
          targetDeliveryDate,
          requestTitle,
          generalNotes,
        },
        items: rfqItems.map((item) => ({
          ...item,
          referenceImages: (item.referenceImages || []).map((img) => ({
            id: img.id || `ref_${Date.now()}`,
            filename: img.filename || "reference_image",
            originalFilename: img.originalFilename || img.filename,
            mimeType: img.mimeType || "image/jpeg",
            size: img.size || 0,
            displayOrder: img.displayOrder || 0,
            file: img.rawFile || img.file,
            previewUrl: img.url,
            url: img.url,
            path: img.path,
          })),
        })),
        customGarmentDraft: customItemName.trim() ? {
          name: customItemName.trim(),
          quantity: customItemQty || 100,
          targetPrice: customItemTargetPrice,
          images: customItemImages.map((img) => ({
            id: img.id || `custom_ref_${Date.now()}`,
            filename: img.filename || "reference_image",
            originalFilename: img.originalFilename || img.filename,
            mimeType: img.mimeType || "image/jpeg",
            size: img.size || 0,
            displayOrder: img.displayOrder || 0,
            file: img.rawFile || img.file,
            previewUrl: img.url,
          })),
        } : undefined,
      });

      if (typeof window !== "undefined") {
        sessionStorage.setItem("ayaan_intended_destination", "/rfq");
        sessionStorage.setItem("ayaan_login_notice", "Please log in to submit an RFQ.");
      }
      router.push(`/login?returnUrl=${encodeURIComponent("/rfq")}&notice=${encodeURIComponent("Please log in to submit an RFQ.")}`);
      return;
    }

    let finalItems = [...rfqItems];
    if (finalItems.length === 0) {
      if (customItemName.trim()) {
        finalItems = [
          {
            id: `item_custom_${Date.now()}`,
            productId: "",
            productName: customItemName.trim(),
            productSlug: "custom-garment-order",
            brand: "Custom OEM/ODM",
            sku: `OEM-${Date.now().toString(36).toUpperCase()}`,
            image: "/placeholder.jpg",
            quantity: Math.max(50, customItemQty || 100),
            moq: 50,
            unitPrice: customItemTargetPrice ? parseFloat(customItemTargetPrice) : 0,
            targetPrice: customItemTargetPrice ? parseFloat(customItemTargetPrice) : undefined,
            buyerNotes: generalNotes.trim() || undefined,
          },
        ];
      } else {
        setErrorMsg("Please add at least one product or specify your custom garment requirement.");
        isSubmittingRef.current = false;
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
    }

    // Required field validation
    if (!buyerName.trim() || !buyerEmail.trim() || !companyName.trim() || !destinationCity.trim()) {
      setErrorMsg("Please fill in all required fields (Name, Email, Company, Destination City).");
      isSubmittingRef.current = false;
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(buyerEmail.trim())) {
      setErrorMsg("Please enter a valid work email address.");
      isSubmittingRef.current = false;
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    // Item quantity constraint validation
    const invalidQtyItem = finalItems.find((item) => !item.quantity || item.quantity <= 0);
    if (invalidQtyItem) {
      setErrorMsg("All quotation line items must specify a valid quantity greater than zero.");
      isSubmittingRef.current = false;
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    // Target delivery date calendar validity check
    if (targetDeliveryDate) {
      const dateCheck = isValidFutureCalendarDate(targetDeliveryDate);
      if (!dateCheck.valid) {
        const errorReason = dateCheck.reason || "The target delivery date must be a real future calendar date (YYYY-MM-DD).";
        setDateError(errorReason);
        setErrorMsg(errorReason);
        isSubmittingRef.current = false;
        if (typeof window !== "undefined") {
          const el = document.getElementById("rfq_target_delivery_date");
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }
    }

    setIsSubmitting(true);
    try {
      // Authenticated image upload for any pending raw files in draft items
      const uploadPendingFiles = async (images: RfqReferenceImage[]): Promise<RfqReferenceImage[]> => {
        const results: RfqReferenceImage[] = [];
        const pending: { file: File | Blob; orig: RfqReferenceImage }[] = [];

        for (const img of images) {
          if ((img.rawFile || img.file) && (!img.path || img.url.startsWith("data:") || img.url.startsWith("blob:"))) {
            pending.push({ file: (img.rawFile || img.file)!, orig: img });
          } else {
            results.push(img);
          }
        }

        if (pending.length > 0) {
          try {
            const formData = new FormData();
            pending.forEach(({ file, orig }) => {
              formData.append("images[]", file, orig.filename || "reference.jpg");
            });
            const res = await fetch("/api/v1/rfq/upload-image", {
              method: "POST",
              headers: {
                Accept: "application/json",
                Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
              },
              body: formData,
            });

            if (res.ok) {
              const json = await res.json();
              const serverImages = json.data?.images;
              if (Array.isArray(serverImages)) {
                serverImages.forEach((sImg: any, idx: number) => {
                  const orig = pending[idx]?.orig;
                  results.push({
                    id: sImg.id || orig?.id || `ref_${Date.now()}_${idx}`,
                    url: sImg.url,
                    path: sImg.path,
                    filename: sImg.filename,
                    originalFilename: sImg.originalFilename || orig?.filename,
                    mimeType: sImg.mimeType,
                    size: sImg.size,
                    displayOrder: orig?.displayOrder ?? results.length,
                  });
                });
              } else {
                pending.forEach(({ orig }) => results.push(orig));
              }
            } else {
              pending.forEach(({ orig }) => results.push(orig));
            }
          } catch (e) {
            console.warn("Failed to upload pending files:", e);
            pending.forEach(({ orig }) => results.push(orig));
          }
        }

        return results;
      };

      const itemsWithUploadedImages = await Promise.all(
        finalItems.map(async (item) => {
          if (item.referenceImages && item.referenceImages.length > 0) {
            const uploaded = await uploadPendingFiles(item.referenceImages);
            return {
              ...item,
              image: uploaded[0]?.url || item.image,
              referenceImages: uploaded,
            };
          }
          return item;
        })
      );

      const created = await createRfq({
        userId: String(user.id),
        buyerName: buyerName.trim(),
        buyerEmail: buyerEmail.trim(),
        buyerPhone: buyerPhone.trim(),
        companyName: companyName.trim(),
        businessType,
        website,
        taxNumber: taxNumber.trim(),
        destinationCountry,
        destinationCity: destinationCity.trim(),
        shippingPort: shippingPort.trim(),
        targetDeliveryDate,
        requestTitle: requestTitle.trim() || `${itemsWithUploadedImages.reduce((acc, i) => acc + i.quantity, 0)} Pcs Apparel for ${destinationCity.trim()}`,
        generalNotes: generalNotes.trim(),
        items: itemsWithUploadedImages.map((item) => ({
          ...item,
          image_url: item.image,
          reference_images: item.referenceImages || [],
        })),
        formToken: formToken || undefined,
        website_url_hp: honeypot,
      } as any);

      setSubmittedRfqNumber(created.rfqNumber);
      setSubmittedRfqId(created.id);
      await clearRfqDraft();
      clearRfq();
      setCustomItemName("");
      setCustomItemImages([]);
    } catch (err: any) {
      if (err?.status === 401 || err?.isAuthError) {
        if (typeof window !== "undefined") {
          sessionStorage.setItem("ayaan_intended_destination", "/rfq");
          sessionStorage.setItem("ayaan_login_notice", "Please log in to submit an RFQ.");
        }
        router.push(`/login?returnUrl=${encodeURIComponent("/rfq")}&notice=${encodeURIComponent("Please log in to submit an RFQ.")}`);
        return;
      }
      // Preserve form values on failure, display clear actionable message
      const rawError = err?.message || "Failed to submit quotation request. Please verify your details and try again.";
      const displayError = rawError.includes("Automated form submission detected")
        ? "Your quotation request could not be verified. Please ensure browser autofill is not modifying security fields, or refresh the page and try again."
        : rawError;
      setErrorMsg(displayError);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Loading State — only while auth check is in progress
  if (authLoading) {
    return (
      <div className="w-full min-h-[70vh] flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-muted-foreground">
            Verifying Customer Account...
          </p>
        </div>
      </div>
    );
  }

  // Success Confirmation Screen
  if (submittedRfqNumber) {
    return (
      <div className="w-full min-h-[70vh] py-16 px-4 flex items-center justify-center bg-background">
        <div className="max-w-xl w-full bg-card border border-border/80 rounded-3xl p-8 sm:p-12 text-center shadow-xl animate-in zoom-in-95 duration-200">
          <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-5">
            <CheckCircle2 size={36} />
          </div>
          <span className="text-[0.6875rem] font-bold uppercase tracking-widest text-primary bg-primary/10 px-3 py-1 rounded-full">
            Commercial Inquiry Received
          </span>
          <h1 className="text-2xl sm:text-3xl font-display font-bold uppercase tracking-tight text-foreground mt-3 mb-2">
            Quote Request Submitted
          </h1>
          <p className="text-sm text-muted-foreground mb-6">
            Your wholesale inquiry has been registered in our export sales system. Reference Number:
          </p>

          <div className="bg-secondary/60 border border-border/60 rounded-2xl p-4 mb-8 font-sans">
            <span className="text-xs uppercase font-bold text-muted-foreground tracking-wider block mb-1">
              Official Reference
            </span>
            <span className="text-2xl font-sans font-bold tabular-nums tracking-wider text-foreground">
              {submittedRfqNumber}
            </span>
          </div>

          <p className="text-xs font-sans text-muted-foreground leading-relaxed mb-8">
            Our international sales desk is reviewing your order specifications, MOQ compliance, and destination freight requirements. An official commercial quotation will be issued to your account.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 font-sans">
            <a
              href={getWhatsAppUrl(`Hello ${BUSINESS_PROFILE.name},\n\nI have submitted RFQ #${submittedRfqNumber}.\nPlease review our request.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#25D366]/15 text-[#25D366] hover:bg-[#25D366]/25 border border-[#25D366]/30 font-semibold text-xs uppercase tracking-wider transition-colors inline-flex items-center justify-center gap-2"
            >
              <MessageCircle size={15} />
              <span>Connect on WhatsApp</span>
            </a>
            <Link
              href={`/dashboard/quotes/${submittedRfqId}`}
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-foreground text-background font-semibold text-xs uppercase tracking-wider hover:opacity-90 transition-opacity"
            >
              Track Request Status
            </Link>
            <Link
              href="/search"
              className="w-full sm:w-auto px-6 py-3 rounded-full border border-border text-foreground font-semibold text-xs uppercase tracking-wider hover:bg-secondary transition-colors"
            >
              Browse Catalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-background min-h-screen py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[1728px] 2xl:max-w-[1760px] px-4 sm:px-6 lg:px-8 xl:px-8">
        
        {/* Page Header */}
        <div className="pb-6 border-b border-border/70 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FileText size={22} className="text-primary" />
              <h1 className="text-2xl sm:text-3xl font-display font-bold uppercase tracking-tight text-foreground">
                Request For Quotation (RFQ)
              </h1>
            </div>
            <p className="text-xs sm:text-sm font-sans text-muted-foreground mt-1">
              Direct commercial quote for bulk apparel export, custom manufacturing, and wholesale distribution.
            </p>
          </div>

          <Link
            href="/dashboard/quotes"
            className="inline-flex items-center gap-1.5 text-xs font-sans font-semibold text-foreground hover:underline uppercase tracking-wider"
          >
            <span>My Quote Requests</span>
            <ArrowRight size={13} />
          </Link>
        </div>

        {errorMsg && (
          <div data-testid="rfq-error-banner" className="mb-6 p-4 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-sm font-sans font-medium flex items-center gap-2">
            <AlertTriangle size={18} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {imageUploadError && (
          <div data-testid="rfq-image-error-banner" className="mb-6 p-4 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-sans font-medium flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <span>{imageUploadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setImageUploadError(null)}
              className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {!user && !authLoading && (
          <div
            data-testid="rfq-guest-banner"
            className="mb-6 p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 shadow-xs animate-in fade-in"
          >
            <div className="flex flex-col sm:flex-row sm:items-start gap-4">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                  <Building2 size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Login Required to Submit an RFQ
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    You are preparing an export quotation as a guest. You can configure your line items, quantities, and reference images now — but you must{" "}
                    <strong>sign in or create a free account</strong> before submitting. Your draft is preserved in this browser session.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 sm:flex-col lg:flex-row">
                <Link
                  href={`/login?returnUrl=${encodeURIComponent("/rfq")}&notice=${encodeURIComponent("Please log in to submit your RFQ.")}`}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-xs transition-colors cursor-pointer text-center whitespace-nowrap"
                >
                  Sign In
                </Link>
                <Link
                  href={`/register?returnUrl=${encodeURIComponent("/rfq")}`}
                  className="px-4 py-2 rounded-xl border border-amber-500/50 hover:bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold text-xs transition-colors cursor-pointer text-center whitespace-nowrap"
                >
                  Create Account
                </Link>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start font-sans">
          <HoneypotField value={honeypot} onChange={setHoneypot} />
          
          {/* LEFT COLUMN: MULTI-PRODUCT LINE ITEMS (7 Cols) */}
          <div className="lg:col-span-7 space-y-6">
            
            <div className="bg-card border border-border/70 rounded-2xl p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between pb-4 border-b border-border/60 mb-5 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Package size={18} className="text-foreground" />
                  <h2 className="text-sm font-display font-semibold uppercase tracking-wider text-foreground">
                    Selected Products ({rfqItems.length})
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCustomModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                    id="btn-add-custom-garment"
                  >
                    <Plus size={13} />
                    <span>Add Custom Garment</span>
                  </button>
                  {rfqItems.length > 0 && (
                    <button
                      type="button"
                      onClick={clearRfq}
                      className="text-xs font-bold text-destructive hover:underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </div>

              {rfqItems.length > 0 ? (
                <div className="space-y-4">
                  {rfqItems.map((item) => {
                    const isBelowMoq = item.quantity < item.moq;
                    const refImages = item.referenceImages || [];
                    // Custom garments (id starts with "custom_") have no real catalog image
                    const isCustomGarment = item.id.startsWith("custom_") || (!item.catalogImage && !item.image);
                    const catalogImg = isCustomGarment
                      ? null
                      : (item.catalogImage || item.image || null);

                    return (
                      <div
                        key={item.id}
                        data-testid={`rfq-item-${item.id}`}
                        className={`p-4 sm:p-5 rounded-2xl border transition-colors ${
                          dragOverItemId === item.id
                            ? "border-primary bg-primary/5 shadow-md"
                            : "border-border/70 bg-secondary/20"
                        } space-y-4`}
                      >
                        {/* ─── 1. CATALOG PRODUCT INFO & QUANTITY ROW ─── */}
                        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                            {/* Catalog Thumbnail Container */}
                            {catalogImg ? (
                            <div className="relative group w-16 h-20 rounded-xl bg-card border border-border/60 p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={catalogImg}
                                alt={item.productName}
                                className="w-full h-full object-contain cursor-pointer transition-transform group-hover:scale-105"
                                onClick={() =>
                                  setPreviewImage({
                                    src: catalogImg,
                                    title: `${item.productName} (Catalog Image)`,
                                    isCustom: false,
                                  })
                                }
                              />
                              <span
                                data-testid="badge-catalog"
                                className="absolute top-1 right-1 px-1 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-slate-200/90 dark:bg-slate-700/90 text-slate-700 dark:text-slate-300"
                              >
                                Catalog
                              </span>
                              <button
                                type="button"
                                aria-label="Preview catalog image"
                                onClick={() =>
                                  setPreviewImage({
                                    src: catalogImg,
                                    title: `${item.productName} (Catalog Image)`,
                                    isCustom: false,
                                  })
                                }
                                className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
                              >
                                <Eye size={15} />
                              </button>
                            </div>
                            ) : (
                            /* Custom garment — no catalog image; show neutral placeholder */
                            <div
                              data-testid="badge-custom-garment-placeholder"
                              className="w-16 h-20 rounded-xl bg-secondary/40 border border-border/60 flex flex-col items-center justify-center shrink-0 shadow-xs gap-1"
                            >
                              <Package size={20} className="text-muted-foreground/60" />
                              <span className="text-[8px] font-bold uppercase tracking-wider text-muted-foreground/70 text-center leading-tight px-1">
                                Custom
                              </span>
                            </div>
                            )}

                            <div className="min-w-0">
                              <span className="text-xs font-bold uppercase tracking-wider text-primary block">
                                {item.brand} • SKU: {item.sku || "N/A"}
                              </span>
                              <h3 className="text-sm font-bold text-foreground truncate max-w-[220px] sm:max-w-xs">
                                {item.productName}
                              </h3>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                                <span>MOQ: <strong className="text-foreground">{item.moq} pcs</strong></span>
                                {item.selectedSize && <span>• Size: <strong className="text-foreground">{item.selectedSize}</strong></span>}
                                {item.selectedColor && <span>• Color: <strong className="text-foreground">{item.selectedColor}</strong></span>}
                              </div>
                              <span className="text-xs text-muted-foreground block mt-0.5">
                                Wholesale Est: ${item.unitPrice?.toFixed(2)}/pc · {item.quantity.toLocaleString()} pcs total
                              </span>
                            </div>
                          </div>

                          {/* Quantity Controls & Remove Item */}
                          <div className="flex sm:flex-col items-end gap-2 self-stretch sm:self-auto justify-between sm:justify-center border-t sm:border-t-0 pt-3 sm:pt-0 border-border/50">
                            <div className="flex items-center gap-2">
                              <label className="text-xs font-semibold text-muted-foreground">Qty (PCS):</label>
                              <div className="flex items-center border border-border rounded-lg h-7 bg-card">
                                <button
                                  type="button"
                                  className="w-7 h-full flex items-center justify-center hover:bg-secondary rounded-l-lg transition-colors font-bold text-xs disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                  onClick={() => updateRfqItemQuantity(item.id, Math.max(item.moq, item.quantity - item.moq))}
                                  disabled={item.quantity <= item.moq}
                                  aria-label="Decrease quantity"
                                >
                                  −
                                </button>
                                <span className="px-2 text-center text-xs font-bold tabular-nums">
                                  {item.quantity.toLocaleString()}
                                </span>
                                <button
                                  type="button"
                                  className="w-7 h-full flex items-center justify-center hover:bg-secondary rounded-r-lg transition-colors font-bold text-xs cursor-pointer"
                                  onClick={() => updateRfqItemQuantity(item.id, item.quantity + item.moq)}
                                  aria-label="Increase quantity"
                                >
                                  +
                                </button>
                              </div>
                              <span className="text-xs text-muted-foreground tabular-nums">pcs</span>
                            </div>

                            {isBelowMoq && (
                              <span className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                <AlertTriangle size={11} />
                                Below MOQ ({item.moq})
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => removeFromRfq(item.id)}
                              className="text-xs text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                              title="Remove item from RFQ"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>

                        {/* ─── 2. DEDICATED CUSTOMER REFERENCE IMAGES SECTION ─── */}
                        <div
                          className="pt-3 border-t border-border/60"
                          onDragOver={(e) => handleDragOver(e, item.id)}
                          onDragLeave={(e) => handleDragLeave(e, item.id)}
                          onDrop={(e) => handleDrop(e, item.id)}
                        >
                          <div className="flex items-center justify-between pb-2 mb-2">
                            <div className="flex items-center gap-1.5">
                              <ImageIcon size={14} className="text-primary" />
                              <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                                Customer Reference Images
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-muted-foreground">
                              ({refImages.length}/8 images)
                            </span>
                          </div>

                          {/* Hidden Multi-file Input for Adding New Reference Images */}
                          <input
                            type="file"
                            multiple
                            ref={(el) => {
                              fileInputRefs.current[item.id] = el;
                            }}
                            onChange={(e) => {
                              if (e.target.files) {
                                handleImageUpload(item.id, e.target.files);
                                e.target.value = "";
                              }
                            }}
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            id={`rfq-file-input-${item.id}`}
                          />

                          {/* Hidden Single-file Input for Replacing an Image */}
                          <input
                            type="file"
                            ref={(el) => {
                              replaceInputRefs.current[item.id] = el;
                            }}
                            onChange={(e) => {
                              if (e.target.files && replaceTarget?.itemId === item.id) {
                                handleImageUpload(item.id, e.target.files, replaceTarget.index);
                                e.target.value = "";
                                setReplaceTarget(null);
                              }
                            }}
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            id={`rfq-replace-input-${item.id}`}
                          />

                          {/* CASE 1: EMPTY STATE — No Reference Images Uploaded */}
                          {refImages.length === 0 ? (
                            <div
                              data-testid={`rfq-reference-empty-${item.id}`}
                              onClick={() => fileInputRefs.current[item.id]?.click()}
                              className="group p-4 rounded-xl border-2 border-dashed border-border/80 hover:border-primary/50 bg-secondary/10 hover:bg-secondary/20 transition-all cursor-pointer flex flex-col items-center justify-center text-center gap-1.5"
                            >
                              <div className="p-2 rounded-full bg-secondary/60 text-muted-foreground group-hover:text-primary transition-colors">
                                <Upload size={18} />
                              </div>
                              <p className="text-xs font-bold text-foreground">
                                No reference images uploaded
                              </p>
                              <p className="text-[11px] text-muted-foreground max-w-sm">
                                Optional — Upload product references, garment designs or tech-pack images
                              </p>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  fileInputRefs.current[item.id]?.click();
                                }}
                                className="mt-1 px-3 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                              >
                                <Plus size={12} />
                                <span>Upload Images</span>
                              </button>
                              <span className="text-[10px] text-muted-foreground/70">
                                PNG, JPG, WebP up to 5MB each (max 8 images) • Drag & drop supported
                              </span>
                            </div>
                          ) : (
                            /* CASE 2: POPULATED STATE — Customer Reference Images Gallery */
                            <div className="space-y-3" data-testid={`rfq-reference-gallery-${item.id}`}>
                              <div className="flex flex-wrap gap-2.5 items-center">
                                {refImages.map((refImg, rIdx) => (
                                  <div
                                    key={refImg.id || `ref_${rIdx}`}
                                    data-testid={`rfq-reference-thumb-${item.id}-${rIdx}`}
                                    className="relative group w-20 h-24 rounded-xl bg-card border border-border/70 overflow-hidden shadow-2xs shrink-0 flex items-center justify-center"
                                  >
                                    {/* Thumbnail Image */}
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={refImg.url}
                                      alt={refImg.originalFilename || `Reference ${rIdx + 1}`}
                                      className="w-full h-full object-cover cursor-pointer transition-transform group-hover:scale-105"
                                      onClick={() =>
                                        setPreviewImage({
                                          src: refImg.url,
                                          title: `${item.productName} — Reference #${rIdx + 1} (${refImg.originalFilename || refImg.filename || "Image"})`,
                                          isCustom: true,
                                        })
                                      }
                                    />

                                    {/* Reference Index Badge */}
                                    <span
                                      data-testid="badge-custom-reference"
                                      className="absolute top-1 left-1 px-1 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-amber-500 text-slate-950 shadow-xs z-10"
                                    >
                                      #{rIdx + 1}
                                    </span>

                                    {/* Hover Actions Overlay */}
                                    <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 transition-opacity p-1">
                                      {/* Preview (Lightbox) */}
                                      <button
                                        type="button"
                                        aria-label="Preview reference image"
                                        onClick={() =>
                                          setPreviewImage({
                                            src: refImg.url,
                                            title: `${item.productName} — Reference #${rIdx + 1}`,
                                            isCustom: true,
                                          })
                                        }
                                        className="p-1 rounded-full bg-slate-800/80 hover:bg-slate-700 text-white transition-colors cursor-pointer"
                                        title="Preview full size"
                                      >
                                        <Eye size={12} />
                                      </button>

                                      {/* Replace */}
                                      <button
                                        type="button"
                                        aria-label="Replace this reference image"
                                        onClick={() => {
                                          setReplaceTarget({ itemId: item.id, index: rIdx });
                                          replaceInputRefs.current[item.id]?.click();
                                        }}
                                        className="p-1 rounded-full bg-slate-800/80 hover:bg-slate-700 text-amber-400 transition-colors cursor-pointer"
                                        title="Replace with new photo"
                                      >
                                        <RefreshCw size={12} />
                                      </button>

                                      {/* Remove */}
                                      <button
                                        type="button"
                                        aria-label="Remove this reference image"
                                        onClick={() => removeRfqItemReferenceImage(item.id, rIdx)}
                                        className="p-1 rounded-full bg-slate-800/80 hover:bg-rose-600 text-white transition-colors cursor-pointer"
                                        title="Remove photo"
                                      >
                                        <X size={12} />
                                      </button>
                                    </div>
                                  </div>
                                ))}

                                {/* + Add More Slot (if fewer than 8 images) */}
                                {refImages.length < 8 && (
                                  <button
                                    type="button"
                                    onClick={() => fileInputRefs.current[item.id]?.click()}
                                    className="w-20 h-24 rounded-xl border-2 border-dashed border-border/80 hover:border-primary/50 bg-secondary/10 hover:bg-secondary/20 flex flex-col items-center justify-center text-muted-foreground hover:text-primary transition-all cursor-pointer gap-1 shrink-0"
                                    title="Add another reference image"
                                  >
                                    <Plus size={16} />
                                    <span className="text-[10px] font-bold uppercase tracking-wider">
                                      Add More
                                    </span>
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                                <span>
                                  Drag and drop additional photos directly onto this card to add more.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setRfqItemReferenceImages(item.id, [])}
                                  className="text-[10px] font-bold text-destructive hover:underline cursor-pointer flex items-center gap-1"
                                >
                                  <RotateCcw size={10} />
                                  <span>Clear References</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="p-5 rounded-2xl border border-dashed border-border/80 bg-secondary/15 space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0 mt-0.5">
                        <Sparkles size={18} />
                      </div>
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                          Custom Apparel or Bulk Manufacturing Requirement
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                          Do not have items from our online catalog? Enter your custom garment requirements, fabric composition, or private label specs below.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2">
                      <div className="sm:col-span-7 space-y-1">
                        <label htmlFor="custom_item_name" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Garment / Apparel Description *
                        </label>
                        <input
                          type="text"
                          id="custom_item_name"
                          name="custom_item_name"
                          placeholder="e.g. 100% Combed Cotton T-Shirt, 240 GSM, Custom Wash"
                          value={customItemName}
                          onChange={(e) => setCustomItemName(e.target.value)}
                          className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-card text-foreground focus:ring-1 focus:ring-primary outline-none"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label htmlFor="custom_item_qty" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Target Qty (PCS)
                        </label>
                        <input
                          type="number"
                          id="custom_item_qty"
                          name="custom_item_qty"
                          min={50}
                          step={50}
                          value={customItemQty}
                          onChange={(e) => setCustomItemQty(Math.max(1, parseInt(e.target.value) || 100))}
                          className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-card text-foreground focus:ring-1 focus:ring-primary outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label htmlFor="custom_item_price" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Target $/Pc
                        </label>
                        <input
                          type="number"
                          id="custom_item_price"
                          name="custom_item_price"
                          step={0.1}
                          placeholder="$3.50"
                          value={customItemTargetPrice}
                          onChange={(e) => setCustomItemTargetPrice(e.target.value)}
                          className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-card text-foreground focus:ring-1 focus:ring-primary outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-muted-foreground">
                        Minimum commercial production batch: 50 pcs
                      </span>
                      <button
                        type="button"
                        id="btn-add-custom-line-item"
                        onClick={handleAddCustomProduct}
                        disabled={!customItemName.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-foreground text-background text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer shadow-xs"
                      >
                        <Plus size={13} />
                        <span>Add To Line Items</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-center py-4">
                    <span className="text-xs text-muted-foreground">
                      Prefer selecting existing styles?{" "}
                      <Link href="/search" className="text-primary font-bold hover:underline inline-flex items-center gap-1">
                        <span>Browse Export Catalog</span>
                        <ArrowRight size={12} />
                      </Link>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* General Buyer Instructions & Notes */}
            <div className="bg-card border border-border/70 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Custom Specifications & Export Notes
              </h2>

              <div className="space-y-1.5">
                <label htmlFor="rfq_request_title" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Request Title / Reference Name
                </label>
                <input
                  type="text"
                  id="rfq_request_title"
                  name="request_title"
                  placeholder="e.g. 500 Nike T-Shirts for Dubai Retail Chain"
                  value={requestTitle}
                  onChange={(e) => setRequestTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rfq_general_notes" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Size Breakdown, Color Assortment & Custom Packaging Instructions
                </label>
                <textarea
                  rows={4}
                  id="rfq_general_notes"
                  name="general_notes"
                  placeholder="e.g. Please supply size breakdown: S: 100, M: 200, L: 200. Custom polybag packaging with barcode stickers required."
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

          </div>

          {/* RIGHT COLUMN: BUYER & DESTINATION DETAILS (5 Cols) */}
          <div className="lg:col-span-5 space-y-6">
            
            <div className="bg-card border border-border/70 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-border/60">
                <Building2 size={18} className="text-foreground" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Buyer & Company Information
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="rfq_buyer_name" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    id="rfq_buyer_name"
                    name="buyer_name"
                    autoComplete="name"
                    placeholder="e.g. Tariq Al-Mansoor"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="rfq_company_name" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Company / Organization Name *
                  </label>
                  <input
                    type="text"
                    required
                    id="rfq_company_name"
                    name="company_name"
                    autoComplete="organization"
                    placeholder="e.g. Gulf Apparel Trading LLC"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="rfq_buyer_email" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Work Email *
                  </label>
                  <input
                    type="email"
                    required
                    id="rfq_buyer_email"
                    name="buyer_email"
                    autoComplete="email"
                    placeholder="buyer@company.com"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="rfq_buyer_phone" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Phone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    id="rfq_buyer_phone"
                    name="buyer_phone"
                    autoComplete="tel"
                    placeholder="+971 50 123 4567"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="rfq_business_type" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Business Type
                  </label>
                  <select
                    id="rfq_business_type"
                    name="business_type"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  >
                    <option value="Wholesale Distributor">Wholesale Distributor</option>
                    <option value="Retail Chain">Retail Chain</option>
                    <option value="Brand / Label Importer">Brand / Label Importer</option>
                    <option value="E-Commerce Seller">E-Commerce Seller</option>
                    <option value="Corporate Buying Agent">Corporate Buying Agent</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="rfq_tax_number" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Tax / VAT ID (Optional)
                  </label>
                  <input
                    type="text"
                    id="rfq_tax_number"
                    name="tax_number"
                    placeholder="e.g. TRN-10029381"
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Destination & Logistics */}
            <div className="bg-card border border-border/70 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-border/60">
                <Globe2 size={18} className="text-foreground" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Destination & Shipping Requirements
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label htmlFor="rfq_destination_country" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Destination Country *
                  </label>
                  <select
                    id="rfq_destination_country"
                    name="destination_country"
                    autoComplete="country-name"
                    value={destinationCountry}
                    onChange={(e) => setDestinationCountry(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="rfq_destination_city" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Destination City *
                  </label>
                  <input
                    type="text"
                    required
                    id="rfq_destination_city"
                    name="destination_city"
                    autoComplete="address-level2"
                    placeholder="e.g. Dubai"
                    value={destinationCity}
                    onChange={(e) => setDestinationCity(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="rfq_shipping_port" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Discharge Port / Airport
                  </label>
                  <input
                    type="text"
                    id="rfq_shipping_port"
                    name="shipping_port"
                    placeholder="e.g. Jebel Ali / DXB Air"
                    value={shippingPort}
                    onChange={(e) => setShippingPort(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="rfq_target_delivery_date" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Target Delivery Date
                    </label>
                    {dateError && (
                      <span className="text-[11px] text-destructive font-semibold">
                        Real future date required
                      </span>
                    )}
                  </div>
                  <input
                    type="date"
                    id="rfq_target_delivery_date"
                    name="target_delivery_date"
                    min={getDhakaDateString(new Date())}
                    value={targetDeliveryDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTargetDeliveryDate(val);
                      if (val) {
                        const check = isValidFutureCalendarDate(val);
                        if (!check.valid) {
                          setDateError(check.reason || "The target delivery date must be a real future calendar date (YYYY-MM-DD).");
                        } else {
                          setDateError("");
                        }
                      } else {
                        setDateError("");
                      }
                    }}
                    className={`w-full px-3.5 py-2 rounded-xl border ${
                      dateError ? "border-destructive ring-1 ring-destructive" : "border-border"
                    } bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none`}
                  />
                  {dateError && (
                    <p className="text-[11px] text-destructive font-medium mt-0.5">{dateError}</p>
                  )}
                </div>
              </div>

              {/* Submit CTA */}
              <div className="pt-4 border-t border-border/60">
                {errorMsg && (
                  <div data-testid="rfq-submit-error-banner" className="mb-4 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-sans font-medium flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}
                <button
                  type="submit"
                  id="btn-submit-rfq"
                  disabled={isSubmitting || (rfqItems.length === 0 && !customItemName.trim())}
                  className="w-full py-3.5 rounded-full bg-foreground text-background font-bold text-xs uppercase tracking-wider hover:opacity-90 transition-all duration-200 cursor-pointer shadow-md disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 flex items-center justify-center gap-2 font-display"
                >
                  <FileText size={16} />
                  <span>
                    {isSubmitting
                      ? "Submitting Inquiry..."
                      : rfqItems.length === 0 && customItemName.trim()
                      ? "Submit Custom Quotation Request"
                      : "Submit Quotation Request"}
                  </span>
                </button>
                <p className="text-xs text-muted-foreground text-center mt-2.5">
                  Free non-binding B2B quote. Official commercial invoice prepared by {BUSINESS_PROFILE.name} exports.
                </p>
              </div>
            </div>

          </div>

        </form>

        {/* Custom Item Modal */}
        {showCustomModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="w-full max-w-lg bg-card border border-border/80 rounded-3xl p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-border/60">
                <div className="flex items-center gap-2">
                  <Package size={18} className="text-primary" />
                  <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
                    Add Custom Apparel Item
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomModal(false);
                    setCustomItemImages([]);
                    setCustomImageUploadError(null);
                  }}
                  className="text-muted-foreground hover:text-foreground p-1 rounded-full cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label htmlFor="modal_custom_item_name" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Garment Name / Fabric Description *
                  </label>
                  <input
                    type="text"
                    required
                    id="modal_custom_item_name"
                    name="modal_custom_item_name"
                    placeholder="e.g. 100% Cotton Heavyweight Fleece Hoodie"
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="modal_custom_item_qty" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Target Quantity (PCS)
                    </label>
                    <input
                      type="number"
                      id="modal_custom_item_qty"
                      name="modal_custom_item_qty"
                      min={50}
                      step={50}
                      value={customItemQty}
                      onChange={(e) => setCustomItemQty(Math.max(1, parseInt(e.target.value) || 100))}
                      className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="modal_custom_item_price" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Target Price / Pc ($)
                    </label>
                    <input
                      type="number"
                      id="modal_custom_item_price"
                      name="modal_custom_item_price"
                      step={0.1}
                      placeholder="$8.50"
                      value={customItemTargetPrice}
                      onChange={(e) => setCustomItemTargetPrice(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-xs text-foreground focus:ring-1 focus:ring-primary outline-none"
                    />
                  </div>
                </div>

                {/* Reference Images Upload Section */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <ImageIcon size={12} />
                      Reference Images
                      <span className="font-normal text-muted-foreground/70 normal-case">(Optional — tech packs, design refs)</span>
                    </label>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {customItemImages.length}/8
                    </span>
                  </div>

                  {/* Hidden file input */}
                  <input
                    type="file"
                    multiple
                    ref={customImageInputRef}
                    onChange={(e) => {
                      if (e.target.files) {
                        handleCustomItemImageUpload(e.target.files);
                        e.target.value = "";
                      }
                    }}
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    id="modal_custom_image_input"
                    data-testid="custom-garment-image-input"
                  />

                  {customImageUploadError && (
                    <div className="p-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-[11px] flex items-center justify-between gap-2">
                      <span>{customImageUploadError}</span>
                      <button type="button" onClick={() => setCustomImageUploadError(null)} className="cursor-pointer">
                        <X size={12} />
                      </button>
                    </div>
                  )}

                  {customItemImages.length === 0 ? (
                    <button
                      type="button"
                      data-testid="custom-garment-upload-btn"
                      onClick={() => customImageInputRef.current?.click()}
                      className="w-full p-3 rounded-xl border-2 border-dashed border-border/80 hover:border-primary/50 bg-secondary/10 hover:bg-secondary/20 transition-all cursor-pointer flex flex-col items-center gap-1.5 text-muted-foreground hover:text-primary"
                    >
                      <Upload size={16} />
                      <span className="text-[11px] font-bold">Upload Reference Images</span>
                      <span className="text-[10px] text-muted-foreground/70">PNG, JPG, WebP up to 5MB each (max 8)</span>
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        {customItemImages.map((img, idx) => (
                          <div
                            key={img.id || `cimg_${idx}`}
                            data-testid={`custom-garment-ref-thumb-${idx}`}
                            className="relative group w-16 h-16 rounded-lg bg-card border border-border/70 overflow-hidden shadow-xs"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img.url}
                              alt={img.originalFilename || `Ref ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                              <button
                                type="button"
                                onClick={() => setCustomItemImages((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1 rounded-full bg-rose-600 text-white cursor-pointer"
                                aria-label="Remove reference image"
                              >
                                <X size={10} />
                              </button>
                            </div>
                            <span className="absolute top-0.5 left-0.5 px-1 py-0.5 rounded text-[7px] font-bold bg-amber-500 text-slate-950">
                              #{idx + 1}
                            </span>
                          </div>
                        ))}
                        {customItemImages.length < 8 && (
                          <button
                            type="button"
                            onClick={() => customImageInputRef.current?.click()}
                            className="w-16 h-16 rounded-lg border-2 border-dashed border-border/80 hover:border-primary/50 bg-secondary/10 hover:bg-secondary/20 flex items-center justify-center text-muted-foreground hover:text-primary transition-all cursor-pointer"
                            title="Add more reference images"
                          >
                            <Plus size={14} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setCustomItemImages([])}
                        className="text-[10px] font-bold text-destructive hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <RotateCcw size={9} />
                        Clear all images
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomModal(false);
                    setCustomItemImages([]);
                    setCustomImageUploadError(null);
                  }}
                  className="px-4 py-2 rounded-full border border-border bg-card hover:bg-secondary text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddCustomProduct}
                  disabled={!customItemName.trim()}
                  className="px-5 py-2 rounded-full bg-foreground text-background text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer shadow-xs"
                >
                  Add Item
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Lightbox / Image Preview Modal */}
        {previewImage && (
          <div
            data-testid="rfq-image-preview-modal"
            className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-ink/75 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setPreviewImage(null)}
          >
            <div
              className="relative bg-card border border-border/80 rounded-2xl sm:rounded-3xl p-5 max-w-lg w-full shadow-2xl flex flex-col items-center gap-4 animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between w-full border-b border-border pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-bold text-foreground truncate max-w-[260px]">
                    {previewImage.title}
                  </span>
                  {previewImage.isCustom && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                      Custom Reference
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={previewImage.src}
                    download="reference-image"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    title="Download full size image"
                    aria-label="Download image"
                  >
                    <Download size={16} />
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewImage(null)}
                    className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    aria-label="Close image preview"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              <div className="w-full flex items-center justify-center p-3 bg-secondary/30 rounded-2xl max-h-[65vh] overflow-hidden border border-border/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewImage.src}
                  alt={previewImage.title}
                  className="max-h-[58vh] max-w-full object-contain rounded-xl shadow-xs"
                />
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
