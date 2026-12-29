"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Eases `.reveal` elements in the first time they scroll into view. What is already on screen is marked shown
 * before anything is hidden, so nothing flickers; without JavaScript (or with reduced motion) everything just shows.
 */
export function RevealObserver() {
  const pathname = usePathname();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.documentElement.dataset.reveal = "on";
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    const scan = (root: ParentNode = document) => {
      const els = Array.from(root.querySelectorAll<HTMLElement>(".reveal:not(.is-in)"));
      for (const el of els) {
        if (el.getBoundingClientRect().top < window.innerHeight) {
          el.classList.add("is-in");
        } else {
          io.observe(el);
        }
      }
    };
    scan();
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.classList.contains("reveal") && !node.classList.contains("is-in")) {
            if (node.getBoundingClientRect().top < window.innerHeight) {
              node.classList.add("is-in");
            } else {
              io.observe(node);
            }
          }
          scan(node);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [pathname]);
  return null;
}
