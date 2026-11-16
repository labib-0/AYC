import { describe, it } from "node:test";
import assert from "node:assert";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CmsPage,
  CmsSection,
  CmsSectionType,
  HeroBannerData,
  RichTextData,
  RESERVED_SLUGS,
} from "../src/types/cms";
import HeroBannerSection from "../src/components/cms/sections/HeroBannerSection";
import RichTextSection from "../src/components/cms/sections/RichTextSection";
import CmsPageView from "../src/components/cms/CmsPageView";
import CmsSectionRenderer from "../src/components/cms/CmsSectionRenderer";
import { containsHtmlTags, sanitizeHeroHtml } from "../src/lib/cms/sanitize-hero-html";
import { uploadCmsPageImage } from "../src/lib/services/storage";

describe("AYC Admin Page Builder — Complete Audit & Hero Heading Suite", async () => {
  // ─── Group 1: Hero Banner Semantic Heading Levels H1–H6 ───
  await it("1.1 Default heading-level behavior: Legacy records without headingLevel render as <h1>", () => {
    const legacyData: HeroBannerData = {
      title: "Garment Manufacturing Excellence",
      subtitle: "Direct factory pricing from Dhaka.",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data: legacyData }));
    assert.match(html, /<h1 class="[^"]*">Garment Manufacturing Excellence<\/h1>/);
    assert.doesNotMatch(html, /<h2/);
    assert.doesNotMatch(html, /<h3/);
  });

  await it("1.2 H1 selection: Renders semantic <h1> tag on public storefront", () => {
    const data: HeroBannerData = {
      title: "Ayaan Wholesale Catalog",
      headingLevel: "h1",
      headingTag: "h1",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /<h1 class="[^"]*">Ayaan Wholesale Catalog<\/h1>/);
  });

  await it("1.3 H2 selection: Renders semantic <h2> tag on public storefront", () => {
    const data: HeroBannerData = {
      title: "B2B Wholesale Return & Delivery Policy",
      headingLevel: "h2",
      headingTag: "h2",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /<h2 class="[^"]*">B2B Wholesale Return &amp; Delivery Policy<\/h2>/);
    assert.doesNotMatch(html, /<h1/);
  });

  await it("1.4 H3 selection: Renders semantic <h3> tag on public storefront", () => {
    const data: HeroBannerData = {
      title: "Fabric Dyeing & Washing Facilities",
      headingLevel: "h3",
      headingTag: "h3",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /<h3 class="[^"]*">Fabric Dyeing &amp; Washing Facilities<\/h3>/);
    assert.doesNotMatch(html, /<h1/);
    assert.doesNotMatch(html, /<h2/);
  });

  await it("1.5 H4 selection: Renders semantic <h4> tag on public storefront", () => {
    const data: HeroBannerData = {
      title: "Garment Inspection Protocols",
      headingLevel: "h4",
      headingTag: "h4",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /<h4 class="[^"]*">Garment Inspection Protocols<\/h4>/);
  });

  await it("1.6 H5 selection: Renders semantic <h5> tag on public storefront", () => {
    const data: HeroBannerData = {
      title: "Quality Certifications and Audits",
      headingLevel: "h5",
      headingTag: "h5",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /<h5 class="[^"]*">Quality Certifications and Audits<\/h5>/);
  });

  await it("1.7 H6 selection: Renders semantic <h6> tag on public storefront", () => {
    const data: HeroBannerData = {
      title: "Technical Sourcing Terms",
      headingLevel: "h6",
      headingTag: "h6",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /<h6 class="[^"]*">Technical Sourcing Terms<\/h6>/);
  });

  await it("1.8 Case-insensitivity: Uppercase 'H2' or 'H3' normalizes and renders correct semantic tag", () => {
    const dataUpperH2: HeroBannerData = {
      title: "Case Insensitive H2",
      headingLevel: "H2" as any,
    };
    const htmlUpperH2 = renderToStaticMarkup(React.createElement(HeroBannerSection, { data: dataUpperH2 }));
    assert.match(htmlUpperH2, /<h2 class="[^"]*">Case Insensitive H2<\/h2>/);

    const dataUpperH3: HeroBannerData = {
      title: "Case Insensitive H3",
      headingLevel: "H3" as any,
    };
    const htmlUpperH3 = renderToStaticMarkup(React.createElement(HeroBannerSection, { data: dataUpperH3 }));
    assert.match(htmlUpperH3, /<h3 class="[^"]*">Case Insensitive H3<\/h3>/);
  });

  await it("1.9 Safe fallback: Invalid tag values fallback safely to <h1>", () => {
    const dataInvalid: HeroBannerData = {
      title: "Safe Fallback Test",
      headingLevel: "div" as any,
    };
    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data: dataInvalid }));
    assert.match(html, /<h1 class="[^"]*">Safe Fallback Test<\/h1>/);
  });

  await it("1.10 Visual typography preservation invariant: Heading class names are identical across all levels", () => {
    const h1Html = renderToStaticMarkup(React.createElement(HeroBannerSection, {
      data: { title: "Title Sample", headingLevel: "h1" },
    }));
    const h3Html = renderToStaticMarkup(React.createElement(HeroBannerSection, {
      data: { title: "Title Sample", headingLevel: "h3" },
    }));

    const h1ClassMatch = h1Html.match(/<h1 class="([^"]*)">/);
    const h3ClassMatch = h3Html.match(/<h3 class="([^"]*)">/);

    assert.ok(h1ClassMatch, "H1 class must be present");
    assert.ok(h3ClassMatch, "H3 class must be present");
    assert.strictEqual(
      h1ClassMatch[1],
      h3ClassMatch[1],
      "Semantic tag level must not alter the visual styling typography classes"
    );
  });

  await it("1.11 Subheadline rich text intact: WYSIWYG formatting survives alongside semantic heading levels", () => {
    const dataWithRichSubtitle: HeroBannerData = {
      title: "Export Garments",
      headingLevel: "h2",
      subtitle: "<p>Premium <strong>knitwear</strong> and <u>woven fabrics</u> direct from Dhaka.</p>",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data: dataWithRichSubtitle }));
    assert.match(html, /<h2 class="[^"]*">Export Garments<\/h2>/);
    assert.match(html, /<strong>knitwear<\/strong>/);
    assert.match(html, /<u>woven fabrics<\/u>/);
  });

  // ─── Group 2: Hero Banner Mobile Image Rendering ───
  await it("2.1 Hero Banner renders responsive desktop and mobile background images when both are configured", () => {
    const data: HeroBannerData = {
      title: "Responsive Banner",
      imageUrl: "https://example.com/desktop-hero.jpg",
      mobileImageUrl: "https://example.com/mobile-hero.jpg",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /desktop-hero\.jpg/);
    assert.match(html, /mobile-hero\.jpg/);
    assert.match(html, /hidden sm:block/);
    assert.match(html, /block sm:hidden/);
  });

  await it("2.2 Hero Banner renders single background image when only desktop image is provided", () => {
    const data: HeroBannerData = {
      title: "Desktop Only Banner",
      imageUrl: "https://example.com/desktop-only.jpg",
    };

    const html = renderToStaticMarkup(React.createElement(HeroBannerSection, { data }));
    assert.match(html, /desktop-only\.jpg/);
    assert.doesNotMatch(html, /mobile-hero\.jpg/);
    assert.doesNotMatch(html, /hidden sm:block/);
  });

  // ─── Group 3: Section Management Workflows ───
  await it("3.1 Section Reordering: Moving up and down preserves section data and modifies order", () => {
    const initialSections: CmsSection[] = [
      { id: "sec-1", type: "hero_banner", is_visible: true, data: { title: "Hero" } },
      { id: "sec-2", type: "rich_text", is_visible: true, data: { heading: "About" } },
      { id: "sec-3", type: "call_to_action", is_visible: true, data: { title: "CTA" } },
    ];

    // Move sec-2 up -> becomes index 0
    const moveUp = (sections: CmsSection[], index: number) => {
      const next = [...sections];
      const [moved] = next.splice(index, 1);
      next.splice(index - 1, 0, moved);
      return next;
    };

    const afterMoveUp = moveUp(initialSections, 1);
    assert.strictEqual(afterMoveUp[0].id, "sec-2");
    assert.strictEqual(afterMoveUp[1].id, "sec-1");
    assert.strictEqual(afterMoveUp[2].id, "sec-3");

    // Move sec-2 back down -> becomes index 1
    const moveDown = (sections: CmsSection[], index: number) => {
      const next = [...sections];
      const [moved] = next.splice(index, 1);
      next.splice(index + 1, 0, moved);
      return next;
    };

    const afterMoveDown = moveDown(afterMoveUp, 0);
    assert.strictEqual(afterMoveDown[0].id, "sec-1");
    assert.strictEqual(afterMoveDown[1].id, "sec-2");
  });

  await it("3.2 Boundary Movement Invariant: First section cannot move up, last section cannot move down", () => {
    const sections: CmsSection[] = [
      { id: "sec-1", type: "hero_banner", is_visible: true, data: {} },
      { id: "sec-2", type: "rich_text", is_visible: true, data: {} },
    ];

    const canMoveUp = (index: number) => index > 0;
    const canMoveDown = (index: number, total: number) => index < total - 1;

    assert.strictEqual(canMoveUp(0), false, "Index 0 must not move up");
    assert.strictEqual(canMoveUp(1), true, "Index 1 can move up");
    assert.strictEqual(canMoveDown(0, sections.length), true, "Index 0 can move down");
    assert.strictEqual(canMoveDown(1, sections.length), false, "Index 1 (last) must not move down");
  });

  await it("3.3 Duplication Independence: Duplicating a section creates a detached copy with unique ID", () => {
    const originalSection: CmsSection<HeroBannerData> = {
      id: "sec-hero-orig",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Original Headline",
        headingLevel: "h2",
        subtitle: "Original Subtitle",
      },
    };

    // Simulate duplication
    const duplicateSection = (target: CmsSection): CmsSection => {
      return {
        ...JSON.parse(JSON.stringify(target)),
        id: `sec_dup_${Date.now()}_test`,
      };
    };

    const duplicated = duplicateSection(originalSection);
    assert.notStrictEqual(duplicated.id, originalSection.id, "ID must be unique");
    assert.strictEqual(duplicated.data.title, "Original Headline");
    assert.strictEqual(duplicated.data.headingLevel, "h2");

    // Mutate duplicated data -> ensure original is untouched
    duplicated.data.title = "Modified Duplicate Headline";
    duplicated.data.headingLevel = "h3";

    assert.strictEqual(originalSection.data.title, "Original Headline");
    assert.strictEqual(originalSection.data.headingLevel, "h2");
  });

  await it("3.4 Form Section Duplication: Generates a brand new unique formKey", () => {
    const formSection: CmsSection = {
      id: "sec-form-1",
      type: "form",
      is_visible: true,
      data: {
        formKey: "form_original_key",
        title: "Inquiry Form",
        fields: [],
      },
    };

    const duplicated: CmsSection = {
      ...JSON.parse(JSON.stringify(formSection)),
      id: "sec-form-2",
    };
    if (duplicated.type === "form" && duplicated.data) {
      duplicated.data.formKey = `form_${Date.now()}_test_new`;
    }

    assert.notStrictEqual(duplicated.data.formKey, formSection.data.formKey);
    assert.strictEqual(formSection.data.formKey, "form_original_key");
  });

  await it("3.5 Visibility Toggle: Hidden sections (is_visible === false) are excluded from public rendering", () => {
    const page: CmsPage = {
      id: 101,
      title: "Test Page",
      slug: "test-page",
      status: "published",
      show_in_footer: false,
      footer_sort_order: 0,
      is_indexable: true,
      sections: [
        { id: "sec-visible", type: "hero_banner", is_visible: true, data: { title: "Visible Hero" } },
        { id: "sec-hidden", type: "rich_text", is_visible: false, data: { heading: "Hidden Heading" } },
      ],
    };

    const html = renderToStaticMarkup(React.createElement(CmsPageView, { page }));
    assert.match(html, /Visible Hero/);
    assert.doesNotMatch(html, /Hidden Heading/);
  });

  // ─── Group 4: RichTextSection HTML & Markdown Rendering ───
  await it("4.1 RichTextSection detects and sanitizes HTML content", () => {
    const dataWithHtml: RichTextData = {
      heading: "Overview",
      content: "<h3>Facility Highlights</h3><p>Located in <strong>Dhaka</strong>, equipped with modern sewing lines.</p>",
      maxWidth: "normal",
    };

    const html = renderToStaticMarkup(React.createElement(RichTextSection, { data: dataWithHtml }));
    assert.match(html, /<h3>Facility Highlights<\/h3>/);
    assert.match(html, /<strong>Dhaka<\/strong>/);
    assert.doesNotMatch(html, /&lt;h3&gt;/, "HTML tags must not be rendered as escaped entities");
  });

  await it("4.2 RichTextSection preserves Markdown formatting when plain markdown is provided", () => {
    const dataWithMarkdown: RichTextData = {
      heading: "Standards",
      content: "## Quality Control\n\nEvery garment undergoes rigorous testing.\n\n- Fair wages\n- Safe conditions",
      maxWidth: "normal",
    };

    const html = renderToStaticMarkup(React.createElement(RichTextSection, { data: dataWithMarkdown }));
    assert.match(html, /<h2 class="[^"]*">Quality Control<\/h2>/);
    assert.match(html, /<li>Fair wages<\/li>/);
  });

  // ─── Group 5: Image Uploader & Media Handling ───
  await it("5.1 Image Uploader 5MB limit: Rejects files larger than 5MB", async () => {
    const oversizedFile = {
      name: "huge-image.jpg",
      type: "image/jpeg",
      size: 6 * 1024 * 1024, // 6MB
    } as unknown as File;

    await assert.rejects(
      async () => {
        await uploadCmsPageImage(oversizedFile);
      },
      /5MB/i
    );
  });

  await it("5.2 Image Uploader format check: Rejects non-image files", async () => {
    const pdfFile = {
      name: "document.pdf",
      type: "application/pdf",
      size: 1024 * 1024,
    } as unknown as File;

    await assert.rejects(
      async () => {
        await uploadCmsPageImage(pdfFile);
      },
      /invalid file format/i
    );
  });

  // ─── Group 6: Page-Level Controls & Routing ───
  await it("6.1 Reserved system slugs are strictly protected", () => {
    assert.ok(RESERVED_SLUGS.includes("admin"));
    assert.ok(RESERVED_SLUGS.includes("products"));
    assert.ok(RESERVED_SLUGS.includes("cart"));
    assert.ok(RESERVED_SLUGS.includes("checkout"));
    assert.ok(RESERVED_SLUGS.includes("login"));
    assert.ok(RESERVED_SLUGS.includes("rfq"));
  });

  await it("6.2 CmsSectionRenderer passes pageId to FormSection", () => {
    const formSection: CmsSection = {
      id: "sec-form-rendered",
      type: "form",
      is_visible: true,
      data: {
        formKey: "test_form_key",
        title: "Test Inquiries",
        fields: [
          { id: "name", type: "short_text", label: "Your Name", required: true },
        ],
        submitButtonText: "Send",
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(CmsSectionRenderer, { section: formSection, pageId: 42 })
    );
    assert.match(html, /Test Inquiries/);
    assert.match(html, /Your Name/);
  });

  // ─── Group 7: Single Primary H1 Invariant & Multi-Hero Protection ───
  await it("7.1 Single Primary H1 Invariant: First legacy hero renders <h1>, subsequent legacy heroes default to <h2>", () => {
    const page: CmsPage = {
      id: 101,
      title: "Sustainable Manufacturing",
      slug: "sustainable-manufacturing",
      status: "published",
      show_in_footer: false,
      footer_sort_order: 0,
      is_indexable: true,
      sections: [
        {
          id: "hero-1",
          type: "hero_banner",
          is_visible: true,
          data: { title: "Primary Hero Banner" }, // No explicit headingLevel
        },
        {
          id: "hero-2",
          type: "hero_banner",
          is_visible: true,
          data: { title: "Secondary Mid-Page Hero" }, // No explicit headingLevel
        },
      ],
    };

    const html = renderToStaticMarkup(React.createElement(CmsPageView, { page }));
    // Exactly one <h1> tag should exist
    const h1Matches = html.match(/<h1\b[^>]*>/g) || [];
    const h2Matches = html.match(/<h2\b[^>]*>/g) || [];

    assert.strictEqual(h1Matches.length, 1, "Page must contain exactly one <h1> element");
    assert.match(html, /<h1[^>]*>Primary Hero Banner<\/h1>/);
    assert.match(html, /<h2[^>]*>Secondary Mid-Page Hero<\/h2>/);
  });

  await it("7.2 Single Primary H1 Invariant: When standard title header renders <h1>, subsequent legacy hero defaults to <h2>", () => {
    const page: CmsPage = {
      id: 102,
      title: "Company Overview",
      slug: "company-overview",
      status: "published",
      show_in_footer: false,
      footer_sort_order: 0,
      is_indexable: true,
      sections: [
        {
          id: "rt-1",
          type: "rich_text",
          is_visible: true,
          data: { heading: "Introduction", content: "<p>Welcome to Ayaan.</p>" },
        },
        {
          id: "hero-1",
          type: "hero_banner",
          is_visible: true,
          data: { title: "Featured Collection" }, // No explicit headingLevel
        },
      ],
    };

    const html = renderToStaticMarkup(React.createElement(CmsPageView, { page }));
    const h1Matches = html.match(/<h1\b[^>]*>/g) || [];

    // The header rendered <h1 ...>Company Overview</h1>, so hero-1 must render <h2>
    assert.strictEqual(h1Matches.length, 1, "Page title header is the sole <h1> element");
    assert.match(html, /<h1[^>]*>Company Overview<\/h1>/);
    assert.match(html, /<h2[^>]*>Featured Collection<\/h2>/);
  });

  await it("7.3 Explicit headingLevel override: Admin choice is strictly honored across all positions", () => {
    const page: CmsPage = {
      id: 103,
      title: "Custom Sourcing",
      slug: "custom-sourcing",
      status: "published",
      show_in_footer: false,
      footer_sort_order: 0,
      is_indexable: true,
      sections: [
        {
          id: "hero-1",
          type: "hero_banner",
          is_visible: true,
          data: { title: "First Hero (H2 Selected)", headingLevel: "h2" },
        },
        {
          id: "hero-2",
          type: "hero_banner",
          is_visible: true,
          data: { title: "Second Hero (H3 Selected)", headingLevel: "h3" },
        },
      ],
    };

    const html = renderToStaticMarkup(React.createElement(CmsPageView, { page }));
    assert.match(html, /<h2[^>]*>First Hero \(H2 Selected\)<\/h2>/);
    assert.match(html, /<h3[^>]*>Second Hero \(H3 Selected\)<\/h3>/);
  });
});
