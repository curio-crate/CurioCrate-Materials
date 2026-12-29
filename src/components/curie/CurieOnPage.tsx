import { Suspense } from "react";
import { CuriePanel } from "./CuriePanel";

/**
 * Curie's slide-in panel ("/" or the Curie button), placed on the teacher pages themselves rather than in the site
 * layout, so public pages (and /demo's JavaScript budget) never carry it.
 */
export function CurieOnPage() {
  return (
    <Suspense>
      <CuriePanel />
    </Suspense>
  );
}
