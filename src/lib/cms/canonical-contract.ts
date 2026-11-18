/**
 * src/lib/cms/canonical-contract.ts
 *
 * CANONICAL CMS SECTION CONTRACT & NORMALIZATION LAYER
 *
 * Enforces a single authoritative data structure for CMS page sections across:
 * - Admin Page Builder editor
 * - Frontend save service
 * - Laravel API validation & persistence
 * - Public storefront renderers
 * - Preview modal
 */

import {
  CmsSection,
  CmsSectionType,
  HeroBannerData,
  RichTextData,
  ImageTextData,
  FeatureGridData,
  FaqAccordionData,
  GalleryGridData,
  CallToActionData,
  FormSectionData,
  CmsPage,
} from "@/types/cms";

/**
 * 1. Normalizes a Hero Banner section data object into the canonical contract:
 * - title: string (canonical headline)
 * - subtitle: string (canonical rich-text subheadline / description)
 * - headingLevel: "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
 * - badge: string | null (eyebrow pill)
 * - imageUrl / mobileImageUrl: string | null
 * - alignment: "left" | "center" | "right"
 * - overlayOpacity: number (0 - 100)
 * - ctaText / ctaUrl / ctaVariant
 * - secondaryCtaText / secondaryCtaUrl
 */
export function normalizeHeroBannerData(raw: any): HeroBannerData & {
  align?: string;
  headline?: string;
  heading?: string;
  description?: string;
} {
  if (!raw || typeof raw !== "object") {
    return {
      title: "",
      subtitle: "",
      headingLevel: "h1",
      headingTag: "h1",
      badge: "",
      alignment: "center",
      align: "center",
      overlayOpacity: 40,
      ctaVariant: "primary",
    };
  }

  // Canonical title (headline)
  const title = String(
    raw.title !== undefined && raw.title !== null
      ? raw.title
      : raw.headline !== undefined && raw.headline !== null
      ? raw.headline
      : raw.heading !== undefined && raw.heading !== null
      ? raw.heading
      : ""
  ).trim();

  // Canonical subtitle (description / subheadline)
  const subtitle = String(
    raw.subtitle !== undefined && raw.subtitle !== null
      ? raw.subtitle
      : raw.description !== undefined && raw.description !== null
      ? raw.description
      : raw.subheadline !== undefined && raw.subheadline !== null
      ? raw.subheadline
      : raw.content !== undefined && raw.content !== null
      ? raw.content
      : ""
  ).trim();

  // Heading level normalization
  const validHeadingTags = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
  const rawTag = String(
    raw.headingLevel || raw.headingTag || raw.heading_level || raw.heading_tag || "h1"
  ).toLowerCase();
  const headingLevel = (validHeadingTags.includes(rawTag as any)
    ? rawTag
    : "h1") as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

  const badge =
    raw.badge !== undefined && raw.badge !== null
      ? String(raw.badge).trim()
      : raw.eyebrow !== undefined && raw.eyebrow !== null
      ? String(raw.eyebrow).trim()
      : undefined;

  const imageUrl =
    raw.imageUrl || raw.image_url || raw.image || undefined;
  const mobileImageUrl =
    raw.mobileImageUrl || raw.mobile_image_url || raw.mobile_image || undefined;

  const rawAlignment = raw.alignment || raw.align;
  const validAlignments = ["left", "center", "right"] as const;
  const alignment = validAlignments.includes(rawAlignment)
    ? rawAlignment
    : "center";

  const overlayOpacity =
    typeof raw.overlayOpacity === "number"
      ? Math.min(Math.max(raw.overlayOpacity, 0), 100)
      : typeof raw.overlay_opacity === "number"
      ? Math.min(Math.max(raw.overlay_opacity, 0), 100)
      : 40;

  const ctaText =
    raw.ctaText || raw.cta_primary_label || raw.cta_text || undefined;
  const ctaUrl =
    raw.ctaUrl || raw.cta_primary_url || raw.cta_url || undefined;
  const ctaVariant = ["primary", "secondary", "outline"].includes(raw.ctaVariant)
    ? raw.ctaVariant
    : "primary";

  const secondaryCtaText =
    raw.secondaryCtaText ||
    raw.cta_secondary_label ||
    raw.secondary_cta_text ||
    undefined;
  const secondaryCtaUrl =
    raw.secondaryCtaUrl ||
    raw.cta_secondary_url ||
    raw.secondary_cta_url ||
    undefined;

  return {
    title,
    headingLevel,
    headingTag: headingLevel,
    subtitle,
    badge,
    imageUrl,
    mobileImageUrl,
    alignment,
    align: alignment,
    overlayOpacity,
    ctaText,
    ctaUrl,
    ctaVariant,
    secondaryCtaText,
    secondaryCtaUrl,
    // Preserve legacy aliases so older consumer code receives identical values
    ...(title ? { headline: title, heading: title } : {}),
    ...(subtitle ? { description: subtitle, subheadline: subtitle, content: subtitle } : {}),
  } as HeroBannerData & { align?: string; headline?: string; heading?: string; description?: string };
}

