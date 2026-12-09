import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Vincent van Gogh · 1853–1890",
  description: "Biography, works and letters of Vincent van Gogh.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
