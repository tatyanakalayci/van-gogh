import { defineField, defineType } from "sanity";

export const work = defineType({
  name: "work",
  title: "Work (old)",
  type: "document",
  fields: [
    defineField({ name: "title", title: "Title", type: "string", validation: (r) => r.required() }),
    defineField({ name: "year", title: "Year", type: "string" }),
    defineField({ name: "place", title: "Place", type: "string" }),
    defineField({ name: "collection", title: "Museum / collection", type: "string" }),
    defineField({
      name: "image",
      title: "Image",
      type: "image",
      options: { hotspot: false },
      validation: (r) => r.required().warning("The work is shown as a grey tile until an image is added."),
    }),
    defineField({
      name: "aspect",
      title: "Placeholder proportions",
      type: "number",
      readOnly: true,
      hidden: ({ document }) => Boolean(document?.image),
      description: "Width ÷ height, used only until an image is uploaded.",
    }),
  ],
  preview: {
    select: { title: "title", year: "year", media: "image" },
    prepare: ({ title, year, media }) => ({ title, subtitle: year, media }),
  },
});
