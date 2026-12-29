import Link from "next/link";
import { planQuoteAction, startTrialAction } from "./actions";

/** One plan's buttons. Teacher: free trial, or subscribe by card. School and District: a quote to raise a PO against. */
export function PlanCta({ planId, signedIn, hasSchool, trialUsed = false }: { planId: string; signedIn: boolean; hasSchool: boolean; trialUsed?: boolean }) {
  const back = `/plans?plan=${planId}#plan-${planId}`;
  if (!signedIn) return <Link href={`/signin?as=teacher&next=${encodeURIComponent(back)}`} className="btn btn-outline btn-block">{planId === "teacher" ? "Start a free trial" : "Get a quote"}</Link>;
  if (!hasSchool) return <Link href={`/onboarding?next=${encodeURIComponent(back)}`} className="btn btn-outline btn-block">Choose your school</Link>;
  if (planId === "teacher")
    return (
      <div style={{ display: "grid", gap: 8 }}>
        {!trialUsed && (
          <form action={startTrialAction}>
            <button className="btn btn-solid btn-block">Start 30-day free trial</button>
          </form>
        )}
        <form action="/api/subscribe" method="post">
          <input type="hidden" name="plan" value={planId} />
          <button className={`btn btn-block ${trialUsed ? "btn-solid" : ""}`}>Subscribe by card</button>
        </form>
      </div>
    );
  return (
    <form action={planQuoteAction}>
      <input type="hidden" name="plan" value={planId} />
      <button className="btn btn-solid btn-block">Get a quote (PO or card)</button>
    </form>
  );
}
