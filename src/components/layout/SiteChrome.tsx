import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "@/styles/site.css";
import "@/styles/components.css";
import { ToastProvider } from "@/components/ui/Toast";
import { brand } from "@/config/brand";
import { getViewer } from "@/lib/auth/viewer";
import { currentStudent, studentLabel } from "@/lib/classes";
import { canDesign } from "@/lib/lab-studio/designers";
import { currentLearner } from "@/lib/students";
import { siteTheme, THEME_COOKIE } from "@/lib/theme";
import { siteFontVars } from "@/styles/fonts";
import { RevealObserver } from "./RevealObserver";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader, type HeaderViewer } from "./SiteHeader";

/** The teacher & student site's frame: header, page, footer. Studio (/admin) has its own frame and never uses this. */
export async function SiteChrome({ children }: { children: ReactNode }) {
  // Studio accounts are deliberately not reflected here: the site and Studio are separate products.
  const [teacher, learner, classStudent, jar] = await Promise.all([getViewer(), currentLearner(), currentStudent(), cookies()]);
  const theme = siteTheme(jar.get(THEME_COOKIE)?.value);
  const viewer: HeaderViewer = teacher
    ? { kind: "teacher", name: teacher.teacher.name, isDistrictAdmin: teacher.isDistrictAdmin, hasSchool: !!teacher.org, playground: await canDesign(teacher.teacher.id) }
    : learner
      ? { kind: "learner", name: learner.nickname, inClass: !!classStudent }
      : classStudent
        ? { kind: "class", name: studentLabel(classStudent.s, classStudent.c), className: classStudent.c.name }
        : null;
  return (
    <div className={`site ${siteFontVars}`} data-theme={theme === "auto" ? undefined : theme}>
      <SiteHeader viewer={viewer} brand={{ productName: brand.productName, shortName: brand.shortName, mark: brand.logo.mark }} />
      <ToastProvider>
        <main id="main" className="page" tabIndex={-1}>
          {children}
        </main>
      </ToastProvider>
      <SiteFooter theme={theme} />
      <RevealObserver />
    </div>
  );
}
