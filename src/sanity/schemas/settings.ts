import { defineArrayMember, defineField, defineType } from "sanity";

/** One document with everything that is not a period: portrait, Info page. */
export const settings = defineType({
  name: "settings",
  title: "Site & Info page",
  type: "document",
  fields: [
    defineField({ name: "portrait", title: "Portrait on the switch plate", type: "image" }),
    defineField({ name: "infoIntro", title: "Info: introduction", type: "richText" }),
    defineField({
      name: "sources",
      title: "Info: sources",
      type: "array",
      of: [
        defineArrayMember({
          type: "object",
          name: "sourceGroup",
          fields: [
            defineField({ name: "title", title: "Heading", type: "string" }),
            defineField({
              name: "items",
              title: "Sources",
              type: "array",
              of: [
                defineArrayMember({
                  type: "object",
                  name: "source",
                  fields: [
                    defineField({ name: "label", title: "Text", type: "string" }),
                    defineField({ name: "url", title: "Link (optional)", type: "url" }),
                  ],
                  preview: { select: { title: "label", subtitle: "url" } },
                }),
              ],
            }),
          ],
          preview: { select: { title: "title" } },
        }),
      ],
    }),
    defineField({
      name: "credits",
      title: "Info: credits",
      type: "array",
      of: [
        defineArrayMember({
          type: "object",
          name: "credit",
          fields: [
            defineField({ name: "role", title: "Role", type: "string" }),
            defineField({ name: "name", title: "Name", type: "string" }),
          ],
          preview: { select: { title: "name", subtitle: "role" } },
        }),
      ],
    }),
  ],
  preview: { prepare: () => ({ title: "Site & Info page" }) },
});
