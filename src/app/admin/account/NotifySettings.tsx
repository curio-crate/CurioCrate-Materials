"use client";

import { useEffect, useState } from "react";
import type { NotifyPrefsDTO } from "@/lib/team/schedule";

// My account → Notifications: browser push on this device, email digest, quiet hours, Do Not Disturb and status.

const b64ToBytes = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString("en-US", { hour: "numeric" });

export function NotifySettings({ initial, push, email, dndUntil, statusText }: { initial: NotifyPrefsDTO; push: { configured: boolean; key: string }; email: boolean; dndUntil: string | null; statusText: string }) {
  const [prefs, setPrefs] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [device, setDevice] = useState<"unknown" | "on" | "off" | "blocked" | "unsupported">("unknown");
  const [dnd, setDnd] = useState(dndUntil);
  const [status, setStatus] = useState(statusText);

  useEffect(() => {
    let stop = false;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return !stop && setDevice("unsupported");
      if (Notification.permission === "denied") return !stop && setDevice("blocked");
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const sub = await reg?.pushManager.getSubscription();
      if (!stop) setDevice(sub ? "on" : "off");
    })().catch(() => !stop && setDevice("unsupported"));
    return () => {
      stop = true;
    };
  }, []);

  const post = async (body: object) => {
    const r = await fetch("/api/admin/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "Couldn't save.");
    return d;
  };

  const save = async (patch: Partial<NotifyPrefsDTO>) => {
    setMsg(null);
    try {
      const d = await post({ what: "prefs", prefs: patch });
      setPrefs(d.prefs);
      setMsg("Saved.");
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const enablePush = async () => {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setDevice(perm === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/admin/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(push.key) });
      await post({ what: "subscribe", subscription: sub.toJSON() });
      setDevice("on");
      if (!prefs.push) await save({ push: true });
    } catch (e) {
      setMsg((e as Error).message || "This browser refused push notifications.");
    }
  };

  const disablePush = async () => {
    const reg = await navigator.serviceWorker.getRegistration("/admin/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await post({ what: "unsubscribe", endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    setDevice("off");
  };

  const setDndFor = async (ms: number | null) => {
    const until = ms === null ? null : new Date(Date.now() + ms).toISOString();
    try {
      await post({ what: "presence", presence: { dndUntil: until } });
      setDnd(until);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const tomorrow9 = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.getTime() - Date.now();
  };
  const inDnd = !!dnd && new Date(dnd) > new Date();

  return (
    <section className="st-card stack" style={{ maxWidth: 560, gap: 14, marginBottom: 16 }} aria-labelledby="notif-h" id="notifications">
      <h2 id="notif-h" className="st-h2">
        Notifications
      </h2>

      <div className="field">
        <span className="label">Status</span>
        <span className="st-fields" style={{ alignItems: "center" }}>
          <input className="input" value={status} maxLength={100} placeholder="e.g. At the warehouse until 2" onChange={(e) => setStatus(e.target.value)} aria-label="Status" />
          <button type="button" className="btn btn-sm" onClick={() => post({ what: "presence", presence: { statusText: status } }).then(() => setMsg("Status saved.")).catch((e) => setMsg(e.message))}>
            Save status
          </button>
        </span>
      </div>

      <div className="field">
        <span className="label">Do Not Disturb</span>
        {inDnd ? (
          <p className="st-sub">
            On until {new Date(dnd!).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}. Badges still count; no push and no pop-ups.{" "}
            <button type="button" className="text-link" onClick={() => setDndFor(null)}>
              Turn off
            </button>
          </p>
        ) : (
          <span className="st-miniBtns">
            <button type="button" className="btn btn-xs" onClick={() => setDndFor(3600_000)}>
              1 hour
            </button>
            <button type="button" className="btn btn-xs" onClick={() => setDndFor(4 * 3600_000)}>
              4 hours
            </button>
            <button type="button" className="btn btn-xs" onClick={() => setDndFor(tomorrow9())}>
              Until tomorrow 9:00
            </button>
          </span>
        )}
      </div>

      <div className="field">
        <span className="label">Browser notifications on this device</span>
        {!push.configured ? (
          <p className="hint">Not set up on this site yet: an admin adds VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (docs/workspace/environment.md).</p>
        ) : device === "unsupported" ? (
          <p className="hint">This browser doesn&apos;t support push notifications.</p>
        ) : device === "blocked" ? (
          <p className="hint">Notifications are blocked for this site in your browser settings.</p>
        ) : device === "on" ? (
          <p className="st-sub">
            On. You get a notification for mentions, direct messages, thread replies and reminders when you&apos;re not in a Studio tab.{" "}
            <button type="button" className="text-link" onClick={disablePush}>
              Turn off on this device
            </button>
          </p>
        ) : (
          <div>
            <button type="button" className="btn btn-sm btn-solid" onClick={enablePush} disabled={device === "unknown"}>
              Turn on browser notifications
            </button>
          </div>
        )}
        <label className="st-check" style={{ marginTop: 6 }}>
          <input type="checkbox" checked={prefs.push} onChange={(e) => save({ push: e.target.checked })} /> Send push notifications to my devices
        </label>
      </div>

      <div className="st-fields">
        <label className="field">
          <span className="label">Email digest of what I missed</span>
          <select className="input" value={prefs.digest} onChange={(e) => save({ digest: e.target.value as NotifyPrefsDTO["digest"] })}>
            <option value="daily">Daily at 8:00</option>
            <option value="hourly">Every hour</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="field">
          <span className="label">My time zone</span>
          <input className="input" value={prefs.timeZone} onChange={(e) => setPrefs({ ...prefs, timeZone: e.target.value })} onBlur={() => save({ timeZone: prefs.timeZone })} />
        </label>
      </div>
      {!email && <p className="hint">Email isn&apos;t set up on this site yet (RESEND_API_KEY), so digests are not sent.</p>}

      <div className="st-fields">
        <label className="field">
          <span className="label">Quiet hours from</span>
          <select className="input" value={prefs.quietStart ?? ""} onChange={(e) => save({ quietStart: e.target.value === "" ? null : Number(e.target.value), quietEnd: prefs.quietEnd ?? 7 })}>
            <option value="">No quiet hours</option>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">to</span>
          <select className="input" value={prefs.quietEnd ?? ""} disabled={prefs.quietStart === null} onChange={(e) => save({ quietEnd: e.target.value === "" ? null : Number(e.target.value) })}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="btn btn-xs" style={{ justifySelf: "start" }} onClick={() => save({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })}>
        Use this computer&apos;s time zone
      </button>
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
