// Bundles the chemistry simulation (src/lib/lab-sim) for the sandboxed lab frame: npm run labs:build
// The output is committed. tests/lab-engine.test.ts fails when it is out of date.
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const OUT = path.join(root, "public/lab-engine/sim.js");

export async function bundle() {
  const r = await build({
    entryPoints: [path.join(root, "src/lib/lab-sim/index.ts")],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: "iife",
    globalName: "LabSim",
    target: "es2020",
    minify: true,
    legalComments: "none",
    charset: "utf8",
    banner: { js: "/* eslint-disable */\n/* Built from src/lib/lab-sim by npm run labs:build. Do not edit. */" },
  });
  return r.outputFiles[0].text;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = await bundle();
  await writeFile(OUT, text);
  console.log(`public/lab-engine/sim.js: ${(text.length / 1024).toFixed(0)} KB`);
}
