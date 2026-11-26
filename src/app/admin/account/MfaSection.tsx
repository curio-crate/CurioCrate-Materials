import { eq } from "drizzle-orm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { db } from "@/db";
import { adminMfa } from "@/db/schema";
import { mfaStatus } from "@/lib/auth/admin";
import { openSecret, otpauthUri } from "@/lib/auth/totp";
import { confirmMfaAction, disableMfaAction, startMfaAction } from "./mfa-actions";

/** Two-step sign-in for this Studio account: set up with any authenticator app (Google Authenticator, 1Password, etc.). */
export async function MfaSection({ adminId, username, setup }: { adminId: string; username: string; setup: boolean }) {
  const status = await mfaStatus(adminId);
  const d = await db();
  const [pending] = setup && !status.enabled ? await d.select().from(adminMfa).where(eq(adminMfa.adminId, adminId)) : [];
  const secret = pending ? openSecret(pending.secretEnc) : null;
  return (
    <section id="mfa" className="card" style={{ padding: 20, display: "grid", gap: 10, maxWidth: 640 }}>
      <h2 className="h3" style={{ margin: 0 }}>
        Two-step sign-in {status.enabled ? "· on" : "· off"}
      </h2>
      {status.enabled ? (
        <form action={disableMfaAction} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <label>
            Password to turn it off <input name="password" type="password" className="input" required autoComplete="current-password" />
          </label>
          <SubmitButton className="btn" pendingText="Turning off…">
            Turn off
          </SubmitButton>
        </form>
      ) : secret ? (
        <form action={confirmMfaAction} style={{ display: "grid", gap: 8 }}>
          <p style={{ margin: 0 }}>
            In your authenticator app, add an account with this key, then type the 6-digit code it shows.
          </p>
          <code style={{ fontSize: 18, letterSpacing: "0.12em", wordBreak: "break-all" }}>{secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          <a href={otpauthUri(secret, username)} className="text-link">
            Open in my authenticator app (on this device)
          </a>
          <label>
            Code <input name="code" className="input" inputMode="numeric" autoComplete="one-time-code" required maxLength={7} style={{ maxWidth: 140 }} />
          </label>
          <SubmitButton className="btn btn-solid" pendingText="Checking…">
            Turn on
          </SubmitButton>
        </form>
      ) : (
        <form action={startMfaAction}>
          <p style={{ marginTop: 0 }}>Adds a 6-digit code from your phone after your password. Strongly recommended for everyone with access to orders and schools.</p>
          <SubmitButton className="btn btn-solid" pendingText="Starting…">
            Set up two-step sign-in
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
