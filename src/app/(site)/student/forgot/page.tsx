import type { Metadata } from "next";
import { PageHead } from "@/components/ui/PageHead";
import { forgotAction } from "../actions";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage(props: PageProps<"/student/forgot">) {
  const sp = await props.searchParams;
  return (
    <div className="container" style={{ maxWidth: 520 }}>
      <PageHead center size="h2" eyebrow="Students" title="Forgot your password?" lead="Type the email you signed up with. We'll send a link to choose a new one." />
      {sp.sent ? (
        <p className="alert alert-success" role="status">
          If that email has an account, the link is on its way. It works for one hour. Check your spam folder too.
        </p>
      ) : (
        <form action={forgotAction} className="card" style={{ padding: 20, display: "grid", gap: 12 }}>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input id="email" name="email" type="email" required className="input" autoComplete="email" />
          <button className="btn btn-solid btn-lg">Send the link</button>
          <p className="hint">Under 13? You don&rsquo;t have a password: join with your teacher&rsquo;s class code.</p>
        </form>
      )}
    </div>
  );
}
