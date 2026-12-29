import assert from "node:assert/strict";
import { test } from "node:test";
import { createHeadlessEditor } from "@lexical/headless";
import { createEmptyHistoryState, registerHistory } from "@lexical/history";
import { $createTableCellNode, $createTableNodeWithDimensions, $createTableRowNode, TableCellHeaderStates, TableCellNode, TableNode, TableRowNode } from "@lexical/table";
import { $createParagraphNode, $createTextNode, $getRoot, HISTORY_PUSH_TAG, REDO_COMMAND, UNDO_COMMAND } from "lexical";

const makeEditor = () => createHeadlessEditor({ nodes: [TableNode, TableRowNode, TableCellNode] });

test("table edits and multiple tables survive save and reopen", () => {
  const editor = makeEditor();
  editor.update(() => {
    const table = $createTableNodeWithDimensions(2, 2, { rows: true, columns: false });
    $getRoot().append(table);
    const firstRow = table.getFirstChildOrThrow() as TableRowNode;
    const firstCell = firstRow.getFirstChildOrThrow() as TableCellNode;
    assert.equal(firstCell.hasHeader(), true);
    firstCell.setHeaderStyles(TableCellHeaderStates.NO_STATUS);
    assert.equal(firstCell.hasHeader(), false);
    firstCell.setHeaderStyles(TableCellHeaderStates.COLUMN);
    firstCell.setBackgroundColor("#ffe0c2");
    firstCell.setWidth(180);
    firstCell.clear();
    firstCell.append($createParagraphNode().append($createTextNode("Edited header")));

    const addedRow = $createTableRowNode();
    addedRow.append($createTableCellNode(), $createTableCellNode());
    table.append(addedRow);
    assert.equal(table.getChildrenSize(), 3);
    addedRow.remove();
    for (const row of table.getChildren() as TableRowNode[]) row.append($createTableCellNode());
    assert.equal(firstRow.getChildrenSize(), 3);
    for (const row of table.getChildren() as TableRowNode[]) row.getLastChildOrThrow().remove();
    assert.equal(firstRow.getChildrenSize(), 2);

    const secondCell = firstRow.getChildAtIndex(1) as TableCellNode;
    firstCell.setColSpan(2);
    secondCell.remove();
    assert.equal(firstCell.getColSpan(), 2);
    firstCell.setColSpan(1);
    firstCell.insertAfter($createTableCellNode());
    assert.equal(firstRow.getChildrenSize(), 2);
    table.setColWidths([180, 130]);
    $getRoot().append($createTableNodeWithDimensions(1, 1));
  }, { discrete: true });

  const saved = editor.getEditorState().toJSON();
  const reopened = makeEditor();
  reopened.setEditorState(reopened.parseEditorState(saved));
  const tables = reopened.getEditorState().toJSON().root.children;
  assert.equal(tables.length, 2);
  const first = tables[0] as unknown as { children: { children: { backgroundColor: string; width: number; children: { children: { text: string }[] }[] }[] }[]; colWidths: number[] };
  assert.equal(first.children.length, 2);
  assert.equal(first.children[0].children.length, 2);
  assert.equal(first.children[0].children[0].backgroundColor, "#ffe0c2");
  assert.equal(first.children[0].children[0].width, 180);
  assert.equal(first.children[0].children[0].children[0].children[0].text, "Edited header");
  assert.deepEqual(first.colWidths, [180, 130]);
});

test("table insertion participates in undo and redo history", async () => {
  const editor = makeEditor();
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
