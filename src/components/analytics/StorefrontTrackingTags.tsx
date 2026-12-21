import React from "react";

interface SnippetElement {
  tagName: string;
  props: Record<string, string | boolean>;
  content: string;
}

/**
 * Parses raw HTML string into individual DOM element structures.
 * Supports standard Google Tag (<script>, <noscript>, <meta>, <link>) and
 * common embed/widget tags (<div>, <span>, <img>, <iframe>) while skipping HTML comments.
 */
function parseSnippetTags(html?: string | null): SnippetElement[] {
  if (!html || typeof html !== "string") return [];
  const trimmed = html.trim();
  if (!trimmed) return [];

  // Tokenize HTML comments (ignored), HTML5 void tags (with or without />),
  // and paired/self-closing elements while allowing `>` inside quoted attribute values.
  const tagRegex =
    /<!--[\s\S]*?-->|<(meta|link|img|br|hr|input)\b((?:[^>"']|"[^"]*"|'[^']*')*?)\s*\/?>|<([a-z0-9_-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)\s*(?:\/>|>([\s\S]*?)<\/\3>)/gi;
  const elements: SnippetElement[] = [];
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(trimmed)) !== null) {
    const rawTagName = match[1] || match[3];
    if (!rawTagName) continue;

    const tagName = rawTagName.toLowerCase();
    const rawAttrs = (match[1] ? match[2] : match[4]) || "";
    const content = match[5] || "";

    // Parse element attributes
    const attrRegex = /([a-z0-9_:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/gi;
    let attrMatch: RegExpExecArray | null;
    const props: Record<string, string | boolean> = {};

    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = attrMatch[1];
      const attrVal =
        attrMatch[2] !== undefined
          ? attrMatch[2]
          : attrMatch[3] !== undefined
          ? attrMatch[3]
          : attrMatch[4] !== undefined
          ? attrMatch[4]
          : true;
      props[attrName] = attrVal;
    }

    elements.push({ tagName, props, content });
  }

  return elements;
}

const BOOLEAN_SCRIPT_ATTRS = new Set(["async", "defer", "nomodule"]);

function isTruthyAttr(val: string | boolean | undefined): boolean {
  return val === true || val === "true" || val === "";
}

function parseInlineStyleString(styleStr: string): React.CSSProperties {
  const styleObj: Record<string, string> = {};
  for (const decl of styleStr.split(";")) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx === -1) continue;
    const rawProp = decl.slice(0, colonIdx).trim();
    const val = decl.slice(colonIdx + 1).trim();
    if (!rawProp || !val) continue;
    const camelProp = rawProp.startsWith("--")
      ? rawProp
      : rawProp.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
    styleObj[camelProp] = val;
  }
  return styleObj as React.CSSProperties;
}

const HTML_TO_REACT_ATTRS: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  charset: "charSet",
  crossorigin: "crossOrigin",
  referrerpolicy: "referrerPolicy",
  nomodule: "noModule",
  fetchpriority: "fetchPriority",
  tabindex: "tabIndex",
  frameborder: "frameBorder",
  allowfullscreen: "allowFullScreen",
  allowtransparency: "allowTransparency",
  readonly: "readOnly",
};

function toReactElementProps(
  rawProps: Record<string, string | boolean>
): Record<string, unknown> {
  const reactProps: Record<string, unknown> = {};
  for (const [rawKey, val] of Object.entries(rawProps)) {
    const lower = rawKey.toLowerCase();
    if (lower.startsWith("on") && lower.length > 2) continue;
    if (lower === "style") {
      if (typeof val === "string") {
        reactProps.style = parseInlineStyleString(val);
      }
      continue;
    }
    if (lower === "allowfullscreen" || lower === "nomodule") {
      reactProps[HTML_TO_REACT_ATTRS[lower]] = isTruthyAttr(val);
      continue;
    }
    const mapped = HTML_TO_REACT_ATTRS[lower] || rawKey;
    reactProps[mapped] = val;
  }
  return reactProps;
}

/**
 * Parses attributes and renders a <script> React element preserving order and attributes.
 */
function renderScriptElement(el: SnippetElement, key: string) {
  const scriptProps: Record<string, unknown> = {};

  for (const [rawKey, val] of Object.entries(el.props)) {
    const lower = rawKey.toLowerCase();
    if (BOOLEAN_SCRIPT_ATTRS.has(lower)) {
      const reactName = lower === "nomodule" ? "noModule" : lower;
      scriptProps[reactName] = isTruthyAttr(val);
      continue;
    }
    if (
      lower === "src" ||
      lower === "id" ||
      lower === "type" ||
      lower === "nonce" ||
      lower === "integrity" ||
      lower === "charset" ||
      lower === "crossorigin" ||
      lower === "referrerpolicy" ||
      lower === "fetchpriority" ||
      lower.startsWith("data-")
    ) {
      const mapped = HTML_TO_REACT_ATTRS[lower] || lower;
      scriptProps[mapped] = val;
    }
  }

  if (el.content && el.content.trim()) {
    scriptProps.dangerouslySetInnerHTML = { __html: el.content };
  }

  return <script key={key} {...scriptProps} />;
}

