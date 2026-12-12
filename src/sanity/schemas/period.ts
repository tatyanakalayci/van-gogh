import { defineArrayMember, defineField, defineType } from "sanity";
import { BulkUploadInput } from "../BulkUploadInput";

export const period = defineType({
  name: "period",
  title: "Period",
  type: "document",
  groups: [
    { name: "works", title: "Works", default: true },
    { name: "biography", title: "Biography" },
    { name: "about", title: "Number, title, years" },
  ],
  fields: [
    defineField({
      name: "number",
      title: "Number",
      type: "number",
      description: "Order on the site: 1, 2, 3… The Roman numeral is made from it.",
      group: "about",
      validation: (r) => r.required().integer().min(1),
    }),
    defineField({ name: "title", title: "Title", type: "text", rows: 2, group: ["about", "biography"], description: "Press Enter where the title should break onto a new line", validation: (r) => r.required() }),
    defineField({ name: "years", title: "Years", type: "string", group: ["about", "biography"], description: "For example 1853–1880" }),
    defineField({
      name: "artworks",
      title: "Works",
      description:
        "Drop all the images of this period into the box below at once. Then click an image to check its title and year. Drag images in the grid to change the order.",
      group: "works",
      type: "array",
      options: { layout: "grid" },
      components: { input: BulkUploadInput },
      of: [defineArrayMember({ type: "artwork" })],
    }),
    // Old list of separate work documents; replaced by "artworks". Kept hidden so old data does not show errors.
    defineField({
      name: "works",
      title: "Old works list",
      type: "array",
      hidden: true,
      of: [defineArrayMember({ type: "reference", to: [{ type: "work" }] })],
    }),
    defineField({
      name: "chapters",
      title: "Biography",
      description: "The biography of this period, split into chapters.",
      group: "biography",
      type: "array",
      of: [
        defineArrayMember({
          type: "object",
          name: "chapter",
          title: "Chapter",
          fields: [
            defineField({ name: "title", title: "Title", type: "string" }),
            defineField({ name: "dates", title: "Dates", type: "string", description: "For example Sep–Dec 1883" }),
            defineField({ name: "body", title: "Text", type: "richText" }),
          ],
          preview: { select: { title: "title", subtitle: "dates" } },
        }),
      ],
    }),
  ],
  orderings: [{ title: "Number", name: "number", by: [{ field: "number", direction: "asc" }] }],
  preview: {
    select: { number: "number", title: "title", years: "years" },
    prepare: ({ number, title, years }) => ({
      title: `${["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][number] ?? number ?? "?"}. ${title ?? ""}`,
      subtitle: years,
    }),
  },
});
