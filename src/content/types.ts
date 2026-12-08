export type ImageAsset = {
  url: string;
  width: number;
  height: number;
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
};

export type SiteContent = {
  periods: Period[];
  portrait?: ImageAsset | null;
};
