/**
 * Ayaan Clothing — CMS HTML Sanitizer for Hero Banner Descriptions
 *
 * Implements strict HTML allowlist sanitization for Hero Banner promotional text.
 * Allows ONLY: <p>, <br>, <h1>-<h6>, <strong>, <b>, <em>, <i>, <u>, <s>, <ul>, <ol>, <li>, <a>.
 * Strips all dangerous tags, event handlers, javascript: protocols, and arbitrary styles.
 * Works seamlessly in both browser (DOMPurify) and server/test environments.
 */

import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "a",
];

const ALLOWED_ATTR = ["href", "target", "rel", "title"];

/**
 * Validates whether a URL has a safe protocol.
 * Allows: http, https, mailto, tel, and relative paths (/ or #).
 * Strictly rejects: javascript:, data:, vbscript:, etc.
 */
export function isSafeUrl(url: string): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();

  // Relative URLs
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    // Ensure no hidden javascript: protocol (e.g. /javascript:...)
    return !trimmed.toLowerCase().includes("javascript:");
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    return (
      protocol === "http:" ||
      protocol === "https:" ||
      protocol === "mailto:" ||
      protocol === "tel:"
    );
  } catch {
    // If not a valid absolute URL and doesn't start with / or #, reject
    return false;
  }
}

/**
 * Checks whether a string contains HTML tags.
 */
export function containsHtmlTags(str: string): boolean {
  if (!str || typeof str !== "string") return false;
  return /<\/?[a-z][\s\S]*>/i.test(str);
}

/**
 * Converts a plain-text description with newlines into clean, safe HTML paragraphs.
 */
export function plainTextToHeroHtml(text: string): string {
  if (!text || typeof text !== "string") return "";
  const trimmed = text.trim();
  if (!trimmed) return "";

  // Split into double-newline blocks
  const paragraphs = trimmed.split(/\n\s*\n/);
  return paragraphs
    .map((p) => {
      const escaped = p
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
      // Single newlines become <br />
      const withBr = escaped.replace(/\n/g, "<br />");
      return `<p>${withBr}</p>`;
    })
    .join("");
}

/**
 * Server-safe fallback sanitizer using strict regex-based tag allowlist.
 * Used when window / DOMPurify is unavailable (e.g. Node SSR or testing).
 */
function sanitizeServerSide(raw: string): string {
  if (!raw || typeof raw !== "string") return "";

  // 1. Remove dangerous blocks completely (including content between opening and closing tags)
  let clean = raw.replace(
    /<(script|iframe|object|embed|style|svg|form|input|button|textarea|select|canvas|audio|video)[\s\S]*?<\/\1>/gi,
    ""
  );
  // Also remove self-closing or unclosed dangerous tags
  clean = clean.replace(
    /<(script|iframe|object|embed|style|svg|form|input|button|textarea|select|canvas|audio|video)[^>]*>/gi,
    ""
  );

  // 2. Remove all event handlers (e.g., onclick="...", onerror="...")
  clean = clean.replace(/\son\w+\s*=\s*(['"][^'"]*['"]|[^\s>]+)/gi, "");

  // 3. Process tags against strict allowlist in a single clean pass
  clean = clean.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (match, tag, attrString) => {
    const lowerTag = tag.toLowerCase();
    if (!ALLOWED_TAGS.includes(lowerTag)) {
      return ""; // Strip forbidden tag
    }

    // Closing tag
    if (match.startsWith("</")) {
      return `</${lowerTag}>`;
    }

    // Self-closing <br>
    if (lowerTag === "br") {
      return "<br />";
    }

    // For <a> tags: allow only safe href, target, rel
    if (lowerTag === "a") {
      let href = "";
      let target = "";

      const hrefMatch = attrString.match(/\bhref\s*=\s*['"]([^'"]*)['"]/i);
      if (hrefMatch && hrefMatch[1]) {
        const potentialUrl = hrefMatch[1].trim();
        if (isSafeUrl(potentialUrl)) {
          href = potentialUrl;
        }
      }

      const targetMatch = attrString.match(/\btarget\s*=\s*['"]([^'"]*)['"]/i);
      if (targetMatch && targetMatch[1]) {
        const t = targetMatch[1].trim().toLowerCase();
        if (t === "_blank" || t === "_self") {
          target = t;
        }
      }

      if (!href) {
        // Without a valid safe href, strip <a> opening tag
        return "";
      }

      const escapedHref = href
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const targetAttr = target ? ` target="${target}"` : "";
      const relAttr = target === "_blank" ? ' rel="noopener noreferrer"' : "";

      return `<a href="${escapedHref}"${targetAttr}${relAttr}>`;
    }

    // For other allowed tags: strip all attributes (including styles, classes, ids)
    return `<${lowerTag}>`;
  });

  // 4. Remove any orphaned </a> tags where opening <a> was stripped for invalid href
  let openAnchors = 0;
  clean = clean.replace(/<a\b[^>]*>|<\/a>/gi, (token) => {
    if (token.startsWith("<a")) {
      openAnchors++;
      return token;
    } else {
      if (openAnchors > 0) {
        openAnchors--;
        return token;
      }
      return ""; // Orphaned closing </a>
    }
  });

  return clean.trim();
}

/**
 * Main sanitizer function.
 * Sanitizes HTML to ensure only the allowed Hero Banner markup exists.
 */
export function sanitizeHeroHtml(dirtyHtml: string): string {
  if (!dirtyHtml || typeof dirtyHtml !== "string") return "";
  const trimmed = dirtyHtml.trim();
  if (!trimmed) return "";

  // If running in browser environment, use DOMPurify
  if (typeof window !== "undefined" && DOMPurify && typeof DOMPurify.sanitize === "function") {
    const clean = DOMPurify.sanitize(trimmed, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    });

    // Ensure all target="_blank" links have rel="noopener noreferrer"
    return clean.replace(/<a\s+([^>]*target=["']_blank["'][^>]*)>/gi, (match, attrs) => {
      if (!attrs.includes("rel=")) {
        return `<a ${attrs} rel="noopener noreferrer">`;
      }
      return match;
    });
  }

  // Fallback to strict server-side sanitizer
  return sanitizeServerSide(trimmed);
}
