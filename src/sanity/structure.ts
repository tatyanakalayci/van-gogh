import type { StructureBuilder, StructureResolver } from "sanity/structure";
import { ImagesIcon } from "@sanity/icons/Images";
import { BookIcon } from "@sanity/icons/Book";
import { EnvelopeIcon } from "@sanity/icons/Envelope";
import { CogIcon } from "@sanity/icons/Cog";
import { DocumentsIcon } from "@sanity/icons/Documents";

/** Periods I–VII in order; each opens the period, which has Works and Biography tabs. */
const periodsList = (S: StructureBuilder, title: string) =>
  S.documentTypeList("period").title(title).defaultOrdering([{ field: "number", direction: "asc" }]);

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Van Gogh")
    .items([
      S.listItem()
        .title("Works")
        .icon(ImagesIcon)
        .child(
          S.list()
            .title("Works")
            .items([
              S.listItem().title("By period").icon(ImagesIcon).child(periodsList(S, "Works by period")),
              S.documentTypeListItem("work").title("All works").icon(DocumentsIcon),
            ]),
        ),
      S.listItem().title("Biography").icon(BookIcon).child(periodsList(S, "Biography by period")),
      S.documentTypeListItem("letter").title("Letters").icon(EnvelopeIcon),
      S.divider(),
      S.listItem()
        .title("Site & Info page")
        .icon(CogIcon)
        .child(S.document().schemaType("settings").documentId("settings")),
    ]);
