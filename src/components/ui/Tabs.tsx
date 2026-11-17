import Link from "next/link";

export type Tab = { id: string; label: string; count?: number | string };

/**
 * Tabs for one page, each with its own address (?tab=…), so they work without JavaScript, can be linked to and
 * survive a reload. Rendered as a navigation list; the current tab carries aria-current.
 */
export function Tabs({ tabs, current, base, label }: { tabs: Tab[]; current: string; base: string; label: string }) {
  return (
    <nav className="sx-tabs" aria-label={label}>
      <ul>
        {tabs.map((t, i) => (
          <li key={t.id}>
            <Link href={i === 0 ? base : `${base}?tab=${t.id}`} aria-current={current === t.id ? "page" : undefined} scroll={false}>
              {t.label}
              {t.count !== undefined && <span className="sx-tab-count">{t.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
