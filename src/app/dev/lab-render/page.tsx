import { notFound } from "next/navigation";
import { RenderHarness } from "@/components/labs/luminol/render/RenderHarness";

// Development only: the page scripts/labs/render-luminol.mjs drives to pre-render the Luminol lab's images.
// It never exists on a deployed site.
export const metadata = { title: "Lab render", robots: { index: false } };

export default function LabRenderPage() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) notFound();
  return <RenderHarness />;
}
