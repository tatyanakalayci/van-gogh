import type { Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
