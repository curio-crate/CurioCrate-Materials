import type { Metadata, Viewport } from "next";
import { THEME } from "@/styles/tokens";
import "./globals.css";

// Fonts: the teacher & student site self-hosts Gabarito, Lexend and JetBrains Mono (src/styles/fonts.ts);
// Studio loads its own families (src/components/layout/StudioFonts.tsx).

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "https://materials.curiocrate.org"),
  title: {
    default: "Curiocrate Materials: online labs, lessons and training",
    template: "%s · Curiocrate Materials",
  },
  description:
    "Online labs, instructions, videos and teacher training for every Curiocrate science kit. Grades 4–10.",
  icons: { icon: "/brand/cclogosmall.png", apple: "/brand/cclogosmall.png" },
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
