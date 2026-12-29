import type { CollectionConfig } from "payload";
import { crmContentHidden, superAdminOnly } from "../lib/crm/access";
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
  UnorderedListFeature,
  lexicalEditor,
} from "@payloadcms/richtext-lexical";

export const DholeraEstatesBlogs: CollectionConfig = {
  slug: "dholera-estates-blogs",
  labels: { singular: "Dholera Estates Blog", plural: "Dholera Estates Blogs" },
  admin: {
    useAsTitle: "blogTitle",
    group: "Dholera Estates Content",
    hidden: crmContentHidden,
    defaultColumns: ["blogTitle", "slug", "status", "publishedAt", "createdAt"],
  },
  access: {
    read: () => true,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  fields: [
    { name: "blogTitle", label: "Blog Title", type: "text", required: true },
    {
      name: "slug", label: "Slug", type: "text", required: true, unique: true,
      admin: { description: "URL friendly slug. Example: ridhi-966-1" },
      hooks: { beforeValidate: [({ value, siblingData }) => {
        const source = value || siblingData?.blogTitle;
        return source ? String(source).toLowerCase().trim().replace(/\//g, "-").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "") : value;
      }] },
    },
    { name: "shortDescription", label: "Short Description", type: "textarea", required: true },
    { name: "blogContent", label: "Blog Content", type: "textarea", required: true },
    {
      name: "richContent",
      label: "Rich Blog Content",
      type: "richText",
      admin: {
        description:
          "Optional structured article content. Use H2 for major sections and H3 for subsections; the Blog Title is the page H1.",
      },
      editor: lexicalEditor({
        features: () => [
          ParagraphFeature(),
          HeadingFeature({
            enabledHeadingSizes: ["h2", "h3"],
          }),
          BoldFeature(),
          ItalicFeature(),
          AlignFeature(),
          OrderedListFeature(),
          UnorderedListFeature(),
          LinkFeature({
            enabledCollections: [],
          }),
          EXPERIMENTAL_TableFeature(),
          // The table feature contributes an "add" dropdown group. This field has
          // only one add action, so render it as a visible toolbar button.
          FixedToolbarFeature({ customGroups: { add: { type: "buttons" } } }),
          InlineToolbarFeature(),
        ],
      }),
    },
    { name: "featuredImage", label: "Featured Image", type: "upload", relationTo: "media", required: true },
    { name: "status", label: "Status", type: "select", required: true, defaultValue: "draft", options: [{ label: "Draft", value: "draft" }, { label: "Published", value: "published" }] },
    { name: "publishedAt", type: "date", admin: { date: { pickerAppearance: "dayAndTime" } } },
  ],
  timestamps: true,
};
