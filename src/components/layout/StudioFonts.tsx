// Studio's brand families (design/brand.md). Loaded only on Studio pages; the teacher & student site self-hosts its own.
const STUDIO_FONTS =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,600;1,300;1,400&family=Barlow+Condensed:wght@500;600;700&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@300;400;500;600&display=swap";

export function StudioFonts() {
  return <link rel="stylesheet" href={STUDIO_FONTS} precedence="default" />;
}
