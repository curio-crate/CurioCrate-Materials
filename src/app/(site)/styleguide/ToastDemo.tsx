"use client";

import { useToast } from "@/components/ui/Toast";

export function ToastDemo() {
  const toast = useToast();
  return (
    <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => toast("“Screen the six wells” is on for Period 3", () => toast("Undone"))}>
      Show a toast
    </button>
  );
}
