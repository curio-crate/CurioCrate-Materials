"use client";

import { useEffect } from "react";

/** Remembers the class a teacher last opened, so Teach opens on it next time. */
export function RememberClass({ id }: { id: string }) {
  useEffect(() => {
    document.cookie = `cc_last_class=${id}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
  }, [id]);
  return null;
}