function renderStandardTagList(
  elements: SnippetElement[],
  keyPrefix: string,
  allowBodyEmbedTags = false
) {
  return (
    <>
      {elements.map((el, idx) => {
        const key = `${keyPrefix}-${idx}`;

        if (el.tagName === "script") {
          return renderScriptElement(el, key);
        }

        if (el.tagName === "noscript") {
          return (
            <noscript
              key={key}
              dangerouslySetInnerHTML={{ __html: el.content }}
            />
          );
        }

        if (el.tagName === "meta") {
          return <meta key={key} {...toReactElementProps(el.props)} />;
        }

        if (el.tagName === "link") {
          return <link key={key} {...toReactElementProps(el.props)} />;
        }

        if (allowBodyEmbedTags) {
          const reactProps = toReactElementProps(el.props);
          if (el.tagName === "img") {
            return <img key={key} {...reactProps} />;
          }
          if (el.tagName === "iframe") {
            return <iframe key={key} {...reactProps} />;
          }
          if (
            el.tagName === "div" ||
            el.tagName === "span" ||
            el.tagName === "p" ||
            el.tagName === "section" ||
            el.tagName === "aside"
          ) {
            const Tag = el.tagName;
            return el.content && el.content.trim() ? (
              <Tag
                key={key}
                {...reactProps}
                dangerouslySetInnerHTML={{ __html: el.content }}
              />
            ) : (
              <Tag key={key} {...reactProps} />
            );
          }
        }

        return null;
      })}
    </>
  );
}

/**
 * StorefrontHeadTracking — Server-rendered tracking tags inserted into the storefront <head>.
 */
export function StorefrontHeadTracking({ snippet }: { snippet?: string | null }) {
  if (!snippet || !snippet.trim()) {
    return null;
  }

  const elements = parseSnippetTags(snippet);
  if (elements.length > 0) {
    return renderStandardTagList(elements, "ayaanc-head-tag");
  }

  const uncommented = snippet.replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!uncommented) {
    return null;
  }

  // Fallback: If no standard HTML tags found but snippet is non-empty,
  // treat as raw inline JavaScript (e.g. user pasted raw script without <script> wrapper)
  return (
    <script
      key="ayaanc-head-raw-script"
      dangerouslySetInnerHTML={{ __html: uncommented }}
    />
  );
}

/**
 * StorefrontBodyTracking — Server-rendered tracking tags inserted immediately after <body>.
 *
 * Requirements met:
 * 1. Placed at the very top of <body>.
 * 2. Supports standard Google Tag Manager <noscript><iframe ...></iframe></noscript> fallback markup.
 * 3. Does not break React hydration or document hierarchy.
 * 4. Returns null if snippet is empty, producing zero injected HTML.
 */
export function StorefrontBodyTracking({ snippet }: { snippet?: string | null }) {
  if (!snippet || !snippet.trim()) {
    return null;
  }

  const elements = parseSnippetTags(snippet);

  // If noscript or other tags were parsed, render them
  if (elements.length > 0) {
    return (
      <>
        {elements.map((el, idx) => {
          const key = `ayaanc-body-tag-${idx}`;

          if (el.tagName === "noscript") {
            return (
              <noscript
                key={key}
                dangerouslySetInnerHTML={{ __html: el.content }}
              />
            );
          }

          if (el.tagName === "script") {
            const scriptProps: Record<string, string | boolean | { __html: string } | undefined> = {};
            if (el.props.src) scriptProps.src = el.props.src;
            if (el.props.async !== undefined) scriptProps.async = true;
            if (el.props.defer !== undefined) scriptProps.defer = true;
            if (el.content && el.content.trim()) {
              scriptProps.dangerouslySetInnerHTML = { __html: el.content };
            }
            return <script key={key} {...scriptProps} />;
          }

          // For iframe or other directly pasted elements inside body snippet,
          // wrap in noscript to guarantee non-disruptive fallback behavior
          return (
            <noscript
              key={key}
              dangerouslySetInnerHTML={{
                __html: `<${el.tagName}>${el.content}</${el.tagName}>`,
              }}
            />
          );
        })}
      </>
    );
  }

  // Fallback: Wrap raw HTML in <noscript> to support GTM fallback iframe markup
  return (
    <noscript
      key="ayaanc-body-raw-noscript"
      dangerouslySetInnerHTML={{ __html: snippet.trim() }}
    />
  );
}

/**
 * StorefrontBodyEndScripts — Server-rendered scripts inserted right before closing </body>.
 *
 * Uses a raw HTML container (`dangerouslySetInnerHTML`) inside `RootLayout` right before `</body>`
 * so React 19 does not hoist `<script async src="...">` embeds into `<head>`, preserves exact
 * tag order and third-party attributes (`charset`, `crossorigin`, container `<div>`s, comments),
 * wraps bare JS snippets cleanly in `<script>`, and emits nothing when empty or comment-only.
 */
export function StorefrontBodyEndScripts({ snippet }: { snippet?: string | null }) {
  if (!snippet || !snippet.trim()) {
    return null;
  }

  const trimmed = snippet.trim();
  const uncommented = trimmed.replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!uncommented) {
    return null;
  }

  const containsHtmlTag =
    /<(?:script|noscript|div|span|p|section|aside|iframe|img|link|meta|style|template)\b/i.test(
      uncommented
    );
  const markup = containsHtmlTag ? trimmed : `<script>${trimmed}</script>`;

  return (
    <div
      data-ayaanc-body-end="true"
      style={{ display: "contents" }}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
