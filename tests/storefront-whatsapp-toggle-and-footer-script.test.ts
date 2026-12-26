import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import ReactDOMServer from "react-dom/server";
import { renderToReadableStream } from "react-dom/server.edge";
import { describe, it } from "node:test";
import { StorefrontBodyEndScripts } from "../src/components/analytics/StorefrontTrackingTags";

describe("Storefront Floating WhatsApp Toggle & Before-</body> Script Option", () => {
  const repoRoot = process.cwd();

  it("renders external, inline, comment-only, and raw scripts cleanly in StorefrontBodyEndScripts without head hoisting", async () => {
    assert.equal(
      ReactDOMServer.renderToString(React.createElement(StorefrontBodyEndScripts, { snippet: null })),
      ""
    );
    assert.equal(
      ReactDOMServer.renderToString(React.createElement(StorefrontBodyEndScripts, { snippet: "   \n " })),
      ""
    );
    assert.equal(
      ReactDOMServer.renderToString(
        React.createElement(StorefrontBodyEndScripts, { snippet: "<!-- commented out only -->" })
      ),
      ""
    );

    const externalAndInline = `<div id="chat-root"></div><script async src="https://embed.tawk.to/demo/default" charset="UTF-8" crossorigin="*"></script><script>window.__tawkLoaded = true;</script>`;
    const renderedTags = ReactDOMServer.renderToString(
      React.createElement(StorefrontBodyEndScripts, { snippet: externalAndInline })
    );
    assert.ok(renderedTags.includes('id="chat-root"'));
    assert.ok(renderedTags.includes('src="https://embed.tawk.to/demo/default"'));
    assert.ok(renderedTags.includes('charset="UTF-8"'));
    assert.ok(renderedTags.includes("window.__tawkLoaded = true;"));

    // React 19 Fizz SSR check: <script async src> inside StorefrontBodyEndScripts stays inside <body> and is not hoisted into <head>
    const stream = await renderToReadableStream(
      React.createElement(
        "html",
        null,
        React.createElement("head", null, React.createElement("title", null, "Test")),
        React.createElement(
          "body",
          null,
          React.createElement("main", null, "Content"),
          React.createElement(StorefrontBodyEndScripts, { snippet: externalAndInline })
        )
      )
    );
    const fullHtml = await new Response(stream).text();
    const headEnd = fullHtml.indexOf("</head>");
    const bodyEnd = fullHtml.lastIndexOf("</body>");
    const scriptIdx = fullHtml.indexOf("https://embed.tawk.to/demo/default");
    assert.ok(headEnd !== -1 && bodyEnd !== -1 && scriptIdx > headEnd && scriptIdx < bodyEnd);

    const rawJs = `console.log("footer-ready");`;
    const renderedRaw = ReactDOMServer.renderToString(
      React.createElement(StorefrontBodyEndScripts, { snippet: rawJs })
    );
    assert.ok(renderedRaw.includes("<script>console.log(\"footer-ready\");</script>"));
  });

  it("places StorefrontBodyEndScripts right before closing </body> inside RootLayout only on non-admin routes", () => {
    const layoutSrc = fs.readFileSync(path.join(repoRoot, "src/app/layout.tsx"), "utf8");
    const authCloseIdx = layoutSrc.lastIndexOf("</AuthProvider>");
    const bodyEndIdx = layoutSrc.lastIndexOf("</body>");
    const scriptCallIdx = layoutSrc.indexOf("<StorefrontBodyEndScripts snippet={publicSettings?.body_end_script} />");

    assert.ok(authCloseIdx !== -1 && bodyEndIdx !== -1 && scriptCallIdx !== -1);
    assert.ok(scriptCallIdx > authCloseIdx && scriptCallIdx < bodyEndIdx);
    const sliceBeforeScript = layoutSrc.slice(authCloseIdx, scriptCallIdx);
    assert.ok(sliceBeforeScript.includes("!isAdminRoute"));
  });

  it("gates Footer floating WhatsApp button behind floating_button_enabled with ON default", () => {
    const footerSrc = fs.readFileSync(path.join(repoRoot, "src/components/layout/Footer.tsx"), "utf8");
    assert.ok(footerSrc.includes("settings.whatsapp?.floating_button_enabled"));
    assert.ok(footerSrc.includes("settings.whatsapp_floating_button_enabled"));
    assert.ok(footerSrc.includes("{showFloatingWhatsApp && ("));
    assert.ok(footerSrc.includes('data-testid="floating-whatsapp-button"'));

    const sysSettingSrc = fs.readFileSync(
      path.join(repoRoot, "backend/app/Models/SystemSetting.php"),
      "utf8"
    );
    assert.ok(sysSettingSrc.includes("static::get('whatsapp_floating_button_enabled', true)"));
  });

  it("exposes Floating WhatsApp toggle in SocialLinksSettings and Before-</body> editor in GoogleTagsManager", () => {
    const socialSrc = fs.readFileSync(
      path.join(repoRoot, "src/components/admin/settings/social/SocialLinksSettings.tsx"),
      "utf8"
    );
    assert.ok(socialSrc.includes('data-testid="toggle-whatsapp-floating-button"'));
    assert.ok(socialSrc.includes("updateWhatsAppFloatingButton"));

    const tagsSrc = fs.readFileSync(
      path.join(repoRoot, "src/components/admin/homepage/GoogleTagsManager.tsx"),
      "utf8"
    );
    assert.ok(tagsSrc.includes('data-testid="tab-body-end-code"'));
    assert.ok(tagsSrc.includes("google-tag-body-end-code"));
    assert.ok(tagsSrc.includes('data-testid="btn-save-body-end-script"'));
  });

  it("allows storefront external HTTPS script widgets and REVE Chat CSP sources in next.config.ts while keeping admin/dashboard locked down", () => {
    const nextConfigSrc = fs.readFileSync(path.join(repoRoot, "next.config.ts"), "utf8");
    assert.ok(nextConfigSrc.includes("`${strictScriptSrc} 'unsafe-eval' https:`"));
    assert.ok(nextConfigSrc.includes("storefrontStyleSrc = `${strictStyleSrc} https://static.revechat.ai https://unpkg.com`"));
    assert.ok(nextConfigSrc.includes("storefrontFontSrc = `${strictFontSrc} https://static.revechat.ai https://unpkg.com`"));
    assert.ok(nextConfigSrc.includes("storefrontConnectSrc = `${strictConnectSrc} wss://*.revechat.ai`"));
    assert.ok(nextConfigSrc.includes("buildSecurityHeaders(false, true)"));
    assert.ok(nextConfigSrc.includes("buildSecurityHeaders(true, false)"));
  });
});
