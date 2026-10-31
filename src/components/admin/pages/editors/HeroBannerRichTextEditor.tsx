"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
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
  Heading,
  ChevronDown,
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

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

interface HeadingOption {
  label: string;
  badge: string;
  level: HeadingLevel | 0;
  shortcut: string;
  className: string;
}

const HEADING_OPTIONS: HeadingOption[] = [
  { label: "Paragraph", badge: "P", level: 0, shortcut: "Ctrl+Alt+0", className: "text-xs text-zinc-700" },
  { label: "Heading 1", badge: "H1", level: 1, shortcut: "Ctrl+Alt+1", className: "text-sm font-extrabold text-zinc-900" },
  { label: "Heading 2", badge: "H2", level: 2, shortcut: "Ctrl+Alt+2", className: "text-xs font-bold text-zinc-900" },
  { label: "Heading 3", badge: "H3", level: 3, shortcut: "Ctrl+Alt+3", className: "text-xs font-semibold text-zinc-800" },
  { label: "Heading 4", badge: "H4", level: 4, shortcut: "Ctrl+Alt+4", className: "text-xs font-medium text-zinc-800" },
  { label: "Heading 5", badge: "H5", level: 5, shortcut: "Ctrl+Alt+5", className: "text-xs font-medium text-zinc-700" },
  { label: "Heading 6", badge: "H6", level: 6, shortcut: "Ctrl+Alt+6", className: "text-xs font-medium text-zinc-600 uppercase tracking-wider" },
];

