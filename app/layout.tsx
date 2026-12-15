import type { Metadata, Viewport } from "next";
import { Cinzel, Inter } from "next/font/google";
import Script from "next/script";
import { preload } from "react-dom";
import fs from "node:fs";
import path from "node:path";
import "./globals.css";

const cinzel = Cinzel({ variable: "--font-cinzel", subsets: ["latin"], weight: ["600", "700"], display: "optional" });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Ember · Demo preview",
  description: "Local demo preview. Not for sale.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0a0a",
  width: "device-width",
  initialScale: 1,
};

// Runs before first paint: marks returning visitors (so the server-rendered gate doesn't
// flash) and starts the decorative animations only once the page has finished loading.
const BOOT_SCRIPT = `try{var v=JSON.parse(localStorage.getItem("ember-age-v1")||"null");if(v&&v.at&&Date.now()-v.at<864e5&&(v.answer==="adult"||v.answer==="minor"))document.documentElement.dataset.age=v.answer}catch(e){}
addEventListener("load",function(){setTimeout(function(){var f=document.getElementById("fx");if(f)f.classList.add("fx-on")},600)});`;

// next/font normally emits <link rel="preload"> for its fonts, but its manifest comes out
// empty for this project (likely the spaces in the folder path), so preload the font files it
// marked for preloading ("-s.p.woff2") ourselves. Any failure just means no preload.
let fontFiles: string[] | null = null;
function preloadFonts() {
  if (fontFiles === null) {
    try {
      fontFiles = fs
        .readdirSync(path.join(process.cwd(), ".next", "static", "media"))
        .filter((f) => f.endsWith("-s.p.woff2"));
    } catch {
      fontFiles = [];
    }
  }
  for (const f of fontFiles) preload(`/_next/static/media/${f}`, { as: "font", type: "font/woff2", crossOrigin: "" });
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  preloadFonts();
  return (
    <html lang="en-KE" suppressHydrationWarning>
      <body className={`${cinzel.variable} ${inter.variable} antialiased`}>
        <Script id="ember-boot" strategy="beforeInteractive">
          {BOOT_SCRIPT}
        </Script>
        <div className="demo-banner" role="note">
          DEMO PREVIEW · NOT FOR SALE
        </div>
        <div style={{ paddingTop: "var(--banner-h)" }}>{children}</div>
      </body>
    </html>
  );
}
