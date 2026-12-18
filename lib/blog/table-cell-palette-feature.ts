import { createServerFeature } from "@payloadcms/richtext-lexical";

export const TableCellPaletteFeature = createServerFeature({
  feature: {
    ClientFeature: "./components/blog/TableCellPaletteFeature.client.tsx#TableCellPaletteFeatureClient",
  },
  key: "blog_table_cell_palette",
});