export function HeroBannerRichTextEditor({
  value,
  onChange,
  placeholder: _placeholder = "Write your hero banner description here...",
  label = "Subheadline / Description",
}: HeroBannerRichTextEditorProps) {
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [showHeadingDropdown, setShowHeadingDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const [activeHeadingLevel, setActiveHeadingLevel] = useState<HeadingLevel | 0>(0);

  const linkInputRef = useRef<HTMLInputElement>(null);
  const headingDropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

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
      }),
    ],
    content: getInitialContent(value),
    immediatelyRender: false, // SSR safety for Next.js App Router
    editorProps: {
      attributes: {
        class:
          "px-4 py-3.5 min-h-[200px] text-[13px] sm:text-sm text-zinc-900 leading-relaxed focus:outline-none cursor-text w-full max-w-none",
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

  // Track active heading level dynamically across editor transactions & cursor movements
  // without triggering unnecessary re-renders while typing ordinary text in the same block.
  useEffect(() => {
    if (!editor) return;

    const updateActiveHeading = () => {
      let currentLevel: HeadingLevel | 0 = 0;
      for (let level = 1; level <= 6; level++) {
        if (editor.isActive("heading", { level: level as HeadingLevel })) {
          currentLevel = level as HeadingLevel;
          break;
        }
      }
      setActiveHeadingLevel((prev) => (prev !== currentLevel ? currentLevel : prev));
    };

    updateActiveHeading();

    editor.on("transaction", updateActiveHeading);
    editor.on("selectionUpdate", updateActiveHeading);

    return () => {
      editor.off("transaction", updateActiveHeading);
      editor.off("selectionUpdate", updateActiveHeading);
    };
  }, [editor]);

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

  // Idempotent heading/paragraph selection command using explicit setHeading/setParagraph
  const handleSelectHeading = useCallback(
    (level: HeadingLevel | 0) => {
      if (!editor) return;

      if (level === 0) {
        editor.chain().focus().setParagraph().run();
      } else {
        editor.chain().focus().setHeading({ level }).run();
      }

      setShowHeadingDropdown(false);
      // Ensure editor retains focus for immediate typing
      editor.commands.focus();
    },
    [editor]
  );

  // Open and close dropdown with focus management
  const openDropdown = useCallback(() => {
    const activeIndex = HEADING_OPTIONS.findIndex((o) => o.level === activeHeadingLevel);
    const targetIndex = activeIndex >= 0 ? activeIndex : 0;
    setHighlightedIndex(targetIndex);
    setShowHeadingDropdown(true);
  }, [activeHeadingLevel]);

  const closeDropdown = useCallback((restoreTriggerFocus = false) => {
    setShowHeadingDropdown(false);
    if (restoreTriggerFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  // Focus the highlighted option whenever highlightedIndex changes while open
  useEffect(() => {
    if (showHeadingDropdown && highlightedIndex >= 0) {
      requestAnimationFrame(() => {
        optionRefs.current[highlightedIndex]?.focus();
      });
    }
  }, [showHeadingDropdown, highlightedIndex]);

  // Close heading dropdown on outside click or escape
  useEffect(() => {
    if (!showHeadingDropdown) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        headingDropdownRef.current &&
        !headingDropdownRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        closeDropdown(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDropdown(true);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showHeadingDropdown, closeDropdown]);

  // Handle Trigger Button Keyboard Navigation
  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!showHeadingDropdown) {
        openDropdown();
      }
    }
  };

  // Handle Dropdown Option Keyboard Navigation
  const handleOptionKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = (index + 1) % HEADING_OPTIONS.length;
      setHighlightedIndex(next);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = (index - 1 + HEADING_OPTIONS.length) % HEADING_OPTIONS.length;
      setHighlightedIndex(prev);
    } else if (e.key === "Home") {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setHighlightedIndex(HEADING_OPTIONS.length - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeDropdown(true);
    } else if (e.key === "Tab") {
      closeDropdown(false);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleSelectHeading(HEADING_OPTIONS[index].level);
    }
  };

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
        <div className="w-full h-64 bg-zinc-50 border border-zinc-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const isLinkActive = editor.isActive("link");
  const currentHeadingOption =
    HEADING_OPTIONS.find((o) => o.level === activeHeadingLevel) || HEADING_OPTIONS[0];

  return (
    <div className="space-y-1.5" data-testid="hero-banner-rich-editor">
      {/* Field Label & Indicators */}
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
          {label}
        </label>
        <div className="flex items-center gap-2">
          {activeHeadingLevel > 0 && (
            <span
              data-testid="hero-heading-badge"
              className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-900 text-white font-mono"
            >
              H{activeHeadingLevel}
            </span>
          )}
          <span className="text-[11px] text-zinc-400">
            WYSIWYG Rich Text
          </span>
        </div>
      </div>

      {/* Editor Frame */}
      <div className="border border-zinc-200 rounded-lg overflow-hidden bg-white shadow-2xs focus-within:border-zinc-800 focus-within:ring-1 focus-within:ring-zinc-800 transition-all">
        {/* Formatting Toolbar */}
        <div
          role="toolbar"
          aria-label="Text formatting toolbar"
          className="px-2.5 py-2 bg-zinc-50/90 border-b border-zinc-200 flex items-center gap-1 flex-wrap text-zinc-700 select-none"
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

          {/* Headings Dropdown */}
          <div className="relative" ref={headingDropdownRef}>
            <button
              ref={triggerRef}
              id="hero-banner-heading-dropdown-trigger"
              type="button"
              onClick={() => {
                if (showHeadingDropdown) {
                  closeDropdown(false);
                } else {
                  openDropdown();
                }
              }}
              onKeyDown={handleTriggerKeyDown}
              onMouseDown={(e) => {
                // Prevent stealing focus from editor on mouse click
                e.preventDefault();
              }}
              title="Text style & headings (Ctrl/Cmd+Alt+1–6)"
              aria-label="Text style and headings"
              aria-expanded={showHeadingDropdown}
              aria-haspopup="listbox"
              aria-controls="hero-banner-heading-dropdown-menu"
              className={`h-7 px-2.5 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium border ${
                activeHeadingLevel > 0
                  ? "bg-zinc-900 text-white border-zinc-900 shadow-2xs"
                  : "bg-white hover:bg-zinc-100 text-zinc-800 border-zinc-200 shadow-2xs"
              }`}
            >
              <Heading size={13} className="shrink-0" />
              <span className="font-medium text-xs">
                {currentHeadingOption.label}
              </span>
              <ChevronDown
                size={12}
                className={`shrink-0 transition-transform duration-150 ${showHeadingDropdown ? "rotate-180" : ""}`}
              />
            </button>

            {/* Dropdown Menu */}
            {showHeadingDropdown && (
              <div
                id="hero-banner-heading-dropdown-menu"
                role="listbox"
                aria-label="Heading levels"
                aria-activedescendant={`heading-opt-${HEADING_OPTIONS[highlightedIndex]?.level ?? 0}`}
                tabIndex={-1}
                className="absolute left-0 top-full mt-1 w-56 bg-white rounded-lg border border-zinc-200 shadow-lg py-1 z-30 animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-3 py-1 text-[10px] font-semibold text-zinc-400 uppercase tracking-wider border-b border-zinc-100 mb-0.5">
                  Text Style
                </div>
                {HEADING_OPTIONS.map((opt, index) => {
                  const isSelected = activeHeadingLevel === opt.level;
                  const isHighlighted = highlightedIndex === index;
                  return (
                    <button
                      key={opt.label}
                      ref={(el) => {
                        optionRefs.current[index] = el;
                      }}
                      id={`heading-opt-${opt.level}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={isHighlighted ? 0 : -1}
                      onMouseDown={(e) => {
                        // Crucial: prevent blur to keep editor selection on mouse click
                        e.preventDefault();
                      }}
                      onClick={() => handleSelectHeading(opt.level)}
                      onKeyDown={(e) => handleOptionKeyDown(e, index)}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      className={`w-full px-3 py-1.5 flex items-center justify-between text-left transition-colors cursor-pointer outline-none ${
                        isSelected
                          ? "bg-zinc-100 text-zinc-900 font-medium"
                          : isHighlighted
                          ? "bg-zinc-50 text-zinc-900"
                          : "text-zinc-700 hover:bg-zinc-50"
                      } ${isHighlighted ? "ring-1 ring-inset ring-zinc-300" : ""}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-5 text-[11px] font-mono font-bold shrink-0 text-center ${
                            isSelected ? "text-zinc-900" : "text-zinc-400"
                          }`}
                        >
                          {opt.badge}
                        </span>
                        <span className={`truncate ${opt.className}`}>{opt.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        <span className="text-[10px] text-zinc-400 font-mono hidden sm:inline">
                          {opt.shortcut}
                        </span>
                        {isSelected && <Check size={13} className="text-zinc-900 shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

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

        {/* Editor Content Area — Significantly larger & wider for comfortable authoring */}
        <div
          onClick={() => editor.commands.focus()}
          className="relative min-h-[220px] bg-white cursor-text [&_.ProseMirror]:min-h-[200px] [&_.ProseMirror]:outline-none [&_.ProseMirror_p]:mb-3 [&_.ProseMirror_p:last-child]:mb-0 [&_.ProseMirror_h1]:text-2xl sm:[&_.ProseMirror_h1]:text-3xl [&_.ProseMirror_h1]:font-extrabold [&_.ProseMirror_h1]:tracking-tight [&_.ProseMirror_h1]:text-zinc-900 [&_.ProseMirror_h1]:my-3.5 [&_.ProseMirror_h1:first-child]:mt-0 [&_.ProseMirror_h1:last-child]:mb-0 [&_.ProseMirror_h2]:text-xl sm:[&_.ProseMirror_h2]:text-2xl [&_.ProseMirror_h2]:font-bold [&_.ProseMirror_h2]:tracking-tight [&_.ProseMirror_h2]:text-zinc-900 [&_.ProseMirror_h2]:my-3 [&_.ProseMirror_h2:first-child]:mt-0 [&_.ProseMirror_h2:last-child]:mb-0 [&_.ProseMirror_h3]:text-lg sm:[&_.ProseMirror_h3]:text-xl [&_.ProseMirror_h3]:font-bold [&_.ProseMirror_h3]:text-zinc-800 [&_.ProseMirror_h3]:my-2.5 [&_.ProseMirror_h3:first-child]:mt-0 [&_.ProseMirror_h3:last-child]:mb-0 [&_.ProseMirror_h4]:text-base sm:[&_.ProseMirror_h4]:text-lg [&_.ProseMirror_h4]:font-semibold [&_.ProseMirror_h4]:text-zinc-800 [&_.ProseMirror_h4]:my-2 [&_.ProseMirror_h4:first-child]:mt-0 [&_.ProseMirror_h4:last-child]:mb-0 [&_.ProseMirror_h5]:text-sm sm:[&_.ProseMirror_h5]:text-base [&_.ProseMirror_h5]:font-semibold [&_.ProseMirror_h5]:text-zinc-700 [&_.ProseMirror_h5]:my-1.5 [&_.ProseMirror_h5:first-child]:mt-0 [&_.ProseMirror_h5:last-child]:mb-0 [&_.ProseMirror_h6]:text-xs sm:[&_.ProseMirror_h6]:text-sm [&_.ProseMirror_h6]:font-semibold [&_.ProseMirror_h6]:text-zinc-600 [&_.ProseMirror_h6]:uppercase [&_.ProseMirror_h6]:tracking-wider [&_.ProseMirror_h6]:my-1 [&_.ProseMirror_h6:first-child]:mt-0 [&_.ProseMirror_h6:last-child]:mb-0 [&_.ProseMirror_strong]:font-bold [&_.ProseMirror_em]:italic [&_.ProseMirror_u]:underline [&_.ProseMirror_s]:line-through [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-5 [&_.ProseMirror_ul]:my-2.5 [&_.ProseMirror_ul]:space-y-1 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-5 [&_.ProseMirror_ol]:my-2.5 [&_.ProseMirror_ol]:space-y-1 [&_.ProseMirror_li]:leading-relaxed"
        >
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Helper text */}
      <div className="flex items-center justify-between text-[11px] text-zinc-500 px-0.5">
        <span>Rich formatting supported (Headings H1–H6, Bold, Italic, Underline, Strikethrough, Lists, Links)</span>
        <span className="hidden sm:inline">Ctrl/Cmd+Alt+1–6 for headings, Ctrl/Cmd+B for bold</span>
      </div>
    </div>
  );
}
