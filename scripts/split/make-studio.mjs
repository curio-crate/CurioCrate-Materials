// One-time: creates the Studio repo (curiocrate-studio) next to this one, with Studio's own files, its own config,
// and the shared code synced in. After this, Studio's files live only there; core lives only here.
// Usage: node scripts/split/make-studio.mjs <new dir>
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = process.cwd();
const [dest] = process.argv.slice(2);
if (!dest) {
  console.error("Usage: node scripts/split/make-studio.mjs <new dir>");
  process.exit(2);
}
if (fs.existsSync(dest) && fs.readdirSync(dest).length) {
  console.error(`${dest} already exists and isn't empty.`);
  process.exit(1);
}
fs.mkdirSync(dest, { recursive: true });

// Studio's own files (pages, its APIs, its browser test), copied once from this repo.
const OWN = ["src/app/admin", "src/app/company", "src/app/api/admin", "src/app/api/company", "e2e/workspace-chat.spec.ts", "e2e/helpers", "playwright.config.ts", ".gitignore", ".env.example"];
for (const p of OWN) fs.cpSync(path.join(here, p), path.join(dest, p), { recursive: true });

const write = (f, s) => {
  fs.mkdirSync(path.dirname(path.join(dest, f)), { recursive: true });
  fs.writeFileSync(path.join(dest, f), s);
};

write(
  "vercel.json",
  JSON.stringify({ $schema: "https://openapi.vercel.sh/vercel.json", framework: "nextjs", buildCommand: "npm run core:check && npx next build" }, null, 2) + "\n",
);

write(
  "tests/core.test.ts",
  `import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// The shared code (core) must match what curiocrate-materials last synced here (core.lock).
describe("core", () => {
  it("is untouched since the last sync from curiocrate-materials", () => {
    expect(() => execSync("node scripts/core-check.mjs", { stdio: "pipe" })).not.toThrow();
  });
});
`,
);

write(
  "README.md",
  `# CurioCrate Studio

The company's back office, at **studio.curiocrate.org**: lessons, kits, quotes and orders, kit box labels, the pilot,
sellers, schools, the team workspace. The teacher and student site is a separate app and repo,
**curiocrate-materials** (materials.curiocrate.org). Both use the same database.

## How the two repos fit together

- **Studio's own code**: \`src/app/admin\`, \`src/app/company\`, \`src/app/api/admin\`, \`src/app/api/company\`.
- **Shared code ("core")**: the database schema, \`src/lib\`, lesson content, components, styles and config. It is
  owned by curiocrate-materials and copied here. **Don't edit it here.** Change it there, then from that repo run
  \`npm run core:sync -- ../curiocrate-studio\`, and commit the result here. \`npm run core:check\` (also run before
  every build and in \`npm test\`) fails if core was edited here. \`core.lock\` says which commit it came from.
- **Database**: Studio **never** runs migrations. curiocrate-materials owns them and runs them on its deploys.
  Deploy curiocrate-materials first whenever core includes a new migration.

## Run it

| What | Command |
| --- | --- |
| Run locally | \`npm run dev -- -p 3100\` (its own local database in \`.data/\`) |
| Lint + types | \`npm run check\` |
| Tests | \`npm test\` (core check), \`npx playwright test\` (workspace chat) |
| Sign in locally | \`/company/login\` with the dev admin from \`.env.example\` |

## Deploy

Vercel project **curiocrate-studio**, domain studio.curiocrate.org. Deploys are made by hand with the Vercel CLI
from a \`git archive\` of \`main\` (Vercel Hobby can't build this private repo itself). The build runs
\`core:check\` first, so a Studio with edited core never ships.
`,
);

write(
  "CLAUDE.md",
  `# CurioCrate Studio

@AGENTS.md

The staff back office at studio.curiocrate.org. The teacher site is the separate repo **curiocrate-materials**.
Read README.md for how the two repos share code.

## Rules that are not negotiable

- **Never edit core here** (paths in \`core.lock\`: \`src/db\`, \`src/lib\`, \`src/content\`, \`src/config\`,
  \`src/styles\`, \`src/components\`, config files...). Change it in curiocrate-materials and sync it.
  \`npm run core:check\` must pass.
- **Never run database migrations from this repo.** curiocrate-materials owns the schema and migrations. Never
  delete, drop, rename or migrate existing tables or rows; never change student features.
- Curiocrate is **not** a 501(c)(3). Never say it is.
- Don't commit secrets. \`vercel link\` writes \`.env.local\`; delete it.
- Work on a branch; don't force-push. Deploys are manual (Vercel CLI from a \`git archive\` of \`main\`).
`,
);

execSync(`node scripts/split/core-sync.mjs ${JSON.stringify(dest)}`, { cwd: here, stdio: "inherit" });
console.log(`Studio repo created at ${dest}`);
