export interface PdpDescriptionComposeInput {
  rawDescription?: string | null;
  productName?: string | null;
  brandName?: string | null;
  designType?: string | null;
  material?: string | null;
  stockLabel?: string | null;
  coloursLabel?: string | null;
  sizesLabel?: string | null;
  assortmentLabel?: string | null;
  assortmentNote?: string | null;
}

type LineSectionGroup = "header" | "specs" | "pricing" | "packing";

interface CoveredSpecFields {
  hasProduct: boolean;
  hasBrand: boolean;
  hasOriginalityInBrand: boolean;
  hasStock: boolean;
  hasColours: boolean;
  hasSizes: boolean;
  hasMaterial: boolean;
  hasCondition: boolean;
  hasAssortment: boolean;
  hasAssortmentNote: boolean;
}

const EMPTY_TEMPLATE_KEY_RE =
  /^(?:product|item|brand|brand\/label|stock|quantity|total\s+quantity|lot|colours?|colors?|colour\/color|sizes?|size\s+range|materials?|fabric|condition|assortment)\s*:\s*$/i;

const HEADER_LINE_RE = /^(?:product|item|brand|brand\/label):/i;
const PRICING_LINE_RE =
  /^(?:minimum\s+order|min(?:imum)?\s+order(?:\s+qty|\s+quantity)?|moq|full\s+lot|full\s+stock|order|lot|price):/i;
const PACKING_LINE_RE =
  /^(?:packing|estimated\s+packing|packing\s+estimate|carton|packing\s+list):/i;
const SPEC_LINE_RE =
  /^(?:stock|quantity|total\s+quantity|colours?|colors?|colour\/color|sizes?|size\s+range|materials?|fabric|fabric\s+finish|fabric\s+composition|composition|condition|stock\s+type|category|necklines?|design\s+details|style|fit|gender|assortment):/i;

export function stripFormattingForDetection(line: string): string {
  return line
    .replace(/<\/?[a-z0-9]+(?:\s[^>]*)?>/gi, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveConditionLabel(designType?: string | null): string {
  const normalized = (designType ?? "").trim().toUpperCase();
  if (normalized === "ORIGINAL") return "Original branded stock";
  if (normalized === "MASTER COPY") return "Master copy export stock";
  return "";
}

export function resolveOriginalityTag(designType?: string | null): string {
  const normalized = (designType ?? "").trim().toUpperCase();
  if (normalized === "ORIGINAL") return "Original";
  if (normalized === "MASTER COPY") return "Master Copy";
  return "";
}

function classifySpecLineSection(cleanLine: string): LineSectionGroup | null {
  if (!cleanLine) return null;
  if (HEADER_LINE_RE.test(cleanLine)) return "header";
  if (PRICING_LINE_RE.test(cleanLine)) return "pricing";
  if (PACKING_LINE_RE.test(cleanLine)) return "packing";
  if (SPEC_LINE_RE.test(cleanLine)) return "specs";
  return null;
}

function normalizeRawDescriptionLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const splitLines = normalized.split("\n");
  const filtered: string[] = [];

  for (const line of splitLines) {
    const clean = stripFormattingForDetection(line);
    if (EMPTY_TEMPLATE_KEY_RE.test(clean)) {
      continue;
    }
    filtered.push(line.replace(/[ \t]+$/g, ""));
  }

  while (filtered.length > 0 && filtered[0].trim() === "") {
    filtered.shift();
  }
  while (filtered.length > 0 && filtered[filtered.length - 1].trim() === "") {
    filtered.pop();
  }

  return filtered;
}

function insertSectionLineBreaks(lines: string[]): string[] {
  if (lines.length === 0) return [];

  const result: string[] = [];
  let prevGroup: LineSectionGroup | null = null;
  let prevWasProseParagraph = false;

  for (const rawLine of lines) {
    const isBlank = rawLine.trim() === "";
    if (isBlank) {
      if (result.length > 0 && result[result.length - 1] !== "") {
        result.push("");
      }
      prevGroup = null;
      prevWasProseParagraph = false;
      continue;
    }

    const clean = stripFormattingForDetection(rawLine);
    const currentGroup = classifySpecLineSection(clean);
    const hasPrevContent = result.length > 0 && result[result.length - 1] !== "";

    if (hasPrevContent) {
      const crossedFromHeader = prevGroup === "header" && currentGroup !== "header";
      const crossedFromSpecs =
        prevGroup === "specs" &&
        (currentGroup === "pricing" || currentGroup === "packing");
      const crossedFromPricing =
        prevGroup === "pricing" && currentGroup === "packing";
      const crossedFromProse =
        prevWasProseParagraph && currentGroup !== null;

      if (crossedFromHeader || crossedFromSpecs || crossedFromPricing || crossedFromProse) {
        result.push("");
      }
    }

    result.push(rawLine);
    prevGroup = currentGroup;
    prevWasProseParagraph = currentGroup === null && /[.!)]$/.test(clean);
  }

  return result;
}

