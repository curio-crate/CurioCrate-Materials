// The person's own Light / Dark choice for the teacher & student site. "auto" (no cookie) follows the device.
export const THEME_COOKIE = "cc_theme";
export type SiteTheme = "light" | "dark" | "auto";
export const siteTheme = (v: string | undefined): SiteTheme => (v === "light" || v === "dark" ? v : "auto");
