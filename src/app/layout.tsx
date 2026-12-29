import type { Metadata, Viewport } from "next";
import { THEME } from "@/styles/tokens";
import "./globals.css";
import { brand } from "@/config/brand";

// Fonts: the teacher & student site self-hosts Gabarito, Lexend and JetBrains Mono (src/styles/fonts.ts);
// Studio loads its own families (src/components/layout/StudioFonts.tsx).

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "https://materials.curiocrate.org"),
  title: {
    default: `${brand.productName}: online labs, lessons and training`,
    template: `%s · ${brand.productName}`,
  },
  description:
    `Online labs, instructions, videos and teacher training for every ${brand.shortName} science kit. Grades 4–10.`,
  icons: { icon: brand.logo.mark, apple: brand.logo.touch },
};

export const viewport: Viewport = {
  // The site follows the device's light/dark setting (tokens.css). Studio sets its own color-scheme on .studio.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME.siteBg },
    { media: "(prefers-color-scheme: dark)", color: THEME.siteBgDark },
  ],
  colorScheme: "light dark",
};

// The bare document. The teacher site's frame is in (site)/layout.tsx; Studio's is in admin/layout.tsx.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
