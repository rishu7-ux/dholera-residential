import assert from "node:assert/strict";
import { test } from "node:test";
import { createHeadlessEditor } from "@lexical/headless";
import { createEmptyHistoryState, registerHistory } from "@lexical/history";
import {
  $createTableNodeWithDimensions,
  $deleteTableColumn,
  $insertTableColumnAtNode,
  $insertTableRowAtNode,
  $mergeCells,
  $removeTableRowAtIndex,
  $unmergeCellNode,
  TableCellHeaderStates,
  TableCellNode,
  TableNode,
  TableRowNode,
} from "@lexical/table";
import { $createParagraphNode, $getRoot, HISTORY_PUSH_TAG, REDO_COMMAND, UNDO_COMMAND } from "lexical";

test("native editor supports table creation, row/column operations, merge, split, styling and reopening", () => {
  const editor = createHeadlessEditor({ nodes: [TableNode, TableRowNode, TableCellNode] });

  editor.update(() => {
    const table = $createTableNodeWithDimensions(2, 2, { rows: true, columns: false });
    $getRoot().append(table);
    assert.equal(table.getChildrenSize(), 2);

    const firstRow = table.getFirstChildOrThrow() as TableRowNode;
    const firstCell = firstRow.getFirstChildOrThrow() as TableCellNode;
    assert.equal(firstCell.hasHeader(), true);
    firstCell.setBackgroundColor("#ffe0c2");
    firstCell.setWidth(180);
    firstCell.setHeaderStyles(TableCellHeaderStates.NO_STATUS);
    assert.equal(firstCell.hasHeader(), false);
    firstCell.setHeaderStyles(TableCellHeaderStates.COLUMN);

    $insertTableRowAtNode(firstCell, true);
    assert.equal(table.getChildrenSize(), 3);
    $insertTableColumnAtNode(firstCell, true, false);
    assert.equal(firstRow.getChildrenSize(), 3);

    const secondCell = firstRow.getChildAtIndex(1) as TableCellNode;
    const merged = $mergeCells([firstCell, secondCell]);
    assert.ok(merged);
    assert.equal(merged.getColSpan(), 2);
    $unmergeCellNode(merged);
    assert.equal(firstRow.getChildrenSize(), 3);
    assert.equal(firstCell.getColSpan(), 1);

    $deleteTableColumn(table, 2);
    assert.equal(firstRow.getChildrenSize(), 2);

    $removeTableRowAtIndex(table, 2);
    assert.equal(table.getChildrenSize(), 2);
    table.setColWidths([180, 130]);
    $getRoot().append($createTableNodeWithDimensions(1, 1));
  }, { discrete: true });

  const saved = editor.getEditorState().toJSON();
  const reopened = createHeadlessEditor({ nodes: [TableNode, TableRowNode, TableCellNode] });
  reopened.setEditorState(reopened.parseEditorState(saved));
  const tables = reopened.getEditorState().toJSON().root.children;
  assert.equal(tables.length, 2);
  const first = tables[0] as unknown as { children: { children: { backgroundColor: string; width: number }[] }[]; colWidths: number[] };
  assert.equal(first.children.length, 2);
  assert.equal(first.children[0].children.length, 2);
  assert.equal(first.children[0].children[0].backgroundColor, "#ffe0c2");
  assert.equal(first.children[0].children[0].width, 180);
  assert.deepEqual(first.colWidths, [180, 130]);
});

test("table insertion participates in undo and redo history", async () => {
  const editor = createHeadlessEditor({ nodes: [TableNode, TableRowNode, TableCellNode] });
  const unregister = registerHistory(editor, createEmptyHistoryState(), 0);
  try {
    editor.update(() => $getRoot().append($createParagraphNode()), { discrete: true });
    editor.update(() => $getRoot().append($createTableNodeWithDimensions(2, 2)), { discrete: true, tag: HISTORY_PUSH_TAG });
    assert.equal(editor.getEditorState().toJSON().root.children.length, 2);
    editor.dispatchCommand(UNDO_COMMAND, undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(editor.getEditorState().toJSON().root.children.length, 1);
    editor.dispatchCommand(REDO_COMMAND, undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(editor.getEditorState().toJSON().root.children.length, 2);
  } finally {
    unregister();
  }
});
