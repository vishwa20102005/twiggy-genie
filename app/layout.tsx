import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "Twiggy Genie — order food from any AI assistant, over MCP";
const description =
  "Twiggy commerce backend + MCP server + Genie web agent. Guardrails in code: allergens, diet, confirmation before ordering.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title,
  description,
  applicationName: "Twiggy Genie",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "Twiggy Genie", statusBarStyle: "black-translucent" },
  openGraph: {
    type: "website",
    siteName: "Twiggy Genie",
    title,
    description,
    locale: "en_IN",
    images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Twiggy Genie magic lamp logo" }],
  },
  twitter: {
    card: "summary",
    title,
    description,
    images: ["/icon-512.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1b1035",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
