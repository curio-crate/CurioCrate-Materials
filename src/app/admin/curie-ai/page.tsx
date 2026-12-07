import { inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { can } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/viewer";
import { listSwitches } from "@/lib/curie-ai/catalog-admin";
import { ROLE_INFO, roleStatus } from "@/lib/curie-ai/config";
import { usageSince } from "@/lib/curie-ai/gateway";
import { LocalTime } from "../LocalTime";
import { Notice } from "../Notice";
import { StudioHead } from "../StudioHead";
import { setRoleSwitchAction } from "./actions";

export const metadata = { title: "Curie.AI" };

const DAYS = 30;

// Curie.AI's control room: which roles run live (keys: only "set" or "not set", never a key or any part of one),
// the per-role kill switches and usage over the last 30 days (Admins), and the kit catalog (Kits permission).
export default async function CurieAiPage(props: PageProps<"/admin/curie-ai">) {
  const actor = await requireAdmin();
  const admin = can(actor.role, "security");
  if (!admin && !can(actor.role, "kits")) redirect("/admin?denied=1");
  const sp = await props.searchParams;
  return (
    <>
      <Notice sp={sp} />
      <StudioHead title="Curie.AI" sub="The Teacher Integrator, the Student Tutor and the home screen questions, behind one gateway.">
        <Link href="/admin/curie-ai/catalog" className="btn btn-solid">
          Kit catalog
        </Link>
      </StudioHead>
      {admin ? <AdminSections /> : <p className="hint">Role status, kill switches and usage are for Admins. You can edit the kit catalog.</p>}
    </>
  );
}

/** Calls since this many days ago (outside render: the time is read once per request). */
const usageForDays = (days: number) => usageSince(new Date(Date.now() - days * 86400_000));

async function AdminSections() {
  const [status, switches, usage] = [roleStatus(), await listSwitches(), await usageForDays(DAYS)];
  const sw = new Map(switches.map((s) => [s.role, s]));
  const orgIds = [...new Set(usage.map((u) => u.orgId).filter((x): x is string => !!x))];
  const d = await db();
  const names = new Map(orgIds.length ? (await d.select({ id: organizations.id, name: organizations.name }).from(organizations).where(inArray(organizations.id, orgIds))).map((o) => [o.id, o.name]) : []);
  const byRole = new Map<string, { calls: number; failed: number; tokens: number }>();
  for (const u of usage) {
    const t = byRole.get(u.role) ?? { calls: 0, failed: 0, tokens: 0 };
    byRole.set(u.role, { calls: t.calls + u.calls, failed: t.failed + u.failed, tokens: t.tokens + u.inputTokens + u.outputTokens });
  }
  return (
    <>
      <section className="st-card" aria-labelledby="roles-h" style={{ padding: 20, marginBottom: 24 }}>
        <h2 id="roles-h" className="h4">
          Roles
        </h2>
        <p className="hint">Live = the role&apos;s key and model are set and its compliance gate is clear. Local = the built-in stand-in answers instead. Keys are only ever shown as set or not set.</p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">Provider</th>
                <th scope="col">Key</th>
                <th scope="col">Model</th>
                <th scope="col">Mode</th>
                <th scope="col">Why</th>
              </tr>
            </thead>
            <tbody>
              {status.map((r) => (
                <tr key={r.role}>
                  <td>{r.label}</td>
                  <td>{r.provider === "gemini" ? "Gemini" : "NVIDIA"}</td>
                  <td>
                    <span className="mono">{r.keyVar}</span>: {r.keySet ? "set" : "not set"}
                  </td>
                  <td className="mono">{r.model ?? "not set"}</td>
                  <td>{sw.get(r.role)?.enabled === false ? "off (Studio switch)" : r.mode}</td>
                  <td className="hint">{sw.get(r.role)?.enabled === false ? `Switched off in Studio: ${sw.get(r.role)?.reason ?? ""}` : r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="st-card" aria-labelledby="switch-h" style={{ padding: 20, marginBottom: 24 }}>
        <h2 id="switch-h" className="h4">
          Kill switches
        </h2>
        <p className="hint">Switching a role off stops it for every account at once. Revoke the role&apos;s key at the provider as well if it may have leaked.</p>
        <div className="stack" style={{ gap: 12 }}>
          {switches.map((s) => (
            <form key={s.role} action={setRoleSwitchAction} className="row" style={{ gap: 12, alignItems: "end", flexWrap: "wrap" }}>
              <input type="hidden" name="role" value={s.role} />
              <input type="hidden" name="enabled" value={s.enabled ? "off" : "on"} />
              <div style={{ minWidth: 260 }}>
                <b>{ROLE_INFO[s.role].label}</b>
                <div className="hint">
                  {s.enabled ? "On" : `Off: ${s.reason ?? ""}`}
                  {s.updatedAt && (
                    <>
                      {" "}
                      · {s.updatedBy} · <LocalTime iso={s.updatedAt.toISOString()} />
                    </>
                  )}
                </div>
              </div>
              {s.enabled && (
                <div className="field" style={{ flex: 1, minWidth: 220 }}>
                  <label className="label" htmlFor={`reason-${s.role}`}>
                    Reason
                  </label>
                  <input id={`reason-${s.role}`} name="reason" className="input" required minLength={3} maxLength={300} placeholder="Why it is going off" />
                </div>
              )}
              <SubmitButton className={s.enabled ? "btn btn-danger" : "btn btn-solid"} pendingText="Saving…">
                {s.enabled ? "Switch off" : "Switch back on"}
              </SubmitButton>
            </form>
          ))}
        </div>
      </section>

      <section className="st-card" aria-labelledby="usage-h" style={{ padding: 20 }}>
        <h2 id="usage-h" className="h4">
          Usage, last {DAYS} days
        </h2>
        <p className="hint">Every model call, live or local stand-in. Tokens are what the provider reported.</p>
        <ul className="stack" style={{ gap: 4, marginBottom: 12 }}>
          {status.map((r) => {
            const t = byRole.get(r.role);
            return (
              <li key={r.role}>
                {r.label}: {t?.calls ?? 0} calls, {t?.failed ?? 0} failed, {t?.tokens ?? 0} tokens
              </li>
            );
          })}
        </ul>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">Account type</th>
                <th scope="col">School</th>
                <th scope="col">Mode</th>
                <th scope="col">Calls</th>
                <th scope="col">Failed</th>
                <th scope="col">Input tokens</th>
                <th scope="col">Output tokens</th>
              </tr>
            </thead>
            <tbody>
              {usage.map((u, i) => (
                <tr key={i}>
                  <td>{u.role}</td>
                  <td>{u.accountType}</td>
                  <td>{u.orgId ? <Link className="link" href={`/admin/schools/${u.orgId}`}>{names.get(u.orgId) ?? "School"}</Link> : "None"}</td>
                  <td>{u.mode}</td>
                  <td>{u.calls}</td>
                  <td>{u.failed}</td>
                  <td>{u.inputTokens}</td>
                  <td>{u.outputTokens}</td>
                </tr>
              ))}
              {!usage.length && (
                <tr>
                  <td colSpan={8} className="hint">
                    No Curie.AI calls in the last {DAYS} days.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
