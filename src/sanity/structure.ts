import type { StructureResolver } from "sanity/structure";

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Van Gogh")
    .items([
      S.listItem()
        .title("Site & Info page")
        .id("settings")
        .child(S.document().schemaType("settings").documentId("settings")),
      S.divider(),
      S.documentTypeListItem("period")
        .title("Periods")
        .child(S.documentTypeList("period").title("Periods").defaultOrdering([{ field: "number", direction: "asc" }])),
      S.documentTypeListItem("work").title("Works"),
      S.documentTypeListItem("letter").title("Letters"),
    ]);
