import { defineArrayMember, defineField, defineType } from "sanity";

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
    defineField({ name: "title", title: "Title", type: "string", group: ["about", "biography"], validation: (r) => r.required() }),
    defineField({ name: "years", title: "Years", type: "string", group: ["about", "biography"], description: "For example 1853–1880" }),
    defineField({
      name: "works",
      title: "Works",
      description:
        "The works of this period, in the order they appear on the site. Drag to reorder. To add a work: “Add item” → “Create new”, then fill in the title and drop in the image.",
      group: "works",
      type: "array",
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
