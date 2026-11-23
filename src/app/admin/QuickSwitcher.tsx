"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

// Ctrl/Cmd+K: jump to a channel, a person, a kit, a lesson or a to-do. Also the global keyboard shortcuts.
type Item = { kind: string; id: string; label: string; hint: string; href: string };
const ICON: Record<string, string> = { channel: "chat", person: "user", kit: "box", lesson: "interactive", task: "todo" };

const SHORTCUTS = [
  ["Ctrl/⌘ K", "Jump to a conversation, person, kit, lesson or to-do"],
  ["Ctrl/⌘ Shift F", "Search messages and files"],
  ["Ctrl/⌘ Shift A", "Activity"],
  ["Alt ↑ / Alt ↓", "Previous / next conversation (in Chat)"],
  ["↑ in an empty message box", "Edit your last message"],
  ["Ctrl/⌘ B, Ctrl/⌘ I", "Bold, italic"],
  ["Esc", "Close the thread or side panel"],
  ["Ctrl/⌘ /", "Show these shortcuts"],
];

export function QuickSwitcher() {
  const router = useRouter();
  const [open, setOpen] = useState<null | "switch" | "help">(null);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen("switch");
      } else if (mod && e.key === "/") {
        e.preventDefault();
        setOpen("help");
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        router.push("/admin/search");
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        router.push("/admin/activity");
      }
    };
    const onOpen = () => setOpen("switch");
    window.addEventListener("keydown", onKey);
    window.addEventListener("st-open-switcher", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("st-open-switcher", onOpen);
    };
  }, [router]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (open !== "switch") return;
    let stop = false;
    const t = setTimeout(() => {
      fetch(`/api/admin/workspace?what=switch&q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { items?: Item[] }) => {
          if (!stop) {
            setItems(d.items ?? []);
            setSel(0);
          }
        })
        .catch(() => {});
    }, 120);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [q, open]);

  const go = (it: Item) => {
    setOpen(null);
    setQ("");
    // A different conversation on the chat page: a full navigation makes the chat open it.
    if (it.href.startsWith("/admin/chat") && window.location.pathname === "/admin/chat") window.location.assign(it.href);
    else router.push(it.href);
  };

  return (
    <dialog ref={dialog} className="st-switcher" onClose={() => setOpen(null)} aria-label={open === "help" ? "Keyboard shortcuts" : "Jump to"} onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
      {open === "help" ? (
        <div className="st-switcherBody">
          <h2 className="st-h2">Keyboard shortcuts</h2>
          <dl className="st-shortcuts">
            {SHORTCUTS.map(([k, v]) => (
              <div key={k}>
                <dt>
                  <kbd className="st-kbd">{k}</kbd>
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        open && (
          <div className="st-switcherBody">
            <label className="sr-only" htmlFor="switch-q">
              Jump to
            </label>
            <input
              id="switch-q"
              className="input"
              autoFocus
              value={q}
              placeholder="Jump to a channel, person, kit, lesson or to-do…"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSel((s) => Math.min(s + 1, items.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSel((s) => Math.max(s - 1, 0));
                } else if (e.key === "Enter" && items[sel]) {
                  e.preventDefault();
                  go(items[sel]);
                }
              }}
              role="combobox"
              aria-expanded={!!items.length}
              aria-controls="switch-list"
              aria-activedescendant={items[sel] ? `sw-${sel}` : undefined}
            />
            <ul id="switch-list" role="listbox" className="st-switcherList">
              {items.map((it, i) => (
                <li key={`${it.kind}-${it.id}`} id={`sw-${i}`} role="option" aria-selected={i === sel}>
                  <button type="button" onClick={() => go(it)} onMouseEnter={() => setSel(i)}>
                    <Icon name={ICON[it.kind] ?? "search"} size={16} />
                    <span className="st-switcherLabel">{it.label}</span>
                    <span className="hint">{it.hint}</span>
                  </button>
                </li>
              ))}
              {!items.length && <li className="hint" style={{ padding: 10 }}>Nothing matches.</li>}
            </ul>
            <p className="hint" style={{ margin: "8px 2px 0" }}>
              ↑ ↓ to choose · Enter to open · Esc to close · Ctrl/⌘ / for all shortcuts
            </p>
          </div>
        )
      )}
    </dialog>
  );
}
