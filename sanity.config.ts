"use client";

import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { DownloadIcon } from "@sanity/icons/Download";
import { dataset, projectId } from "./src/sanity/env";
import { schemaTypes } from "./src/sanity/schemas";
import { structure } from "./src/sanity/structure";
import { ImportTool } from "./src/sanity/ImportTool";

export default defineConfig({
  name: "van-gogh",
  title: "Van Gogh",
  basePath: "/studio",
  projectId,
  dataset,
  schema: {
    types: schemaTypes,
    // "Site & Info page" is a single document: hide it from the "create new" menu
    templates: (templates) => templates.filter((t) => t.schemaType !== "settings" && t.schemaType !== "work"),
  },
  document: {
    actions: (actions, { schemaType }) =>
      schemaType === "settings" ? actions.filter((a) => a.action !== "duplicate" && a.action !== "delete") : actions,
  },
  plugins: [structureTool({ structure })],
  tools: [{ name: "import", title: "Tools", icon: DownloadIcon, component: ImportTool }],
});
