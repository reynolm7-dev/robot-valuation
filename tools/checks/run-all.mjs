// Runs every site check against the built site in dist/, served on a local port.
// Run from the repo root after `npm run build`: node tools/checks/run-all.mjs
// Needs Playwright with Chromium (CI installs it; see .github/workflows/pages.yml).
// The checks run three at a time, each one's output printed when it ends. The timed one and the 3D view, which needs the whole
// processor where there is no graphics card, run last, one after the other.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { serve } from "../serve.mjs";

const server = await serve(), BASE = server.url;

const view = (part, name) => ({ name: `every page: ${name}`, args: ["tools/checks/sweep.cjs", BASE], env: { SWEEP_ONLY: part } });
const CHECKS = [
  view("desktop-vault", "desktop, dark"), view("desktop-porcelain", "desktop, light"), view("phone-vault", "phone, dark"), view("phone-porcelain", "phone, light"),
  { name: "a trial customer's site at four stages, with George", args: ["tools/checks/trial-site.cjs", BASE] },
  { name: "a finding from its first reading to the checked repair", args: ["tools/checks/findings.cjs", BASE] },
  { name: "one inbox: the same counts, names and way in on every page", args: ["tools/checks/inbox.cjs", BASE] },
  { name: "the same next step on every page, six presses to a recorded repair", args: ["tools/checks/nextstep.cjs", BASE] },
  { name: "Factory Workspace create, edit and save", args: ["tools/checks/factory-workspace.cjs", BASE] },
  { name: "brand kit on every page (fails a page under 85, On brand)", args: ["tools/checks/brand-sweep.cjs", BASE, "--fail-under", "85"] },
  // One file for each of the newer pages.
  ...readdirSync("tools/checks/pages").filter(f => f.endsWith(".cjs")).map(f => ({ name: `the ${f.slice(0, -4)} page`, args: [`tools/checks/pages/${f}`, BASE] })),
];
const ALONE = [
  { name: "performance budgets on the demo overview", args: ["tools/checks/budgets.cjs", BASE] },
  { name: "the demo line in 3D, with and without a graphics card", args: ["tools/checks/live3d.cjs", BASE] },
];

const failed = [];
async function run({ name, args, env }) {
  const out = [], from = Date.now(), child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
  child.stdout.on("data", d => out.push(d)); child.stderr.on("data", d => out.push(d));
  const code = await new Promise(r => child.on("close", r));
  console.log(`\n== ${name} (${Math.round((Date.now() - from) / 1000)} s)\n${Buffer.concat(out).toString().trimEnd()}`);
  if (code !== 0) failed.push(name);
}
const queue = [...CHECKS];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(queue.shift()); }));
for (const c of ALONE) await run(c);
server.close();
console.log(failed.length ? `\nFailed: ${failed.join(", ")}` : "\nAll site checks passed");
process.exit(failed.length ? 1 : 0);
