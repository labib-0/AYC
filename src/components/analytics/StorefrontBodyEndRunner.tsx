"use client";

import { useEffect, useRef } from "react";

interface StorefrontBodyEndRunnerProps {
  markup: string;
}

/**
 * Renders configured before-</body> HTML/script markup inside a `<template>` in SSR HTML
 * so React 19 never hoists `<script async>` into `<head>` and third-party widgets cannot
 * mutate `document.body` before hydration completes (which causes React error #418).
 * After hydration commits, clones the template once and re-creates `<script>` nodes so
 * inline, async, defer, and embedded widget scripts execute cleanly in exact order.
 */
export function StorefrontBodyEndRunner({ markup }: StorefrontBodyEndRunnerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const templateRef = useRef<HTMLTemplateElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const template = templateRef.current;
    if (!container || !template || !markup) return;

    if (container.dataset.executedMarkup === markup) {
      return;
    }

    // Remove previously executed nodes if the configured markup changed
    Array.from(container.childNodes).forEach((node) => {
      if (node !== template) {
        container.removeChild(node);
      }
    });

    const fragment = template.content.cloneNode(true) as DocumentFragment;
    const inertScripts = Array.from(fragment.querySelectorAll("script"));

    for (const oldScript of inertScripts) {
      const newScript = document.createElement("script");
      for (const attr of Array.from(oldScript.attributes)) {
        newScript.setAttribute(attr.name, attr.value);
      }
      // Explicitly preserve async semantics because dynamically created scripts default to async=true
      newScript.async = oldScript.hasAttribute("async");
      if (oldScript.textContent) {
        newScript.textContent = oldScript.textContent;
      }
      oldScript.replaceWith(newScript);
    }

    container.dataset.executedMarkup = markup;
    container.appendChild(fragment);
  }, [markup]);

  return (
    <div
      ref={containerRef}
      data-ayaanc-body-end="true"
      style={{ display: "contents" }}
      suppressHydrationWarning
    >
      <template
        ref={templateRef}
        data-ayaanc-body-end-source="true"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    </div>
  );
}
