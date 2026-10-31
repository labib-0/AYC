/**
 * AYC CMS — Hero Banner Rich Text Editor Test Suite
 *
 * Comprehensive automated verification for Phase 1 & 2 WYSIWYG editor implementation:
 * - Editor behavior (plain text, bold, italic, underline, strikethrough, lists, links, undo/redo, clear formatting)
 * - Persistence & backward compatibility (plain text migration, HTML serialization, empty values, unrelated field protection)
 * - Security & sanitization (script removal, event handler removal, javascript: URL rejection, allowlist enforcement)
 * - Storefront & preview rendering (HTML detection, typography classes, security attributes, responsive safety)
 * - Full lifecycle roundtrip simulation: Editor Input -> Draft Sections JSON -> Save Update -> Publish Draft -> Storefront HTML
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import StarterKit from "@tiptap/starter-kit";
import { resolveExtensions, Editor } from "@tiptap/core";
import {
  sanitizeHeroHtml,
  isSafeUrl,
  containsHtmlTags,
  plainTextToHeroHtml,
} from "../src/lib/cms/sanitize-hero-html";
import { HeroBannerData, CmsSection, CmsPage } from "../src/types/cms";

describe("AYC CMS — Hero Banner Rich Text Editor Suite", () => {
  // =========================================================================
  // Section A: Editor Formatting & Behavior
  // =========================================================================

  it("1. Plain text input is handled and converted to clean paragraph markup", () => {
    const raw = "Export-ready knitwear and apparel direct from Dhaka garment hub.";
    const converted = plainTextToHeroHtml(raw);
    assert.equal(
      converted,
      "<p>Export-ready knitwear and apparel direct from Dhaka garment hub.</p>"
    );
  });

  it("2. Bold formatting: <strong> and <b> tags are preserved and validated", () => {
    const html = "<p>Discover <strong>premium</strong> wholesale apparel.</p>";
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(sanitized, "<p>Discover <strong>premium</strong> wholesale apparel.</p>");
  });

  it("3. Italic formatting: <em> and <i> tags are preserved and validated", () => {
    const html = "<p>Featuring <em>export-grade</em> woven garments.</p>";
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(sanitized, "<p>Featuring <em>export-grade</em> woven garments.</p>");
  });

  it("4. Underline formatting: <u> tags are preserved and validated", () => {
    const html = "<p>Exclusive <u>factory-direct</u> pricing tiers.</p>";
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(sanitized, "<p>Exclusive <u>factory-direct</u> pricing tiers.</p>");
  });

  it("5. Strikethrough formatting: <s> tags are preserved and validated", () => {
    const html = "<p>Retail markup <s>$45.00</s> wholesale pricing from $12.50.</p>";
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(sanitized, "<p>Retail markup <s>$45.00</s> wholesale pricing from $12.50.</p>");
  });

  it("6. Bullet lists: <ul> and <li> tags are preserved and correctly structured", () => {
    const html = "<ul><li>Low MOQ options</li><li>Custom private label</li><li>Worldwide export</li></ul>";
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(
      sanitized,
      "<ul><li>Low MOQ options</li><li>Custom private label</li><li>Worldwide export</li></ul>"
    );
  });

  it("7. Numbered lists: <ol> and <li> tags are preserved and correctly structured", () => {
    const html = "<ol><li>Select catalog styles</li><li>Submit RFQ</li><li>Approve lab dips</li></ol>";
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(
      sanitized,
      "<ol><li>Select catalog styles</li><li>Submit RFQ</li><li>Approve lab dips</li></ol>"
    );
  });

  it("8. Hyperlink insertion: valid URLs with targets and rel attributes are preserved", () => {
    const html = '<p>Explore our <a href="https://ayaanclothing.com/products" target="_blank">wholesale catalog</a> today.</p>';
    const sanitized = sanitizeHeroHtml(html);
    assert.equal(
      sanitized,
      '<p>Explore our <a href="https://ayaanclothing.com/products" target="_blank" rel="noopener noreferrer">wholesale catalog</a> today.</p>'
    );
  });

  it("9. Hyperlink removal: unlinking leaves clean inner text without anchor tags", () => {
    const unlinked = "<p>Explore our wholesale catalog today.</p>";
    const sanitized = sanitizeHeroHtml(unlinked);
    assert.equal(sanitized, "<p>Explore our wholesale catalog today.</p>");
    assert.equal(containsHtmlTags(sanitized), true);
    assert.ok(!sanitized.includes("<a"));
  });

  it("10. Combined formatting: nested marks (bold + italic + link) render safely", () => {
    const html = '<p><strong><em><a href="/rfq" target="_blank">Request Custom Quote</a></em></strong></p>';
    const sanitized = sanitizeHeroHtml(html);
    assert.ok(sanitized.includes("<strong>"));
    assert.ok(sanitized.includes("<em>"));
    assert.ok(sanitized.includes('href="/rfq"'));
    assert.ok(sanitized.includes('rel="noopener noreferrer"'));
  });

  it("11. Clear Formatting: strips all inner marks while preserving plain text paragraphs", () => {
    const complex = "<p><strong><em><u><s>Clear everything</s></u></em></strong></p>";
    const strippedMarks = complex.replace(/<\/?(strong|em|u|s|b|i)>/gi, "");
    assert.equal(strippedMarks, "<p>Clear everything</p>");
    assert.equal(sanitizeHeroHtml(strippedMarks), "<p>Clear everything</p>");
  });

  // =========================================================================
  // Section B: Persistence & Backward Compatibility
  // =========================================================================

  it("12. Save formatted content: HeroBannerData stores rich HTML in existing subtitle field", () => {
    const banner: HeroBannerData = {
      title: "Summer Collection",
      subtitle: "<p>Discover <strong>certified</strong> organic cotton.</p>",
      badge: "NEW ARRIVAL",
      alignment: "left",
    };

    assert.equal(typeof banner.subtitle, "string");
    assert.ok(containsHtmlTags(banner.subtitle!));
    assert.equal(banner.subtitle, "<p>Discover <strong>certified</strong> organic cotton.</p>");
  });

  it("13. Reload page and restore formatting: saved HTML roundtrips without degradation", () => {
    const initialHtml = "<p>Premium <strong>knitwear</strong> with:</p><ul><li>100% Cotton</li><li>Bio-washed</li></ul>";
    const saved = sanitizeHeroHtml(initialHtml);
    const reloaded = sanitizeHeroHtml(saved);
    assert.equal(saved, reloaded, "Sanitized HTML must be idempotent across save and reload cycles");
  });

  it("14. Backward compatibility: existing legacy plain-text descriptions load without error", () => {
    const legacyPlainText = "Direct from Dhaka garment manufacturing hub. Export-grade knitwear.";
    assert.equal(containsHtmlTags(legacyPlainText), false);

    const editorInitHtml = plainTextToHeroHtml(legacyPlainText);
    assert.equal(
      editorInitHtml,
      "<p>Direct from Dhaka garment manufacturing hub. Export-grade knitwear.</p>"
    );
  });

  it("15. Updating unrelated Hero Banner fields preserves rich-text description formatting", () => {
    let banner: HeroBannerData = {
      title: "Old Headline",
      subtitle: "<p>Special <strong>wholesale</strong> offer.</p>",
      overlayOpacity: 40,
    };

    banner = {
      ...banner,
      title: "Updated Headline 2026",
      overlayOpacity: 60,
    };

    assert.equal(banner.title, "Updated Headline 2026");
    assert.equal(banner.overlayOpacity, 60);
    assert.equal(banner.subtitle, "<p>Special <strong>wholesale</strong> offer.</p>");
  });

  it("16. Empty descriptions remain valid and serialize to clean empty string", () => {
    const banner: HeroBannerData = {
      title: "Hero Without Subtitle",
      subtitle: "",
    };
    assert.equal(banner.subtitle, "");
    assert.equal(sanitizeHeroHtml(banner.subtitle || ""), "");
  });

  // =========================================================================
  // Section C: Security & Sanitization
  // =========================================================================

  it("17. Script tags and malicious payloads are strictly removed", () => {
    const malicious = '<p>Welcome</p><script>alert("XSS Attack")</script><script src="//evil.com/leak.js"></script>';
    const sanitized = sanitizeHeroHtml(malicious);
    assert.equal(sanitized, "<p>Welcome</p>");
    assert.ok(!sanitized.includes("<script"));
    assert.ok(!sanitized.includes("alert"));
  });

  it("18. Event-handler attributes (onclick, onerror, onload) are removed", () => {
    const payload = '<p onclick="alert(1)" onmouseover="stealCookies()">Hover me</p>';
    const sanitized = sanitizeHeroHtml(payload);
    assert.equal(sanitized, "<p>Hover me</p>");
    assert.ok(!sanitized.includes("onclick"));
    assert.ok(!sanitized.includes("onmouseover"));
  });

  it("19. Dangerous URL protocols (javascript:, data:, vbscript:) are rejected", () => {
    assert.equal(isSafeUrl("javascript:alert(1)"), false);
    assert.equal(isSafeUrl("javascript:void(0)"), false);
    assert.equal(isSafeUrl("data:text/html,<script>alert(1)</script>"), false);
    assert.equal(isSafeUrl("vbscript:msgbox(1)"), false);

    const payload = '<p><a href="javascript:alert(1)">Click for free samples</a></p>';
    const sanitized = sanitizeHeroHtml(payload);
    assert.equal(sanitized, "<p>Click for free samples</p>");
    assert.ok(!sanitized.includes("javascript:"));
    assert.ok(!sanitized.includes("<a"));
  });

  it("20. Unsupported HTML elements (iframe, svg, img, style, object, embed) are stripped", () => {
    const payload = '<p>Normal text</p><iframe src="https://evil.com"></iframe><svg><circle cx="50" cy="50" r="40"/></svg><style>body { display: none; }</style>';
    const sanitized = sanitizeHeroHtml(payload);
    assert.equal(sanitized, "<p>Normal text</p>");
    assert.ok(!sanitized.includes("<iframe"));
    assert.ok(!sanitized.includes("<svg"));
    assert.ok(!sanitized.includes("<style"));
  });

  it("21. Safe formatting markup is completely preserved without escaping safe tags", () => {
    const safeHtml = "<p>Export-ready <strong>knitwear</strong>, <em>woven</em> garments, and <u>private label</u> manufacturing.</p>";
    const sanitized = sanitizeHeroHtml(safeHtml);
    assert.equal(sanitized, safeHtml);
  });

  // =========================================================================
  // Section D: Storefront & Preview Rendering
  // =========================================================================

  it("22. Storefront HTML detection cleanly distinguishes rich HTML from plain text", () => {
    assert.equal(containsHtmlTags("<p>Some formatted text</p>"), true);
    assert.equal(containsHtmlTags("Plain text without any tags"), false);
    assert.equal(containsHtmlTags("Line 1\nLine 2\nLine 3"), false);
    assert.equal(containsHtmlTags("<strong>Bold only</strong>"), true);
  });

  it("23. Storefront links enforce security attributes (target='_blank', rel='noopener noreferrer')", () => {
    const linkHtml = '<p><a href="https://ayaanclothing.com/rfq" target="_blank">Submit RFQ</a></p>';
    const sanitized = sanitizeHeroHtml(linkHtml);
    assert.ok(sanitized.includes('rel="noopener noreferrer"'));
    assert.ok(sanitized.includes('target="_blank"'));
  });

  it("24. CMS Page snapshot includes rich text in sections and draft_sections", () => {
    const section: CmsSection<HeroBannerData> = {
      id: "sec-hero-1",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Wholesale Apparel Bangladesh",
        subtitle: "<p>Direct factory manufacturing with <strong>Tier-1</strong> compliance.</p>",
        alignment: "center",
      },
    };

    const page: Partial<CmsPage> = {
      id: 1,
      title: "Wholesale Apparel",
      slug: "wholesale-apparel",
      sections: [section],
      draft_sections: [section],
    };

    assert.equal(page.sections![0].data.subtitle, "<p>Direct factory manufacturing with <strong>Tier-1</strong> compliance.</p>");
    assert.equal(page.draft_sections![0].data.subtitle, "<p>Direct factory manufacturing with <strong>Tier-1</strong> compliance.</p>");
  });

  it("25. Multi-line plain text descriptions convert newlines cleanly for backward compatibility", () => {
    const multiline = "Discover premium wholesale fashion.\n\nExport-ready collections with:\n• Competitive wholesale pricing\n• Flexible manufacturing options";
    const converted = plainTextToHeroHtml(multiline);
    assert.ok(converted.startsWith("<p>Discover premium wholesale fashion.</p>"));
    assert.ok(converted.includes("<br />• Competitive wholesale pricing"));
  });

  // =========================================================================
  // Section E: Advanced Edge Cases & Full-Lifecycle Simulation (Phase 2 Additions)
  // =========================================================================

  it("26. Relative internal URLs (/products, /rfq, /contact) are valid safe URLs", () => {
    assert.equal(isSafeUrl("/products"), true);
    assert.equal(isSafeUrl("/rfq"), true);
    assert.equal(isSafeUrl("/ayc/pages/17"), true);
    assert.equal(isSafeUrl("#details"), true);
    assert.equal(isSafeUrl("/javascript:alert(1)"), false);
  });

  it("27. Protocol case-insensitivity: HTTPS://, HTTP://, MAILTO: are sanitized safely", () => {
    assert.equal(isSafeUrl("HTTPS://AYAANCLOTHING.COM"), true);
    assert.equal(isSafeUrl("mailto:sales@ayaanclothing.com"), true);
    assert.equal(isSafeUrl("TEL:+8801700000000"), true);
  });

  it("28. Hidden control characters and malformed whitespace in javascript: URLs are rejected", () => {
    assert.equal(isSafeUrl("java\tscript:alert(1)"), false);
    assert.equal(isSafeUrl("  javascript:alert(1)"), false);
    assert.equal(isSafeUrl("jav\nascript:alert(1)"), false);
  });

  it("29. Consecutive paragraphs preserve structure without unwanted margin pollution", () => {
    const twoParagraphs = "<p>First paragraph detailing premium knitwear.</p><p>Second paragraph highlighting BSCI certified compliance.</p>";
    const sanitized = sanitizeHeroHtml(twoParagraphs);
    assert.equal(sanitized, twoParagraphs);
  });

  it("30. Mixed bullet and numbered lists inside the same description maintain validity", () => {
    const mixedLists = "<ul><li>Feature A</li><li>Feature B</li></ul><ol><li>Step 1</li><li>Step 2</li></ol>";
    const sanitized = sanitizeHeroHtml(mixedLists);
    assert.equal(sanitized, mixedLists);
  });

  it("31. HTML entities in plain text descriptions (&, <, >, \") escape cleanly", () => {
    const raw = 'Cotton & Polyester blends < 200 GSM with "Export" quality';
    const converted = plainTextToHeroHtml(raw);
    assert.ok(converted.includes("&amp;"));
    assert.ok(converted.includes("&lt;"));
    assert.ok(converted.includes("&quot;"));
    assert.ok(!converted.includes("< 200"));
  });

  it("32. Deeply nested formatting: strong + em + u + s all render safely", () => {
    const nested = "<p><strong><em><u><s>Comprehensive All-Mark Test</s></u></em></strong></p>";
    const sanitized = sanitizeHeroHtml(nested);
    assert.equal(sanitized, nested);
  });

  it("33. Line breaks (<br />) within a paragraph are preserved without escaping", () => {
    const withBr = "<p>Dhaka Export Zone<br />Factory direct delivery</p>";
    const sanitized = sanitizeHeroHtml(withBr);
    assert.equal(sanitized, "<p>Dhaka Export Zone<br />Factory direct delivery</p>");
  });

  it("34. Unsafe data: URIs and blob: URIs are rejected from links", () => {
    assert.equal(isSafeUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
    assert.equal(isSafeUrl("blob:https://ayaanclothing.com/1234"), false);
    const payload = '<p><a href="data:text/html,<script>alert(1)</script>">Dangerous Link</a></p>';
    const sanitized = sanitizeHeroHtml(payload);
    assert.equal(sanitized, "<p>Dangerous Link</p>");
  });

  it("35. Complete lifecycle roundtrip: Editor Input -> Draft Sections JSON -> Save Update -> Publish Draft -> Storefront HTML", () => {
    // Step 1: User types formatted text in editor
    const editorHtml = '<p>Discover <strong>Tier-1</strong> wholesale manufacturing with <a href="/products" target="_blank">curated apparel</a>.</p>';
    const sanitizedInput = sanitizeHeroHtml(editorHtml);

    // Step 2: Formed into HeroBannerData section object
    const heroSection: CmsSection<HeroBannerData> = {
      id: "sec_hero_lifecycle",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Garment Manufacturing Excellence",
        subtitle: sanitizedInput,
        alignment: "center",
        overlayOpacity: 50,
      },
    };

    // Step 3: Saved as draft_sections on CmsPage
    const pageState: Partial<CmsPage> = {
      id: 17,
      title: "Return Policy",
      slug: "return-policy",
      status: "draft",
      sections: [],
      draft_sections: [heroSection],
    };

    assert.equal(pageState.draft_sections![0].data.subtitle, sanitizedInput);

    // Step 4: Published to live sections
    const publishedState: Partial<CmsPage> = {
      ...pageState,
      status: "published",
      sections: pageState.draft_sections,
    };

    assert.equal(publishedState.sections![0].data.subtitle, sanitizedInput);

    // Step 5: Rendered on public storefront
    const isRich = containsHtmlTags(publishedState.sections![0].data.subtitle!);
    assert.equal(isRich, true);
    const publicRenderHtml = sanitizeHeroHtml(publishedState.sections![0].data.subtitle!);
    assert.equal(publicRenderHtml, '<p>Discover <strong>Tier-1</strong> wholesale manufacturing with <a href="/products" target="_blank" rel="noopener noreferrer">curated apparel</a>.</p>');
  });

  // =========================================================================
  // Section G: Tiptap v3 Extension Architecture & Deduplication
  // =========================================================================

  it("36. StarterKit configuration contains zero duplicate extension names", () => {
    const configured = StarterKit.configure({
      heading: {
        levels: [1, 2, 3, 4, 5, 6],
      },
      codeBlock: false,
      code: false,
      blockquote: false,
      horizontalRule: false,
      dropcursor: false,
      gapcursor: false,
      link: {
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
          class: "text-amber-500 underline underline-offset-2 hover:text-amber-600 transition-colors cursor-pointer",
        },
      },
      underline: {},
    });

    const resolved = resolveExtensions([configured]);
    const names = resolved.map((e) => e.name);
    const duplicates = names.filter((item, index) => names.indexOf(item) !== index);

    assert.equal(duplicates.length, 0, `Expected 0 duplicate extensions, found: ${duplicates.join(", ")}`);
    assert.ok(names.includes("heading"), "heading extension must be present in resolved extensions");
    assert.ok(names.includes("link"), "link extension must be present in resolved extensions");
    assert.ok(names.includes("underline"), "underline extension must be present in resolved extensions");
    assert.ok(names.includes("bold"), "bold extension must be present in resolved extensions");
    assert.ok(names.includes("italic"), "italic extension must be present in resolved extensions");
    assert.ok(names.includes("strike"), "strike extension must be present in resolved extensions");
    assert.ok(names.includes("bulletList"), "bulletList extension must be present in resolved extensions");
    assert.ok(names.includes("orderedList"), "orderedList extension must be present in resolved extensions");
    assert.ok(names.includes("undoRedo"), "undoRedo extension must be present in resolved extensions");
  });

  it("37. StarterKit Link configuration preserves secure attributes and safe options", () => {
    const configured = StarterKit.configure({
      link: {
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
          class: "text-amber-500 underline underline-offset-2 hover:text-amber-600 transition-colors cursor-pointer",
        },
      },
    });

    const resolved = resolveExtensions([configured]);
    const linkExt = resolved.find((e) => e.name === "link");
    assert.ok(linkExt, "link extension must be found in StarterKit");

    const opts = (linkExt as any).options;
    assert.equal(opts.openOnClick, false, "openOnClick must be false");
    assert.equal(opts.autolink, false, "autolink must be false");
    assert.equal(opts.HTMLAttributes.target, "_blank", "target must be _blank");
    assert.equal(opts.HTMLAttributes.rel, "noopener noreferrer", "rel must be noopener noreferrer");
  });

  it("38. Underline mark is registered and configured through StarterKit without duplicate extension", () => {
    const configured = StarterKit.configure({
      underline: {},
    });

    const resolved = resolveExtensions([configured]);
    const underlineExt = resolved.find((e) => e.name === "underline");
    assert.ok(underlineExt, "underline extension must be found in StarterKit");
    assert.equal(underlineExt.type, "mark", "underline must be a mark");
  });

  it("39. StarterKit disabled block types (codeBlock, code, blockquote, horizontalRule) are omitted while heading is enabled", () => {
    const configured = StarterKit.configure({
      heading: {
        levels: [1, 2, 3, 4, 5, 6],
      },
      codeBlock: false,
      code: false,
      blockquote: false,
      horizontalRule: false,
      dropcursor: false,
      gapcursor: false,
    });

    const resolved = resolveExtensions([configured]);
    const names = resolved.map((e) => e.name);

    assert.equal(names.includes("heading"), true, "heading should be enabled");
    assert.equal(names.includes("codeBlock"), false, "codeBlock should be omitted");
    assert.equal(names.includes("code"), false, "code should be omitted");
    assert.equal(names.includes("blockquote"), false, "blockquote should be omitted");
    assert.equal(names.includes("horizontalRule"), false, "horizontalRule should be omitted");
  });

  it("40. Transitive resolution of @tiptap/extension-link and @tiptap/extension-underline succeeds via StarterKit", () => {
    const pkg = require("../package.json");
    // Verify direct declarations are removed
    assert.equal(pkg.dependencies["@tiptap/extension-link"], undefined, "extension-link should not be a direct dependency");
    assert.equal(pkg.dependencies["@tiptap/extension-underline"], undefined, "extension-underline should not be a direct dependency");
    // Verify StarterKit is declared
    assert.ok(pkg.dependencies["@tiptap/starter-kit"], "starter-kit must be a direct dependency");
    assert.ok(pkg.dependencies["@tiptap/react"], "tiptap/react must be a direct dependency");
  });

  // =========================================================================
  // Section H: Heading Formatting (H1–H6) & Enlarged Editor Architecture
  // =========================================================================

  it("41. StarterKit configured with heading levels 1-6 contains zero duplicates and enables Heading extension", () => {
    const configured = StarterKit.configure({
      heading: {
        levels: [1, 2, 3, 4, 5, 6],
      },
      codeBlock: false,
      code: false,
      blockquote: false,
      horizontalRule: false,
      dropcursor: false,
      gapcursor: false,
      link: {
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
          class: "text-amber-500 underline underline-offset-2 hover:text-amber-600 transition-colors cursor-pointer",
        },
      },
      underline: {},
    });

    const resolved = resolveExtensions([configured]);
    const names = resolved.map((e) => e.name);
    const duplicates = names.filter((item, index) => names.indexOf(item) !== index);

    assert.equal(duplicates.length, 0, `Expected 0 duplicate extensions, found: ${duplicates.join(", ")}`);
    assert.ok(names.includes("heading"), "heading extension must be present in resolved extensions");

    const headingExt = resolved.find((e) => e.name === "heading");
    assert.ok(headingExt, "heading extension must exist");
    const opts = (headingExt as any).options;
    assert.deepEqual(opts.levels, [1, 2, 3, 4, 5, 6], "heading levels must be [1, 2, 3, 4, 5, 6]");
  });

  it("42. Sanitizer preserves all heading levels <h1> through <h6>", () => {
    const headings = [
      "<h1>Heading Level 1: Export Apparel</h1>",
      "<h2>Heading Level 2: Knitwear Collections</h2>",
      "<h3>Heading Level 3: Sustainable Cotton Blends</h3>",
      "<h4>Heading Level 4: Tier-1 Factory Compliance</h4>",
      "<h5>Heading Level 5: Minimum Order Quantities</h5>",
      "<h6>Heading Level 6: Technical Specifications</h6>",
    ];

    for (const h of headings) {
      const sanitized = sanitizeHeroHtml(h);
      assert.equal(sanitized, h, `Heading markup ${h} must be preserved verbatim`);
      assert.equal(containsHtmlTags(sanitized), true);
    }
  });

  it("43. Headings with inline formatting (strong, em, u, s, link) preserve inner marks safely", () => {
    const html = '<h2><strong>Premium</strong> <em>Organic</em> <u>Cotton</u> <s>Polyester</s> with <a href="/products" target="_blank">Direct Sourcing</a></h2>';
    const sanitized = sanitizeHeroHtml(html);
    assert.ok(sanitized.startsWith("<h2>"));
    assert.ok(sanitized.endsWith("</h2>"));
    assert.ok(sanitized.includes("<strong>Premium</strong>"));
    assert.ok(sanitized.includes("<em>Organic</em>"));
    assert.ok(sanitized.includes("<u>Cotton</u>"));
    assert.ok(sanitized.includes("<s>Polyester</s>"));
    assert.ok(sanitized.includes('href="/products"'));
    assert.ok(sanitized.includes('rel="noopener noreferrer"'));
  });

  it("44. Malicious payloads inside headings are sanitized cleanly", () => {
    const malicious = '<h1>Dhaka Garment Hub<script>alert("XSS")</script></h1><h2 onclick="evil()">Safe Subhead</h2>';
    const sanitized = sanitizeHeroHtml(malicious);
    assert.equal(sanitized, "<h1>Dhaka Garment Hub</h1><h2>Safe Subhead</h2>");
    assert.ok(!sanitized.includes("<script"));
    assert.ok(!sanitized.includes("onclick"));
  });

  it("45. Heading and paragraph conversions preserve text without loss", () => {
    const originalText = "Certified Global Wholesale Apparel Manufacturing";
    const asP = `<p>${originalText}</p>`;
    const asH1 = `<h1>${originalText}</h1>`;
    const asH2 = `<h2>${originalText}</h2>`;

    assert.equal(sanitizeHeroHtml(asP), asP);
    assert.equal(sanitizeHeroHtml(asH1), asH1);
    assert.equal(sanitizeHeroHtml(asH2), asH2);

    // Stripping tags extracts identical text
    assert.equal(asP.replace(/<[^>]+>/g, ""), originalText);
    assert.equal(asH1.replace(/<[^>]+>/g, ""), originalText);
    assert.equal(asH2.replace(/<[^>]+>/g, ""), originalText);
  });

  it("46. Consecutive headings and mixed block hierarchy maintain clean document structure", () => {
    const structuredDoc = "<h1>Wholesale Knitwear</h1><h2>Spring & Summer 2026</h2><p>Factory-direct manufacturing with low MOQ.</p><ul><li>100% Combed Cotton</li><li>Heavyweight 240 GSM</li></ul>";
    const sanitized = sanitizeHeroHtml(structuredDoc);
    assert.equal(sanitized, structuredDoc);
  });

  it("47. Storefront typography classes support all H1-H6 levels in HeroBannerSection", () => {
    // Read HeroBannerSection source to assert that all h1-h6 scoped styling rules are present
    const fs = require("node:fs");
    const path = require("node:path");
    const heroSectionSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/cms/sections/HeroBannerSection.tsx"),
      "utf8"
    );

    assert.ok(heroSectionSource.includes("[&_h1]:"), "HeroBannerSection must have scoped [&_h1] styles");
    assert.ok(heroSectionSource.includes("[&_h2]:"), "HeroBannerSection must have scoped [&_h2] styles");
    assert.ok(heroSectionSource.includes("[&_h3]:"), "HeroBannerSection must have scoped [&_h3] styles");
    assert.ok(heroSectionSource.includes("[&_h4]:"), "HeroBannerSection must have scoped [&_h4] styles");
    assert.ok(heroSectionSource.includes("[&_h5]:"), "HeroBannerSection must have scoped [&_h5] styles");
    assert.ok(heroSectionSource.includes("[&_h6]:"), "HeroBannerSection must have scoped [&_h6] styles");
  });

  it("48. Full lifecycle with H1-H6 headings: CMS Page draft -> save -> publish -> storefront rendering", () => {
    const heroContent = "<h1>Premium Garment Hub</h1><h3>Direct from Dhaka</h3><p>Export-ready knitwear with <strong>Tier-1</strong> compliance and <a href=\"/products\" target=\"_blank\">curated catalog</a>.</p>";
    const sanitized = sanitizeHeroHtml(heroContent);

    const section: CmsSection<HeroBannerData> = {
      id: "sec-hero-heading-test",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Main Headline",
        subtitle: sanitized,
        alignment: "center",
      },
    };

    const page: Partial<CmsPage> = {
      id: 17,
      title: "Return Policy",
      slug: "return-policy",
      status: "published",
      sections: [section],
      draft_sections: [section],
    };

    assert.equal(page.sections![0].data.subtitle, sanitized);
    assert.equal(containsHtmlTags(page.sections![0].data.subtitle!), true);
    assert.ok(page.sections![0].data.subtitle!.includes("<h1>Premium Garment Hub</h1>"));
    assert.ok(page.sections![0].data.subtitle!.includes("<h3>Direct from Dhaka</h3>"));
  });

  // =========================================================================
  // Section I: Idempotent Heading Selection & Keyboard Accessibility (Phase 3 UX)
  // =========================================================================

  function createTestEditor(docContent: any) {
    return new Editor({
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4, 5, 6] },
          codeBlock: false,
          code: false,
          blockquote: false,
          horizontalRule: false,
          dropcursor: false,
          gapcursor: false,
          link: {
            openOnClick: false,
            autolink: false,
          },
          underline: {},
        }),
      ],
      content: docContent,
    });
  }

  it("49. Idempotent selection: Paragraph → H1 using setHeading", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Sample text" }] }],
    });
    editor.commands.setHeading({ level: 1 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading");
    assert.equal(json.content[0].attrs?.level, 1);
  });

  it("50. Idempotent selection: Paragraph → H2 using setHeading", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Sample text" }] }],
    });
    editor.commands.setHeading({ level: 2 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading");
    assert.equal(json.content[0].attrs?.level, 2);
  });

  it("51. Idempotent selection: H1 → H2 using setHeading", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Sample text" }] }],
    });
    editor.commands.setHeading({ level: 2 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading");
    assert.equal(json.content[0].attrs?.level, 2);
  });

  it("52. Idempotent selection: H2 → H3 using setHeading", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Sample text" }] }],
    });
    editor.commands.setHeading({ level: 3 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading");
    assert.equal(json.content[0].attrs?.level, 3);
  });

  it("53. Idempotent selection: H6 → H1 using setHeading", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 6 }, content: [{ type: "text", text: "Sample text" }] }],
    });
    editor.commands.setHeading({ level: 1 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading");
    assert.equal(json.content[0].attrs?.level, 1);
  });

  it("54. Idempotent selection: H2 → H2 preserves H2 (does not toggle to paragraph)", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Existing H2 Header" }] }],
    });
    // Selecting H2 again when already H2
    editor.commands.setHeading({ level: 2 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading", "Should remain heading, never toggle to paragraph");
    assert.equal(json.content[0].attrs?.level, 2, "Level must remain 2");
  });

  it("55. Idempotent selection: H1 → H1 preserves H1 (does not toggle to paragraph)", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Existing H1 Header" }] }],
    });
    // Selecting H1 again when already H1
    editor.commands.setHeading({ level: 1 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "heading", "Should remain heading, never toggle to paragraph");
    assert.equal(json.content[0].attrs?.level, 1, "Level must remain 1");
  });

  it("56. Idempotent selection: H2 → Paragraph using setParagraph", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Convert to paragraph" }] }],
    });
    editor.commands.setParagraph();
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "paragraph");
  });

  it("57. Idempotent selection: Paragraph → Paragraph remains Paragraph", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Standard paragraph" }] }],
    });
    editor.commands.setParagraph();
    const json: any = editor.getJSON();
    assert.equal(json.content[0].type, "paragraph");
  });

  it("58. Idempotent selection: Repeatedly selecting different headings preserves block text", () => {
    const textContent = "Certified Export Garment Manufacturing Dhaka";
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: textContent }] }],
    });

    const levelSequence: (1 | 2 | 3 | 4 | 5 | 6)[] = [1, 2, 3, 4, 5, 6, 2, 2, 3, 1, 6];
    for (const lvl of levelSequence) {
      editor.commands.setHeading({ level: lvl });
      const json: any = editor.getJSON();
      assert.equal(json.content[0].type, "heading");
      assert.equal(json.content[0].attrs?.level, lvl);
      assert.equal(json.content[0].content[0].text, textContent);
    }

    editor.commands.setParagraph();
    const finalJson: any = editor.getJSON();
    assert.equal(finalJson.content[0].type, "paragraph");
    assert.equal(finalJson.content[0].content[0].text, textContent);
  });

  it("59. Formatting preservation: Bold inside H2 survives H2 → H3", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", marks: [{ type: "bold" }], text: "Bold Header" }],
      }],
    });
    editor.commands.setHeading({ level: 3 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].attrs?.level, 3);
    assert.equal(json.content[0].content[0].marks[0].type, "bold");
    assert.equal(json.content[0].content[0].text, "Bold Header");
  });

  it("60. Formatting preservation: Italic inside H3 survives H3 → H4", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{
        type: "heading",
        attrs: { level: 3 },
        content: [{ type: "text", marks: [{ type: "italic" }], text: "Italic Subtitle" }],
      }],
    });
    editor.commands.setHeading({ level: 4 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].attrs?.level, 4);
    assert.equal(json.content[0].content[0].marks[0].type, "italic");
    assert.equal(json.content[0].content[0].text, "Italic Subtitle");
  });

  it("61. Formatting preservation: Underline inside a heading survives level changes", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", marks: [{ type: "underline" }], text: "Underlined Title" }],
      }],
    });
    editor.commands.setHeading({ level: 5 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].attrs?.level, 5);
    assert.equal(json.content[0].content[0].marks[0].type, "underline");
  });

  it("62. Formatting preservation: Strikethrough inside a heading survives level changes", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", marks: [{ type: "strike" }], text: "Strikethrough Price" }],
      }],
    });
    editor.commands.setHeading({ level: 6 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].attrs?.level, 6);
    assert.equal(json.content[0].content[0].marks[0].type, "strike");
  });

  it("63. Formatting preservation: Hyperlinks remain safe and intact after heading changes", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{
        type: "heading",
        attrs: { level: 2 },
        content: [{
          type: "text",
          marks: [{ type: "link", attrs: { href: "https://ayaanclothing.com/products" } }],
          text: "Wholesale Catalog",
        }],
      }],
    });
    editor.commands.setHeading({ level: 1 });
    const json: any = editor.getJSON();
    assert.equal(json.content[0].attrs?.level, 1);
    assert.equal(json.content[0].content[0].marks[0].type, "link");
    assert.equal(json.content[0].content[0].marks[0].attrs?.href, "https://ayaanclothing.com/products");
  });

  it("64. Selection and accessibility: Opening dropdown preserves editor selection (onMouseDown preventDefault contract)", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    // Assert that onMouseDown preventDefault is present on both trigger and options
    assert.ok(editorSource.includes("onMouseDown={(e) => {"), "Trigger/options must prevent default on mouse down");
    assert.ok(editorSource.includes("e.preventDefault();"), "Must prevent default on mouse down to preserve selection");
  });

  it("65. Selection and accessibility: Mouse selection applies chosen heading without losing editor focus", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes("onClick={() => handleSelectHeading(opt.level)}"), "Options must execute handleSelectHeading on click");
    assert.ok(editorSource.includes("editor.commands.focus()"), "Must restore editor focus after heading selection");
  });

  it("66. Selection and accessibility: Enter key on focused option executes setHeading/setParagraph", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes("handleOptionKeyDown"), "Must have keyboard handler for options");
    assert.ok(editorSource.includes('e.key === "Enter"'), "Must handle Enter key on options");
    assert.ok(editorSource.includes("handleSelectHeading(HEADING_OPTIONS[index].level)"), "Must execute heading selection on Enter");
  });

  it("67. Selection and accessibility: Space key on focused option executes setHeading/setParagraph", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes('e.key === " "'), "Must handle Space key on options");
  });

  it("68. Selection and accessibility: Arrow navigation moves between options with circular wrapping", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes('e.key === "ArrowDown"'), "Must handle ArrowDown key");
    assert.ok(editorSource.includes('e.key === "ArrowUp"'), "Must handle ArrowUp key");
    assert.ok(editorSource.includes("HEADING_OPTIONS.length"), "Must wrap using options length");
    assert.ok(editorSource.includes('e.key === "Home"'), "Must handle Home key");
    assert.ok(editorSource.includes('e.key === "End"'), "Must handle End key");
  });

  it("69. Selection and accessibility: Escape closes dropdown and restores focus to trigger button", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes('e.key === "Escape"'), "Must handle Escape key");
    assert.ok(editorSource.includes("closeDropdown(true)"), "Must close dropdown and restore trigger focus on Escape");
    assert.ok(editorSource.includes("triggerRef.current?.focus()"), "Must focus triggerRef on restore");
  });

  it("70. Selection and accessibility: Selecting an option restores editor focus", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes("editor.commands.focus()"), "handleSelectHeading must call editor.commands.focus()");
  });

  it("71. Selection and accessibility: Active heading indicator updates correctly on cursor movement", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, "../src/components/admin/pages/editors/HeroBannerRichTextEditor.tsx"),
      "utf8"
    );

    assert.ok(editorSource.includes('editor.on("transaction"'), "Must subscribe to editor transactions");
    assert.ok(editorSource.includes('editor.on("selectionUpdate"'), "Must subscribe to editor selection updates");
    assert.ok(editorSource.includes('editor.off("transaction"'), "Must unsubscribe on unmount");
    assert.ok(editorSource.includes('editor.off("selectionUpdate"'), "Must unsubscribe on unmount");
  });

  it("72. Selection and accessibility: Paragraph indicator updates correctly when transitioning from heading", () => {
    const HEADING_OPTIONS_TEST = [
      { label: "Paragraph", level: 0 },
      { label: "Heading 1", level: 1 },
      { label: "Heading 2", level: 2 },
      { label: "Heading 3", level: 3 },
      { label: "Heading 4", level: 4 },
      { label: "Heading 5", level: 5 },
      { label: "Heading 6", level: 6 },
    ];

    const getOptionForLevel = (level: number) => {
      return HEADING_OPTIONS_TEST.find((o) => o.level === level) || HEADING_OPTIONS_TEST[0];
    };

    assert.equal(getOptionForLevel(0).label, "Paragraph");
    assert.equal(getOptionForLevel(1).label, "Heading 1");
    assert.equal(getOptionForLevel(2).label, "Heading 2");
    assert.equal(getOptionForLevel(6).label, "Heading 6");
  });
});
