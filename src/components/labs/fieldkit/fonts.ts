// The three typefaces of every CurioCrate case lab, matching the printed Field Manuals:
// Archivo for headings (bold, upper case), Source Serif 4 for reading, IBM Plex Mono for labels, figures and data.
import { Archivo, IBM_Plex_Mono, Source_Serif_4 } from "next/font/google";

export const headFont = Archivo({ subsets: ["latin"], weight: ["700", "800", "900"], variable: "--fk-font-head", display: "swap" });
export const serifFont = Source_Serif_4({ subsets: ["latin"], weight: ["400", "600"], variable: "--fk-font-serif", display: "swap" });
export const monoFont = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--fk-font-mono", display: "swap" });

export const fieldkitFonts = `${headFont.variable} ${serifFont.variable} ${monoFont.variable}`;
