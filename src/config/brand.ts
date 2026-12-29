/*
 * Everything that names the product, who runs it, and who sells through it, in one place. The product may be
 * renamed and the seller will change (the January 2027 pilot sells as Connect Key Foundation; later the company
 * takes over), so nothing else in the code should hard-code these. Secrets stay in environment variables; this file
 * only says which ones to use.
 */

const env = (name: string) => {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
};

export type TaxMode = "off" | "stripe_tax" | "manual";

export const brand = {
  /** The product, as people see it. */
  productName: env("BRAND_PRODUCT_NAME") ?? "CurioCrate Materials",
  shortName: env("BRAND_SHORT_NAME") ?? "CurioCrate",
  /** The staff site's name. */
  studioName: env("BRAND_STUDIO_NAME") ?? "CurioCrate Studio",
  logo: { mark: "/brand/cc-mark-112.png", touch: "/brand/cc-mark-180.png", full: "/brand/cclogofull5.png" },
  domains: {
    app: env("APP_URL") ?? "https://materials.curiocrate.org",
    studio: env("STUDIO_URL") ?? "https://studio.curiocrate.org",
    marketing: "https://curiocrate.org",
  },
  supportEmail: env("BRAND_SUPPORT_EMAIL") ?? "contact@curiocrate.org",
  /** Who runs the website (Terms of Use, Privacy Policy). Not a 501(c)(3): don't describe it as one. */
  operator: { legalName: env("OPERATOR_LEGAL_NAME") ?? "Curiocrate" },
  /**
   * Who sells kits and refills through the site: the name on receipts, invoices and order emails, and whose Stripe
   * account takes the money. For the January 2027 pilot this is Connect Key Foundation (DECISIONS D12).
   */
  seller: {
    name: env("SELLER_NAME") ?? "Connect Key Foundation",
    legalEntity: env("SELLER_LEGAL_ENTITY") ?? "Connect Key Foundation",
    /** Stripe keys come from STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET (src/lib/env.ts). Test-mode keys until launch. */
    stripeAccountId: env("SELLER_STRIPE_ACCOUNT_ID") ?? null,
    tax: {
      /** off (default), stripe_tax (Stripe Tax calculates), or manual (one rate, in basis points). */
      mode: (["off", "stripe_tax", "manual"].includes(env("TAX_MODE") ?? "") ? env("TAX_MODE") : "off") as TaxMode,
      manualRateBps: Number(env("TAX_RATE_BPS") ?? 0),
      /** Where the seller collects tax, if it does. */
      state: env("TAX_STATE") ?? "CA",
    },
  },
} as const;
