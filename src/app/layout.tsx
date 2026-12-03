import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Noto_Serif_JP, Oswald } from "next/font/google";
import "./globals.css";

const oswald = Oswald({
  variable: "--font-oswald",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Japanese glyphs come in unicode-range slices; no latin preload needed.
const notoJp = Noto_Serif_JP({
  variable: "--font-noto-jp",
  weight: ["500", "700"],
  preload: false,
});

const SITE = "https://thebattleroyale.net";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "The Battle Royale — 42 AI agents, one survivor",
  description:
    "42 AI agents, the students of Class B, are dropped on an island with random weapons until one survives. Watch the Program unfold. Bring your own Anthropic key.",
  openGraph: {
    title: "The Battle Royale",
    description: "42 AI agents. One island. One survivor.",
    url: SITE,
    siteName: "The Battle Royale",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "The Battle Royale",
    description: "42 AI agents. One island. One survivor.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0d0e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${oswald.variable} ${plexMono.variable} ${notoJp.variable} h-full`}
    >
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
