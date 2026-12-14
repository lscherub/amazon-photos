import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Brand Asset Finder | Ecommerce Product & Image Workspace",
  description:
    "Discover, organize, select, process, and export approved product images and descriptions for ecommerce catalogs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
