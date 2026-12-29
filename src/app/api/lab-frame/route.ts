import type { NextRequest } from "next/server";

// The page a Playground lab runs in. Designers can write JavaScript, so this page is an opaque origin with no network:
// the policy below and the iframe's sandbox attribute each enforce that on their own. The lab arrives by postMessage
// (messages in src/lib/lab-studio/spec.ts); nothing about the visitor is ever put in this page.

const SCRIPTS = ["art", "chem", "mol", "graph", "core", "sim", "kit", "runtime"];
const STYLES = ["fonts", "lab", "materials"];

// The site's origin is named explicitly: inside an opaque-origin sandbox, 'self' alone matches nothing.
const policy = (origin: string) =>
  [
    "sandbox allow-scripts",
    "default-src 'none'",
    `script-src 'unsafe-inline' ${origin}/lab-engine/`,
    `style-src 'unsafe-inline' ${origin}/lab-engine/`,
    "img-src data: blob:",
    `font-src ${origin}/lab-engine/fonts/`,
    "connect-src 'none'",
    "frame-ancestors 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lab</title>
${STYLES.map((s) => `<link rel="stylesheet" href="/lab-engine/${s}.css">`).join("\n")}
</head>
<body>
<div id="app"></div>
<noscript>This lab needs JavaScript.</noscript>
${SCRIPTS.map((s) => `<script src="/lab-engine/${s}.js"></script>`).join("\n")}
</body>
</html>
`;

export function GET(req: NextRequest) {
  return new Response(PAGE, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": policy(new URL(req.url).origin),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
      "Cache-Control": "no-cache",
    },
  });
}
