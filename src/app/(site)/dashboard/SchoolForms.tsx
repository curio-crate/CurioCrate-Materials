import Link from "next/link";
import { brand } from "@/config/brand";
import { checkinAction } from "./checkin-actions";
import styles from "./dashboard.module.css";
import { operatorAction } from "./operator-actions";

// Shared by the old home and the new "My school" page: the one-time operator notice (school admins, after
// separation day) and the pilot check-in.

export function OperatorForm({ notice }: { notice: { legalName: string } }) {
  return (
    <form action={operatorAction} className={styles.checkin} aria-label="Operator change">
      <p className="eyebrow">For school admins</p>
      <h2 className="h3">{notice.legalName} now runs {brand.shortName}.</h2>
      <p style={{ margin: 0 }}>
        Your access continues to the end of what you paid for. Your school&rsquo;s data moves to {notice.legalName} only if you accept their{" "}
        <Link href="/terms">terms</Link>. If you decline, you can export your data first.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="submit" name="decision" value="accept" className="btn btn-solid">
          Accept
        </button>
        <button type="submit" name="decision" value="decline" className="btn">
          Decline
        </button>
      </div>
    </form>
  );
}

export function CheckinForm() {
  return (
    <form action={checkinAction} id="checkin" className={styles.checkin} aria-label="Pilot check-in">
      <p className="eyebrow">Pilot check-in · 4 quick questions</p>
      <h2 className="h3">Your class ran the Luminol lab. How did it go?</h2>
      <fieldset>
        <legend>1. Did you run it?</legend>
        <label>
          <input type="radio" name="ran" value="yes" defaultChecked /> Yes
        </label>
        <label>
          <input type="radio" name="ran" value="no" /> Not yet
        </label>
      </fieldset>
      <label>
        2. Setup took (minutes) <input name="minutes" type="number" min={0} max={600} className="input" style={{ maxWidth: 100 }} />
      </label>
      <label>
        3. Anything broken or missing? <input name="broke" className="input" maxLength={1000} />
      </label>
      <fieldset>
        <legend>4. Would you buy refills or more kits?</legend>
        {["yes", "maybe", "no"].map((x) => (
          <label key={x}>
            <input type="radio" name="buy" value={x} required /> {x[0].toUpperCase() + x.slice(1)}
          </label>
        ))}
      </fieldset>
      <button type="submit" className="btn btn-solid">
        Send
      </button>
    </form>
  );
}
