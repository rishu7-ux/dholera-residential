import {
  AlignFeature,
  BoldFeature,
  EXPERIMENTAL_TableFeature,
  FixedToolbarFeature,
  HeadingFeature,
  InlineToolbarFeature,
  ItalicFeature,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnderlineFeature,
  UnorderedListFeature,
  lexicalEditor,
} from "@payloadcms/richtext-lexical";

import { TableCellPaletteFeature } from "./table-cell-palette-feature";

/** Keep the same editor capabilities across every existing rich blog collection. */
export function blogRichTextEditor() {
  return lexicalEditor({
    features: () => [
      ParagraphFeature(),
      HeadingFeature({ enabledHeadingSizes: ["h2", "h3"] }),
      BoldFeature(),
      ItalicFeature(),
      UnderlineFeature(),
      AlignFeature(),
      OrderedListFeature(),
      UnorderedListFeature(),
      LinkFeature({ enabledCollections: [] }),
      EXPERIMENTAL_TableFeature(),
      TableCellPaletteFeature(),
      FixedToolbarFeature(),
      InlineToolbarFeature(),
    ],
  });
}
