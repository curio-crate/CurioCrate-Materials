"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/ui/FormMessage";
import { Icon } from "@/components/ui/Icon";
import { saveProfileAction } from "./actions";
import styles from "../account.module.css";

const ROLES = [
  { id: "teacher", label: "Teacher", icon: "school" },
  { id: "principal", label: "Principal or school leader", icon: "user" },
  { id: "district", label: "District staff or board member", icon: "grid" },
  { id: "afterschool", label: "After-school program", icon: "clock" },
  { id: "other", label: "Other organization", icon: "users" },
] as const;

/** Sign-up, step 1 of 2: who you are. One tap; programs and other organizations also type their name. */
export function WelcomeStep({ next }: { next: string }) {
  const [state, action, pending] = useActionState(saveProfileAction, null);
  const [role, setRole] = useState<string | null>(null);
  const needsName = role === "afterschool" || role === "other";
  return (
    <form action={action} className={styles.roles}>
      <input type="hidden" name="next" value={next} />
      <fieldset className={styles.roleGrid}>
        <legend className="sr-only">I am a…</legend>
        {ROLES.map((r) => (
          <label key={r.id} className={styles.role} data-on={role === r.id || undefined}>
            <input type="radio" name="role" value={r.id} checked={role === r.id} onChange={() => setRole(r.id)} />
            <span className={styles.roleIcon} aria-hidden="true">
              <Icon name={r.icon} size={22} />
            </span>
            <span>{r.label}</span>
          </label>
        ))}
      </fieldset>
      {needsName && (
        <label className={styles.roleName}>
          <span>Name of your {role === "afterschool" ? "program" : "organization"}</span>
          <input name="orgName" className="input" autoFocus autoComplete="organization" />
        </label>
      )}
      <FormMessage state={state} />
      <button type="submit" className="btn btn-solid btn-lg btn-block" disabled={!role || pending}>
        Continue <Icon name="arrow" size={16} />
      </button>
    </form>
  );
}
