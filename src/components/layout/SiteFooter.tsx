import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { env } from "@/lib/env";
import type { SiteTheme } from "@/lib/theme";
import styles from "./SiteFooter.module.css";
import { brand } from "@/config/brand";

const COLUMNS: { label: string; links: { href: string; text: string }[] }[] = [
  {
    label: "Get started",
    links: [
      { href: "/signin", text: "Sign in" },
      { href: "/join", text: "Join a class with a code" },
      { href: "/demo", text: "Try a lab" },
      { href: "/plans", text: "Plans" },
    ],
  },
  {
    label: "Privacy and access",
    links: [
      { href: "/privacy", text: "Privacy Policy" },
      { href: "/terms", text: "Terms of Use" },
      { href: "/accessibility", text: "Accessibility" },
      { href: "/schools/it", text: "For school IT" },
    ],
  },
];

const THEMES: { value: SiteTheme; label: string; icon: string }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "auto", label: "Match device", icon: "grid" },
];

export function SiteFooter({ theme, compact = false }: { theme: SiteTheme; compact?: boolean }) {
  // On the new teacher side the footer is one quiet line, so the Teach screen fits a Chromebook without scrolling.
  if (compact)
    return (
      <footer className={`${styles.footer} ${styles.compact}`} data-compact>
        <div className={styles.compactRow}>
          <span>© {new Date().getFullYear()} {brand.shortName}</span>
          <Link href="/privacy" className={styles.link}>
            Privacy
          </Link>
          <Link href="/terms" className={styles.link}>
            Terms
          </Link>
          <Link href="/accessibility" className={styles.link}>
            Accessibility
          </Link>
          <a href="mailto:contact@curiocrate.org" className={styles.link}>
            Help
          </a>
          <form action="/api/theme" method="post" className={styles.compactTheme} aria-label="Appearance">
            {THEMES.map((t) => (
              <button key={t.value} name="theme" value={t.value} className={styles.themeBtn} aria-pressed={theme === t.value} title={t.label}>
                <Icon name={t.icon} size={14} /> <span className="sr-only">{t.label}</span>
              </button>
            ))}
          </form>
        </div>
      </footer>
    );
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brandCol}>
          <span className={styles.brand}>
            <Image src={brand.logo.mark} alt={`${brand.shortName}`} width={24} height={24} unoptimized />
            {brand.productName}
          </span>
          <p className={styles.tagline}>Lessons, labs and training for every {brand.shortName} science kit.</p>
          <a href="mailto:contact@curiocrate.org" className={styles.link}>
            contact@curiocrate.org
          </a>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.label} aria-label={col.label}>
            <h2 className={styles.label}>{col.label}</h2>
            <ul className={styles.list}>
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={styles.link}>
                    {l.text}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <form action="/api/theme" method="post" className={styles.theme}>
          <h2 className={styles.label} id="theme-label">
            Appearance
          </h2>
          <div className={styles.themeRow} role="group" aria-labelledby="theme-label">
            {THEMES.map((t) => (
              <button key={t.value} name="theme" value={t.value} className={styles.themeBtn} aria-pressed={theme === t.value}>
                <Icon name={t.icon} size={15} /> {t.label}
              </button>
            ))}
          </div>
        </form>
      </div>
      <div className={styles.bottom}>
        <span>© {new Date().getFullYear()} {brand.shortName} · NGSS® is a trademark of WestEd, which does not endorse this product.</span>
        <span className={styles.bottomLinks}>
          <a href="https://curiocrate.org">curiocrate.org</a>
          <a href={`${env.studioUrl()}/company/login`}>Team login</a>
        </span>
      </div>
    </footer>
  );
}
