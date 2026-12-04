import { Parser } from "htmlparser2";
import { decodeHtmlText } from "./decode";
import type { ScannedElement } from "./scan";

// The text a reader SEES of an HTML document, as lines: what a browser lays
// out, not what the markup holds. Built for mail (a model reading a message,
// a preview), on htmlparser2 like the scanner, so every host runs it.
//
// - Only a block boundary breaks a line. An inline element (`<span>`, `<a>`,
//   `<b>`) adds nothing: `me<span>et.google.</span>com` reads `meet.google.com`
//   (replacing every tag by a space split Cal.com's Meet link into
//   "me et.google. com", 2026-12-04).
// - Whitespace collapses as the browser collapses it; table cells of one row
//   are joined by a space.
// - What is never shown is dropped: `<head>`, `<style>`, `<script>`,
//   `<template>`, `<title>`, and any element hidden by its `hidden`
//   attribute or inline style (`display:none`, `visibility:hidden`,
//   `mso-hide:all`, `font-size:0`, `opacity:0`, a zero `max-height` /
//   `height` / `width`) — the preheaders and tracking text a sender hides
//   from the reader but not from a text extraction.
// - Invisible characters senders pad preheaders with (combining grapheme
//   joiner, zero-width spaces and joiners, soft hyphen, BOM) are removed.

/** Elements that end a line (a browser's block-level and line-breaking elements). */
const BLOCK = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "body",
  "center",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "html",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tbody",
  "tfoot",
  "thead",
  "tr",
  "ul",
]);
/** Elements whose content is never laid out. */
const NEVER_SHOWN = new Set([
  "head",
  "noscript",
  "script",
  "style",
  "template",
  "title",
]);
/** Cells: separated by a space within their row. */
const CELL = new Set(["td", "th"]);

const HIDING_STYLE = [
  /(^|;)\s*display\s*:\s*none\b/i,
  /(^|;)\s*visibility\s*:\s*hidden\b/i,
  /(^|;)\s*mso-hide\s*:\s*all\b/i,
  /(^|;)\s*font-size\s*:\s*0(?![.\d])/i,
  /(^|;)\s*opacity\s*:\s*0(?![.\d])/i,
  /(^|;)\s*(max-)?height\s*:\s*0(?![.\d])/i,
  /(^|;)\s*(max-)?width\s*:\s*0(?![.\d])/i,
];

/** Characters with no glyph that senders pad hidden preheaders with. */
const INVISIBLE = /[\u00ad\u034f\u200b-\u200d\u2060\ufeff]/g;

/** Whether a start tag hides its element (its `hidden` attribute or inline style). */
export function hidesElement(el: ScannedElement): boolean {
  if (el.attr("hidden") !== undefined) return true;
  const style = el.attr("style");
  return style !== undefined && HIDING_STYLE.some((re) => re.test(style));
}

export interface VisibleTextOptions {
  /**
   * Drop an element and its content as if hidden — a caller's own notion of
   * what is not the message (a mail reader's quoted history: `blockquote`,
   * Gmail's `gmail_quote`).
   */
  readonly skip?: (el: ScannedElement) => boolean;
}

/**
 * The text a reader sees of an HTML document: one string, a line per block
 * that holds text (no blank lines), each trimmed. Entities decoded exactly once.
 */
export function htmlVisibleText(
  html: string,
  options: VisibleTextOptions = {},
): string {
  const lines: string[] = [];
  /** Raw text of the line being built: decoded once, when the line ends. */
  let raw: string[] = [];
  /** Open elements, innermost last; `dropped` when its content is not shown. */
  const open: { name: string; dropped: boolean }[] = [];
  let dropped = 0;

  const endLine = () => {
    const line = decodeHtmlText(raw.join(""))
      .replace(INVISIBLE, "")
      .replace(/[\t\n\f\r \u00a0]+/g, " ")
      .trim();
    raw = [];
    if (line !== "") lines.push(line);
  };

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        // Raw values (`decodeEntities: false`), decoded once on read.
        const el: ScannedElement = {
          name,
          attributeNames: Object.keys(attrs),
          attr: (n) => {
            const v = attrs[n];
            return v === undefined ? undefined : decodeHtmlText(v);
          },
        };
        const drops =
          NEVER_SHOWN.has(name) ||
          hidesElement(el) ||
          (options.skip?.(el) ?? false);
        open.push({ name, dropped: drops });
        if (drops) dropped++;
        if (dropped > 0) return;
        if (BLOCK.has(name)) endLine();
        else if (name === "br") endLine();
        else if (CELL.has(name)) raw.push(" ");
      },
      ontext(data) {
        if (dropped === 0) raw.push(data);
      },
      onclosetag(name) {
        const at = open.findLastIndex((e) => e.name === name);
        if (at < 0) return;
        // Elements left open inside it close with it (`<p>` in a `<td>`).
        for (const e of open.splice(at)) if (e.dropped) dropped--;
        if (dropped > 0) return;
        if (BLOCK.has(name)) endLine();
        else if (CELL.has(name)) raw.push(" ");
      },
    },
    { decodeEntities: false },
  );
  parser.end(html);
  endLine();
  return lines.join("\n").trim();
}
