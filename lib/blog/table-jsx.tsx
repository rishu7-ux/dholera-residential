import type { JSXConvertersFunction } from "@payloadcms/richtext-lexical/react";

const width = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 48 && value <= 1200
    ? Math.round(value)
    : undefined;

export const blogTableJSXConverters: JSXConvertersFunction = ({ defaultConverters }) => ({
  ...defaultConverters,
  table: ({ node, nodesToJSX }) => {
    const widths: (number | undefined)[] = Array.isArray(node.colWidths) ? node.colWidths.map(width) : [];
    return (
      <div className="lexical-table-container" role="region" aria-label="Blog table" tabIndex={0}>
        <table className="lexical-table">
          {widths.length > 0 && <colgroup>{widths.map((value, index) => <col key={index} style={{ width: value }} />)}</colgroup>}
          <tbody>{nodesToJSX({ nodes: node.children })}</tbody>
        </table>
      </div>
    );
  },
  tablerow: ({ node, nodesToJSX }) =>
    <tr className="lexical-table-row">{nodesToJSX({ nodes: node.children })}</tr>,
  tablecell: ({ node, nodesToJSX }) => {
    const header = Number(node.headerState) > 0;
    const style = {
      backgroundColor: typeof node.backgroundColor === "string" ? node.backgroundColor : undefined,
      minWidth: width(node.width),
      width: width(node.width),
    };
    const common = {
      className: "lexical-table-cell",
      colSpan: Number(node.colSpan) > 1 ? Number(node.colSpan) : undefined,
      rowSpan: Number(node.rowSpan) > 1 ? Number(node.rowSpan) : undefined,
      style,
      children: nodesToJSX({ nodes: node.children }),
    };
    return header
      ? <th {...common} scope={Number(node.headerState) & 2 ? "col" : "row"} />
      : <td {...common} />;
  },
});