/**
 * 2. Normalizes a Rich Text section data object
 */
export function normalizeRichTextData(raw: any): RichTextData & {
  title?: string;
  containerWidth?: string;
  enableProse?: boolean;
} {
  if (!raw || typeof raw !== "object") {
    return { content: "" };
  }

  const heading = raw.heading || raw.title || undefined;
  const subheading = raw.subheading || raw.subtitle || undefined;
  const content = String(raw.content || raw.body || raw.text || "").trim();
  const rawWidth = raw.maxWidth || raw.containerWidth;
  const maxWidth = ["narrow", "normal", "wide", "full"].includes(rawWidth)
    ? rawWidth
    : "normal";

  return {
    heading,
    subheading,
    content,
    maxWidth: maxWidth as any,
    title: heading,
    containerWidth: maxWidth,
    enableProse: raw.enableProse !== false,
  };
}

/**
 * 3. Normalizes an Image + Text section data object
 */
export function normalizeImageTextData(raw: any): ImageTextData & {
  title?: string;
  description?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { heading: "", content: "" };
  }

  const heading = String(raw.heading || raw.title || "").trim();
  const content = String(raw.content || raw.description || raw.body || "").trim();

  return {
    heading,
    title: heading,
    content,
    description: content,
    imageUrl: raw.imageUrl || raw.image_url || raw.image || undefined,
    imageAlt: raw.imageAlt || raw.image_alt || raw.alt || undefined,
    imagePosition: raw.imagePosition === "right" ? "right" : "left",
    ctaText: raw.ctaText || raw.cta_text || undefined,
    ctaUrl: raw.ctaUrl || raw.cta_url || undefined,
    badge: raw.badge || raw.eyebrow || undefined,
  };
}

/**
 * 4. Normalizes a Feature Grid section data object
 */
export function normalizeFeatureGridData(raw: any): FeatureGridData & {
  title?: string;
  features?: any[];
} {
  if (!raw || typeof raw !== "object") {
    return { columns: 3, items: [] };
  }

  const heading = raw.heading || raw.title || undefined;
  const subheading = raw.subheading || raw.subtitle || undefined;
  const rawItems = raw.items || raw.features;
  const columns = [2, 3, 4].includes(Number(raw.columns)) ? Number(raw.columns) : 3;

  const items = Array.isArray(rawItems)
    ? rawItems.map((item: any, i: number) => ({
        id: item.id || `f_${Date.now()}_${i}`,
        title: item.title || item.heading || "",
        description: item.description || item.content || "",
        icon: item.icon || undefined,
        linkUrl: item.linkUrl || item.link_url || undefined,
      }))
    : [];

  return {
    heading,
    title: heading,
    subheading,
    columns: columns as 2 | 3 | 4,
    items,
    features: items,
  };
}

/**
 * 5. Normalizes an FAQ Accordion section data object
 */
export function normalizeFaqAccordionData(raw: any): FaqAccordionData & {
  title?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { items: [] };
  }

  const heading = raw.heading || raw.title || undefined;
  const subheading = raw.subheading || raw.subtitle || undefined;
  const rawItems = raw.items || raw.faqs;

  const items = Array.isArray(rawItems)
    ? rawItems.map((item: any, i: number) => ({
        id: item.id || `faq_${Date.now()}_${i}`,
        question: item.question || item.q || "",
        answer: item.answer || item.a || "",
      }))
    : [];

  return {
    heading,
    title: heading,
    subheading,
    items,
  };
}

/**
 * 6. Normalizes a Gallery Grid section data object
 */
export function normalizeGalleryGridData(raw: any): GalleryGridData & {
  title?: string;
  images?: any[];
} {
  if (!raw || typeof raw !== "object") {
    return { columns: 3, items: [] };
  }

  const heading = raw.heading || raw.title || undefined;
  const subheading = raw.subheading || raw.subtitle || undefined;
  const rawItems = raw.items || raw.images;
  const columns = [2, 3, 4].includes(Number(raw.columns)) ? Number(raw.columns) : 3;

  const items = Array.isArray(rawItems)
    ? rawItems.map((item: any, i: number) => ({
        id: item.id || `gal_${Date.now()}_${i}`,
        imageUrl: item.imageUrl || item.image_url || item.url || "",
        caption: item.caption || undefined,
        alt: item.alt || undefined,
      }))
    : [];

  return {
    heading,
    title: heading,
    subheading,
    columns: columns as 2 | 3 | 4,
    items,
    images: items,
  };
}

/**
 * 7. Normalizes a Call to Action section data object
 */
