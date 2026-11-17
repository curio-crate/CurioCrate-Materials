"use client";

import { useEffect } from "react";
import { Icon } from "@/components/ui/Icon";

/** Prints the page (the join handout). With ?print=1 in the address, the print dialog opens by itself. */
export function PrintButton() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("print") === "1") window.print();
  }, []);
  return (
    <button type="button" className="btn btn-sm" onClick={() => window.print()}>
      <Icon name="print" size={15} /> Print handout
    </button>
  );
}
