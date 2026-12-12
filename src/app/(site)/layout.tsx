import type { Viewport } from "next";
import { preload } from "react-dom";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  // the text font starts loading with the page instead of after the styles
  preload("/fonts/EBGaramond-latin.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return children;
}
