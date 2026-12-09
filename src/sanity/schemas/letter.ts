import { defineArrayMember, defineField, defineType } from "sanity";

export const letter = defineType({
  name: "letter",
  title: "Letter",
  type: "document",
  fields: [
    defineField({
      name: "period",
      title: "Period",
      type: "reference",
      to: [{ type: "period" }],
      validation: (r) => r.required(),
    }),
    defineField({ name: "date", title: "Date", type: "string", description: "As it should appear, e.g. 24 September 1880" }),
    defineField({ name: "sortDate", title: "Date for sorting", type: "date" }),
    defineField({ name: "from", title: "From", type: "string", initialValue: "Vincent van Gogh" }),
    defineField({ name: "to", title: "To", type: "string", initialValue: "Theo van Gogh" }),
    defineField({ name: "place", title: "Written in", type: "string" }),
    defineField({ name: "text", title: "Text", type: "richText" }),
    defineField({
      name: "scans",
      title: "Pictures of the letter",
      type: "array",
      of: [defineArrayMember({ type: "figure" })],
    }),
  ],
  orderings: [{ title: "Date", name: "date", by: [{ field: "sortDate", direction: "asc" }] }],
  preview: {
    select: { to: "to", date: "date", media: "scans.0" },
    prepare: ({ to, date, media }) => ({ title: `To ${to ?? "…"}`, subtitle: date, media }),
  },
});
