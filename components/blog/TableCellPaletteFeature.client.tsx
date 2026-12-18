"use client";

import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getTableCellNodeFromLexicalNode,
  $isTableCellNode,
  $isTableSelection,
} from "@lexical/table";
import { $getSelection, $isRangeSelection } from "lexical";
import { useEffect, useState } from "react";
import { createClientFeature } from "@payloadcms/richtext-lexical/client";

const colours = [
  { label: "No fill", value: null },
  { label: "Cream", value: "#fff4ea" },
  { label: "Orange", value: "#ffe0c2" },
  { label: "Gold", value: "#fff2c6" },
  { label: "Blue", value: "#e8f2ff" },
  { label: "Grey", value: "#edf0f4" },
] as const;

function selectedCells() {
  const selection = $getSelection();
  if ($isTableSelection(selection)) {
    return selection.getNodes().filter($isTableCellNode);
  }
  if ($isRangeSelection(selection)) {
    const cell = $getTableCellNodeFromLexicalNode(selection.anchor.getNode());
    return cell ? [cell] : [];
  }
  return [];
}

function TableCellPalette() {
  const [editor] = useLexicalComposerContext();
  const [inTable, setInTable] = useState(false);

  useEffect(() => editor.registerUpdateListener(({ editorState }) => {
    editorState.read(() => setInTable(selectedCells().length > 0));
  }), [editor]);

  if (!inTable) return null;

  return (
    <div className="blog-table-palette" role="group" aria-label="Table cell background colour">
      <span>Cell fill</span>
      {colours.map(({ label, value }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={`${label} cell background`}
          className="blog-table-palette__swatch"
          style={{ backgroundColor: value ?? "transparent" }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.update(() => {
            for (const cell of selectedCells()) cell.setBackgroundColor(value);
          })}
        >
          {value === null ? "×" : ""}
        </button>
      ))}
    </div>
  );
}

export const TableCellPaletteFeatureClient = createClientFeature({
  plugins: [{ Component: TableCellPalette, position: "normal" }],
});
