"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Link2,
  Minus,
  Code,
  Copy,
  Check,
  RemoveFormatting,
} from "lucide-react";

export function htmlToPlainText(input: string): string {
  if (!input) return "";
  if (!/<[a-z][\s\S]*>/i.test(input)) return input;
  return input
    .replace(/<\/(p|div|h1|h2|h3|blockquote|pre|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n---\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface ArticleRichEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export function ArticleRichEditor({
  value,
  onChange,
  placeholder = "Write your LinkedIn article here... Use headings, quotes, lists, and links just like LinkedIn's Write Article editor.",
}: ArticleRichEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>("");
  const [copied, setCopied] = useState(false);
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const savedRangeRef = useRef<Range | null>(null);

  // Sync external updates (e.g. AI Repurpose or initial load) without breaking cursor
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastHtmlRef.current) {
      const normalized =
        value && !/<[a-z][\s\S]*>/i.test(value)
          ? value
              .split(/\n{2,}/)
              .map((p) => `<p>${p.replace(/\n/g, "<br/>")}</p>`)
              .join("")
          : value;
      el.innerHTML = normalized;
      lastHtmlRef.current = value;
    }
  }, [value]);

  function emitChange() {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    const plain = htmlToPlainText(html);
    const nextVal = plain.length === 0 ? "" : html;
    lastHtmlRef.current = nextVal;
    onChange(nextVal);
  }

  function exec(command: string, arg?: string) {
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    emitChange();
  }

  function openLinkPrompt() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
    setLinkUrl("https://");
    setLinkPromptOpen(true);
  }

  function applyLink() {
    const trimmed = linkUrl.trim();
    setLinkPromptOpen(false);
    if (!trimmed || trimmed === "https://") return;
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
    document.execCommand("createLink", false, trimmed);
    emitChange();
  }

  async function handleCopyRichText() {
    const html = editorRef.current?.innerHTML || value;
    const plain = htmlToPlainText(html);
    if (!plain) return;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(plain);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      await navigator.clipboard?.writeText(plain).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  const plainText = htmlToPlainText(value);
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-canvas focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
      {/* LinkedIn-Style Rich Formatting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border bg-surface-elevated/80 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarBtn
            title="Heading 1"
            onAction={() => exec("formatBlock", "h1")}
          >
            <Heading1 className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Heading 2"
            onAction={() => exec("formatBlock", "h2")}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </ToolbarBtn>

          <span className="mx-1 h-4 w-px bg-border" />

          <ToolbarBtn title="Bold (Cmd+B)" onAction={() => exec("bold")}>
            <Bold className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn title="Italic (Cmd+I)" onAction={() => exec("italic")}>
            <Italic className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Underline (Cmd+U)"
            onAction={() => exec("underline")}
          >
            <Underline className="h-3.5 w-3.5" />
          </ToolbarBtn>

          <span className="mx-1 h-4 w-px bg-border" />

          <ToolbarBtn
            title="Bullet list"
            onAction={() => exec("insertUnorderedList")}
          >
            <List className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Numbered list"
            onAction={() => exec("insertOrderedList")}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Pull quote"
            onAction={() => exec("formatBlock", "blockquote")}
          >
            <Quote className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Code block"
            onAction={() => exec("formatBlock", "pre")}
          >
            <Code className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Horizontal divider"
            onAction={() => exec("insertHorizontalRule")}
          >
            <Minus className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn title="Insert link" onAction={openLinkPrompt}>
            <Link2 className="h-3.5 w-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            title="Clear formatting"
            onAction={() => exec("removeFormat")}
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </ToolbarBtn>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[10px] text-ink-muted sm:inline">
            {wordCount} {wordCount === 1 ? "word" : "words"}
          </span>
          <button
            type="button"
            onClick={handleCopyRichText}
            title="Copy formatted rich text to paste directly into LinkedIn Write Article"
            className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-canvas px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-status-live" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy rich text
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline Link Input Bar */}
      {linkPromptOpen && (
        <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                setLinkPromptOpen(false);
              }
            }}
            placeholder="https://example.com"
            autoFocus
            className="flex-1 rounded-md border border-border bg-canvas px-2.5 py-1 text-xs text-ink focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={applyLink}
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={() => setLinkPromptOpen(false)}
            className="rounded-md px-2 py-1 text-xs text-ink-muted hover:text-ink"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Interactive ContentEditable Article Surface */}
      <div className="relative">
        {!plainText && (
          <div className="pointer-events-none absolute inset-x-4 top-3.5 text-sm leading-relaxed text-ink-muted/70">
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          aria-label="LinkedIn Article Rich Text Editor"
          className="article-rte min-h-[240px] max-h-[380px] overflow-y-auto px-4 py-3.5 text-sm leading-relaxed text-ink focus:outline-none [&_h1]:mt-3 [&_h1]:mb-2 [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-ink [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-ink [&_p]:mb-2 [&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:my-2.5 [&_blockquote]:border-l-2 [&_blockquote]:border-accent [&_blockquote]:pl-3.5 [&_blockquote]:italic [&_blockquote]:text-ink-secondary [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-surface-elevated [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs [&_hr]:my-3 [&_hr]:border-border-strong [&_a]:text-accent-hover [&_a]:underline"
        />
      </div>
    </div>
  );
}

function ToolbarBtn({
  title,
  onAction,
  children,
}: {
  title: string;
  onAction: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => {
        // Keep selection in contentEditable intact
        e.preventDefault();
        onAction();
      }}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-canvas hover:text-ink"
    >
      {children}
    </button>
  );
}
