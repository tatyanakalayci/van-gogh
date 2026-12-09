import { defineArrayMember, defineField, defineType } from "sanity";

export const period = defineType({
  name: "period",
  title: "Period",
  type: "document",
  fields: [
    defineField({
      name: "number",
      title: "Number",
      type: "number",
      description: "Order on the site: 1, 2, 3… The Roman numeral is made from it.",
      validation: (r) => r.required().integer().min(1),
    }),
    defineField({ name: "title", title: "Title", type: "string", validation: (r) => r.required() }),
    defineField({ name: "years", title: "Years", type: "string", description: "For example 1853–1880" }),
    defineField({
      name: "works",
      title: "Works",
      description: "Drag to change the order. Use “Create new” to add a work right here.",
      type: "array",
      of: [defineArrayMember({ type: "reference", to: [{ type: "work" }] })],
    }),
    defineField({
      name: "chapters",
      title: "Biography",
      description: "The biography of this period, split into chapters.",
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
      title: `${number ?? "?"}. ${title ?? ""}`,
      subtitle: years,
    }),
  },
});
