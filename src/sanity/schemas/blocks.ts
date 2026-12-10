import { defineArrayMember, defineField, defineType } from "sanity";

/** An image placed inside a text, with an optional caption. */
export const figure = defineType({
  name: "figure",
  title: "Picture",
  type: "image",
  options: { hotspot: true },
  fields: [
    defineField({ name: "caption", title: "Caption", type: "string" }),
    defineField({
      name: "alt",
      title: "Description for screen readers",
      type: "string",
      description: "Optional. A short description of what is in the picture.",
    }),
  ],
});

/** Rich text used for the biography and the letters. */
export const richText = defineType({
  name: "richText",
  title: "Text",
  type: "array",
  of: [
    defineArrayMember({
      type: "block",
      styles: [
        { title: "Paragraph", value: "normal" },
        { title: "Quote", value: "blockquote" },
      ],
      lists: [],
      marks: {
        decorators: [
          { title: "Italic", value: "em" },
          { title: "Bold", value: "strong" },
        ],
        annotations: [
          {
            name: "link",
            title: "Link",
            type: "object",
            fields: [{ name: "href", title: "Address", type: "url" }],
          },
        ],
      },
    }),
    defineArrayMember({ type: "figure" }),
  ],
});

/** A work inside a period: the image itself, with its title and year. */
export const artwork = defineType({
  name: "artwork",
  title: "Work",
  type: "image",
  fields: [
    defineField({ name: "title", title: "Title", type: "string" }),
    defineField({ name: "year", title: "Year", type: "string" }),
  ],
  preview: {
    select: { title: "title", year: "year", filename: "asset.originalFilename", media: "asset" },
    prepare: ({ title, year, filename, media }) => ({
      title: title || (filename ? String(filename).replace(/\.[a-z0-9]+$/i, "") : "Untitled"),
      subtitle: year,
      media,
    }),
  },
});
