"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  List,
  ListOrdered,
  Link2,
  Unlink,
  Undo2,
  Redo2,
  RemoveFormatting,
  Check,
  X,
  AlertCircle,
} from "lucide-react";
import {
  containsHtmlTags,
  plainTextToHeroHtml,
  sanitizeHeroHtml,
  isSafeUrl,
} from "@/lib/cms/sanitize-hero-html";

interface HeroBannerRichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}

export function HeroBannerRichTextEditor({
  value,
  onChange,
  placeholder = "Write your hero banner description here...",
  label = "Subheadline / Description",
}: HeroBannerRichTextEditorProps) {
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);

  // Determine initial content
  const getInitialContent = useCallback((raw: string) => {
    if (!raw || !raw.trim()) return "";
    if (containsHtmlTags(raw)) {
      return sanitizeHeroHtml(raw);
    }
    return plainTextToHeroHtml(raw);
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Disable unnecessary block types for Hero Banner description
        heading: false,
        codeBlock: false,
        code: false,
        blockquote: false,
        horizontalRule: false,
        dropcursor: false,
        gapcursor: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
          class: "text-amber-500 underline underline-offset-2 hover:text-amber-600 transition-colors cursor-pointer",
        },
      }),
    ],
    content: getInitialContent(value),
    immediatelyRender: false, // SSR safety for Next.js App Router
    editorProps: {
      attributes: {
        class:
          "px-3 py-2.5 min-h-[90px] text-xs text-zinc-900 leading-relaxed focus:outline-none cursor-text",
        "aria-label": label,
      },
    },
    onUpdate: ({ editor }) => {
      if (editor.isEmpty) {
        onChange("");
        return;
      }
      const rawHtml = editor.getHTML();
      const sanitized = sanitizeHeroHtml(rawHtml);
      onChange(sanitized);
    },
  });

  // Synchronize when external value changes (e.g. page reset or data loaded)
  useEffect(() => {
    if (!editor) return;
    const currentHtml = editor.getHTML();
    const targetHtml = getInitialContent(value);

    // Only update if meaningfully different to preserve cursor
    if (
      value === "" &&
      !editor.isEmpty
    ) {
      editor.commands.setContent("");
    } else if (
      targetHtml &&
      targetHtml !== currentHtml &&
      sanitizeHeroHtml(targetHtml) !== sanitizeHeroHtml(currentHtml)
    ) {
      editor.commands.setContent(targetHtml);
    }
  }, [value, editor, getInitialContent]);

  // Handle Link Button Click
  const handleOpenLinkInput = () => {
    if (!editor) return;
    const previousUrl = editor.getAttributes("link").href || "";
    setLinkUrl(previousUrl);
    setLinkError(null);
    setShowLinkInput(true);
    setTimeout(() => {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    }, 50);
  };

  const handleApplyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();

    if (!trimmed) {
      // Empty URL removes link
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setShowLinkInput(false);
      setLinkError(null);
      return;
    }

    if (!isSafeUrl(trimmed)) {
      setLinkError("Please enter a safe URL (e.g. https://... or /products). Dangerous protocols are blocked.");
      return;
    }

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: trimmed, target: "_blank" })
      .run();

    setShowLinkInput(false);
    setLinkError(null);
  };

  const handleCancelLink = () => {
    setShowLinkInput(false);
    setLinkError(null);
    editor?.commands.focus();
  };

  if (!editor) {
    return (
      <div className="space-y-1">
        <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
          {label}
        </label>
        <div className="w-full h-28 bg-zinc-50 border border-zinc-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const isLinkActive = editor.isActive("link");

  return (
    <div className="space-y-1.5" data-testid="hero-banner-rich-editor">
      {/* Field Label */}
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
          {label}
        </label>
        <span className="text-[11px] text-zinc-400">
          WYSIWYG Rich Text
        </span>
      </div>

      {/* Editor Frame */}
      <div className="border border-zinc-200 rounded-lg overflow-hidden bg-white shadow-2xs focus-within:border-zinc-800 focus-within:ring-1 focus-within:ring-zinc-800 transition-all">
        {/* Formatting Toolbar */}
        <div
          role="toolbar"
          aria-label="Text formatting toolbar"
          className="px-2 py-1.5 bg-zinc-50/90 border-b border-zinc-200 flex items-center gap-0.5 flex-wrap text-zinc-700 select-none"
        >
          {/* History Group */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().undo().run();
            }}
            disabled={!editor.can().undo()}
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
            className="p-1.5 rounded-md hover:bg-zinc-200/80 disabled:opacity-30 disabled:hover:bg-transparent text-zinc-700 transition-colors cursor-pointer"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().redo().run();
            }}
            disabled={!editor.can().redo()}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
            className="p-1.5 rounded-md hover:bg-zinc-200/80 disabled:opacity-30 disabled:hover:bg-transparent text-zinc-700 transition-colors cursor-pointer"
          >
            <Redo2 size={13} />
          </button>

          {/* Separator */}
          <div className="w-[1px] h-4 bg-zinc-200 mx-1" aria-hidden="true" />

          {/* Basic Text Formatting */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleBold().run();
            }}
            title="Bold (Ctrl/Cmd+B)"
            aria-label="Bold"
            aria-pressed={editor.isActive("bold")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              editor.isActive("bold")
                ? "bg-zinc-900 text-white font-bold shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <Bold size={13} />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleItalic().run();
            }}
            title="Italic (Ctrl/Cmd+I)"
            aria-label="Italic"
            aria-pressed={editor.isActive("italic")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              editor.isActive("italic")
                ? "bg-zinc-900 text-white shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <Italic size={13} />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleUnderline().run();
            }}
            title="Underline (Ctrl/Cmd+U)"
            aria-label="Underline"
            aria-pressed={editor.isActive("underline")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              editor.isActive("underline")
                ? "bg-zinc-900 text-white shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <UnderlineIcon size={13} />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleStrike().run();
            }}
            title="Strikethrough"
            aria-label="Strikethrough"
            aria-pressed={editor.isActive("strike")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              editor.isActive("strike")
                ? "bg-zinc-900 text-white shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <Strikethrough size={13} />
          </button>

          {/* Separator */}
          <div className="w-[1px] h-4 bg-zinc-200 mx-1" aria-hidden="true" />

          {/* Lists Group */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleBulletList().run();
            }}
            title="Bullet List"
            aria-label="Bullet list"
            aria-pressed={editor.isActive("bulletList")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              editor.isActive("bulletList")
                ? "bg-zinc-900 text-white shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <List size={13} />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleOrderedList().run();
            }}
            title="Numbered List"
            aria-label="Numbered list"
            aria-pressed={editor.isActive("orderedList")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              editor.isActive("orderedList")
                ? "bg-zinc-900 text-white shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <ListOrdered size={13} />
          </button>

          {/* Separator */}
          <div className="w-[1px] h-4 bg-zinc-200 mx-1" aria-hidden="true" />

          {/* Links Group */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleOpenLinkInput();
            }}
            title="Insert / Edit Hyperlink"
            aria-label="Insert or edit link"
            aria-pressed={isLinkActive}
            className={`p-1.5 rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
              isLinkActive
                ? "bg-zinc-900 text-white shadow-2xs"
                : "hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <Link2 size={13} />
          </button>

          {isLinkActive && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().unsetLink().run();
                setShowLinkInput(false);
              }}
              title="Remove Hyperlink"
              aria-label="Remove link"
              className="p-1.5 rounded-md hover:bg-red-50 text-red-600 transition-colors cursor-pointer"
            >
              <Unlink size={13} />
            </button>
          )}

          {/* Separator */}
          <div className="w-[1px] h-4 bg-zinc-200 mx-1" aria-hidden="true" />

          {/* Clear Formatting */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().unsetAllMarks().clearNodes().run();
            }}
            title="Clear Formatting"
            aria-label="Clear formatting"
            className="p-1.5 rounded-md hover:bg-zinc-200/80 text-zinc-700 transition-colors cursor-pointer"
          >
            <RemoveFormatting size={13} />
          </button>
        </div>

        {/* Inline Link Editing Popover Bar */}
        {showLinkInput && (
          <div
            className="px-3 py-2 bg-amber-50/70 border-b border-amber-200/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-150"
            role="dialog"
            aria-label="Link destination editor"
          >
            <div className="flex-1 flex items-center gap-2">
              <span className="text-[11px] font-semibold text-amber-900 shrink-0">
                Destination URL:
              </span>
              <input
                ref={linkInputRef}
                type="text"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  if (linkError) setLinkError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleApplyLink();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    handleCancelLink();
                  }
                }}
                placeholder="https://ayaanclothing.com/products or /products"
                className="flex-1 px-2.5 py-1 text-xs border border-amber-300 rounded-md focus:outline-none focus:ring-1 focus:ring-black bg-white"
              />
            </div>

            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <button
                type="button"
                onClick={handleApplyLink}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-zinc-900 text-white hover:bg-black transition-colors cursor-pointer"
              >
                <Check size={12} />
                <span>Apply</span>
              </button>
              <button
                type="button"
                onClick={handleCancelLink}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-300 text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <X size={12} />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        )}

        {/* Link Error Message */}
        {linkError && (
          <div className="px-3 py-1.5 bg-red-50 border-b border-red-200 text-red-700 text-[11px] flex items-center gap-1.5">
            <AlertCircle size={12} className="shrink-0" />
            <span>{linkError}</span>
          </div>
        )}

        {/* Editor Content Area */}
        <div
          onClick={() => editor.commands.focus()}
          className="relative min-h-[90px] [&_.ProseMirror]:min-h-[85px] [&_.ProseMirror]:outline-none [&_.ProseMirror_p]:mb-2 [&_.ProseMirror_p:last-child]:mb-0 [&_.ProseMirror_strong]:font-bold [&_.ProseMirror_em]:italic [&_.ProseMirror_u]:underline [&_.ProseMirror_s]:line-through [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-5 [&_.ProseMirror_ul]:my-2 [&_.ProseMirror_ul]:space-y-1 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-5 [&_.ProseMirror_ol]:my-2 [&_.ProseMirror_ol]:space-y-1 [&_.ProseMirror_li]:leading-relaxed"
        >
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Helper text */}
      <div className="flex items-center justify-between text-[11px] text-zinc-500 px-0.5">
        <span>Basic formatting supported (Bold, Italic, Underline, Strikethrough, Lists, Links)</span>
        <span>Ctrl/Cmd+B, Ctrl/Cmd+I, Ctrl/Cmd+U</span>
      </div>
    </div>
  );
}