function detectCoveredSpecFields(
  lines: string[],
  productName: string,
  assortmentNote: string
): CoveredSpecFields {
  const cleanLines = lines.map(stripFormattingForDetection).filter(Boolean);
  const fullNormalized = cleanLines.join("\n").toLowerCase();
  const normalizedProductName = productName.trim().toLowerCase().replace(/\s+/g, " ");
  const normalizedNote = assortmentNote.trim().toLowerCase().replace(/\s+/g, " ");

  let hasProduct = false;
  let hasBrand = false;
  let hasOriginalityInBrand = false;
  let hasStock = false;
  let hasColours = false;
  let hasSizes = false;
  let hasMaterial = false;
  let hasCondition = false;
  let hasAssortment = false;

  for (const clean of cleanLines) {
    if (/^(?:product|item):\s*\S+/i.test(clean)) {
      hasProduct = true;
    } else if (
      normalizedProductName &&
      clean.toLowerCase().replace(/\s+/g, " ") === normalizedProductName
    ) {
      hasProduct = true;
    }

    if (/^(?:brand|brand\/label):\s*\S+/i.test(clean)) {
      hasBrand = true;
      if (/\b(?:original|master\s*copy)\b/i.test(clean)) {
        hasOriginalityInBrand = true;
      }
    }

    if (/^(?:stock|quantity|total\s+quantity|lot|available\s+stock):\s*\S+/i.test(clean)) {
      hasStock = true;
    }
    if (/^(?:colours?|colors?|colour\/color):\s*\S+/i.test(clean)) {
      hasColours = true;
    }
    if (/^(?:sizes?|size\s+range):\s*\S+/i.test(clean)) {
      hasSizes = true;
    }
    if (/^(?:materials?|fabric|fabric\s+finish|fabric\s+composition|composition):\s*\S+/i.test(clean)) {
      hasMaterial = true;
    }
    if (/^(?:condition|stock\s+type):\s*\S+/i.test(clean)) {
      hasCondition = true;
    }
    if (/^assortment:\s*\S+/i.test(clean)) {
      hasAssortment = true;
    }
  }

  const hasAssortmentNote = Boolean(
    normalizedNote &&
      (fullNormalized.includes(normalizedNote) ||
        fullNormalized.includes("each package includes a mixed assortment"))
  );

  return {
    hasProduct,
    hasBrand,
    hasOriginalityInBrand,
    hasStock,
    hasColours,
    hasSizes,
    hasMaterial,
    hasCondition,
    hasAssortment,
    hasAssortmentNote,
  };
}

/**
 * Build the unified buyer-facing PDP description text combining:
 * 1. Product Name + Brand (with Original / Master Copy status) if not already written
 * 2. Author description with automatic blank-line spacing after Sizes and Full lot / pricing
 * 3. Missing structured attributes (Stock, Colours, Sizes, Material, Condition, Assortment)
 * 4. Assortment disclaimer note when missing
 */
export function composePdpDescriptionText(input: PdpDescriptionComposeInput): string {
  const productName = (input.productName ?? "").trim();
  const brandName = (input.brandName ?? "").trim();
  const originalityTag = resolveOriginalityTag(input.designType);
  const conditionLabel = resolveConditionLabel(input.designType);
  const material = (input.material ?? "").trim();
  const stockLabel = (input.stockLabel ?? "").trim();
  const coloursLabel = (input.coloursLabel ?? "").trim();
  const sizesLabel = (input.sizesLabel ?? "").trim();
  const assortmentLabel = (input.assortmentLabel ?? "").trim();
  const assortmentNote = (input.assortmentNote ?? "").trim();

  const normalizedLines = normalizeRawDescriptionLines(input.rawDescription ?? "");
  const formattedLines = insertSectionLineBreaks(normalizedLines);
  const covered = detectCoveredSpecFields(formattedLines, productName, assortmentNote);

  const headerLines: string[] = [];
  if (productName && !covered.hasProduct) {
    headerLines.push(`**Product:** ${productName}`);
  }
  if (brandName && !covered.hasBrand) {
    headerLines.push(
      `**Brand:** ${brandName}${originalityTag ? ` (${originalityTag})` : ""}`
    );
  }

  const missingSpecLines: string[] = [];
  if (stockLabel && !covered.hasStock) {
    missingSpecLines.push(`**Stock:** ${stockLabel}`);
  }
  if (coloursLabel && !covered.hasColours) {
    missingSpecLines.push(`**Colours:** ${coloursLabel}`);
  }
  if (sizesLabel && !covered.hasSizes) {
    missingSpecLines.push(`**Sizes:** ${sizesLabel}`);
  }
  if (material && !covered.hasMaterial) {
    missingSpecLines.push(`**Material:** ${material}`);
  }
  if (conditionLabel && !covered.hasCondition) {
    missingSpecLines.push(`**Condition:** ${conditionLabel}`);
  }
  if (assortmentLabel && !covered.hasAssortment) {
    missingSpecLines.push(`**Assortment:** ${assortmentLabel}`);
  }

  const blocks: string[] = [];
  if (headerLines.length > 0) {
    blocks.push(headerLines.join("\n"));
  }
  if (formattedLines.length > 0) {
    blocks.push(formattedLines.join("\n"));
  }
  if (missingSpecLines.length > 0) {
    blocks.push(missingSpecLines.join("\n"));
  }
  if (assortmentNote && !covered.hasAssortmentNote) {
    blocks.push(assortmentNote);
  }

  return blocks.join("\n\n").trim();
}
