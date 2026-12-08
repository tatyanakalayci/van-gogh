import seedPeriods from "./seed/periods.json";
import type { SiteContent } from "./types";

/**
 * Single entry point for all site content.
 * Today it returns placeholder data taken from the Figma layout.
 * Once the CMS is connected, this function will read from it instead,
 * and nothing else in the site has to change.
 */
export async function getSiteContent(): Promise<SiteContent> {
  return { periods: seedPeriods as SiteContent["periods"], portrait: null };
}

export type * from "./types";
