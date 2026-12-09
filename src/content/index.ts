import { cacheLife } from "next/cache";
import { client } from "@/sanity/client";
import seedPeriods from "./seed/periods.json";
import type { Period, SiteContent } from "./types";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

const query = /* groq */ `{
  "periods": *[_type == "period" && defined(number)] | order(number asc) {
    "id": _id, number, title, years,
    "works": works[]-> {
      "id": _id, title, year, aspect,
      "image": image.asset-> { url, "width": metadata.dimensions.width, "height": metadata.dimensions.height }
    }
  },
  "portrait": *[_id == "settings"][0].portrait.asset-> { url, "width": metadata.dimensions.width, "height": metadata.dimensions.height }
}`;

type Raw = {
  periods: (Omit<Period, "numeral" | "works"> & {
    works: (Omit<Period["works"][number], "aspect"> & { aspect?: number | null })[] | null;
  })[];
  portrait: SiteContent["portrait"];
};

const seed = (): SiteContent => ({ periods: seedPeriods as Period[], portrait: null });

/**
 * Single entry point for all site content: reads the admin (Sanity).
 * While the admin is still empty, the placeholder data from the Figma layout is shown.
 * Changes made in the admin reach the site within a few minutes.
 */
export async function getSiteContent(): Promise<SiteContent> {
  "use cache";
  cacheLife("minutes");
  let raw: Raw;
  try {
    raw = await client.fetch<Raw>(query);
  } catch (e) {
    console.error("Could not load content from Sanity, showing placeholders", e);
    return seed();
  }
  const periods: Period[] = raw.periods
    .map((p) => ({
      ...p,
      title: p.title ?? "",
      years: p.years ?? "",
      numeral: ROMAN[p.number] ?? String(p.number),
      works: (p.works ?? [])
        .filter((w) => w && w.id)
        .map((w) => ({
          ...w,
          title: w.title ?? "Untitled",
          year: w.year ?? null,
          aspect: w.image?.width && w.image?.height ? w.image.width / w.image.height : (w.aspect ?? 0.8),
          image: w.image?.url ? { ...w.image, url: `${w.image.url}?h=400&fm=webp&q=80` } : null,
        })),
    }))
    .filter((p) => p.works.length > 0);
  if (periods.length === 0) return seed();
  return { periods, portrait: raw.portrait ?? null };
}

export type * from "./types";
