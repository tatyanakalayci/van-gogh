export type ImageAsset = {
  /** original image on the Sanity CDN; add ?h=…&auto=format to get a resized copy */
  url: string;
  width: number;
  height: number;
  /** tiny blurred preview (data URL), shown while the real image loads */
  lqip?: string | null;
};

export type Work = {
  id: string;
  title: string;
  year: string | null;
  /** width / height of the artwork, used for layout before the image loads */
  aspect: number;
  image?: ImageAsset | null;
};

export type Period = {
  id: string;
  number: number;
  numeral: string;
  years: string;
  title: string;
  works: Work[];
  /** first biography chapter of the period, shown under the zoomed works */
  chapter?: { title: string; dates: string } | null;
  /** reading time of the period's biography, in minutes (0 when there is no text yet) */
  readMinutes?: number;
};

export type SiteContent = {
  periods: Period[];
  portrait?: ImageAsset | null;
};