export function normalizeCallToActionData(raw: any): CallToActionData & {
  primaryCtaText?: string;
  primaryCtaUrl?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { title: "" };
  }

  const title = raw.title || raw.heading || "";
  const subtitle = raw.subtitle || raw.description || undefined;
  const primaryBtnText =
    raw.primaryBtnText || raw.primaryCtaText || raw.ctaText || raw.btn_text || undefined;
  const primaryBtnUrl =
    raw.primaryBtnUrl || raw.primaryCtaUrl || raw.ctaUrl || raw.btn_url || undefined;
  const secondaryBtnText =
    raw.secondaryBtnText || raw.secondaryCtaText || undefined;
  const secondaryBtnUrl =
    raw.secondaryBtnUrl || raw.secondaryCtaUrl || undefined;
  const backgroundColor = ["navy", "orange", "slate", "default"].includes(raw.backgroundColor)
    ? raw.backgroundColor
    : "default";

  return {
    title,
    subtitle,
    primaryBtnText,
    primaryBtnUrl,
    secondaryBtnText,
    secondaryBtnUrl,
    backgroundColor: backgroundColor as any,
    primaryCtaText: primaryBtnText,
    primaryCtaUrl: primaryBtnUrl,
  };
}

/**
 * 8. Normalizes a Form section data object
 */
export function normalizeFormData(raw: any): FormSectionData & {
  formType?: string;
} {
  if (!raw || typeof raw !== "object") {
    return {
      formKey: `form_${Date.now()}`,
      fields: [],
      submitButtonText: "Submit",
      layoutWidth: "standard",
    };
  }

  const formKey = raw.formKey || raw.form_key || raw.formType || `form_${Date.now()}`;
  const title = raw.title || undefined;
  const description = raw.description || undefined;
  const fields = Array.isArray(raw.fields) ? raw.fields : [];
  const submitButtonText = raw.submitButtonText || raw.submit_button_text || "Submit";
  const successMessage = raw.successMessage || raw.success_message || undefined;
  const privacyNotice = raw.privacyNotice || raw.privacy_notice || undefined;
  const layoutWidth = raw.layoutWidth === "compact" ? "compact" : "standard";

  return {
    formKey,
    formType: formKey,
    title,
    description,
    fields,
    submitButtonText,
    successMessage,
    privacyNotice,
    layoutWidth,
  };
}

/**
 * Normalizes a single section into the canonical structure
 */
export function normalizeCmsSection(section: any, fallbackIndex: number = 0): CmsSection {
  if (!section || typeof section !== "object") {
    return {
      id: `sec_${Date.now()}_${fallbackIndex}`,
      type: "rich_text",
      is_visible: true,
      sort_order: fallbackIndex,
      data: { content: "" },
    };
  }

  const id = String(section.id || `sec_${Date.now()}_${fallbackIndex}`);
  const type = String(section.type || "rich_text") as CmsSectionType;
  const is_visible = section.is_visible !== false;
  const sort_order =
    typeof section.sort_order === "number"
      ? section.sort_order
      : fallbackIndex;

  // Unify nested data vs flat section fields
  const rawData =
    section.data && typeof section.data === "object"
      ? { ...section, ...section.data }
      : section;

  let normalizedData: any;
  switch (type) {
    case "hero_banner":
      normalizedData = normalizeHeroBannerData(rawData);
      break;
    case "rich_text":
      normalizedData = normalizeRichTextData(rawData);
      break;
    case "image_text":
      normalizedData = normalizeImageTextData(rawData);
      break;
    case "feature_grid":
      normalizedData = normalizeFeatureGridData(rawData);
      break;
    case "faq_accordion":
      normalizedData = normalizeFaqAccordionData(rawData);
      break;
    case "gallery_grid":
      normalizedData = normalizeGalleryGridData(rawData);
      break;
    case "call_to_action":
      normalizedData = normalizeCallToActionData(rawData);
      break;
    case "form":
      normalizedData = normalizeFormData(rawData);
      break;
    default:
      normalizedData = rawData;
  }

  return {
    id,
    type,
    is_visible,
    sort_order,
    data: normalizedData,
  };
}

/**
 * Normalizes all sections within a CMS page
 */
export function normalizeCmsPage(page: Partial<CmsPage> | null): CmsPage | null {
  if (!page) return null;

  const normalizedSections = Array.isArray(page.sections)
    ? page.sections.map((s, idx) => normalizeCmsSection(s, idx))
    : [];

  const normalizedDraftSections = Array.isArray(page.draft_sections)
    ? page.draft_sections.map((s, idx) => normalizeCmsSection(s, idx))
    : undefined;

  return {
    ...(page as CmsPage),
    sections: normalizedSections,
    draft_sections: normalizedDraftSections,
  };
}

/**
 * Determines whether a CMS page has unpromoted draft changes pending publication.
 */
export function hasPendingChanges(page: Partial<CmsPage> | null): boolean {
  if (!page) return false;
  if (!page.draft_sections || !Array.isArray(page.draft_sections)) return false;
  if (!page.sections || !Array.isArray(page.sections)) return true;
  return JSON.stringify(page.draft_sections) !== JSON.stringify(page.sections);
}
