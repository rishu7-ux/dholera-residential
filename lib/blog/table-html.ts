import { convertLexicalToHTML } from "@payloadcms/richtext-lexical/html";
import type { SerializedEditorState } from "@payloadcms/richtext-lexical/lexical";

const safeColour = (value: unknown) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : null;

const safeSpan = (value: unknown) =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 100 ? Number(value) : 1;

const safeWidth = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 48 && value <= 1200
    ? Math.round(value)
    : null;

function sanitizeTableAttributes(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeTableAttributes);
  if (!value || typeof value !== "object") return value;

  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = { ...source };
  if (source.type === "table") {
    result.colWidths = Array.isArray(source.colWidths)
      ? source.colWidths.map(safeWidth)
      : undefined;
  }
  if (source.type === "tablecell") {
    result.backgroundColor = safeColour(source.backgroundColor);
    result.colSpan = safeSpan(source.colSpan);
    result.rowSpan = safeSpan(source.rowSpan);
    result.width = safeWidth(source.width);
    result.headerState = Number.isInteger(source.headerState)
      ? Number(source.headerState) & 3
      : 0;
  }
  if (Array.isArray(source.children)) result.children = source.children.map(sanitizeTableAttributes);
  if (source.root && typeof source.root === "object") result.root = sanitizeTableAttributes(source.root);
  return result;
}

export function hasBlogRichContentTable(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasBlogRichContentTable);
  if (!value || typeof value !== "object") return false;
  const node = value as Record<string, unknown>;
  return node.type === "table" || hasBlogRichContentTable(node.children) || hasBlogRichContentTable(node.root);
}

/** Sanitize untrusted table attributes for both JSX rendering and HTML feeds. */
export function safeBlogRichContentTables(data: SerializedEditorState): SerializedEditorState {
  return hasBlogRichContentTable(data) ? sanitizeTableAttributes(data) as SerializedEditorState : data;
}

/** The HTML feed is consumed by sibling sites, so tables carry responsive styles. */
export function renderBlogRichContentHTML(data: SerializedEditorState): string {
  if (!hasBlogRichContentTable(data)) return convertLexicalToHTML({ data });

  return convertLexicalToHTML({
    data: safeBlogRichContentTables(data),
    converters: ({ defaultConverters }) => ({
      ...defaultConverters,
      table: ({ node, nodesToHTML }) => {
        const widths: (number | null)[] = Array.isArray(node.colWidths) ? node.colWidths.map(safeWidth) : [];
        const columns = widths.length
          ? `<colgroup>${widths.map((value) => `<col${value ? ` style="width:${value}px"` : ""}>`).join("")}</colgroup>`
          : "";
        return `<div class="lexical-table-container" role="region" aria-label="Blog table" tabindex="0" style="max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;margin:24px 0;border:1px solid #eaded3;border-radius:12px"><table class="lexical-table" style="width:max-content;min-width:100%;border-collapse:collapse;color:#34261d">${columns}<tbody>${nodesToHTML({ nodes: node.children }).join("")}</tbody></table></div>`;
      },
      tablerow: ({ node, nodesToHTML }) =>
        `<tr class="lexical-table-row">${nodesToHTML({ nodes: node.children }).join("")}</tr>`,
      tablecell: ({ node, nodesToHTML }) => {
        const header = Number(node.headerState) > 0;
        const tag = header ? "th" : "td";
        const scope = header ? ` scope="${Number(node.headerState) & 2 ? "col" : "row"}"` : "";
        const colSpan = safeSpan(node.colSpan);
        const rowSpan = safeSpan(node.rowSpan);
        const width = safeWidth(node.width);
        const colour = safeColour(node.backgroundColor);
        const style = `border:1px solid #eaded3;padding:12px 16px;vertical-align:top;${header ? "font-weight:700;color:#34261d;" : ""}${width ? `min-width:${width}px;width:${width}px;` : ""}${colour ? `background-color:${colour};` : header ? "background-color:#fff7f0;" : "background-color:#fff;"}`;
        return `<${tag} class="lexical-table-cell"${scope}${colSpan > 1 ? ` colspan="${colSpan}"` : ""}${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ""} style="${style}">${nodesToHTML({ nodes: node.children }).join("")}</${tag}>`;
      },
    }),
  });
}
