import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { convertLexicalToHTML } from "@payloadcms/richtext-lexical/html";
import type { SerializedEditorState } from "@payloadcms/richtext-lexical/lexical";
import { RichText } from "@payloadcms/richtext-lexical/react";

import { renderBlogRichContentHTML, safeBlogRichContentTables } from "../../lib/blog/table-html";
import { blogTableJSXConverters } from "../../lib/blog/table-jsx";

const paragraph = (value: string, format = 0) => ({
  children: [{ detail: 0, format, mode: "normal", style: "", text: value, type: "text", version: 1 }],
  direction: null, format: "", indent: 0, type: "paragraph", version: 1, textFormat: 0,
});

const cell = (value: string, overrides: Record<string, unknown> = {}) => ({
  backgroundColor: null, colSpan: 1, headerState: 0, rowSpan: 1, width: null,
  children: [paragraph(value)], direction: null, format: "", indent: 0,
  type: "tablecell", version: 1, ...overrides,
});

const table = (label: string) => ({
  children: [
    { children: [cell(`${label} header`, { headerState: 2, backgroundColor: "#ffe0c2", width: 180 }), cell("Second header", { headerState: 2 })], direction: null, format: "", indent: 0, type: "tablerow", version: 1 },
    { children: [cell("Merged value", { colSpan: 2, backgroundColor: "#e8f2ff" })], direction: null, format: "", indent: 0, type: "tablerow", version: 1 },
  ],
  colWidths: [180, 140], direction: null, format: "", indent: 0, type: "table", version: 1,
});

const state = (children: unknown[]): SerializedEditorState => ({
  root: { children, direction: null, format: "", indent: 0, type: "root", version: 1 },
} as unknown as SerializedEditorState);

test("multiple formatted tables render as semantic, scrollable HTML with merged headers", () => {
  const html = renderBlogRichContentHTML(state([table("First"), paragraph("Between"), table("Second")]));
  assert.equal((html.match(/role="region"/g) ?? []).length, 2);
  assert.equal((html.match(/<table\b/g) ?? []).length, 2);
  assert.match(html, /<th[^>]*scope="col"[^>]*>/);
  assert.match(html, /colspan="2"/);
  assert.match(html, /background-color:#ffe0c2/);
  assert.match(html, /min-width:180px/);
  assert.match(html, /<colgroup><col style="width:180px"><col style="width:140px"><\/colgroup>/);
  assert.match(html, /overflow-x:auto/);
  assert.match(html, /Between/);
});

test("malformed table attributes cannot inject HTML or CSS into the feed", () => {
  const injected = table("Unsafe");
  Object.assign(injected, { colWidths: ["expression(alert(1))", 140] });
  Object.assign(injected.children[0].children[0], {
    backgroundColor: `red\" onmouseover=\"alert(1)`, colSpan: `2\" onclick=\"alert(1)`, width: "expression(alert(1))",
  });
  const html = renderBlogRichContentHTML(state([injected]));
  assert.doesNotMatch(html, /onmouseover|onclick|expression\(|alert\(/);
  assert.doesNotMatch(html, /background-color:red/);
  assert.match(html, /<colgroup><col><col style="width:140px"><\/colgroup>/);
  assert.equal((html.match(/colspan=/g) ?? []).length, 1, "only the valid merged cell retains its span");
});

test("table cell text is escaped while inline formatting is retained", () => {
  const formatted = table("Formatting");
  formatted.children[0].children[0].children = [
    { ...paragraph("<script>alert(1)</script>", 1), format: "center" },
    paragraph("Italic", 2),
    paragraph("Underline", 8),
  ];
  const html = renderBlogRichContentHTML(state([formatted]));
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>/);
  assert.match(html, /<em>/);
  assert.match(html, /text-decoration: underline/);
  assert.match(html, /text-align: center/);
});

test("React blog renderer receives sanitized tables without changing the source", () => {
  const unsafe = state([table("Rendered")]);
  const first = ((unsafe.root.children[0] as unknown as { children: { children: Record<string, unknown>[] }[] }).children[0].children[0]);
  first.backgroundColor = "url(https://example.invalid/tracker)";
  const safe = safeBlogRichContentTables(unsafe);
  assert.notEqual(safe, unsafe);
  assert.equal(first.backgroundColor, "url(https://example.invalid/tracker)");
  const markup = renderToStaticMarkup(createElement(RichText, { data: safe, converters: blogTableJSXConverters }));
  assert.match(markup, /<table\b/);
  assert.match(markup, /<colgroup><col style="width:180px"\/><col style="width:140px"\/><\/colgroup>/);
  assert.doesNotMatch(markup, /example\.invalid/);
});

test("existing text-only blogs retain their converter output", () => {
  const content = state([paragraph("Existing paragraph")]);
  assert.equal(renderBlogRichContentHTML(content), convertLexicalToHTML({ data: content }));
  assert.equal(safeBlogRichContentTables(content), content);
});
