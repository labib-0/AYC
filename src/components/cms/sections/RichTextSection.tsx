"use client";

import React from "react";
import { RichTextData } from "@/types/cms";
import { containsHtmlTags, sanitizeHeroHtml } from "@/lib/cms/sanitize-hero-html";

interface RichTextSectionProps {
  data: RichTextData;
}

export default function RichTextSection({ data }: RichTextSectionProps) {
  const safeData = data || {};
  const heading = safeData.heading || (safeData as any).title || (safeData as any).headline;
  const subheading = safeData.subheading || (safeData as any).subtitle || (safeData as any).subheadline;
  const content = safeData.content || (safeData as any).body || (safeData as any).text || (safeData as any).description || "";
  const maxWidth = safeData.maxWidth || "normal";

  const maxWidthClass = {
    narrow: "max-w-3xl",
    normal: "max-w-4xl",
    full: "max-w-6xl",
  }[maxWidth];

  return (
    <section className="w-full py-10 sm:py-16 px-4 sm:px-6 lg:px-8">
      <div className={`mx-auto ${maxWidthClass}`}>
        {(heading || subheading) && (
          <div className="mb-8 border-b border-border/60 pb-6">
            {heading && (
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                {heading}
              </h2>
            )}
            {subheading && (
              <p className="text-sm sm:text-base text-muted-foreground mt-2 leading-relaxed">
                {subheading}
              </p>
            )}
          </div>
        )}

        {containsHtmlTags(content) ? (
          <div
            className="rich-text-content space-y-4 text-foreground/90 text-sm sm:text-base leading-relaxed [&_h1]:text-2xl sm:[&_h1]:text-3xl [&_h1]:font-extrabold [&_h1]:tracking-tight [&_h1]:text-foreground [&_h2]:text-xl sm:[&_h2]:text-2xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h3]:text-lg sm:[&_h3]:text-xl [&_h3]:font-semibold [&_h3]:text-foreground [&_h4]:text-base sm:[&_h4]:text-lg [&_h4]:font-semibold [&_h4]:text-foreground [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_li]:leading-relaxed [&_strong]:font-bold [&_b]:font-bold [&_em]:italic [&_i]:italic [&_u]:underline [&_s]:line-through [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-500 [&_blockquote]:pl-4 [&_blockquote]:py-1 [&_blockquote]:italic [&_blockquote]:bg-secondary/30 [&_blockquote]:rounded-r-lg"
            dangerouslySetInnerHTML={{ __html: sanitizeHeroHtml(content) }}
          />
        ) : (
          <div className="space-y-6 text-foreground/90 text-sm sm:text-base leading-relaxed">
            {renderFormattedText(content)}
          </div>
        )}
      </div>
    </section>
  );
}

function renderFormattedText(raw: string) {
  if (!raw) return null;

  const blocks = raw.split(/\n\n+/);

  return blocks.map((block, bIdx) => {
    const trimmed = block.trim();

    // H2 Heading: ## ...
    if (trimmed.startsWith("## ")) {
      return (
        <h2
          key={bIdx}
          className="text-xl sm:text-2xl font-bold tracking-tight text-foreground mt-8 mb-3 first:mt-0"
        >
          {trimmed.replace(/^##\s+/, "")}
        </h2>
      );
    }

    // H3 Heading: ### ...
    if (trimmed.startsWith("### ")) {
      return (
        <h3
          key={bIdx}
          className="text-lg sm:text-xl font-semibold text-foreground mt-6 mb-2"
        >
          {trimmed.replace(/^###\s+/, "")}
        </h3>
      );
    }

    // Blockquote: > ...
    if (trimmed.startsWith("> ")) {
      return (
        <blockquote
          key={bIdx}
          className="border-l-4 border-amber-500 pl-4 py-1 italic text-muted-foreground bg-secondary/30 rounded-r-lg my-4"
        >
          {formatInline(trimmed.replace(/^>\s+/, ""))}
        </blockquote>
      );
    }

    // Bullet List: lines starting with - or *
    const lines = trimmed.split("\n");
    const isBulletList = lines.every(
      (line) => line.trim().startsWith("- ") || line.trim().startsWith("* ")
    );
    if (isBulletList && lines.length > 0) {
      return (
        <ul key={bIdx} className="list-disc pl-5 space-y-2 text-foreground/85">
          {lines.map((line, lIdx) => (
            <li key={lIdx}>{formatInline(line.replace(/^[-*]\s+/, ""))}</li>
          ))}
        </ul>
      );
    }

    // Standard Paragraph
    return (
      <p key={bIdx} className="leading-relaxed">
        {formatInline(trimmed)}
      </p>
    );
  });
}

function formatInline(text: string) {
  // Parse **bold** syntax
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-bold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

