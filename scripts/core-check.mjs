// Studio repo: fails if the shared code ('core') was edited here or is incomplete. Core is owned by
// curiocrate-materials; change it there and run `npm run core:sync -- <this repo>`. In curiocrate-materials itself
// (no core.lock) there is nothing to check.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const lockFile = path.join(process.cwd(), "core.lock");
if (!fs.existsSync(lockFile)) {
  console.log("core:check: this is the repo that owns core (no core.lock). Nothing to check.");
  process.exit(0);
}
const lock = JSON.parse(fs.readFileSync(lockFile, "utf8"));
const hash = (f) => createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const bad = [];
for (const [f, h] of Object.entries(lock.files)) {
  const full = path.join(process.cwd(), f);
  if (!fs.existsSync(full)) bad.push(`missing  ${f}`);
  else if (hash(full) !== h) bad.push(`edited   ${f}`);
}
const walk = (rel) => {
  const full = path.join(process.cwd(), rel);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return [rel];
  return fs.readdirSync(full).flatMap((x) => (x === ".DS_Store" ? [] : walk(path.join(rel, x))));
};
for (const f of lock.paths.flatMap(walk)) if (!(f in lock.files)) bad.push(`added    ${f}`);
if (bad.length) {
  console.error(`core:check failed: shared code differs from core.lock (synced from ${lock.from}). Edit core in curiocrate-materials and sync it.\n  ${bad.slice(0, 30).join("\n  ")}`);
  process.exit(1);
}
console.log(`core:check ok: ${Object.keys(lock.files).length} shared files match curiocrate-materials ${lock.from}`);
