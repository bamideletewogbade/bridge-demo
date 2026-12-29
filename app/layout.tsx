import type { Metadata, Viewport } from "next";
import "@fontsource-variable/instrument-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Palmview Hotel WhatsApp agent",
  description: "A WhatsApp hotel support agent with a live reception desk. Demo built on Bridge by Wekoya.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b3b36" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
