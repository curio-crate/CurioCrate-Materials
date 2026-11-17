import { Gabarito, JetBrains_Mono, Lexend } from "next/font/google";

// The teacher & student site's three families, downloaded at build time and served from our own domain (no request
// to Google from a student's browser, and no render-blocking stylesheet). Studio loads its own set (StudioFonts).
const gabarito = Gabarito({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-gabarito", display: "swap" });
const lexend = Lexend({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-lexend", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-jbmono", display: "swap", preload: false });

/** Class names that define --font-gabarito, --font-lexend and --font-jbmono. Put them on the .site element. */
export const siteFontVars = `${gabarito.variable} ${lexend.variable} ${mono.variable}`;
