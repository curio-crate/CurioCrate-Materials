"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { greetingName } from "@/lib/names";
import styles from "./SiteHeader.module.css";

export type HeaderViewer =
  | { kind: "teacher"; name: string; isDistrictAdmin: boolean; hasSchool: boolean; v2?: boolean; school?: string | null; oldView?: boolean }
  | { kind: "learner"; name: string; inClass: boolean }
  | { kind: "class"; name: string; className: string }
  | null;

type NavLink = { href: string; label: string };

/** The new teacher side has three places, nothing more (docs/TEACHER_AUDIT.md). */
const V2_NAV: NavLink[] = [
  { href: "/teach", label: "Teach" },
  { href: "/orders", label: "Orders" },
  { href: "/curie", label: "Curie" },
];

const NAV: Record<"teacher" | "learner" | "class" | "anon", NavLink[]> = {
  teacher: [
    { href: "/dashboard", label: "Home" },
    { href: "/classes", label: "Classes" },
    { href: "/library", label: "Library" },
    { href: "/orders", label: "Orders" },
    { href: "/training", label: "Training" },
  ],
  learner: [{ href: "/student", label: "Explore" }],
  class: [{ href: "/class", label: "My class" }],
  anon: [
    { href: "/#how", label: "How it works" },
    { href: "/demo", label: "Try a lab" },
    { href: "/plans", label: "Plans" },
  ],
};

/** While a student has a lesson, lab or video open, the header shrinks to a way back and nothing else. */
const isWorkView = (viewer: HeaderViewer, path: string) => (viewer?.kind === "class" || viewer?.kind === "learner") && /^\/(lessons|labs)\//.test(path);

/**
 * One header for everyone: the logo, a few links for whoever is signed in, and one menu or one button on the right.
 * Menus are <details> elements, so they open without JavaScript; the script only closes them after a navigation.
 */
/** The names and logo the header shows. Passed in by the server (from src/config/brand.ts), so the browser bundle
 *  doesn't carry the whole config and the name can't differ between server and browser. */
export type HeaderBrand = { productName: string; shortName: string; mark: string };

