import { cacheLife } from "next/cache";
import { client } from "@/sanity/client";
import seedJson from "./seed/periods.json";
import type { Period, SiteContent } from "./types";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

const query = /* groq */ `{
  "periods": *[_type == "period" && defined(number)] | order(number asc) {
    "id": _id, number, title, years,
    "chapters": chapters[] { title, dates, "text": pt::text(body) },
    "works": artworks[defined(asset)] {
      "id": _key, title, year,
      "image": asset-> { url, originalFilename, "lqip": metadata.lqip, "width": metadata.dimensions.width, "height": metadata.dimensions.height }
    }
  },
  "portrait": *[_id == "settings"][0].portrait.asset-> { url, "width": metadata.dimensions.width, "height": metadata.dimensions.height }
}`;

type RawWork = {
  id: string;
  title: string | null;
  year: string | null;
  image: { url: string; originalFilename?: string; lqip?: string; width: number; height: number } | null;
};
type Raw = {
  periods: {
    id: string;
    number: number;
    title: string | null;
    years: string | null;
    works: RawWork[] | null;
    chapters: { title: string | null; dates: string | null; text: string | null }[] | null;
  }[];
  portrait: SiteContent["portrait"];
};

const seedPeriods = seedJson as Period[];
const seed = (): SiteContent => ({ periods: seedPeriods, portrait: null });

/** "The_Sower-1888.jpg" → "The Sower-1888" */
const fromFilename = (name?: string) => (name ? name.replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim() : "");
/** "24. Landscape at Twilight" → "Landscape at Twilight": numbers in file names only keep the order */
const dropOrderNumber = (title: string) => title.replace(/^\d{1,3}\s*(?:[.)\-:]\s*|\s+)(?=\D)/, "").trim();

/**
 * Single entry point for all site content: reads the admin (Sanity).
 * A period with no images yet shows the placeholder works from the Figma layout,
 * so the site stays complete while the admin is being filled in.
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
  if (!raw.periods.length) return seed();
  const periods: Period[] = raw.periods.map((p) => {
    const works = (p.works ?? [])
      .filter((w) => w.image?.url && w.image.width && w.image.height)
      .map((w) => ({
        id: `${p.id}-${w.id}`,
        title: dropOrderNumber(w.title?.trim() || fromFilename(w.image!.originalFilename)) || "Untitled",
        year: w.year ?? null,
        aspect: w.image!.width / w.image!.height,
        image: { url: w.image!.url, width: w.image!.width, height: w.image!.height, lqip: w.image!.lqip ?? null },
      }));
    const chapters = p.chapters ?? [];
    const words = chapters.reduce((n, c) => n + (c.text?.split(/\s+/).filter(Boolean).length ?? 0), 0);
    const first = chapters.find((c) => c.title?.trim());
    const placeholder = seedPeriods.find((sp) => sp.number === p.number);
    return {
      id: p.id,
      number: p.number,
      numeral: ROMAN[p.number] ?? String(p.number),
      title: p.title ?? placeholder?.title ?? "",
      years: p.years ?? placeholder?.years ?? "",
      works: works.length ? works : (placeholder?.works ?? []),
      chapter: first ? { title: first.title!.trim(), dates: first.dates?.trim() ?? "" } : null,
      readMinutes: words ? Math.max(1, Math.round(words / 200)) : 0,
    };
  });
  return { periods: periods.filter((p) => p.works.length > 0), portrait: raw.portrait ?? null };
}

export type * from "./types";
