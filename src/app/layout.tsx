import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"], weight: ["500", "700"] });

export const metadata: Metadata = {
  title: "L'Ours Cucullois — Force athlétique",
  description: "Blocs, séances et retours des athlètes de L'Ours Cucullois.",
  icons: { icon: "/logo.png", apple: "/logo-512.png" },
};

export const viewport: Viewport = {
  themeColor: "#156B3A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-fond text-encre font-sans">{children}</body>
    </html>
  );
}