export function SiteHeader({ viewer, brand }: { viewer: HeaderViewer; brand: HeaderBrand }) {
  const pathname = usePathname() ?? "/";
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.querySelectorAll("details[open]").forEach((d) => d.removeAttribute("open"));
  }, [pathname]);
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      ref.current?.querySelectorAll("details[open]").forEach((d) => {
        if (e instanceof KeyboardEvent || !d.contains(e.target as Node)) d.removeAttribute("open");
      });
    };
    document.addEventListener("keydown", close);
    document.addEventListener("click", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("click", close);
    };
  }, []);

  const kind = viewer?.kind ?? "anon";
  // A teacher who hasn't picked a school yet only gets pages that work without one (no loop back to setup).
  const nav =
    viewer?.kind === "teacher" && !viewer.hasSchool
      ? [{ href: "/", label: "Home" }, { href: "/demo", label: "Try a lab" }, { href: "/onboarding", label: "Finish setup" }]
      : viewer?.kind === "teacher" && viewer.v2
        ? V2_NAV
      : [...NAV[kind], ...(viewer?.kind === "learner" && viewer.inClass ? [{ href: "/class", label: "My class" }] : [])];
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  // The logo always goes to the home page for teachers and visitors; "Home" in the nav is the teacher's dashboard.
  const home = viewer?.kind === "learner" ? "/student" : viewer?.kind === "class" ? "/class" : "/";
  const initial = (viewer?.name.trim().charAt(0) || "?").toUpperCase();

  const logo = (
    <Link href={home} className={styles.brand} aria-label={`${brand.productName} home`}>
      <Image src={brand.mark} alt={`${brand.shortName}`} width={28} height={28} priority unoptimized className={styles.mark} />
      <span className={styles.brandName}>{brand.shortName}</span> <span className={styles.brandTag}>Materials</span>
    </Link>
  );

  if (isWorkView(viewer, pathname)) {
    const back = viewer?.kind === "class" ? { href: "/class", label: "Back to my class" } : { href: "/student", label: "Back to Explore" };
    return (
      <header className={`${styles.header} ${styles.work}`} ref={ref} data-work-view>
        <nav className={styles.nav} aria-label="Main">
          <Link href={back.href} className={`btn btn-sm ${styles.back}`}>
            <Icon name="back" size={15} /> {back.label}
          </Link>
          <span className={styles.workWho}>
            <span className={styles.avatar} aria-hidden="true">
              {initial}
            </span>
            <span className={styles.meName}>{viewer!.name}</span>
          </span>
        </nav>
      </header>
    );
  }

  const menu =
    viewer?.kind === "teacher" ? (
      <details className={styles.menu}>
        <summary className={styles.me}>
          <span className={styles.avatar} aria-hidden="true">
            {initial}
          </span>
          <span className="sr-only">Account menu for </span>
          <span className={styles.meName}>{greetingName(viewer.name)}</span>
          <Icon name="chevron" size={14} className={styles.caret} />
        </summary>
        <ul className={styles.menuList}>
          {viewer.v2 ? (
            <>
              <li>
                <Link href="/library">All lessons</Link>
              </li>
              <li>
                <Link href="/redeem">Add a kit</Link>
              </li>
              <li>
                <Link href="/curie/teaching">My teaching (for Curie)</Link>
              </li>
              <li>
                <Link href="/teach/school">My school</Link>
              </li>
              <li>
                <Link href="/account#plan">My plan</Link>
              </li>
              <li>
                <Link href="/training">Training</Link>
              </li>
              <li>
                <Link href="/account">Account</Link>
              </li>
              {viewer.oldView && (
                <li>
                  <form action="/api/ui" method="post">
                    <input type="hidden" name="view" value="old" />
                    <button type="submit">Use the old view</button>
                  </form>
                </li>
              )}
            </>
          ) : (
            <>
              <li>
                <Link href="/account">My account</Link>
              </li>
              <li>
                <Link href="/redeem">Activate a kit</Link>
              </li>
              <li>
                <Link href="/dashboard#school">School and colleagues</Link>
              </li>
              <li>
                <Link href="/curie/teaching">Curie: my teaching</Link>
              </li>
            </>
          )}
          {viewer.isDistrictAdmin && (
            <li>
              <Link href="/district">District</Link>
            </li>
          )}
          <li className={styles.menuSep}>
            <form action="/api/auth/signout" method="post">
              <button type="submit">Sign out</button>
            </form>
          </li>
        </ul>
      </details>
    ) : viewer?.kind === "learner" ? (
      <details className={styles.menu}>
        <summary className={styles.me}>
          <span className={styles.avatar} aria-hidden="true">
            {initial}
          </span>
          <span className="sr-only">Account menu for </span>
          <span className={styles.meName}>{viewer.name}</span>
          <Icon name="chevron" size={14} className={styles.caret} />
        </summary>
        <ul className={styles.menuList}>
          <li>
            <Link href="/student#account">My account</Link>
          </li>
          <li className={styles.menuSep}>
            <form action="/api/student/signout" method="post">
              <button type="submit">Sign out</button>
            </form>
          </li>
        </ul>
      </details>
    ) : viewer?.kind === "class" ? (
      <span className={styles.me} title={viewer.className}>
        <span className={styles.avatar} aria-hidden="true">
          {initial}
        </span>
        <span className={styles.meName}>{viewer.name}</span>
      </span>
    ) : (
      <Link href="/signin" className="btn btn-sm btn-solid">
        Sign in
      </Link>
    );

  return (
    <header className={styles.header} ref={ref}>
      <nav className={styles.nav} aria-label="Main">
        {logo}

        <ul className={styles.links}>
          {nav.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={styles.link} aria-current={isActive(l.href) ? "page" : undefined}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className={styles.actions}>
          {viewer?.kind === "teacher" && viewer.v2 && viewer.school && <span className={styles.school}>{viewer.school}</span>}
          {menu}
        </div>

        <details className={styles.mobile}>
          <summary className={styles.burger}>
            <span className="sr-only">Menu</span>
            <span className={styles.burgerLines} aria-hidden="true" />
          </summary>
          <div className={styles.mobilePanel}>
            <ul className={styles.mobileList}>
              {nav.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={styles.mobileLink} aria-current={isActive(l.href) ? "page" : undefined}>
                    {l.label}
                  </Link>
                </li>
              ))}
              {viewer?.kind === "teacher" && (
                <>
                  <li>
                    <Link href="/redeem" className={styles.mobileLink}>
                      Activate a kit
                    </Link>
                  </li>
                  <li>
                    <Link href="/account" className={styles.mobileLink}>
                      My account
                    </Link>
                  </li>
                  {viewer.isDistrictAdmin && (
                    <li>
                      <Link href="/district" className={styles.mobileLink}>
                        District
                      </Link>
                    </li>
                  )}
                </>
              )}
            </ul>
            <div className={styles.mobileActions}>
              {viewer?.kind === "teacher" || viewer?.kind === "learner" ? (
                <form action={viewer.kind === "teacher" ? "/api/auth/signout" : "/api/student/signout"} method="post">
                  <button type="submit" className="btn btn-sm">
                    Sign out
                  </button>
                </form>
              ) : viewer ? (
                <span className={styles.me}>
                  <span className={styles.avatar} aria-hidden="true">
                    {initial}
                  </span>
                  <span className={styles.meName}>{viewer.name}</span>
                </span>
              ) : (
                <Link href="/signin" className="btn btn-solid btn-block">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </details>
      </nav>
    </header>
  );
}
