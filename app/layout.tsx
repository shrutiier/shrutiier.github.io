import type { Metadata } from "next";
import "./globals.css";
import NavBar from "../components/NavBar";
import SmoothScroll from "../components/SmoothScroll";
import { ThemeProvider, themeScript } from "../contexts/ThemeContext";
import { IBM_Plex_Serif, Manrope } from "next/font/google";
import { getImagePath } from "@/utils/getImagePath";

const ibmPlexSerif = IBM_Plex_Serif({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--font-ibm-plex-serif",
});

// The site's text face; set on body in globals.css.
const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});

export const metadata: Metadata = {
  title: "shrutiier",
  description: "Shruti Iyer's Portfolio",
  icons: {
    // The ?v= is a cache-buster. Browsers hold onto favicons far longer than
    // ordinary assets, so without it a colour change can go unseen for days.
    // Bump this number whenever the icon artwork changes.
    icon: `${getImagePath("/favicon-new.png")}?v=10`,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the theme script adds a class to <html> before React hydrates.
    <html lang="en" className={`${ibmPlexSerif.variable} ${manrope.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <SmoothScroll />
        <ThemeProvider>
          {/* Vertical guide lines, hidden for now
          <div className="pointer-events-none page-guide fixed inset-y-0 z-10 w-px bg-[#222121]" />
          <div className="pointer-events-none page-guide page-guide-right fixed inset-y-0 z-10 w-px bg-[#222121]" />
          */}
          <NavBar />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
