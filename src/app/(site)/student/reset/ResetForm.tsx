"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/FormMessage";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { resetAction } from "../actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetAction, null);
  return (
    <form action={action} className="card" style={{ padding: 20, display: "grid", gap: 12 }}>
      <input type="hidden" name="t" value={token} />
      <label htmlFor="password" className="label">
        New password
      </label>
      <input id="password" name="password" type="password" required minLength={8} maxLength={200} className="input" autoComplete="new-password" />
      <p className="hint">At least 8 characters.</p>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-solid btn-lg" pendingText="Saving…">
        Save my new password
      </SubmitButton>
    </form>
  );
}
